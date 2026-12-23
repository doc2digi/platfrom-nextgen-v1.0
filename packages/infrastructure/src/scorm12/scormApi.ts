import type { Scorm12Api, Scorm12RuntimeError } from './types';

const MAX_PARENT_SEARCH_DEPTH = 500;

function safeGetParent(win: Window): Window | null {
  try {
    return win.parent && win.parent !== win ? win.parent : null;
  } catch {
    return null;
  }
}

function safeGetOpener(win: Window): Window | null {
  try {
    return win.opener ?? null;
  } catch {
    return null;
  }
}

function getApiFromWindow(win: Window): Scorm12Api | null {
  try {
    return (win as Window & { API?: Scorm12Api }).API ?? null;
  } catch {
    return null;
  }
}

function searchWindowChain(start: Window | null): Scorm12Api | null {
  let current = start;
  let depth = 0;

  while (current && depth < MAX_PARENT_SEARCH_DEPTH) {
    const api = getApiFromWindow(current);
    if (api) return api;

    const parent = safeGetParent(current);
    if (!parent) break;

    current = parent;
    depth += 1;
  }

  return null;
}

/**
 * SCORM 1.2 requires the API object named `API` to be discoverable in the
 * parent chain or the opener chain. This function follows that model while
 * guarding cross-origin/window access failures.
 */
export function findScorm12Api(win: Window = window): Scorm12Api | null {
  const inParentChain = searchWindowChain(win);
  if (inParentChain) return inParentChain;

  const opener = safeGetOpener(win);
  if (!opener) return null;

  return searchWindowChain(opener);
}

export function scormBoolean(value: string): boolean {
  return value === 'true' || value === '1';
}

export function readScorm12Error(
  api: Scorm12Api,
  operation: string,
  element?: string,
): Scorm12RuntimeError | null {
  const errorCode = api.LMSGetLastError();
  if (!errorCode || errorCode === '0') return null;

  return {
    operation,
    element,
    errorCode,
    errorString: api.LMSGetErrorString(errorCode) || '',
    diagnostic: api.LMSGetDiagnostic(errorCode) || '',
  };
}
