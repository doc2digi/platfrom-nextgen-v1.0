import { useEffect, useState } from 'react';
import { BadgeCheck, Check, Copy, Download, Loader2, ShieldCheck } from 'lucide-react';
import { downloadCertificatePdf, type CertificatePdfData } from '../../../../../packages/legacy-shared/src/utils/certificatePdf';

export interface PublicCertificate extends CertificatePdfData { valid: boolean; versionLabel: string; }

async function loadCertificate(certificateId: string): Promise<PublicCertificate> {
  const response = await fetch(`/api/certificates/${encodeURIComponent(certificateId)}`);
  const data = await response.json() as PublicCertificate & { error?: string };
  if (!response.ok || !data.valid) throw new Error(data.error || 'Certificate could not be verified.');
  return data;
}

function formattedDate(issuedAt: number) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(issuedAt));
}

export function CertificateCard({ certificate, showActions = true }: { certificate: PublicCertificate; showActions?: boolean }) {
  const [copied, setCopied] = useState(false);
  const verificationUrl = `${window.location.origin}/certificates/${certificate.certificateId}`;
  const copyLink = async () => { await navigator.clipboard.writeText(verificationUrl); setCopied(true); window.setTimeout(() => setCopied(false), 2_000); };
  return (
    <section className="overflow-hidden rounded-[1.75rem] border border-[#cab27e]/70 bg-[#f6f0e3] text-[#18352d] shadow-[0_28px_90px_rgba(4,22,17,0.28)]">
      <div data-certificate-artwork className="relative isolate overflow-hidden bg-[#fbf8f0] p-2 sm:p-4">
        <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full border-[42px] border-[#173b31]/[0.035]" />
        <div className="pointer-events-none absolute -bottom-28 -right-20 h-72 w-72 rounded-full border-[48px] border-[#c08a36]/[0.055]" />
        <div className="relative border-[3px] border-[#173b31] p-1.5 sm:p-2">
          <div className="relative border border-[#c79a4c] px-5 py-8 text-center sm:px-12 sm:py-12 lg:px-16">
            <span className="absolute left-2 top-2 h-8 w-8 border-l-2 border-t-2 border-[#c79a4c] sm:h-12 sm:w-12" />
            <span className="absolute right-2 top-2 h-8 w-8 border-r-2 border-t-2 border-[#c79a4c] sm:h-12 sm:w-12" />
            <span className="absolute bottom-2 left-2 h-8 w-8 border-b-2 border-l-2 border-[#c79a4c] sm:h-12 sm:w-12" />
            <span className="absolute bottom-2 right-2 h-8 w-8 border-b-2 border-r-2 border-[#c79a4c] sm:h-12 sm:w-12" />

            <div className="mx-auto flex items-center justify-center gap-3">
              <span className="h-px w-8 bg-[#c79a4c] sm:w-16" />
              <img src="/vlearn-logo-badge.svg" alt="VLearn Studio" className="h-12 w-12 rounded-[0.9rem] shadow-[0_5px_18px_rgba(23,59,49,0.22)]" />
              <span className="h-px w-8 bg-[#c79a4c] sm:w-16" />
            </div>
            <p className="mt-4 text-[9px] font-black uppercase tracking-[0.32em] text-[#42665c] sm:text-[10px]">{certificate.issuerName}</p>
            <p className="mt-4 font-serif text-[11px] uppercase tracking-[0.38em] text-[#ae7b2d] sm:text-xs">Certificate of</p>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-[-0.03em] text-[#15382f] sm:text-5xl lg:text-6xl">Achievement</h1>

            <p className="mt-7 text-[11px] font-medium uppercase tracking-[0.14em] text-[#6d776f] sm:mt-9">Proudly presented to</p>
            <p className="mx-auto mt-2 max-w-2xl font-serif text-2xl font-semibold italic leading-tight text-[#173b31] sm:text-4xl lg:text-[2.85rem]">{certificate.learnerName}</p>
            <div className="mx-auto mt-3 flex max-w-xl items-center gap-2"><span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#c79a4c]" /><span className="h-1.5 w-1.5 rotate-45 bg-[#c79a4c]" /><span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#c79a4c]" /></div>

            <p className="mt-6 text-xs leading-relaxed text-[#68756f] sm:text-sm">for successfully completing the certification assessment for</p>
            <p className="mx-auto mt-2 max-w-2xl text-lg font-extrabold leading-snug text-[#18352d] sm:text-2xl">{certificate.lessonTitle}</p>
            {certificate.versionLabel && <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#809087]">Course version {certificate.versionLabel}</p>}

            <div className="mx-auto mt-6 inline-flex items-center gap-2 rounded-full border border-[#c9ad70]/60 bg-[#f2ead8] px-4 py-2 text-xs font-extrabold text-[#624a20] sm:mt-7">
              <Check size={14} strokeWidth={3} /> Assessment passed · Score {certificate.score}%
            </div>

            <div className="mx-auto mt-8 grid max-w-3xl gap-6 border-t border-[#d8ccb5] pt-5 text-left sm:grid-cols-[1fr_auto_1fr] sm:items-end sm:gap-8">
              <div>
                <p className="font-serif text-base font-semibold text-[#18352d]">{formattedDate(certificate.issuedAt)}</p>
                <p className="mt-1 text-[9px] font-black uppercase tracking-[0.18em] text-[#7b857f]">Date issued</p>
              </div>
              <div className="mx-auto flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-[#bd8b39] bg-[#173b31] text-[#f1d497] shadow-[0_5px_16px_rgba(23,59,49,0.2)]">
                <ShieldCheck size={22} />
                <span className="mt-0.5 text-[7px] font-black uppercase tracking-[0.12em]">Verified</span>
              </div>
              <div className="sm:text-right">
                <div className="ml-auto w-32 border-t border-[#8f9d94] pt-1.5 sm:w-36">
                  <p className="font-[cursive] text-2xl font-semibold italic leading-none text-[#18352d]">Sutapa Jana</p>
                  <p className="mt-1 text-[9px] font-black uppercase tracking-[0.18em] text-[#7b857f]">Director</p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col justify-between gap-1 border-t border-[#e7dfd0] pt-3 text-[9px] text-[#7c847f] sm:flex-row sm:text-left">
              <span>Certificate ID: <span className="font-mono text-[#475b54]">{certificate.certificateId}</span></span>
              <span>Verification code: <span className="font-mono font-bold text-[#475b54]">{certificate.verificationCode}</span></span>
            </div>
          </div>
        </div>
      </div>
      {showActions && <div className="flex flex-col gap-2 border-t border-[#d9cfbc] bg-[#eee7d9] p-3 sm:flex-row sm:justify-center"><button type="button" onClick={() => void downloadCertificatePdf(certificate)} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#173b31] px-5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#214d41]"><Download size={15} /> Download certificate PDF</button><button type="button" onClick={() => void copyLink()} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#cec2ab] bg-[#fffdf8] px-5 text-xs font-extrabold text-[#344b43] transition hover:bg-white"><Copy size={15} /> {copied ? 'Verification link copied' : 'Copy verification link'}</button></div>}
    </section>
  );
}

export function CertificateDocumentScreen({ certificateId }: { certificateId: string }) {
  const [certificate, setCertificate] = useState<PublicCertificate | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void loadCertificate(certificateId).then(setCertificate).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Certificate could not be verified.')); }, [certificateId]);
  return <main className="min-h-screen bg-[#10231d] px-4 py-8 text-white sm:px-6 sm:py-12"><div className="mx-auto max-w-4xl"><div className="mb-5 flex items-center justify-center gap-2 text-xs font-bold text-emerald-200"><ShieldCheck size={15} /> Public certificate verification</div>{!certificate && !error && <div className="flex justify-center py-24"><Loader2 className="animate-spin" /></div>}{error && <div className="rounded-3xl bg-white p-8 text-center text-[#17231f]"><BadgeCheck className="mx-auto text-rose-600" /><h1 className="mt-3 text-xl font-black">Certificate not verified</h1><p className="mt-2 text-sm text-[#66716b]">{error}</p></div>}{certificate && <><CertificateCard certificate={certificate} /><p className="mt-4 text-center text-xs text-white/60">This certificate is publicly verifiable. Certificate ID: {certificate.certificateId}</p></>}</div></main>;
}

export function EarnedCertificate({ certificateId }: { certificateId: string }) {
  const [certificate, setCertificate] = useState<PublicCertificate | null>(null);
  useEffect(() => { void loadCertificate(certificateId).then(setCertificate).catch(() => undefined); }, [certificateId]);
  if (!certificate) return <div className="mt-4 flex items-center gap-2 text-xs text-white/70"><Loader2 size={14} className="animate-spin" /> Preparing your certificate…</div>;
  return <div className="mt-5"><CertificateCard certificate={certificate} /></div>;
}
