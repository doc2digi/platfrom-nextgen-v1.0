import { useState, type DragEvent } from 'react';

export type Placement = { parentId: string; beforeId?: string; side?: 'left' | 'right' };

export function usePlacement<T>(place: (item: T, target: Placement) => void, valid: (item: T, target: Placement) => boolean) {
  const [item, setItem] = useState<T>();
  const [over, setOver] = useState('');
  function cancel() { setItem(undefined); setOver(''); }
  function source(value: T) {
    return {
      draggable: true,
      onDragStart(event: DragEvent) {
        event.dataTransfer.setData('text/plain', 'Studio item');
        event.dataTransfer.effectAllowed = 'move';
        setItem(value);
      },
      onDragEnd: cancel,
      onClick: () => setItem(value),
    };
  }
  function slot(target: Placement, label: string) {
    if (item === undefined || !valid(item, target)) return null;
    const key = JSON.stringify(target);
    const drop = () => { place(item, target); cancel(); };
    return <button type="button" className={'studio-drop-slot ' + (target.side ? 'cv-write-side-drop ' + target.side + ' ' : '') + (over === key ? 'over' : '')}
      aria-label={label} title={target.side ? label : undefined} onClick={drop} onDragOver={event => {
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
        setOver(key);
      }} onDragLeave={() => setOver(current => current === key ? '' : current)}
      onDrop={event => { event.preventDefault(); event.stopPropagation(); drop(); }}>
      {target.side ? <span aria-hidden="true">{target.side === 'left' ? '←' : '→'}</span> : label}
    </button>;
  }
  return { item, source, slot, cancel };
}
