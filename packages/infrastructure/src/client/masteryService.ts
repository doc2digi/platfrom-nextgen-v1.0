import { auth } from './firebase';
import type { ConceptMastery } from '../../../domain/src/project/mastery';
export interface LessonMastery {
  deploymentId: string;
  title: string;
  versionLabel?: string;
  concepts: ConceptMastery[];
  practiceCheckpoints: number;
}
export async function getLearnerMastery(): Promise<{ lessons: LessonMastery[] }> {
  if (!auth.currentUser) throw new Error('Sign in to view your concept progress.');
  const response = await fetch('/api/learner/mastery', { headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to load concept progress.');
  return data;
}
