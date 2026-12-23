import { defineConfig, mergeConfig } from 'vite';
import legacyConfig from '../../vite.config';

export default defineConfig((env) =>
  mergeConfig(legacyConfig(env), {
    build: { outDir: 'apps/vlearn/dist' },
    define: { 'import.meta.env.VITE_PRODUCT': JSON.stringify('vlearn') },
  }),
);
