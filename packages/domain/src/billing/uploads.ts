import type { PlanId } from './plans';

const MiB = 1024 ** 2;
const GiB = 1024 ** 3;
export const uploadLimits: Record<PlanId, { maxFileBytes: number; storageBytes: number }> = {
  free: { maxFileBytes: 0, storageBytes: 0 },
  creator: { maxFileBytes: 250 * MiB, storageBytes: 2 * GiB },
  academy: { maxFileBytes: GiB, storageBytes: 20 * GiB },
  organisation: { maxFileBytes: 2 * GiB, storageBytes: 100 * GiB },
};
export function validateVideoUpload(planId: PlanId, size: number, contentType: string, usedBytes: number) {
  const limits = uploadLimits[planId];
  if (!limits.maxFileBytes) throw new Error('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
  if (!['video/mp4', 'video/webm'].includes(contentType)) throw new Error('VIDEO_UPLOAD_TYPE');
  if (!Number.isSafeInteger(size) || size <= 0 || size > limits.maxFileBytes) throw new Error('VIDEO_UPLOAD_SIZE');
  if (usedBytes + size > limits.storageBytes) throw new Error('VIDEO_STORAGE_LIMIT');
  return limits;
}
