export interface CertificatePdfData {
  certificateId: string;
  verificationCode: string;
  learnerName: string;
  lessonTitle: string;
  issuerName: string;
  issuedAt: number;
  score: number;
  versionLabel?: string;
}

async function waitForCertificateFrame(frame: HTMLIFrameElement): Promise<HTMLElement> {
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('Certificate preview timed out.')), 15_000);
    frame.addEventListener('load', () => { window.clearTimeout(timeout); resolve(); }, { once: true });
    frame.addEventListener('error', () => { window.clearTimeout(timeout); reject(new Error('Certificate preview could not be loaded.')); }, { once: true });
  });
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const artwork = frame.contentDocument?.querySelector<HTMLElement>('[data-certificate-artwork]');
    if (artwork) {
      await frame.contentDocument?.fonts?.ready;
      await Promise.all(
        Array.from(artwork.querySelectorAll('img')).map(async (image) => {
          if (!image.complete) {
            await new Promise<void>((resolve) => {
              image.addEventListener('load', () => resolve(), { once: true });
              image.addEventListener('error', () => resolve(), { once: true });
            });
          }

          try {
            await image.decode?.();
          } catch {
            // html2canvas will use the browser's loaded image fallback.
          }
        }),
      );
      return artwork;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  throw new Error('Certificate artwork was not ready in time.');
}

/**
 * Captures the canonical desktop artwork so a PDF downloaded from an embedded
 * learner result or a narrow phone has the same layout as the full certificate
 * page used by platform administrators.
 */
export async function downloadCertificatePdf(data: CertificatePdfData) {
  let frame: HTMLIFrameElement | null = null;
  try {
    frame = document.createElement('iframe');
    frame.title = 'Certificate PDF renderer';
    frame.style.cssText = 'position:fixed;left:-12000px;top:0;width:1120px;height:1100px;border:0;pointer-events:none';
    frame.src = `/certificates/${encodeURIComponent(data.certificateId)}`;
    document.body.appendChild(frame);
    const artwork = await waitForCertificateFrame(frame);
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);
    const canvas = await html2canvas(artwork, {
      backgroundColor: '#fbf8f0',
      scale: Math.max(2, Math.min(3, window.devicePixelRatio || 2)),
      useCORS: true,
      logging: false,
      imageTimeout: 15_000,
    });
    const pdf = new jsPDF({ orientation: canvas.width >= canvas.height ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 5;
    const scale = Math.min((pageWidth - margin * 2) / canvas.width, (pageHeight - margin * 2) / canvas.height);
    const width = canvas.width * scale;
    const height = canvas.height * scale;
    pdf.addImage(canvas.toDataURL('image/png', 1), 'PNG', (pageWidth - width) / 2, (pageHeight - height) / 2, width, height, undefined, 'FAST');
    pdf.save(`vlearn-certificate-${data.certificateId}.pdf`);
  } finally {
    frame?.remove();
  }
}
