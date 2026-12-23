import { buildScorm12LaunchHtml } from './buildScormLaunchHtml';
import { buildScorm12ManifestXml } from './buildScormManifest';
import type { BuildScorm12PackageOptions, BuiltScorm12Package } from './types';
import { buildStoredZip } from './zipStore';

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  return slug || 'interactive-video';
}

export function buildScorm12Package(
  options: BuildScorm12PackageOptions,
): BuiltScorm12Package {
  const embedUrl = new URL(options.embedUrl);
  if (embedUrl.username || embedUrl.password || (embedUrl.protocol !== 'https:' && !(embedUrl.protocol === 'http:' && embedUrl.hostname === 'localhost'))) {
    throw new Error(
      'SCORM hosted runtime must use HTTPS (localhost is allowed for development).',
    );
  }

  const embedOrigin = options.embedOrigin ?? embedUrl.origin;
  if (new URL(embedOrigin).origin !== embedOrigin || embedOrigin !== embedUrl.origin) {
    throw new Error('embedOrigin must be an origin such as https://studio.example.com.');
  }

  const imsmanifest = buildScorm12ManifestXml({
    manifest: options.manifest,
    organizationIdentifier: options.organizationIdentifier,
    scoIdentifier: options.scoIdentifier,
  });

  const indexHtml = buildScorm12LaunchHtml({
    manifest: options.manifest,
    embedUrl: embedUrl.toString(),
    embedOrigin,
  });

  const manifestJson = JSON.stringify(options.manifest, null, 2);

  const files = {
    'imsmanifest.xml': imsmanifest,
    'index.html': indexHtml,
    'manifest.json': manifestJson,
  };

  const bytes = buildStoredZip(
    Object.entries(files).map(([name, content]) => ({ name, content })),
  );

  const defaultName = `${slugify(options.manifest.project.title)}-v${slugify(
    options.manifest.project.versionLabel,
  )}-scorm12.zip`;

  const fileName = options.fileName?.trim() || defaultName;

  return {
    fileName: fileName.endsWith('.zip') ? fileName : `${fileName}.zip`,
    mimeType: 'application/zip',
    bytes,
    blob: new Blob([bytes], { type: 'application/zip' }),
    files,
  };
}

export function downloadScorm12Package(
  pkg: BuiltScorm12Package,
): void {
  const url = URL.createObjectURL(pkg.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = pkg.fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
