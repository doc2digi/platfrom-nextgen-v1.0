import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import firebaseConfig from '../../firebase-applet-config.json';

export default defineConfig(({ mode }) => {
  const { VITE_FIREBASE_PROJECT_ID: projectId } = loadEnv(mode, __dirname);
  // Local Netlify production builds can receive a masked variable instead of its value.
  const firebaseProjectId = projectId?.includes('*') ? firebaseConfig.projectId : projectId;
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(__dirname, '../..') },
      dedupe: ['react', 'react-dom'],
    },
    define: {
      'import.meta.env.VITE_PRODUCT': '"academy"',
      'import.meta.env.VITE_FIREBASE_PROJECT_ID': JSON.stringify(firebaseProjectId ?? firebaseConfig.projectId),
    },
  };
});
