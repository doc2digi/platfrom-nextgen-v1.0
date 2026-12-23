import type { PublishedDeployment } from '../../../domain/src/deployment';

// A short-lived, one-use handoff from authorized redemption/start to the player.
// Never persisted: another account or a later visit must authorize again.
let pending: { uid: string; sessionId: string; deploymentId: string; expires: number; deployment: PublishedDeployment } | undefined;

export function handoffLesson(uid: string, sessionId: string, deploymentId: string, deployment: PublishedDeployment) {
  pending = { uid, sessionId, deploymentId, deployment, expires: Date.now() + 30_000 };
}

export function takeOpenedLesson(uid: string, sessionId: string, deploymentId: string) {
  const value = pending;
  pending = undefined;
  if (value && value.uid === uid && value.sessionId === sessionId && value.deploymentId === deploymentId && value.expires > Date.now()) return value.deployment;
  return undefined;
}
