import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';

/**
 * Fullscreen strategy:
 *
 * 1. Prefer the browser's element Fullscreen API so the entire interactive
 *    player (video + React overlays + controls) enters fullscreen.
 *
 * 2. If element fullscreen is unavailable or requestFullscreen() is rejected,
 *    optionally fall back to CSS immersive fullscreen. This is important for
 *    interactive video because iOS video-only fullscreen would remove React
 *    overlays such as quizzes, popups and hotspots from the visible UI.
 *
 * 3. Orientation locking is best-effort only. The player must remain usable
 *    when the browser refuses or does not implement screen.orientation.lock().
 */

type WebkitFullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type WebkitFullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: 'any' | 'natural' | 'landscape' | 'portrait' | 'portrait-primary' | 'portrait-secondary' | 'landscape-primary' | 'landscape-secondary') => Promise<void>;
  unlock?: () => void;
};

export type FullscreenMode = 'none' | 'native' | 'css';

export interface FullscreenState {
  /**
   * True for either native browser fullscreen or the CSS immersive fallback.
   */
  isFullscreen: boolean;

  /**
   * True only when the browser Fullscreen API owns fullscreen.
   */
  isNativeFullscreen: boolean;

  /**
   * True only when we are using the CSS fixed-position immersive fallback.
   */
  isCssFullscreen: boolean;

  /**
   * Current fullscreen mode.
   */
  mode: FullscreenMode;

  /**
   * Whether this browser exposes an element-level Fullscreen API for the
   * supplied player element. This is NOT required for fullscreen because the
   * CSS fallback can still be used.
   */
  nativeFullscreenSupported: boolean;

  /**
   * Whether the current screen orientation appears to be landscape.
   */
  isLandscape: boolean;

  /**
   * Whether screen.orientation.lock appears to be available.
   */
  orientationLockSupported: boolean;

  /**
   * True while an enter/exit operation is in flight.
   */
  transitionPending: boolean;

  /**
   * Fatal fullscreen error. Native request failures that successfully fall
   * back to CSS immersive mode are intentionally not treated as fatal.
   */
  error: string | null;
}

export interface UseFullscreenOptions {
  /**
   * The element that should enter fullscreen. For VLearn this should be the
   * outer InteractiveVideoPlayer container, NOT the <video> element.
   */
  targetRef: RefObject<HTMLElement | null>;

  /**
   * Use a fixed-position CSS immersive mode when native element fullscreen is
   * unavailable or fails.
   *
   * Default: true
   */
  allowCssFallback?: boolean;

  /**
   * Best-effort request to lock the screen orientation after entering
   * fullscreen.
   *
   * Default: true
   */
  lockLandscapeOnEnter?: boolean;

  /**
   * Automatically restore orientation after leaving fullscreen.
   *
   * Default: true
   */
  unlockOrientationOnExit?: boolean;

  /**
   * While CSS immersive fullscreen is active, lock document scrolling so the
   * page behind the player cannot move.
   *
   * Default: true
   */
  lockBodyScrollInCssFullscreen?: boolean;

  /**
   * Allow Escape to leave CSS immersive fullscreen on desktop/keyboards.
   *
   * Default: true
   */
  exitCssFullscreenOnEscape?: boolean;

  onChange?: (state: FullscreenState) => void;
  onEnter?: (mode: Exclude<FullscreenMode, 'none'>) => void;
  onExit?: () => void;
  onError?: (message: string) => void;
}

export interface FullscreenController {
  state: FullscreenState;

  /**
   * Enter fullscreen. Returns the mode that actually became active, or `none`
   * if fullscreen could not be entered.
   */
  enterFullscreen: () => Promise<FullscreenMode>;

  /**
   * Exit native or CSS fullscreen.
   */
  exitFullscreen: () => Promise<boolean>;

  /**
   * Toggle between fullscreen and normal mode.
   */
  toggleFullscreen: () => Promise<FullscreenMode>;

