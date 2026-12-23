import { publicLessonMetadata } from './publicLessonRoutes';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

/** Return crawlable metadata without granting access to lesson content. */
export async function renderLessonMetadata(pathname: string, origin: string, html: string, userAgent = ''): Promise<string> {
  const match = pathname.match(/^\/(?:embed|app\/learn|app\/org\/learn)\/([^/]+)\/?$/);
  if (!match) return html;
  // Browsers load metadata through the access gate. Do not hold the app shell
  // behind a database round trip; link preview crawlers still receive OG tags.
  if (/Mozilla\//i.test(userAgent) && !/bot|crawler|spider|facebookexternalhit|whatsapp|slack|discord|telegram|twitter|linkedin|embedly|preview/i.test(userAgent)) return html;
  try {
    const metadata = await publicLessonMetadata(decodeURIComponent(match[1]));
    const base = new URL(process.env.APP_ORIGIN || origin).origin;
    const url = escapeHtml(new URL(pathname, base).href);
    let image = new URL('/vlearn-social-card.png', base).href;
    if (metadata.image) {
      const candidate = new URL(metadata.image, base);
      if (['http:', 'https:'].includes(candidate.protocol)) image = candidate.href;
    }
    const title = escapeHtml(metadata.title);
    const description = escapeHtml(metadata.description);
    const tags = `
    <link rel="canonical" href="${url}" />
    <meta name="description" content="${description}" />
    <meta name="author" content="${escapeHtml(metadata.author)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="VLearn" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${escapeHtml(image)}" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${escapeHtml(image)}" />
    <meta name="twitter:image:alt" content="${title}" />`;
    return html.replace(/<title>[^]*?<\/title>/i, `<title>${title} · VLearn</title>`).replace('</head>', `${tags}\n  </head>`);
  } catch {
    // Restricted/unpublished lessons retain the generic app page.
    return html;
  }
}
