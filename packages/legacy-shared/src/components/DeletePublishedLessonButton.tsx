import { useState } from 'react';
import { PlatformDeleteModal } from '../../../../apps/vlearn/src/screens/admin/components/PlatformDeleteModal';
import { deletePublishedLesson } from '../../../infrastructure/src/client/deploymentService';

export function DeletePublishedLessonButton({ deploymentId, title, onDeleted }: { deploymentId: string; title: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-xl border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50">Delete lesson</button><PlatformDeleteModal open={open} title={`Delete ${title}?`} description="This permanently removes this published version, invitations, assignments, learner progress, assessment results and certificates. The original editor project remains available." onClose={() => setOpen(false)} onConfirm={async reason => { await deletePublishedLesson(deploymentId, reason); onDeleted(); }} /></>;
}
