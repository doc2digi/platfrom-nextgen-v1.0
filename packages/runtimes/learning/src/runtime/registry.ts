import { runtimeCapabilities, type LearningAsset, type LearningMode, type RuntimeCapability,
  type RuntimeCommand, type RuntimeEvent, type RuntimeSnapshot } from '../../../../contracts/learningRuntime';

export const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
export const numberIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export interface Driver {
  start?(): void | Promise<void>;
  command?(command: RuntimeCommand): void | Promise<void>;
  state(): unknown;
  restore?(state: unknown): void;
  restrict?(): void;
  dispose?(): void;
}

interface Registration<View> {
  id: string;
  kind: LearningAsset['kind'];
  version: string;
  capabilities: readonly RuntimeCapability[];
  capabilitiesFor?: (asset: LearningAsset) => readonly RuntimeCapability[];
  validate(asset: LearningAsset): void;
  create(asset: LearningAsset, notify: (event?: RuntimeEvent) => void): { driver: Driver; view: View };
}

export class RuntimeRegistry<View> {
  private readonly registrations = new Map<string, Registration<View>>();

  register(registration: Registration<View>) {
    const key = this.key(registration.kind, registration.version);
    if (this.registrations.has(key)) throw Error('Runtime is already registered for this schema.');
    this.registrations.set(key, registration);
    return this;
  }

  private key(kind: string, version: string) { return JSON.stringify([kind, version]); }

  resolve(asset: LearningAsset) {
    if (!record(asset) || typeof asset.assetId !== 'string' || !asset.assetId.trim() ||
        !Number.isSafeInteger(asset.revision) || asset.revision < 1 ||
        typeof asset.title !== 'string' || !asset.title.trim() || typeof asset.description !== 'string' ||
        !record(asset.runtimeConfig) || !Array.isArray(asset.resources) ||
        asset.resources.some(ref => !record(ref) || typeof ref.assetId !== 'string' || !ref.assetId.trim() ||
          typeof ref.revision !== 'number' || !Number.isSafeInteger(ref.revision) || ref.revision < 1) ||
        !Array.isArray(asset.requiredCapabilities) ||
        asset.requiredCapabilities.some(cap => !runtimeCapabilities.includes(cap)) ||
        (asset.completion !== undefined && asset.completion?.kind !== 'adapter-completed')) {
      throw Error('Invalid learning asset envelope.');
    }
    const registration = this.registrations.get(this.key(asset.kind, asset.schemaVersion));
    if (!registration) throw Error(`Unsupported asset type or schema: ${asset.kind} / ${asset.schemaVersion}.`);
    registration.validate(asset);
    const capabilities = registration.capabilitiesFor?.(asset) ?? registration.capabilities;
    if (capabilities.some(cap => !registration.capabilities.includes(cap)) || asset.requiredCapabilities.some(cap => !capabilities.includes(cap))) {
      throw Error('Asset requires unsupported capabilities.');
    }
    return registration;
  }

  create(asset: LearningAsset, mode: LearningMode, listen: (event?: RuntimeEvent) => void) {
    const registration = this.resolve(asset);
    let runtime: RuntimeSession | undefined;
    const instance = registration.create(asset, event => runtime?.notify(event));
    runtime = new RuntimeSession(asset, mode, registration.id, registration.capabilitiesFor?.(asset) ?? registration.capabilities, instance.driver, listen);
    return { runtime, view: instance.view };
  }
}

export function permitted(mode: LearningMode, capability: RuntimeCapability) {
  if (mode === 'follow-host') return false;
  return mode !== 'review' || ['play', 'pause', 'seek', 'speed', 'reset', 'restore'].includes(capability);
}

export class RuntimeSession {
  status: 'loading' | 'ready' | 'error' | 'disposed' = 'loading';
  error = '';
  private started = false;
  private listeners = new Set<(event?: RuntimeEvent) => void>();

  constructor(readonly asset: LearningAsset, public mode: LearningMode, readonly adapter: string,
    readonly capabilities: readonly RuntimeCapability[], private driver: Driver, listen: (event?: RuntimeEvent) => void) {
    this.listeners.add(listen);
  }

  subscribe(listener: (event?: RuntimeEvent) => void) {
    if (this.status === 'disposed') return () => {};
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  notify(event?: RuntimeEvent) {
    if (this.status === 'disposed' && event?.type !== 'runtime-disposed') return;
    if (event?.type === 'runtime-error') this.error = event.message;
    for (const listener of this.listeners) listener(event);
  }

  async start() {
    if (this.started || this.status !== 'loading') return;
    this.started = true;
    this.notify({ type: 'asset-loaded' });
    try {
      await this.driver.start?.();
      if (this.status !== 'loading') return;
      this.status = 'ready';
      this.notify({ type: 'runtime-ready' });
    } catch (error) {
      if (this.status !== 'loading') return;
      this.status = 'error';
      this.report(error);
    }
  }

  setMode(mode: LearningMode) {
    if (this.status === 'disposed' || this.mode === mode) return;
    this.mode = mode;
    if (mode === 'follow-host' || mode === 'review') this.driver.restrict?.();
    this.notify();
  }

  allows(capability: RuntimeCapability) {
    if (this.mode === 'review' && !this.capabilities.includes('play')) return false;
    return this.status === 'ready' && this.capabilities.includes(capability) && permitted(this.mode, capability);
  }

  async dispatch(command: RuntimeCommand) {
    try {
      if (!this.allows(command.type)) throw Error('This action is unavailable in the current mode.');
      this.error = '';
      await this.driver.command?.(command);
      this.notify();
    } catch (error) { this.report(error); }
  }

  capture(): RuntimeSnapshot {
    if (this.status !== 'ready') throw Error('Runtime is not ready.');
    const { assetId, revision, schemaVersion } = this.asset;
    return { assetId, revision, schemaVersion, adapter: this.adapter, state: structuredClone(this.driver.state()) };
  }

  restore(snapshot: RuntimeSnapshot) {
    try {
      if (!this.allows('restore')) throw Error('Restore is unavailable in the current mode.');
      if (snapshot.assetId !== this.asset.assetId || snapshot.revision !== this.asset.revision ||
          snapshot.schemaVersion !== this.asset.schemaVersion || snapshot.adapter !== this.adapter) {
        throw Error('Snapshot belongs to another asset revision or adapter.');
      }
      this.error = '';
      this.driver.restore?.(structuredClone(snapshot.state));
      this.notify();
    } catch (error) { this.report(error); }
  }

  private report(error: unknown) {
    this.notify({ type: 'runtime-error', message: error instanceof Error ? error.message : String(error) });
  }

  dispose() {
    if (this.status === 'disposed') return;
    this.status = 'disposed';
    try { this.driver.dispose?.(); }
    finally {
      try { this.notify({ type: 'runtime-disposed' }); }
      finally { this.listeners.clear(); }
    }
  }
}
