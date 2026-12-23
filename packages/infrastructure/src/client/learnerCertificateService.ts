import { auth } from './firebase';
import type { CertificatePdfData } from '../../../legacy-shared/src/utils/certificatePdf';

export type LearnerCertificate = CertificatePdfData & { versionLabel: string };

export async function getLearnerCertificates(): Promise<LearnerCertificate[]> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to view your certificates.');
  const response = await fetch('/api/learner/certificates', { headers: { Authorization: `Bearer ${token}` } });
  const data = await response.json().catch(() => ({})) as { certificates?: LearnerCertificate[]; error?: string };
  if (!response.ok) throw new Error(data.error || 'Unable to load your certificates.');
  return Array.isArray(data.certificates) ? data.certificates : [];
}
