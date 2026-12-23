import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Move the existing checkpoint UI without creating a second interaction engine. */
export function LearnerInteractionPanel({ target, fullscreen, children }: {
  target?: HTMLElement | null;
  fullscreen: boolean;
  children: ReactNode;
}) {
  return target && !fullscreen ? createPortal(children, target) : <>{children}</>;
}
