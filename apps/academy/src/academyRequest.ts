import { auth } from '../../../packages/infrastructure/src/client/firebase';
import { aiAppCheckHeaders } from '../../../packages/infrastructure/src/client/aiAppCheck';

export async function academyRequest(path: string, body: object) {
  const user = auth.currentUser;
  if (!user) throw Error('Sign in first.');
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}`, ...await aiAppCheckHeaders() },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.message || 'Request failed');
  return data;
}
