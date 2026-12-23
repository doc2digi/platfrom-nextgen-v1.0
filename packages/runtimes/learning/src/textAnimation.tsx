import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Block } from '../../../domain/src/course/courseModel';

const textKinds = new Set(['rich-text', 'heading', 'callout', 'takeaway', 'fact']);
const effects = { fade: 'Fade in', rise: 'Rise in', slide: 'Slide in', scale: 'Gentle zoom' } as const;
const speeds = { quick: '250ms', standard: '450ms', slow: '750ms' } as const;
const delays = { none: '0ms', short: '150ms', medium: '300ms', long: '500ms' } as const;
type Effect = keyof typeof effects;

export function supportsTextAnimation(kind: string) { return textKinds.has(kind); }
function option<T extends string>(value: string | undefined, choices: Record<T, string>, fallback: T) {
  return value && Object.hasOwn(choices, value) ? value as T : fallback;
}
function animationOf(block: Block) {
  const effect = block.fields.textAnimation;
  if (!supportsTextAnimation(block.kind) || !effect || !Object.hasOwn(effects, effect)) return null;
  return {
    effect: effect as Effect,
    duration: speeds[option(block.fields.textAnimationSpeed, speeds, 'standard')],
    delay: delays[option(block.fields.textAnimationDelay, delays, 'none')],
  };
}

function Animation({ settings, children, play }: {
  settings: NonNullable<ReturnType<typeof animationOf>>; children: ReactNode; play: boolean;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(play);
  useEffect(() => {
    if (play) return;
    if (!element.current || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [play]);
  return <div ref={element} className={visible ? 'cv-text-motion cv-text-motion-' + settings.effect : undefined}
    style={visible ? { animationDuration: settings.duration, animationDelay: settings.delay } : undefined}>{children}</div>;
}
export function AnimatedText({ block, children, play = false }: { block: Block; children: ReactNode; play?: boolean }) {
  const settings = animationOf(block);
  return settings ? <Animation settings={settings} play={play}>{children}</Animation> : children;
}

export function TextAnimationSettings({ block, change, sample }: { block: Block; change: (block: Block) => void; sample: ReactNode }) {
  const [replay, setReplay] = useState(0);
  const settings = animationOf(block);
  const effect = settings?.effect ?? 'none';
  function update(key: string, value: string) {
    change({ ...block, updatedAt: Date.now(), fields: { ...block.fields, [key]: value } });
  }
  return <fieldset className="cv-text-animation-settings">
    <legend>Text animation</legend>
    <label>Effect<select value={effect} onChange={event => update('textAnimation', event.target.value)}>
      <option value="none">None</option>
      {Object.entries(effects).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    {settings && <>
      <label>Speed<select value={option(block.fields.textAnimationSpeed, speeds, 'standard')} onChange={event => update('textAnimationSpeed', event.target.value)}>
        <option value="quick">Quick</option><option value="standard">Standard</option><option value="slow">Slow</option>
      </select></label>
      <label>Delay<select value={option(block.fields.textAnimationDelay, delays, 'none')} onChange={event => update('textAnimationDelay', event.target.value)}>
        <option value="none">None</option><option value="short">0.15 seconds</option><option value="medium">0.3 seconds</option><option value="long">0.5 seconds</option>
      </select></label>
      <button type="button" onClick={() => setReplay(value => value + 1)}>Replay animation</button>
      <div className="cv-text-animation-sample">
        {replay ? <AnimatedText key={replay} block={block} play>{sample}</AnimatedText> : sample}
      </div>
    </>}
  </fieldset>;
}
