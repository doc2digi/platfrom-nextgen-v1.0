import { randomUUID } from 'node:crypto';
import type { GoogleGenAI, HarmCategory, HarmBlockThreshold, GenerateContentConfig } from '@google/genai';
import { adminFirestore } from './firebaseRuntime';
import { resolveActiveOrganizationMembership } from './organizationAccess';

export class AIProtectionError extends Error {
  constructor(message: string, public status = 429) { super(message); }
}

export function aiLimit(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isFinite(value) || value < 0) throw new AIProtectionError('AI limits are not configured correctly.', 503);
  return value;
}
const limit = aiLimit;

export async function requireCreatorProject(actor: { uid: string; email?: string }, projectId: unknown) {
  if (typeof projectId !== 'string' || !/^[\w-]{1,150}$/.test(projectId)) throw new AIProtectionError('Save your lesson before using AI.', 400);
  const [project, profile] = await Promise.all([
    adminFirestore.collection('projects').doc(projectId).get(),
    adminFirestore.collection('users').doc(actor.uid).get(),
  ]);
  const data = project.data();
  if (!data || data.creatorId !== actor.uid || !profile.exists) throw new AIProtectionError('Project access denied.', 403);
  const membership = await resolveActiveOrganizationMembership({ ...actor, orgId: profile.data()?.orgId });
  if (!membership && (profile.data()?.accountScope === 'organization' || String(profile.data()?.accountRole || '').startsWith('organization_'))) throw new AIProtectionError('Active organization creator membership is required.', 403);
  const role = membership?.role || profile.data()?.accountRole;
  if ((role && !['individual_creator', 'organization_creator', 'organization_admin', 'platform_admin'].includes(role)) ||
      (!role && profile.data()?.persona === 'student')) throw new AIProtectionError('Creator access is required.', 403);
  return data;
}

/** Shared availability and concurrency checks, with daily usage tracking. */
export async function reserveAICall(uid: string, inputBytes: number, outputTokens: number) {
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10), lease = randomUUID();
  const globalRef = adminFirestore.collection('aiUsageControls').doc(`global-${day}`);
  const userRef = adminFirestore.collection('aiUsageControls').doc(`user-${uid}-${day}`);
  // Conservative usage estimate, configurable for the deployed model pricing.
  const estimate = Math.ceil((inputBytes + outputTokens) * limit('AI_BUDGET_USD_PER_MILLION_UNITS', 30));
  await adminFirestore.runTransaction(async tx => {
    const [globalSnap, userSnap, controlSnap] = await Promise.all([
      tx.get(globalRef), tx.get(userRef), tx.get(adminFirestore.collection('aiUsageControls').doc('settings')),
    ]);
    const global = globalSnap.data() || {}, user = userSnap.data() || {};
    if (process.env.AI_ENABLED === 'false' || controlSnap.data()?.enabled === false) throw new AIProtectionError('AI is temporarily unavailable.', 503);
    const active = Object.fromEntries(Object.entries(user.active || {}).filter(([, expiry]) => Number(expiry) > now));
    if (Object.keys(active).length >= limit('AI_MAX_CONCURRENT_CALLS', 3)) throw new AIProtectionError('Please wait for your current AI requests to finish.');
    tx.set(globalRef, { calls: Number(global.calls || 0) + 1, reservedMicros: Number(global.reservedMicros || 0) + estimate, updatedAt: now });
    tx.set(userRef, { calls: Number(user.calls || 0) + 1, reservedMicros: Number(user.reservedMicros || 0) + estimate, active: { ...active, [lease]: now + 10 * 60_000 }, updatedAt: now });
  });
  return async () => adminFirestore.runTransaction(async tx => {
    const snap = await tx.get(userRef), data = snap.data();
    if (!data) return;
    const active = { ...data.active }; delete active[lease];
    tx.set(userRef, { ...data, active, updatedAt: Date.now() });
  });
}

export interface AIInputOptions {maxInlineImageBytes?:number;}
/** Text remains bounded independently of an explicitly permitted single image. */
export function measureAIInput(params:{contents?:unknown;config?:GenerateContentConfig},options:AIInputOptions={}) {
  let imageBytes=0,imageCount=0;
  const allowed=options.maxInlineImageBytes||0;
  if(!Number.isInteger(allowed)||allowed<0||allowed>2_000_000)throw new AIProtectionError('AI image limits are not configured correctly.',503);
  const json=JSON.stringify([params.contents??'',params.config?.systemInstruction??''],allowed?((key,value)=>{
    if(key!=='inlineData')return value;
    if(!value||!['image/jpeg','image/png','image/webp'].includes(value.mimeType)||typeof value.data!=='string'||value.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value.data))throw new AIProtectionError('Use a valid supported page image.',400);
    imageCount++;imageBytes+=Buffer.byteLength(value.data,'base64');
    if(imageCount>1||imageBytes>allowed)throw new AIProtectionError('The page image is too large. Use a smaller page preview.',413);
    return {...value,data:'[inline image bytes]'};
  }):undefined);
  const textBytes=Buffer.byteLength(json);
  if(textBytes>80_000)throw new AIProtectionError('AI input is too large.',413);
  return textBytes+imageBytes;
}
export function protectAI(ai: GoogleGenAI, uid: string, beforeCall?: () => Promise<unknown>, inputOptions:AIInputOptions={}): GoogleGenAI {
  const generate = ai.models.generateContent.bind(ai.models);
  ai.models.generateContent = async params => {
    const inputBytes = measureAIInput(params,inputOptions);
    const outputTokens = Math.min(24_000, Math.max(1, Number(params.config?.maxOutputTokens || 4096)));
    const release = await reserveAICall(uid, inputBytes, outputTokens);
    const safetySettings = ['HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT'].map(category => ({ category: category as HarmCategory, threshold: 'BLOCK_MEDIUM_AND_ABOVE' as HarmBlockThreshold }));
    try { await beforeCall?.(); return await generate({ ...params, config: { ...params.config, maxOutputTokens: outputTokens, ...(!params.config?.responseModalities?.includes('AUDIO') ? { safetySettings } : {}) } }); }
    finally { await release(); }
  };
  return ai;
}