  /**
   * Clear the hook's fatal error state.
   */
  clearError: () => void;

  /**
   * Utility class string for the target element while CSS fallback fullscreen
   * is active.
   *
   * Usage:
   * className={`${fullscreen.cssFullscreenClassName} ...`}
   *
   * Tailwind arbitrary z-index is intentionally included here so every caller
   * uses the same immersive fallback behavior.
   */
  cssFullscreenClassName: string;
}

const CSS_FULLSCREEN_CLASS =
  'vlearn-css-fullscreen fixed inset-0 z-[9999] w-screen h-[100dvh] max-w-none bg-black m-0 p-0 rounded-none';

function getNativeFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;

  const webkitDocument = document as WebkitFullscreenDocument;

  return (
    document.fullscreenElement ??
    webkitDocument.webkitFullscreenElement ??
    null
  );
}

function canRequestNativeFullscreen(
  element: HTMLElement | null,
): boolean {
  if (!element) return false;

  const webkitElement = element as WebkitFullscreenElement;

  return Boolean(
    element.requestFullscreen ||
      webkitElement.webkitRequestFullscreen,
  );
}

function canLockOrientation(): boolean {
  if (typeof screen === 'undefined') return false;

  const orientation =
    screen.orientation as LockableScreenOrientation | undefined;

  return typeof orientation?.lock === 'function';
}

function getIsLandscape(): boolean {
  if (typeof window === 'undefined') return false;

  if (
    typeof screen !== 'undefined' &&
    screen.orientation &&
    typeof screen.orientation.type === 'string'
  ) {
    return screen.orientation.type.startsWith('landscape');
  }

  return window.innerWidth > window.innerHeight;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof DOMException && error.message) {
    return error.message;
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Unable to change fullscreen mode.';
}

async function requestNativeFullscreen(
  element: HTMLElement,
): Promise<void> {
  if (element.requestFullscreen) {
    await element.requestFullscreen();
    return;
  }

  const webkitElement = element as WebkitFullscreenElement;

  if (webkitElement.webkitRequestFullscreen) {
    await Promise.resolve(
      webkitElement.webkitRequestFullscreen(),
    );
    return;
  }

  throw new Error(
    'Element fullscreen is not supported by this browser.',
  );
}

async function exitNativeFullscreen(): Promise<void> {
  const webkitDocument = document as WebkitFullscreenDocument;

  if (document.exitFullscreen) {
    await document.exitFullscreen();
    return;
  }

  if (webkitDocument.webkitExitFullscreen) {
    await Promise.resolve(
      webkitDocument.webkitExitFullscreen(),
    );
    return;
  }

  throw new Error(
    'Fullscreen exit is not supported by this browser.',
  );
}

/**
 * Manages browser fullscreen + CSS immersive fallback for the interactive
 * player.
 *
 * Important:
 * - Never rotate the DOM with transform: rotate(90deg).
 * - Never use HTMLVideoElement.webkitEnterFullscreen() here, because that
 *   fullscreen mode owns only the video and therefore cannot preserve React
 *   interaction overlays.
 * - Native fullscreen state is derived from fullscreenchange events.
 */
