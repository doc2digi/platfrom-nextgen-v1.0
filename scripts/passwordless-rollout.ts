import 'dotenv/config';
import { getApp } from 'firebase-admin/app';
import { getAuthRuntimeConfig } from '../packages/infrastructure/src/server/firebaseRuntime';

// Deploy the replacement sign-in screen before disabling the old provider.
// Without --disable-password-provider this only reports provider status.
const projectId = getAuthRuntimeConfig().projectId;
const credential = getApp().options.credential;
if (!credential) throw new Error('Firebase Admin credentials are required.');
const credentialToken = await credential.getAccessToken();
const disable = process.argv.includes('--disable-password-provider');
const endpoint = `https://identitytoolkit.googleapis.com/admin/v2/projects/${encodeURIComponent(projectId)}/config`;
const response = await fetch(disable ? `${endpoint}?updateMask=signIn.email.enabled` : endpoint, {
  method: disable ? 'PATCH' : 'GET',
  headers: { Authorization: `Bearer ${credentialToken.access_token}`, 'Content-Type': 'application/json' },
  ...(disable ? { body: JSON.stringify({ signIn: { email: { enabled: false } } }) } : {}),
  signal: AbortSignal.timeout(20000),
});
if (!response.ok) {
  console.error(`Firebase configuration request failed (${response.status}). Check Identity Platform admin permissions.`);
  process.exitCode = 1;
} else {
  const config = await response.json() as { signIn?: { email?: { enabled?: boolean } } };
  console.log(JSON.stringify({ projectId, passwordProviderEnabled: Boolean(config.signIn?.email?.enabled), changed: disable }));
}
