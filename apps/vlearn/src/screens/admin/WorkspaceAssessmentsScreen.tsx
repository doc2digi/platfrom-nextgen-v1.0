import { ClipboardCheck } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { AssessmentRecordsPanel } from './AssessmentRecordsPanel';

export function WorkspaceAssessmentsScreen() {
  const { accountAccess } = useAuth();
  const organizationAdmin = accountAccess.role === 'organization_admin';
  return <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8">
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="rounded-3xl bg-[#17231f] p-6 text-white">
        <h1 className="flex items-center gap-3 text-3xl font-black"><ClipboardCheck size={28} />Assessment reporting</h1>
        <p className="mt-2 text-sm leading-6 text-white/70">{organizationAdmin
          ? 'Review learner responses, grades, and certificates for lessons in your organization.'
          : 'Review learner responses, grades, and certificates for your published lessons.'}</p>
      </header>
      <AssessmentRecordsPanel organizationOnly={organizationAdmin} creatorOnly={!organizationAdmin} />
    </div>
  </main>;
}
