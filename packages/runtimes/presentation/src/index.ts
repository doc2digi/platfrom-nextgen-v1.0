import type { AssetRef } from '../../../contracts/index.ts';
/** Foundation only: immutable asset references, no UI or live authority. */
export interface PresentationSlide { readonly id: string; readonly title: string; readonly assets: readonly AssetRef[] }
export interface PresentationDefinition { readonly schemaVersion: 1; readonly title: string; readonly slides: readonly PresentationSlide[] }
export function validatePresentation(value: unknown): PresentationDefinition {
  const v = value as PresentationDefinition;
  if (!v || v.schemaVersion !== 1 || typeof v.title !== 'string' || !v.title.trim() || !Array.isArray(v.slides) || !v.slides.length) throw new Error('Invalid presentation');
  const ids = new Set<string>();
  for (const s of v.slides) {
    if (!s || typeof s.id !== 'string' || !s.id.trim() || ids.has(s.id) || typeof s.title !== 'string' || !Array.isArray(s.assets)) throw new Error('Invalid slide');
    ids.add(s.id);
    for (const a of s.assets) if (!a || typeof a.assetId !== 'string' || !a.assetId.trim() || !Number.isSafeInteger(a.revision) || a.revision < 1) throw new Error('Invalid pinned asset');
  }
  return v;
}
export function adjacentSlide(deck: PresentationDefinition, currentId: string, direction: -1 | 1): string {
  const i = deck.slides.findIndex(s => s.id === currentId);
  if (i < 0) throw new Error('Unknown slide');
  return deck.slides[Math.max(0, Math.min(deck.slides.length - 1, i + direction))].id;
}
