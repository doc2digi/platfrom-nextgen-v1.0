import { config } from 'dotenv';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

// Product settings take precedence over the repository's local development settings.
const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
config({ path: ['.env.local', '.env', repositoryRoot + '.env.local', repositoryRoot + '.env'] });
process.env.COGVERSE_PRODUCT = 'academy';
const { createAcademyApi } = await import('./server');
const app = createAcademyApi();
const vite = await createServer({ server: { middlewareMode: true } });
app.use(vite.middlewares);
const port = Number(process.env.PORT || 5174);
app.listen(port, '127.0.0.1', () => console.log('Academy listening on http://127.0.0.1:' + port));