export function useFullscreen(
  options: UseFullscreenOptions,
): FullscreenController {
  const {
    targetRef,
    allowCssFallback = true,
    lockLandscapeOnEnter = true,
    unlockOrientationOnExit = true,
    lockBodyScrollInCssFullscreen = true,
    exitCssFullscreenOnEscape = true,
  } = options;

  /**
   * Callback/options refs keep event listeners stable while still using the
   * latest parent callbacks.
   */
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  const [isNativeFullscreen, setIsNativeFullscreen] =
    useState(false);
  const [isCssFullscreen, setIsCssFullscreen] =
    useState(false);
  const [isLandscape, setIsLandscape] = useState(
    getIsLandscape,
  );
  const [transitionPending, setTransitionPending] =
    useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Prevent duplicate enter/exit calls from double taps.
   */
  const operationInFlightRef = useRef(false);

  /**
   * Tracks whether this hook attempted an orientation lock. We only unlock an
   * orientation that this player tried to own.
   */
  const orientationLockRequestedRef = useRef(false);

  /**
   * Used to make onEnter/onExit fire only on actual mode transitions.
   */
  const previousModeRef = useRef<FullscreenMode>('none');

  const nativeFullscreenSupported = useMemo(
    () => canRequestNativeFullscreen(targetRef.current),
    /**
     * targetRef.current itself is not reactive. In practice the ref is mounted
     * by the time the player is used. We also re-check support when enter is
     * requested, so this value is informational rather than authoritative.
     */
    [targetRef],
  );

  const orientationLockSupported = canLockOrientation();

  const mode: FullscreenMode = isNativeFullscreen
    ? 'native'
    : isCssFullscreen
      ? 'css'
      : 'none';

  const isFullscreen = mode !== 'none';

  const state = useMemo<FullscreenState>(
    () => ({
      isFullscreen,
      isNativeFullscreen,
      isCssFullscreen,
      mode,
      nativeFullscreenSupported,
      isLandscape,
      orientationLockSupported,
      transitionPending,
      error,
    }),
    [
      error,
      isCssFullscreen,
      isFullscreen,
      isLandscape,
      isNativeFullscreen,
      mode,
      nativeFullscreenSupported,
      orientationLockSupported,
      transitionPending,
    ],
  );

  /**
   * Publish state changes after React commits them.
   */
  useEffect(() => {
    optionsRef.current.onChange?.(state);
  }, [state]);

  /**
   * Fire semantic enter/exit callbacks only when the effective fullscreen mode
   * changes.
   */
  useEffect(() => {
    const previousMode = previousModeRef.current;

    if (previousMode === mode) return;

    previousModeRef.current = mode;

    if (mode === 'none') {
      if (previousMode !== 'none') {
        optionsRef.current.onExit?.();
      }
      return;
    }

    optionsRef.current.onEnter?.(mode);
  }, [mode]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const reportFatalError = useCallback((message: string) => {
    setError(message);
    optionsRef.current.onError?.(message);
  }, []);

  const requestLandscapeLock =
    useCallback(async (): Promise<boolean> => {
      if (!lockLandscapeOnEnter) return false;
      if (typeof screen === 'undefined') return false;

      const orientation =
        screen.orientation as LockableScreenOrientation | undefined;

      if (typeof orientation?.lock !== 'function') {
        return false;
      }

      try {
        orientationLockRequestedRef.current = true;
        await orientation.lock('landscape-primary');
        return true;
      } catch {
        /**
         * Orientation lock is optional and is commonly rejected unless the
         * browser is already in fullscreen. It must never make fullscreen fail.
         */
        orientationLockRequestedRef.current = false;
        return false;
      }
    }, [lockLandscapeOnEnter]);

  const unlockOrientation = useCallback(() => {
    if (!unlockOrientationOnExit) return;
    if (!orientationLockRequestedRef.current) return;
    if (typeof screen === 'undefined') return;

    const orientation =
      screen.orientation as LockableScreenOrientation | undefined;

    try {
      orientation?.unlock?.();
    } catch {
      // Best effort only.
    } finally {
      orientationLockRequestedRef.current = false;
    }
  }, [unlockOrientationOnExit]);

  /**
   * Native Fullscreen API is asynchronous. We intentionally do NOT set native
   * fullscreen true when requestFullscreen() is called. fullscreenchange is
   * the source of truth.
   */
  const enterFullscreen =
    useCallback(async (): Promise<FullscreenMode> => {
      if (operationInFlightRef.current) {
        if (getNativeFullscreenElement()) return 'native';
        if (isCssFullscreen) return 'css';
        return 'none';
      }

      const target = targetRef.current;

      if (!target) {
        const message =
          'Fullscreen player element is not mounted.';
        reportFatalError(message);
        return 'none';
      }

      if (getNativeFullscreenElement()) {
        return 'native';
      }

      if (isCssFullscreen) {
        return 'css';
      }

      operationInFlightRef.current = true;
      setTransitionPending(true);
      setError(null);

      try {
        const supportsNative =
          canRequestNativeFullscreen(target);

        if (supportsNative) {
          try {
            await requestNativeFullscreen(target);

            /**
             * Usually fullscreenchange has already run by the time the promise
             * resolves, but checking the document makes the result robust.
             */
            if (getNativeFullscreenElement()) {
              await requestLandscapeLock();
              return 'native';
            }
          } catch {
            /**
             * A native fullscreen failure is not fatal if CSS fallback is
             * allowed. Examples include browser policy restrictions and iOS
             * environments that do not support arbitrary element fullscreen.
             */
          }
        }

        if (allowCssFallback) {
          // Apply the fallback class immediately, before asking the device to
          // rotate. Some mobile browsers reflow the whole page during an
          // orientation change before React has committed setState; applying
          // this class first prevents the workspace from flashing/sticking in
          // its landscape layout instead of the player filling the viewport.
          target.classList.add('vlearn-css-fullscreen');
          setIsCssFullscreen(true);

          /**
           * CSS fullscreen does not satisfy the browser requirement normally
           * imposed by orientation.lock(), so this may fail. It remains safe
           * because requestLandscapeLock is best-effort.
           */
          await requestLandscapeLock();
          return 'css';
        }

        const message =
          'Fullscreen is unavailable in this browser.';
        reportFatalError(message);
        return 'none';
      } finally {
        operationInFlightRef.current = false;
        setTransitionPending(false);
      }
    }, [
      allowCssFallback,
      isCssFullscreen,
      reportFatalError,
      requestLandscapeLock,
      targetRef,
    ]);

  const exitFullscreen =
    useCallback(async (): Promise<boolean> => {
      if (operationInFlightRef.current) {
        return false;
      }

      operationInFlightRef.current = true;
      setTransitionPending(true);
      setError(null);

      try {
        const nativeElement = getNativeFullscreenElement();

        if (nativeElement) {
          try {
            await exitNativeFullscreen();
            /**
             * fullscreenchange will update isNativeFullscreen.
             */
            return true;
          } catch (cause) {
            const message = getErrorMessage(cause);
            reportFatalError(message);
            return false;
          }
        }

        if (isCssFullscreen) {
          targetRef.current?.classList.remove('vlearn-css-fullscreen');
          setIsCssFullscreen(false);
          unlockOrientation();
          return true;
        }

        unlockOrientation();
        return true;
      } finally {
        operationInFlightRef.current = false;
        setTransitionPending(false);
      }
    }, [
      isCssFullscreen,
      reportFatalError,
      unlockOrientation,
    ]);

  const toggleFullscreen =
    useCallback(async (): Promise<FullscreenMode> => {
      const nativeElement = getNativeFullscreenElement();

      if (nativeElement || isCssFullscreen) {
        await exitFullscreen();
        return 'none';
      }

      return enterFullscreen();
    }, [
      enterFullscreen,
      exitFullscreen,
      isCssFullscreen,
    ]);

  /**
   * Keep React synchronized with browser-native fullscreen. This also handles
   * Escape, browser UI exit buttons, back gestures and other exits that do not
   * pass through our exitFullscreen() method.
   */
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleFullscreenChange = () => {
      const nativeElement = getNativeFullscreenElement();
      const target = targetRef.current;

      /**
       * We consider native fullscreen active only when this player's target (or
       * one of its descendants) owns fullscreen. This avoids incorrect state if
       * another element on the page enters fullscreen.
       */
      const ownsFullscreen = Boolean(
        nativeElement &&
          target &&
          (nativeElement === target ||
            target.contains(nativeElement)),
      );

      setIsNativeFullscreen(ownsFullscreen);

      if (ownsFullscreen) {
        /**
         * Never retain CSS fullscreen after the browser successfully enters
         * native fullscreen.
         */
        setIsCssFullscreen(false);
        window.setTimeout(() => {
          void requestLandscapeLock();
        }, 100);
      } else {
        unlockOrientation();
      }
    };

    document.addEventListener(
      'fullscreenchange',
      handleFullscreenChange,
    );

    document.addEventListener(
      'webkitfullscreenchange',
      handleFullscreenChange as EventListener,
    );

    /**
     * Synchronize immediately in case the hook mounted while fullscreen was
     * already active.
     */
    handleFullscreenChange();

    return () => {
      document.removeEventListener(
        'fullscreenchange',
        handleFullscreenChange,
      );

      document.removeEventListener(
        'webkitfullscreenchange',
        handleFullscreenChange as EventListener,
      );
    };
  }, [
    requestLandscapeLock,
    targetRef,
    unlockOrientation,
  ]);

  /**
   * Track orientation changes for responsive player UI. We listen to both the
   * modern ScreenOrientation API and resize as a robust fallback.
   */
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateOrientation = () => {
      setIsLandscape(getIsLandscape());
    };

    updateOrientation();

    const orientation = screen.orientation;

    orientation?.addEventListener?.(
      'change',
      updateOrientation,
    );

    window.addEventListener('resize', updateOrientation);

    return () => {
      orientation?.removeEventListener?.(
        'change',
        updateOrientation,
      );

      window.removeEventListener(
        'resize',
        updateOrientation,
      );
    };
  }, []);

  /**
   * CSS immersive fullscreen must lock page scrolling. Preserve the exact
   * previous inline styles so leaving fullscreen does not damage the host page.
   */
  useEffect(() => {
    if (
      !isCssFullscreen ||
      !lockBodyScrollInCssFullscreen ||
      typeof document === 'undefined'
    ) {
      return;
    }

    const body = document.body;
    const root = document.documentElement;

    const previousBodyOverflow = body.style.overflow;
    const previousBodyOverscroll =
      body.style.overscrollBehavior;
    const previousRootOverflow = root.style.overflow;
    const previousRootOverscroll =
      root.style.overscrollBehavior;

    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    root.style.overflow = 'hidden';
    root.style.overscrollBehavior = 'none';

    return () => {
      body.style.overflow = previousBodyOverflow;
      body.style.overscrollBehavior =
        previousBodyOverscroll;
      root.style.overflow = previousRootOverflow;
      root.style.overscrollBehavior =
        previousRootOverscroll;
    };
  }, [
    isCssFullscreen,
    lockBodyScrollInCssFullscreen,
  ]);

  /**
   * Native fullscreen already maps Escape to exit. The CSS fallback needs its
   * own keyboard behavior.
   */
  useEffect(() => {
    if (
      !isCssFullscreen ||
      !exitCssFullscreenOnEscape ||
      typeof window === 'undefined'
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      event.preventDefault();
      void exitFullscreen();
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener(
        'keydown',
        handleKeyDown,
      );
    };
  }, [
    exitCssFullscreenOnEscape,
    exitFullscreen,
    isCssFullscreen,
  ]);

  /**
   * If the component is unmounted while CSS fullscreen is active, React's
   * effect cleanups restore body scrolling. We also best-effort unlock screen
   * orientation.
   */
  useEffect(() => {
    return () => {
      targetRef.current?.classList.remove('vlearn-css-fullscreen');
      unlockOrientation();
    };
  }, [targetRef, unlockOrientation]);

  return {
    state,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
    clearError,
    cssFullscreenClassName:
      isCssFullscreen ? CSS_FULLSCREEN_CLASS : '',
  };
}

export default useFullscreen;
