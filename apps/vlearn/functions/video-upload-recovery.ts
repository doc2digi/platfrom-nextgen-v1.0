import { cleanupExpiredVideoUploads } from '../../../packages/infrastructure/src/server/videoUploadRoutes';
export default async () => { await cleanupExpiredVideoUploads(); };
export const config = { schedule: '*/10 * * * *' };
