import { useEffect, useId, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';

const colors = [
  ['Orange', '#fc7303'], ['Green', '#16766a'], ['Blue', '#2563eb'],
  ['Purple', '#7c3aed'], ['Rose', '#be185d'], ['Red', '#b91c1c'],
  ['Amber', '#b45309'], ['Charcoal', '#334155'],
] as const;

export function TeamColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const valid = /^#[0-9a-f]{6}$/i.test(draft);
  const close = () => { setOpen(false); triggerRef.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    setDraft(value);
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  return <div ref={rootRef} className="team-color-picker">
    <button ref={triggerRef} type="button" className="team-color-picker__trigger" aria-expanded={open} aria-controls={id} aria-haspopup="dialog" aria-label={`Choose team color, current ${value}`} onClick={() => setOpen(current => !current)}>
      <span className="team-color-picker__swatch" style={{ backgroundColor: value }} aria-hidden="true" />
      <span>Team color <span className="team-color-picker__value">{value}</span></span>
      <span className="team-color-picker__change">Change</span>
    </button>
    {open && <div id={id} ref={dialogRef} role="dialog" aria-label="Choose team color" className="team-color-picker__panel" onBlur={event => {
      if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget as Node)) setOpen(false);
    }}>
      <div className="team-color-picker__heading"><strong>Choose a team color</strong><button type="button" aria-label="Close color picker" onClick={close}><X size={18} /></button></div>
      <div className="team-color-picker__colors" role="group" aria-label="Color presets">{colors.map(([name, color]) => <button key={color} type="button" aria-label={name} aria-pressed={draft.toLowerCase() === color} onClick={() => setDraft(color)} style={{ backgroundColor: color }}>{draft.toLowerCase() === color && <Check size={20} aria-hidden="true" />}</button>)}</div>
      <label className="team-color-picker__custom">Custom hex color<input value={draft} maxLength={7} spellCheck={false} autoComplete="off" onChange={event => setDraft(event.target.value)} aria-invalid={!valid} aria-describedby={!valid ? `${id}-error` : undefined} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); if (valid) { onChange(draft.toLowerCase()); close(); } }
      }} /></label>
      {!valid && <p id={`${id}-error`} className="team-color-picker__error">Use # followed by six letters or numbers, such as #16766a.</p>}
      <div className="team-color-picker__actions"><button type="button" onClick={close}>Cancel</button><button type="button" disabled={!valid} onClick={() => { onChange(draft.toLowerCase()); close(); }}>Done</button></div>
    </div>}
  </div>;
}
