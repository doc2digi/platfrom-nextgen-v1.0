import { processGenerationJob, verifyWorkerSignature } from '../../../packages/infrastructure/src/server/aiGenerationJobs';
export default async (request: Request) => {
  const { jobId, signature } = await request.json();
  if (typeof jobId !== 'string' || !/^[a-f0-9]{64}$/.test(jobId) || typeof signature !== 'string' || !verifyWorkerSignature(jobId, signature)) throw new Error('Unauthorized worker invocation');
  await processGenerationJob(jobId);
};
