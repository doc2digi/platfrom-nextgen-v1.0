import { createPrivateKey, createPublicKey, randomBytes, randomUUID } from 'node:crypto';
import { createRemoteJWKSet, customFetch, exportJWK, importPKCS8, jwtVerify, SignJWT, type JWTPayload } from 'jose';

export const LTI_CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';
export const AGS_CLAIM = 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint';
export const SCORE_SCOPE = 'https://purl.imsglobal.org/spec/lti-ags/scope/score';
export interface LtiRegistration {
  orgId: string;
  issuer: string;
  clientId: string;
  deploymentId: string;
  authorizationUrl: string;
  keysetUrl: string;
  tokenUrl: string;
  serviceOrigins?: string[];
  gradeSyncEnabled?: boolean;
}

export function httpsUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('An HTTPS URL without credentials or fragments is required.');
  return url;
}

export function ltiSettings() {
  const origin = httpsUrl(process.env.LTI_TOOL_ORIGIN || '').origin;
  if (origin !== process.env.LTI_TOOL_ORIGIN) throw new Error('LTI_TOOL_ORIGIN must be an HTTPS origin.');
  const registrations = JSON.parse(process.env.LTI_REGISTRATIONS || '[]') as LtiRegistration[];
  if (!Array.isArray(registrations)) throw new Error('LTI_REGISTRATIONS must be an array.');
  for (const registration of registrations) {
    if (![registration.orgId, registration.issuer, registration.clientId, registration.deploymentId].every(value => typeof value === 'string' && value.length > 0)) throw new Error('Incomplete LTI registration.');
    for (const value of [registration.issuer, registration.authorizationUrl, registration.keysetUrl, registration.tokenUrl]) httpsUrl(value);
    for (const value of registration.serviceOrigins || []) if (httpsUrl(value).origin !== value) throw new Error('Service allowlist entries must be origins.');
  }
  const privateKey = (process.env.LTI_PRIVATE_KEY || '').replaceAll('\\n', '\n');
  const kid = process.env.LTI_KEY_ID || 'vlearn-lti-1';
  const key = createPrivateKey(privateKey);
  if (key.asymmetricKeyType !== 'rsa' || Number(key.asymmetricKeyDetails?.modulusLength || 0) < 2048) throw new Error('LTI requires an RSA key of at least 2048 bits.');
  return { origin, registrations, privateKey, kid };
}

export function selectRegistration(registrations: LtiRegistration[], issuer: string, clientId?: string, deploymentId?: string) {
  const matches = registrations.filter(item => item.issuer === issuer && (!clientId || item.clientId === clientId) && (!deploymentId || item.deploymentId === deploymentId));
  if (matches.length !== 1) throw new Error('Unknown or ambiguous LMS registration.');
  return matches[0];
}

export function validateTarget(target: string, origin: string): string {
  const url = httpsUrl(target);
  if (url.origin !== origin || !/^\/embed\/[a-zA-Z0-9_-]+$/.test(url.pathname) || url.search) throw new Error('The target must be a published VLearn lesson URL.');
  return url.pathname.split('/').pop()!;
}

export function validateLaunchClaims(payload: JWTPayload, registration: LtiRegistration, nonce: string, target: string) {
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== registration.issuer || !audience.includes(registration.clientId) ||
      (audience.length > 1 && payload.azp !== registration.clientId) ||
      (payload.azp !== undefined && payload.azp !== registration.clientId) ||
      payload.nonce !== nonce || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255 ||
      payload[LTI_CLAIM + 'deployment_id'] !== registration.deploymentId ||
      payload[LTI_CLAIM + 'message_type'] !== 'LtiResourceLinkRequest' ||
      payload[LTI_CLAIM + 'version'] !== '1.3.0' ||
      payload[LTI_CLAIM + 'target_link_uri'] !== target ||
      typeof (payload[LTI_CLAIM + 'resource_link'] as { id?: unknown })?.id !== 'string' ||
      !/^[\x20-\x7e]{1,255}$/.test((payload[LTI_CLAIM + 'resource_link'] as { id: string }).id) ||
      !Array.isArray(payload[LTI_CLAIM + 'roles']) ||
      !(payload[LTI_CLAIM + 'roles'] as unknown[]).length ||
      !(payload[LTI_CLAIM + 'roles'] as unknown[]).every(role => typeof role === 'string')) throw new Error('Invalid LTI launch claims.');
}

const keysets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export async function verifyLaunch(token: string, registration: LtiRegistration) {
  let keys = keysets.get(registration.keysetUrl);
  if (!keys) {
    keys = createRemoteJWKSet(httpsUrl(registration.keysetUrl), {
      timeoutDuration: 10_000,
      [customFetch]: (input, options) => fetch(input, { ...options, redirect: 'error' }),
    });
    keysets.set(registration.keysetUrl, keys);
  }
  const { payload } = await jwtVerify(token, keys, { algorithms: ['RS256'], issuer: registration.issuer, audience: registration.clientId, requiredClaims: ['exp', 'iat', 'sub', 'nonce'], maxTokenAge: '10m', clockTolerance: 30 });
  return payload;
}

export function validatedGradeEndpoint(payload: JWTPayload, registration: LtiRegistration): string | null {
  const endpoint = payload[AGS_CLAIM] as { lineitem?: unknown; scope?: unknown } | undefined;
  if (!registration.gradeSyncEnabled || !endpoint?.lineitem || !Array.isArray(endpoint.scope) || !endpoint.scope.includes(SCORE_SCOPE)) return null;
  const url = httpsUrl(String(endpoint.lineitem));
  const allowed = registration.serviceOrigins || [new URL(registration.issuer).origin];
  if (!allowed.includes(url.origin)) throw new Error('LMS grade service origin is not allowed.');
  url.pathname = url.pathname.replace(/\/$/, '') + '/scores';
  return url.toString();
}

export async function toolJwks() {
  const settings = ltiSettings();
  const publicKey = createPublicKey(createPrivateKey(settings.privateKey));
  return { keys: [{ ...await exportJWK(publicKey), kid: settings.kid, alg: 'RS256', use: 'sig' }] };
}

export async function sendLtiScore(registration: LtiRegistration, endpoint: string, score: { userId: string; scoreGiven: number; scoreMaximum: number; timestamp: string; activityProgress: 'Completed' | 'InProgress'; gradingProgress: 'FullyGraded' | 'Pending' }) {
  const settings = ltiSettings();
  const assertion = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: settings.kid, typ: 'JWT' })
    .setIssuer(registration.clientId).setSubject(registration.clientId).setAudience(registration.tokenUrl)
    .setJti(randomUUID()).setIssuedAt().setExpirationTime('5m').sign(await importPKCS8(settings.privateKey, 'RS256'));
  const tokenResponse = await fetch(registration.tokenUrl, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion, scope: SCORE_SCOPE }),
  });
  if (!tokenResponse.ok) throw new Error('The LMS rejected grade service authentication.');
  const token = await tokenResponse.json() as { access_token?: string; token_type?: string; scope?: string };
  if (!token.access_token || token.token_type?.toLowerCase() !== 'bearer' || (token.scope && !token.scope.split(' ').includes(SCORE_SCOPE))) throw new Error('Invalid LMS service token.');
  const result = await fetch(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/vnd.ims.lis.v1.score+json' }, body: JSON.stringify(score) });
  if (!result.ok) throw new Error('The LMS rejected the grade update.');
}

export const opaqueToken = () => randomBytes(32).toString('base64url');
