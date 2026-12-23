import { useLayoutEffect, useMemo, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';

export interface VideoContentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface VideoContentLayout {
  rect: VideoContentRect;
  style: CSSProperties;
  ready: boolean;
}

const EMPTY_RECT: VideoContentRect = {
  left: 0,
  top: 0,
  width: 0,
  height: 0,
};

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.5;
}

function sameRect(a: VideoContentRect, b: VideoContentRect): boolean {
  return (
    nearlyEqual(a.left, b.left) &&
    nearlyEqual(a.top, b.top) &&
    nearlyEqual(a.width, b.width) &&
    nearlyEqual(a.height, b.height)
  );
}

/**
 * Calculates the rectangle occupied by media rendered with object-fit: contain.
 *
 * The returned rectangle is relative to `containerRef`. Spatial interactions
 * should be rendered inside an absolutely-positioned element using `style`.
 * Their x/y percentages will then map to the visible video pixels rather than
 * to black letterbox/pillarbox areas.
 */
export function useVideoContentRect(
  containerRef: RefObject<HTMLElement | null>,
  mediaAspectRatio: number,
): VideoContentLayout {
  const safeAspectRatio =
    Number.isFinite(mediaAspectRatio) && mediaAspectRatio > 0
      ? mediaAspectRatio
      : 16 / 9;

  const [rect, setRect] = useState<VideoContentRect>(EMPTY_RECT);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let frame = 0;

    const measure = () => {
      frame = 0;

      const width = container.clientWidth;
      const height = container.clientHeight;

      if (width <= 0 || height <= 0) {
        setRect((current) =>
          sameRect(current, EMPTY_RECT) ? current : EMPTY_RECT,
        );
        return;
      }

      const containerAspectRatio = width / height;

      let contentWidth: number;
      let contentHeight: number;
      let left: number;
      let top: number;

      if (containerAspectRatio > safeAspectRatio) {
        // Pillarboxing: media uses the full available height.
        contentHeight = height;
        contentWidth = height * safeAspectRatio;
        left = (width - contentWidth) / 2;
        top = 0;
      } else {
        // Letterboxing: media uses the full available width.
        contentWidth = width;
        contentHeight = width / safeAspectRatio;
        left = 0;
        top = (height - contentHeight) / 2;
      }

      const next: VideoContentRect = {
        left,
        top,
        width: contentWidth,
        height: contentHeight,
      };

      setRect((current) => (sameRect(current, next) ? current : next));
    };

    const scheduleMeasure = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    measure();

    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);

    window.addEventListener('resize', scheduleMeasure);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [containerRef, safeAspectRatio]);

  const style = useMemo<CSSProperties>(
    () => ({
      position: 'absolute',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    }),
    [rect],
  );

  return {
    rect,
    style,
    ready: rect.width > 0 && rect.height > 0,
  };
}

export default useVideoContentRect;
