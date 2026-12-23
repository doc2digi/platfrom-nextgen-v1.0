/** Proposed shared contracts. Pure TypeScript; no infrastructure dependencies. */
export type AssetKind = 'course-block' | 'animation' | 'simulation' | 'video' | 'python' | 'ppt-slide' | 'assessment' | 'interactive';
export type AssetRef = Readonly<{ assetId: string; revision: number }>;
export type Visibility = 'private' | 'institution' | 'platform';
export type Capability = 'playback' | 'seek' | 'interaction' | 'assessment' | 'offline';
export interface PublishedAsset {
  readonly ref: AssetRef; readonly workspaceId: string; readonly ownerId: string;
  readonly kind: AssetKind; readonly visibility: Visibility; readonly schemaVersion: string;
  readonly capabilities: readonly Capability[]; readonly dependencies: readonly AssetRef[];
  readonly definition: unknown;
}
export type RuntimeMode = 'preview' | 'standalone' | 'host' | 'follow-host' | 'independent' | 'review';
export type Playback = Readonly<{ status: 'playing' | 'paused'; positionSeconds: number; speed: number; serverTimeMs: number }>;
export interface SessionSnapshot {
  readonly sessionId: string; readonly workspaceId: string; readonly revision: number;
  readonly deck: AssetRef; readonly slideId: string; readonly presenterId: string;
  readonly playback: Playback; readonly allowBrowsing: boolean; readonly allowExperiment: boolean;
}
export interface AssetRepository { getPublished(ref: AssetRef): Promise<PublishedAsset | null>; }
export type WorkspaceAssetPermission = 'read-asset' | 'create-asset' | 'edit-draft' | 'publish-asset' | 'delete-draft';
/** Server adapter resolves verified global identity to workspace membership; missing membership denies access. */
export interface WorkspaceAuthorizationPort {
  isAllowed(userId: string, workspaceId: string, permission: WorkspaceAssetPermission): Promise<boolean>;
}
export type AssetRevisionDraft = Omit<PublishedAsset, 'ref'>;
export interface PublishAssetRevision {
  readonly assetId: string;
  /** null creates the first published revision; otherwise publish only if this is still the latest revision. */
  readonly expectedRevision: number | null;
  readonly asset: AssetRevisionDraft;
}
/** Published revisions are append-only; publish must atomically compare expectedRevision and return a new ref. */
export interface AssetRevisionPort extends AssetRepository {
  publish(input: PublishAssetRevision): Promise<PublishedAsset>;
}
/** Fail-closed read that checks authorization and tenant/visibility boundaries around an exact pinned revision. */
export async function getWorkspacePublishedAsset(
  userId: string,
  workspaceId: string,
  ref: AssetRef,
  authorization: WorkspaceAuthorizationPort,
  assets: AssetRepository,
): Promise<PublishedAsset | null> {
  if (!userId.trim() || !workspaceId.trim() || !ref.assetId.trim() || !Number.isSafeInteger(ref.revision) || ref.revision < 1) return null;
  if (!await authorization.isAllowed(userId, workspaceId, 'read-asset')) return null;
  const asset = await assets.getPublished(ref);
  if (!asset || asset.ref.assetId !== ref.assetId || asset.ref.revision !== ref.revision) return null;
  if (asset.visibility === 'platform') return asset;
  if (asset.workspaceId !== workspaceId) return null;
  if (asset.visibility === 'private' && asset.ownerId !== userId) return null;
  return asset;
}
export interface SessionTransport { subscribe(sessionId: string, listener: (state: SessionSnapshot) => void): () => void; }
export interface RuntimeAdapter {
  load(asset: PublishedAsset): Promise<void>;
  setMode(mode: RuntimeMode): void;
  dispose(): void;
}
export interface PlaybackAdapter extends RuntimeAdapter { play(): void; pause(): void; seek(seconds: number): void; setSpeed(speed: number): void; }
/** Compute local position from a server-clock estimate. Does not authorize commands. */
export function playbackPosition(p: Playback, serverNowMs: number, durationSeconds: number): number {
  if (![p.positionSeconds,p.speed,p.serverTimeMs,serverNowMs,durationSeconds].every(Number.isFinite) || p.speed <= 0 || durationSeconds < 0 || p.positionSeconds < 0) throw new RangeError('Invalid playback state');
  const elapsed = p.status === 'playing' ? Math.max(0, serverNowMs - p.serverTimeMs) / 1000 * p.speed : 0;
  return Math.min(durationSeconds, p.positionSeconds + elapsed);
}
export function isNewerSnapshot(current: SessionSnapshot, incoming: SessionSnapshot): boolean {
  return current.sessionId === incoming.sessionId && current.workspaceId === incoming.workspaceId && Number.isSafeInteger(incoming.revision) && incoming.revision > current.revision;
}
