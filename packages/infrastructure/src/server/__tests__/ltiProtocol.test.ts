// @vitest-environment node
// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportJWK, importPKCS8, jwtVerify, SignJWT } from 'jose';
import { AGS_CLAIM, LTI_CLAIM, SCORE_SCOPE, type LtiRegistration, selectRegistration, sendLtiScore, toolJwks, validateLaunchClaims, validatedGradeEndpoint, validateTarget, verifyLaunch } from '../ltiProtocol';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateKey = keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const registration: LtiRegistration = { orgId: 'org', issuer: 'https://canvas.example.edu', clientId: 'client', deploymentId: 'deployment', authorizationUrl: 'https://canvas.example.edu/api/lti/authorize_redirect', keysetUrl: 'https://canvas.example.edu/api/lti/security/jwks', tokenUrl: 'https://canvas.example.edu/login/oauth2/token', gradeSyncEnabled: true };
const target = 'https://studio.example.com/embed/dep_lesson';
const claims = () => ({ iss: registration.issuer, aud: registration.clientId, sub: 'learner', nonce: 'nonce', [LTI_CLAIM + 'deployment_id']: registration.deploymentId, [LTI_CLAIM + 'message_type']: 'LtiResourceLinkRequest', [LTI_CLAIM + 'version']: '1.3.0', [LTI_CLAIM + 'target_link_uri']: target, [LTI_CLAIM + 'resource_link']: { id: 'assignment' }, [LTI_CLAIM + 'roles']: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'] });
beforeEach(() => {
  vi.stubEnv('LTI_TOOL_ORIGIN', 'https://studio.example.com');
  vi.stubEnv('LTI_PRIVATE_KEY', privateKey);
  vi.stubEnv('LTI_KEY_ID', 'test-key');
  vi.stubEnv('LTI_REGISTRATIONS', JSON.stringify([registration]));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('LTI registration and launch validation', () => {
  it('rejects ambiguous issuer registrations and resolves by client and deployment', () => {
    const other = { ...registration, deploymentId: 'other' };
    expect(() => selectRegistration([registration, other], registration.issuer)).toThrow(/ambiguous/);
    expect(selectRegistration([registration, other], registration.issuer, 'client', 'deployment')).toEqual(registration);
  });
  it.each(['https://evil.example/embed/dep_lesson', 'https://studio.example.com/app/home', 'https://studio.example.com/embed/dep_lesson?redirect=bad', 'http://studio.example.com/embed/dep_lesson'])('rejects untrusted target %s', value => {
    expect(() => validateTarget(value, 'https://studio.example.com')).toThrow();
  });
  it('validates deployment, nonce, target, version, audience and resource link claims', () => {
    expect(() => validateLaunchClaims(claims(), registration, 'nonce', target)).not.toThrow();
    for (const mutation of [{ nonce: 'wrong' }, { aud: 'wrong' }, { azp: 'wrong' }, { sub: '' }, { [LTI_CLAIM + 'deployment_id']: 'other' }, { [LTI_CLAIM + 'target_link_uri']: 'https://evil.example' }, { [LTI_CLAIM + 'version']: '1.1' }, { [LTI_CLAIM + 'resource_link']: {} }]) {
      expect(() => validateLaunchClaims({ ...claims(), ...mutation }, registration, 'nonce', target)).toThrow();
    }
    expect(() => validateLaunchClaims({ ...claims(), aud: ['client', 'other'] }, registration, 'nonce', target)).toThrow();
    expect(() => validateLaunchClaims({ ...claims(), aud: ['client', 'other'], azp: 'client' }, registration, 'nonce', target)).not.toThrow();
  });
  it('verifies a signed LMS token and rejects bad signatures and expiration', async () => {
    const jwk = { ...await exportJWK(keys.publicKey), kid: 'platform-key', alg: 'RS256' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'Content-Type': 'application/json' } })));
    const imported = await importPKCS8(privateKey, 'RS256');
    const token = await new SignJWT(claims()).setProtectedHeader({ alg: 'RS256', kid: 'platform-key' }).setIssuedAt().setExpirationTime('5m').sign(imported);
    expect((await verifyLaunch(token, registration)).sub).toBe('learner');
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    const invalid = await new SignJWT(claims()).setProtectedHeader({ alg: 'RS256', kid: 'platform-key' }).setIssuedAt().setExpirationTime('5m').sign(other);
    await expect(verifyLaunch(invalid, registration)).rejects.toThrow();
    const expired = await new SignJWT(claims()).setProtectedHeader({ alg: 'RS256', kid: 'platform-key' }).setIssuedAt(Math.floor(Date.now() / 1000) - 120).setExpirationTime(Math.floor(Date.now() / 1000) - 60).sign(imported);
    await expect(verifyLaunch(expired, registration)).rejects.toThrow();
  });
});

describe('LTI grade services', () => {
  it('requires granted score scope and allowlists the signed line item origin', () => {
    const endpoint = { lineitem: 'https://canvas.example.edu/api/lineitems/123?course=1', scope: [SCORE_SCOPE] };
    expect(validatedGradeEndpoint({ [AGS_CLAIM]: endpoint }, registration)).toBe('https://canvas.example.edu/api/lineitems/123/scores?course=1');
    expect(validatedGradeEndpoint({ [AGS_CLAIM]: endpoint }, { ...registration, gradeSyncEnabled: false })).toBeNull();
    expect(validatedGradeEndpoint({ [AGS_CLAIM]: { ...endpoint, scope: [] } }, registration)).toBeNull();
    expect(() => validatedGradeEndpoint({ [AGS_CLAIM]: { ...endpoint, lineitem: 'https://evil.example/scores' } }, registration)).toThrow(/not allowed/);
  });
  it('publishes only the public signing key', async () => {
    const jwks = await toolJwks();
    expect(jwks.keys[0]).toMatchObject({ kid: 'test-key', kty: 'RSA', alg: 'RS256' });
    expect(jwks.keys[0]).not.toHaveProperty('d');
  });
  it('authenticates using a signed client assertion and sends an AGS score', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'service-token', token_type: 'Bearer', scope: SCORE_SCOPE }))).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const score = { userId: 'learner', scoreGiven: 80, scoreMaximum: 100, timestamp: '2026-10-09T10:00:00.001Z', activityProgress: 'Completed' as const, gradingProgress: 'FullyGraded' as const };
    await sendLtiScore(registration, 'https://canvas.example.edu/lineitems/1/scores', score);
    const params = fetchMock.mock.calls[0][1].body as URLSearchParams;
    const verified = await jwtVerify(params.get('client_assertion')!, keys.publicKey, { issuer: 'client', audience: registration.tokenUrl });
    expect(verified.payload.sub).toBe('client');
    expect(params.get('scope')).toBe(SCORE_SCOPE);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ redirect: 'error', headers: { Authorization: 'Bearer service-token', 'Content-Type': 'application/vnd.ims.lis.v1.score+json' }, body: JSON.stringify(score) });
  });
  it('reports platform errors instead of acknowledging simulated success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    await expect(sendLtiScore(registration, 'https://canvas.example.edu/lineitems/1/scores', { userId: 'learner', scoreGiven: 80, scoreMaximum: 100, timestamp: new Date().toISOString(), activityProgress: 'Completed', gradingProgress: 'FullyGraded' })).rejects.toThrow(/authentication/);
  });
});
