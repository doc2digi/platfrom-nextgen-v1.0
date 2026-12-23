import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { renderLessonMetadata } from './lessonPageMetadata';

export async function lessonPage(
  request: Request,
  templateFile: string,
): Promise<Response> {
  if (!['GET', 'HEAD'].includes(request.method))
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    });
  const url = new URL(request.url);
  const pathname = url.pathname.replace(
    /^\/\.netlify\/functions\/lesson-page/,
    '',
  );
  const template = await readFile(resolve(process.cwd(), templateFile), 'utf8');
  const html = await renderLessonMetadata(
    pathname,
    url.origin,
    template,
    request.headers.get('user-agent') || '',
  );
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  });
}
