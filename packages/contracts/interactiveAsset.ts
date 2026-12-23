import type { Animation } from './animation';
import type { AssetRef, PublishedAsset, Visibility } from './index';
import type { LearningAsset, RuntimeCapability } from './learningRuntime';

/** P03.1 portable, data-only asset document. All content is learner-visible.
 * Draft-only teaching notes and trustworthy grading keys must not be put here.
 */
export const INTERACTIVE_SCHEMA = '2' as const;
export const interactiveFormats = ['visual-story','simulation','interactive-story'] as const;
export type InteractiveFormat = typeof interactiveFormats[number];
export const experimentModels = ['tokenizer','embeddings','attention','next-token','rag','evaluation','rectangle-area'] as const;
export type ExperimentModel = typeof experimentModels[number];
export type InteractiveExperiment = {
  model: ExperimentModel;
  label: string;
  instructions: string;
  /** Model-specific, bounded initial values. No expressions or executable source. */
  initial: Record<string, string | number>;
};
export interface FormativeCheck {
  question: string;
  options: string[];
  correct: number;
  feedback: string;
}
export const extendedModels = ['bpe', 'regression', 'gradient', 'neuron', 'classifier-eval', 'knn', 'kmeans', 'chunk-retrieval', 'context-budget', 'agent-workflow', 'vector-search', 'fraction', 'linear-function', 'ohm-law', 'ball-motion', 'coin-toss', 'pendulum'] as const;
export type ExtendedModel = typeof extendedModels[number];
export const learningModels = [...experimentModels,'sentence','fruit',...extendedModels] as const;
export type LearningModel = typeof learningModels[number];
export const extendedVisualKinds = ['bpe-pieces', 'bpe-merges', 'regression-fit', 'regression-loss', 'gradient-curve', 'gradient-history', 'neuron-network', 'neuron-activation', 'classification-matrix', 'classification-metrics', 'knn-map', 'knn-votes', 'kmeans-map', 'kmeans-history', 'chunk-documents', 'chunk-ranking', 'chunk-context', 'context-stack', 'context-metrics', 'agent-trace', 'agent-result', 'vector-map', 'vector-ranking', 'fraction-model', 'fraction-equivalence', 'function-graph', 'function-table', 'circuit-diagram', 'circuit-graph', 'ball-trajectory', 'ball-motion-metrics', 'coin-trials', 'coin-distribution', 'pendulum-motion', 'pendulum-graph'] as const;
export type ExtendedVisualKind = typeof extendedVisualKinds[number];
export const visualKinds = ['diagram','svg-story','tokenizer','embeddings','attention','next-token','rag','evaluation','rectangle-area','sentence-input','token-strip','token-vectors','token-attention','token-generation','fruit-label','fruit-train','fruit-test','fruit-feedback',...extendedVisualKinds] as const;
export type VisualKind = typeof visualKinds[number];
export const animationPresets = ['none','fade','rise','sequence'] as const;
export interface LearningVisual {
  id:string; kind:VisualKind; title:string;
  animation: typeof animationPresets[number]; trigger:'chapter'|'interaction'; duration:number;
  labels?:string[]; story?:Animation;
}
export interface LearningChapter {
  id:string; title:string; description:string; duration:number; layout:'stack'|'grid';
  visuals:LearningVisual[]; check?:FormativeCheck;
}
export interface InteractiveDefinition {
  schemaVersion: typeof INTERACTIVE_SCHEMA;
  format: InteractiveFormat;
  title: string; description:string; subject:string; audience:string; objective:string; collection:string;
  /** One reviewed model instance per journey, shared across chapters. */
  models: Partial<Record<LearningModel,Record<string,string|number>>>;
  chapters:LearningChapter[];
}
export interface ChapterPlan { title:string; description:string; visuals:VisualKind[] }
export interface LessonPlan { title:string; description:string; chapters:ChapterPlan[]; /** Optional reviewed starting values, not executable behavior. */ models?:InteractiveDefinition['models'] }
export interface InteractiveDraft {
  id: string;
  draftRevision: number;
  publishedRevision: number | null;
  visibility: Visibility;
  updatedAt: number;
  definition: InteractiveDefinition;
  /** Never projected to a learner. */
  teacherNotes: string;
}
export type InteractiveAssetSummary = Pick<InteractiveDefinition,'title'|'description'|'subject'|'format'|'collection'> & {model?:LearningModel;chapterCount?:number};
export interface InteractiveDraftSummary extends Omit<InteractiveDraft,'definition'|'teacherNotes'> { definition: InteractiveAssetSummary }
export function summarizeInteractive(definition:InteractiveDefinition):InteractiveAssetSummary {
 return {title:definition.title,description:definition.description,subject:definition.subject,format:definition.format,collection:definition.collection,chapterCount:definition.chapters.length,...(()=>{const model=learningModels.find(m=>Object.hasOwn(definition.models,m));return model?{model}:{}})()};
}
export interface InteractiveCatalogueItem {
  ref: AssetRef;
  title: string;
  description: string;
  subject: string;
  format: InteractiveFormat;
  collection: string;
  visibility: Visibility;
}
export const interactiveFormatLabel: Record<InteractiveFormat,string> = {
  'visual-story':'Visual Story', simulation:'Interactive Simulation', 'interactive-story':'Interactive Story',
};
export function interactiveCapabilities(definition: InteractiveDefinition): RuntimeCapability[] {
  const inputs=Object.values(definition.models).flatMap(m=>Object.values(m??{}));
  return ['reset','restore','play','pause','seek','speed',
    ...(inputs.some(v=>typeof v==='number')?['parameter'] as const:[]),
    ...(inputs.some(v=>typeof v==='string')?['text'] as const:[]),
    ...(definition.chapters.some(c=>c.check)?['answer'] as const:[])];
}
export function interactiveEnvelope(ref: AssetRef, definition: InteractiveDefinition): LearningAsset {
  return { ...ref, kind:'interactive', schemaVersion:INTERACTIVE_SCHEMA, title:definition.title, description:definition.description,
    content:definition, runtimeConfig:{}, requiredCapabilities:interactiveCapabilities(definition), resources:[],
    completion:{kind:'adapter-completed'} };
}
export function interactivePublishedEnvelope(asset: PublishedAsset, definition: InteractiveDefinition): LearningAsset {
  if (asset.kind !== 'interactive' || asset.schemaVersion !== INTERACTIVE_SCHEMA) throw Error('Unsupported interactive asset revision.');
  return {...interactiveEnvelope(asset.ref,definition),resources:asset.dependencies};
}
