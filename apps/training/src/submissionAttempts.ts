export type Attempt = {
  attempt: number;
  evidence: string;
  notes: string;
  status: string;
  feedback: string;
  score: number | null;
  updatedAt: number | null;
  reviewedAt: number | null;
};

export function snapshotAttempt(record: Partial<Attempt>): Attempt {
  return {
    attempt: record.attempt ?? 1,
    evidence: record.evidence ?? '',
    notes: record.notes ?? '',
    status: record.status ?? 'submitted',
    feedback: record.feedback ?? '',
    score: record.score ?? null,
    updatedAt: record.updatedAt ?? null,
    reviewedAt: record.reviewedAt ?? null,
  };
}

export function matchesReview(record: Partial<Attempt>, attempt: unknown, reviewedAt: unknown): boolean {
  return (record.attempt ?? 1) === attempt && (record.reviewedAt ?? null) === reviewedAt;
}
