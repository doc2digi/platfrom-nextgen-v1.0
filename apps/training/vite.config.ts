import { Readable } from 'node:stream';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'training-local-api',
      configureServer(server) {
        const keys = [
          'FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON',
          'TRAINING_ADMIN_UIDS',
          'TRAINING_FIRESTORE_DATABASE_ID',
        ];
        const env = loadEnv(mode, server.config.envDir, keys);
        for (const key of keys) {
          if (process.env[key] === undefined && env[key] !== undefined) {
            process.env[key] = env[key];
          }
        }

        server.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          if (url.pathname !== '/api/training') return next();

          let response: Response;
          try {
            if (!process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON) {
              response = Response.json({
                message: 'The local training API needs Firebase credentials. Set FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON in apps/training/.env.local and restart Vite.',
              }, { status: 503 });
            } else {
              const { default: handler } = await import('./functions/api');
              const method = req.method ?? 'GET';
              const headers = new Headers();
              for (const [name, value] of Object.entries(req.headers)) {
                if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
              }
              const options: RequestInit & { duplex: 'half' } = { method, headers, duplex: 'half' };
              if (method !== 'GET' && method !== 'HEAD') {
                options.body = Readable.toWeb(req) as ReadableStream;
              }
              response = await handler(new Request(url, options));
            }
          } catch {
            response = Response.json({ message: 'The local training API could not start.' }, { status: 500 });
          }

          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(Buffer.from(await response.arrayBuffer()));
        });
      },
    },
  ],
  define: { 'import.meta.env.VITE_PRODUCT': '"training"' },
}));
