export function formatTime(seconds: number): string {
  if (Number.isNaN(seconds) || seconds < 0) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function parseYouTubeUrl(url: string): string | null {
  const value = url.trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;

  try {
    const parsedUrl = new URL(value);
    const host = parsedUrl.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const videoId = parsedUrl.pathname.split('/').filter(Boolean)[0];
      return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
    }

    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      return null;
    }

    const watchId = parsedUrl.searchParams.get('v');
    if (watchId && /^[A-Za-z0-9_-]{11}$/.test(watchId)) return watchId;

    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    const markerIndex = parts.findIndex((part) => ['embed', 'shorts', 'live', 'v'].includes(part));
    const videoId = markerIndex >= 0 ? parts[markerIndex + 1] : undefined;
    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
  } catch {
    return null;
  }
}

export function detectVideoType(url: string): 'youtube' | 'direct' {
  if (parseYouTubeUrl(url)) {
    return 'youtube';
  }
  return 'direct';
}

export function getYouTubeThumbnailUrl(url: string): string | undefined {
  const videoId = parseYouTubeUrl(url);
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined;
}

export const DEFAULT_LESSON_THUMBNAIL = '/images/default-lesson-thumbnail.png';

export function getProjectThumbnailUrl(project: {
  thumbnailUrl?: string;
  videoType: 'youtube' | 'direct';
  videoUrl: string;
}): string {
  return project.thumbnailUrl?.trim() || (project.videoType === 'youtube'
    ? getYouTubeThumbnailUrl(project.videoUrl)
    : undefined) || DEFAULT_LESSON_THUMBNAIL;
}

export function generateId(prefix = 'item'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
}

export function formatRelativeTime(timestamp?: number | string | Date): string {
  if (!timestamp) return 'Recently';
  const time = typeof timestamp === 'number' ? timestamp : new Date(timestamp).getTime();
  if (Number.isNaN(time)) return 'Recently';

  const diffMs = Date.now() - time;
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function calculateProjectProgress(project: {
  progressPercent?: number;
  interactions?: Array<unknown>;
  bookmarks?: Array<unknown>;
  notes?: Array<unknown>;
  transcript?: Array<unknown>;
}): number {
  if (typeof project.progressPercent === "number") return project.progressPercent;
  let score = 20; // Base video source added
  if (project.interactions && project.interactions.length > 0) {
    score += Math.min(40, project.interactions.length * 15);
  }
  if (project.bookmarks && project.bookmarks.length > 0) {
    score += Math.min(20, project.bookmarks.length * 10);
  }
  if (project.notes && project.notes.length > 0) {
    score += 10;
  }
  if (project.transcript && project.transcript.length > 0) {
    score += 10;
  }
  return Math.min(100, Math.max(10, score));
}
