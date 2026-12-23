import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import config from '../../firebase-applet-config.json';

const digest = (value: string) => createHmac('sha256', process.env.ACCOUNT_VERIFICATION_CODE_PEPPER!).update(value).digest('hex');
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
export async function emailAction(db: Firestore, auth: Auth, body: Record<string, any>, request: Request) {
  if (!process.env.ACCOUNT_VERIFICATION_CODE_PEPPER || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL || !process.env.TURNSTILE_SECRET_KEY) fail(503, 'Email sign-in is temporarily unavailable.');
  const ip = request.headers.get('x-nf-client-connection-ip') || 'unknown';
  const now = Date.now();
  async function limit(entries: [string, number][]) {
    const refs = entries.map(([key]) => db.collection('centralAuthLimits').doc(digest(`${key}:${Math.floor(now / 3600000)}`)));
    await db.runTransaction(async tx => {
      const docs = await Promise.all(refs.map(ref => tx.get(ref)));
      if (docs.some((doc,i) => (doc.data()?.count || 0) >= entries[i][1])) fail(429, 'Too many attempts. Please try again later.');
      refs.forEach((ref,i) => tx.set(ref,{count:(docs[i].data()?.count || 0)+1,expiresAt:Timestamp.fromMillis(now+7200000)}));
    });
  }
  if (body.action === 'email-request') {
    const email = String(body.email || '').trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'Enter a valid email address.');
    await limit([[`request-ip:${ip}`,20],['request-global',500]]);
    const captcha = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:process.env.TURNSTILE_SECRET_KEY!,response:String(body.captcha || '')})}).then(r=>r.json());
    if (!captcha.success || captcha.hostname !== 'auth.cogverseai.com' || captcha.action !== 'sign_in') fail(400,'Complete the security check and try again.');
    await limit([[`email:${email}`,5]]);
    const id = randomBytes(32).toString('base64url');
    const code = String(randomInt(100000,1000000));
    const ref = db.collection('centralAuthChallenges').doc(id);
    await ref.create({email,hash:digest(`${id}:${code}`),attempts:0,expiresAt:Timestamp.fromMillis(now+600000)});
    const sent = await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL,to:[email],subject:'Your CogverseAI sign-in code',text:`Your sign-in code is ${code}. It expires in 10 minutes. Never share this code. If you did not request it, ignore this email.`})});
    if (!sent.ok) { await ref.delete(); fail(503,'Unable to send a code. Please try again.'); }
    return {challengeId:id};
  }
  await limit([[`verify-ip:${ip}`,60],['verify-global',3000]]);
  const id = String(body.challengeId || ''), code = String(body.code || '');
  if (!/^[\w-]{43}$/.test(id) || !/^\d{6}$/.test(code)) fail(400,'Enter the six-digit code.');
  const ref = db.collection('centralAuthChallenges').doc(id);
  const email = await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!record || record.used || record.attempts >= 5 || record.expiresAt.toMillis() <= now) return null;
    const match = timingSafeEqual(Buffer.from(record.hash,'hex'),Buffer.from(digest(`${id}:${code}`),'hex'));
    tx.update(ref,match ? {used:true} : {attempts:record.attempts+1});
    return match ? String(record.email) : null;
  });
  if (!email) fail(400,'This code is incorrect or expired. Request a new code if needed.');
  let user;
  try { user = await auth.getUserByEmail(email!); } catch(e:any) {
    if(e.code !== 'auth/user-not-found') throw e;
    try { user = await auth.createUser({email:email!,emailVerified:true}); } catch(e:any) { if(e.code !== 'auth/email-already-exists') throw e; user = await auth.getUserByEmail(email!); }
  }
  const profile = (await db.collection('users').doc(user.uid).get()).data();
  if(profile?.accessStatus === 'suspended') fail(403,'This account is unavailable. Contact support.');
  if(user.disabled) fail(403,'This account is unavailable. Contact support.');
  if(!user.emailVerified) await auth.updateUser(user.uid,{emailVerified:true});
  // Only the server exchanges this custom token; never accept arbitrary custom tokens as proof of OTP.
  const token = await auth.createCustomToken(user.uid);
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${encodeURIComponent(config.apiKey)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,returnSecureToken:true})});
  if(!response.ok) fail(503,'Unable to complete sign-in. Please try again.');
  const result = await response.json();
  return {sessionCookie:await auth.createSessionCookie(result.idToken,{expiresIn:86400000})};
}
