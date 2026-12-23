import { useEffect, useState } from 'react';
import type { Definition, Value } from './engine';
import type { AssessmentAddress } from '../../../../packages/runtimes/learning/src/WrittenAssessment';
import { academyRequest } from '../academyRequest';

export function GradedTask({ d, state, address, blockId }: {
  d: Definition;
  state: Record<string, Value>;
  address?: AssessmentAddress;
  blockId?: string;
}) {
  const [result, setResult] = useState<{ attempts: number; earned: number; marks: number; complete: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState('');
  const send = async (submit: boolean) => {
    if (!address || !blockId) return;
    setBusy(true); setError('');
    try {
      const response = await academyRequest('/api/course-interactions/grade', {
        ...address, blockId, action: submit ? 'submit' : 'status',
        ...(submit ? { state, revision, requestId: crypto.randomUUID() } : {}),
      });
      setResult(response); setRevision(response.revision);
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (address && blockId) void send(false); }, [address?.authorId, address?.courseId, address?.pageId, blockId]);
  return <section className="ile-task"><strong>Graded challenge</strong><p>{d.task?.prompt}</p>
    {!address || !blockId ? <p>Grading is available in an authenticated shared lesson. Preview does not submit marks.</p> : <>
      <button disabled={busy || !revision || result?.complete} onClick={() => void send(true)}>Submit for grading</button>
      {error && <><p role="alert">{error}</p><button disabled={busy} onClick={() => void send(false)}>Refresh status</button></>}
      {result && <p role="status">{result.earned}/{result.marks} marks · {result.attempts}/{d.task?.attempts} attempts</p>}
    </>}
  </section>;
}
