import type { PublishedVideoManifest } from '../../../domain/src/publishing';

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export interface BuildScorm12ManifestOptions {
  manifest: PublishedVideoManifest;
  organizationIdentifier?: string;
  scoIdentifier?: string;
  launchFile?: string;
}

export function buildScorm12ManifestXml(
  options: BuildScorm12ManifestOptions,
): string {
  const {
    manifest,
    organizationIdentifier = 'ORG-1',
    scoIdentifier = 'SCO-1',
    launchFile = 'index.html',
  } = options;

  const packageIdentifier = `COGVERSE-${manifest.project.id}-${manifest.project.versionLabel}`
    .replace(/[^A-Za-z0-9_.-]/g, '-')
    .slice(0, 120);

  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${xmlEscape(packageIdentifier)}"
  version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd
    http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="${xmlEscape(organizationIdentifier)}">
    <organization identifier="${xmlEscape(organizationIdentifier)}">
      <title>${xmlEscape(manifest.project.title)}</title>
      <item identifier="ITEM-1" identifierref="${xmlEscape(scoIdentifier)}" isvisible="true">
        <title>${xmlEscape(manifest.project.title)}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="${xmlEscape(scoIdentifier)}"
      type="webcontent"
      adlcp:scormtype="sco"
      href="${xmlEscape(launchFile)}">
      <file href="${xmlEscape(launchFile)}" />
      <file href="manifest.json" />
    </resource>
  </resources>
</manifest>`;
}
