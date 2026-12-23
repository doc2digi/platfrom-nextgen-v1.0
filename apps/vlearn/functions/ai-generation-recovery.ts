import { recoverGenerationJobs } from '../../../packages/infrastructure/src/server/aiGenerationJobs';
export default async () => { await recoverGenerationJobs(); };
export const config = { schedule: '*/5 * * * *' };
