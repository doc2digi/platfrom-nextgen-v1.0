import type { AssetKind, AssetRef, PublishedAsset } from './index';

/** Delivery projection of a pinned P01 revision. This is not a storage schema. */
export interface LearningAsset extends AssetRef {
  kind: AssetKind;
  schemaVersion: string;
  title: string;
  description: string;
  content: unknown;
  runtimeConfig: Readonly<Record<string, unknown>>;
  requiredCapabilities: readonly RuntimeCapability[];
  resources: readonly AssetRef[];
  completion?: { kind: 'adapter-completed' };
}

export function learningAssetFromRevision(asset: PublishedAsset, delivery: Pick<
  LearningAsset, 'title' | 'description' | 'runtimeConfig' | 'requiredCapabilities' | 'completion'
>): LearningAsset {
  return { ...delivery, ...asset.ref, kind: asset.kind, schemaVersion: asset.schemaVersion,
    content: asset.definition, resources: asset.dependencies };
}

export type LearningMode = 'preview' | 'independent' | 'follow-host' | 'experiment' | 'review';
export type RuntimeCommand =
  | { type: 'play' | 'pause' | 'reset' }
  | { type: 'seek'; seconds: number }
  | { type: 'speed'; speed: number }
  | { type: 'parameter'; name: string; value: number }
  | { type: 'text'; name: string; value: string }
  | { type: 'edit-code'; code: string }
  | { type: 'run-code'; trace: boolean }
  | { type: 'answer'; option: number };
export type RuntimeCapability = RuntimeCommand['type'] | 'restore';
export const runtimeCapabilities: readonly RuntimeCapability[] = [
  'play', 'pause', 'reset', 'seek', 'speed', 'parameter', 'text', 'edit-code', 'run-code', 'answer', 'restore',
];

export type RuntimeEvent =
  | { type: 'asset-loaded' | 'runtime-ready' | 'runtime-disposed' | 'playback-started' | 'playback-paused' |
      'code-started' | 'activity-completed' }
  | { type: 'position-changed'; seconds: number }
  | { type: 'chapter-changed'; chapter: string }
  | { type: 'parameter-changed'; name: string; value: number }
  | { type: 'text-changed'; name: string }
  | { type: 'code-completed'; ok: boolean }
  | { type: 'answer-submitted'; response: number | string }
  | { type: 'runtime-error'; message: string };

export interface RuntimeSnapshot extends AssetRef {
  adapter: string;
  schemaVersion: string;
  state: unknown;
}
