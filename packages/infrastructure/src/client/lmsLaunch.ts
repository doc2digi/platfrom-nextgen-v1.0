export interface LmsLaunch { mode: 'scorm' | 'lti'; token: string }
export function readLmsLaunch(): LmsLaunch | null {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  for (const mode of ['scorm', 'lti'] as const) {
    const token = fragment.get(mode);
    if (token && /^[a-zA-Z0-9_-]{43}$/.test(token)) return { mode, token };
  }
  return null;
}

