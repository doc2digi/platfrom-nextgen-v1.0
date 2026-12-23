import { useEffect, useRef, useState } from 'react';
import { studioRepository } from './studioDatabase';
import type { Course } from '../../../../packages/domain/src/course/courseModel';

export function useDraft(uid: string, initial: Course) {
  const [course, setCourse] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [past, setPast] = useState<Course[]>([]);
  const [future, setFuture] = useState<Course[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const pending = useRef(false);
  const dirty = course !== baseline;

  async function save() {
    if (!dirty || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await studioRepository().save(uid, { ...course, revision: baseline.revision }, baseline);

      setCourse(current => current === course ? saved : current);

      setBaseline(saved);
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error(String(failure)));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  useEffect(() => {
    if (!dirty || saving || error) return;
    const timer = window.setTimeout(() => void save(), 800);
    return () => window.clearTimeout(timer);
  }, [course, baseline, saving, error, uid]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function change(next: Course) {
    setPast(items => [...items.slice(-39), course]);
    setFuture([]);
    setCourse(next);
  }
  function undo() {
    const previous = past.at(-1);
    if (!previous) return;
    setFuture(items => [course, ...items]);
    setPast(past.slice(0, -1));
    setCourse(previous);
  }
  function redo() {
    if (!future.length) return;
    setPast(items => [...items, course]);
    setCourse(future[0]);
    setFuture(future.slice(1));
  }
  return { course, change, dirty, saving, error, save, undo, redo, canUndo: !!past.length, canRedo: !!future.length };
}


