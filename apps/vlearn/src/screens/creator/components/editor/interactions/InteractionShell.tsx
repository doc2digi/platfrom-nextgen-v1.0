import { InteractionMediaView } from './InteractionMediaView';
import type { InteractionMedia } from '../../../../../../../../packages/domain/src/project/interactionMedia';
import { createContext, useContext, type ReactNode } from 'react';

export const LearnerCheckpointContext = createContext(false);
import { CheckCircle2, Loader2, RotateCcw, XCircle } from 'lucide-react';
import type { InteractionStatus } from './types';

interface Props {
  media?:InteractionMedia;
  eyebrow: string;
  title: string;
  hint?: string;
  required?: boolean;
  status?: InteractionStatus;
  children: ReactNode;
  feedback?: ReactNode;
  secondaryLabel?: string;
  onSecondary?: () => void;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  onPrimary?: () => void;
}

export function InteractionShell({ media, eyebrow, title, hint, required, status = 'answering', children, feedback, secondaryLabel, onSecondary, primaryLabel, primaryDisabled, onPrimary }: Props) {
  const learnerCheckpoint = useContext(LearnerCheckpointContext);
  const result = status === 'correct' || status === 'incorrect';
  return (
    <section className="iv-interaction" aria-labelledby="iv-interaction-title">
      <div className="iv-interaction__meta">
        <span>{eyebrow}</span>
        <span className="iv-interaction__requirement">{required !== false ? 'Required' : 'Optional'}</span>
      </div>
      <h2 id="iv-interaction-title" tabIndex={-1} className="iv-interaction__title">{title}</h2>
      {hint && <p className="iv-interaction__hint">{hint}</p>}
      <InteractionMediaView media={media} />
      <div className="iv-interaction__body">{children}</div>
      {result && feedback && (
        <div className={`iv-feedback iv-feedback--${status}`} role="status" aria-live="polite">
          {status === 'correct' ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
          <div>{feedback}</div>
        </div>
      )}
      {(primaryLabel || secondaryLabel) && (
        <div className="iv-interaction__actions">
          {secondaryLabel && <button type="button" className="iv-button iv-button--ghost" onClick={onSecondary}><RotateCcw size={15} />{secondaryLabel}</button>}
          <span className="iv-interaction__action-spacer" />
          {primaryLabel && <button type="button" className="iv-button iv-button--primary" disabled={primaryDisabled || status === 'submitting'} onClick={onPrimary}>{status === 'submitting' && <Loader2 size={15} className="iv-spin" />}{status === 'submitting' ? 'Checking…' : learnerCheckpoint && result && /^(Continue|Continue watching)$/.test(primaryLabel) ? 'Continue video' : primaryLabel}</button>}
        </div>
      )}
    </section>
  );
}
