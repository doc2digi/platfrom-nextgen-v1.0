import 'dotenv/config';
import '../packages/infrastructure/src/server/firebaseRuntime';
import { getStorage } from 'firebase-admin/storage';

const bucket = getStorage().bucket(process.env.VIDEO_STORAGE_BUCKET || 'vidinteract.firebasestorage.app');
const origins = (process.env.VIDEO_UPLOAD_ORIGINS || 'https://vlearn.cogverseai.com,https://vlearn-studio.netlify.app,http://localhost:3000').split(',').map(value => value.trim()).filter(Boolean);
const [metadata] = await bucket.getMetadata();
const existing = metadata.cors || [];
await bucket.setCorsConfiguration([...existing, {
  origin: origins, method: ['PUT', 'GET', 'HEAD'], responseHeader: ['Content-Type', 'Content-Length', 'x-goog-if-generation-match'], maxAgeSeconds: 3600,
}]);
console.log(`Configured video upload CORS for ${bucket.name}: ${origins.join(', ')}`);
