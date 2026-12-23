export interface BuildEmbedCodeOptions {
  embedUrl: string;
  title: string;
  aspectRatio?: string;
  allowFullscreen?: boolean;
  loading?: 'lazy' | 'eager';
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function buildEmbedCode(
  options: BuildEmbedCodeOptions,
): string {
  const {
    embedUrl,
    title,
    aspectRatio = '16 / 9',
    allowFullscreen = true,
    loading = 'lazy',
  } = options;

  const allow = [
    'autoplay',
    'fullscreen',
    'encrypted-media',
    'picture-in-picture',
  ].join('; ');

  return `<iframe\n  src="${escapeAttribute(embedUrl)}"\n  title="${escapeAttribute(title)}"\n  loading="${loading}"\n  allow="${allow}"\n  ${allowFullscreen ? 'allowfullscreen' : ''}\n  style="width:100%;aspect-ratio:${escapeAttribute(aspectRatio)};border:1px solid rgba(148,163,184,0.5);border-radius:0;box-sizing:border-box;"\n></iframe>`;
}
