import { link, text } from './policy.ts';

export type CohortTeam = { id: string; name: string; repo: string };
export type CohortMember = {
  id: string;
  name: string;
  email: string;
  role: string;
  teamId: string | null;
  legacyTeam?: string;
};

export function cohortTeamFields(input: Record<string, unknown>) {
  return { name: text(input.name, 100), repo: link(input.repo ?? '') };
}

export function matchesActiveCohort(record: { cohortId?: string; status?: string } | undefined, cohortId: string) {
  return record?.cohortId === cohortId && record.status === 'active';
}
