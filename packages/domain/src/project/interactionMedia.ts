import type { AnyInteraction } from './types';

export interface InteractionMedia {
  kind:'image' | 'audio' | 'video';
  url:string;
  /** Image description, or a text equivalent/transcript for audio and video. */
  description:string;
  caption?:string;
}

export const supportsInteractionMedia = (type:string) => ['matching','categorization','ordering','diagram-labeling','multiple-choice','confidence-answer','true-false','fill-blank','prediction-pause','spot-the-mistake','popup-text','hotspot'].includes(type);

export function interactionMediaError(media:InteractionMedia, imageOnly=false):string | null {
  if (!media || !['image','audio','video'].includes(media.kind)) return 'Choose an image, audio clip, or video clip.';
  if (imageOnly && media.kind !== 'image') return 'Use an image for answer choices, diagrams, and Spot the Mistake.';
  if (typeof media.url !== 'string' || media.url.length > 2048) return 'Use a direct HTTPS media URL under 2,048 characters.';
  try {
    const url=new URL(media.url);
    if (url.protocol !== 'https:' || url.username || url.password) return 'Use a direct HTTPS media URL without embedded credentials.';
    if (media.kind !== 'image' && /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/i.test(url.hostname)) return 'Use a direct audio or video file URL, such as MP3, MP4, or WebM, rather than a video webpage.';
  } catch { return 'Enter a valid direct HTTPS media URL.'; }
  if (typeof media.description !== 'string' || !media.description.trim() || media.description.length > 2000) return 'Add a description or transcript (up to 2,000 characters) so the activity works without the media.';
  if (media.caption !== undefined && (typeof media.caption !== 'string' || media.caption.length > 300)) return 'Keep the media caption under 300 characters.';
  return null;
}

export function validateInteractionMedia(interaction:AnyInteraction):void {
  if (interaction.media) {
    if (!supportsInteractionMedia(interaction.type)) throw new Error('Media is not supported for this interaction type.');
    const error=interactionMediaError(interaction.media,interaction.type === 'spot-the-mistake' || interaction.type === 'diagram-labeling');
    if (error) throw new Error(error);
    if (interaction.media.kind !== 'image' && !interaction.pauseVideo) throw new Error('Pause the main lesson while learners use an audio or video clip.');
  }
  if (interaction.type === 'multiple-choice' || interaction.type === 'confidence-answer' || interaction.type === 'prediction-pause') {
    for (const option of interaction.options || []) {
      if (option.media) { const error=interactionMediaError(option.media,true); if (error) throw new Error(error); }
    }
  }
  for (const question of interaction.adaptivePractice?.questions || []) {
    for (const option of question.options || []) {
      if (option.media) { const error=interactionMediaError(option.media,true); if (error) throw new Error(error); }
    }
  }
  if (interaction.type === 'spot-the-mistake' && interaction.media) {
    if (!interaction.hotspots?.length || !interaction.hotspots.some(spot=>spot.correct)) throw new Error('Mark at least one mistake region on the image.');
    if (interaction.hotspots.length > 8 || interaction.hotspots.some(spot=>!Number.isFinite(spot.x) || spot.x < 0 || spot.x > 100 || !Number.isFinite(spot.y) || spot.y < 0 || spot.y > 100)) throw new Error('Use up to eight regions positioned inside the image.');
    if (interaction.hotspots.some(spot=>!spot.label?.trim() || spot.label.length > 120)) throw new Error('Give each image region a descriptive label (up to 120 characters).');
  }
}
