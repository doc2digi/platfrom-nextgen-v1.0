import { ArrowLeft, LockKeyhole, Scale, ShieldCheck } from 'lucide-react';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

type LegalDocument = 'privacy' | 'terms' | 'security';

type DocumentContent = {
  eyebrow: string;
  title: string;
  summary: string;
  effectiveDate: string;
  icon: typeof ShieldCheck;
  sections: Array<{ heading: string; paragraphs: string[]; items?: string[] }>;
};

const documents: Record<LegalDocument, DocumentContent> = {
  privacy: {
    eyebrow: 'Privacy & Data Protection',
    title: 'Privacy Policy',
    summary: 'How VLearn Studio collects, uses, retains, and protects personal information when you use our services.',
    effectiveDate: 'Effective August 26, 2026',
    icon: LockKeyhole,
    sections: [
      { heading: '1. Scope', paragraphs: ['This Privacy Policy applies to VLearn Studio websites, applications, interactive learning experiences, and related services (collectively, the "Services"). It explains how we process information when you visit the Services, create an account, publish a learning experience, or participate as a learner.'] },
      { heading: '2. Information We Collect', paragraphs: ['We collect information you provide directly, such as your name, email address, account role, organization details, support requests, and content you submit to the Services. Depending on how you use VLearn Studio, submitted content may include video links, transcripts, learner responses, assessment results, and project settings.', 'We also collect limited technical information needed to operate and secure the Services, such as device and browser information, IP address, authentication events, and service logs.'] },
      { heading: '3. How We Use Information', paragraphs: ['We use information to provide and improve the Services, authenticate users, create and deliver interactive learning experiences, provide support, protect against misuse, and meet legal obligations. We do not sell personal information or use learner data for third-party advertising.'] },
      { heading: '4. Sharing and Service Providers', paragraphs: ['We share information only as necessary to operate the Services, comply with law, protect rights and safety, or support a business transfer. Service providers may process information on our behalf under contractual obligations to protect it and use it only for authorized purposes.'] },
      { heading: '5. Retention and Deletion', paragraphs: ['We retain information for as long as needed to provide the Services, satisfy contractual or legal requirements, resolve disputes, and enforce agreements. Account owners may request deletion of their account or organization data through the contact channel below, subject to applicable retention obligations.'] },
      { heading: '6. Your Choices', paragraphs: ['You may update certain account information in the Services and may contact us to request access, correction, deletion, or export of personal information, where applicable. Organization customers are responsible for responding to learner requests regarding information they control.'] },
      { heading: '7. Contact', paragraphs: ['For privacy questions or requests, contact us at privacy@vlearn.cogverseai.com. If you use VLearn Studio through an organization, you may also contact that organization’s administrator.'] },
    ],
  },
  terms: {
    eyebrow: 'Service Agreement',
    title: 'Terms of Service',
    summary: 'The conditions that govern access to and use of VLearn Studio during the beta program and beyond.',
    effectiveDate: 'Effective August 26, 2026',
    icon: Scale,
    sections: [
      { heading: '1. Agreement to These Terms', paragraphs: ['By accessing or using VLearn Studio, you agree to these Terms of Service. If you use the Services on behalf of an organization, you represent that you have authority to bind that organization to these Terms.'] },
      { heading: '2. Beta Service', paragraphs: ['VLearn Studio is being made available as a beta service. Features may change, be unavailable, or be removed as we improve the product. We welcome feedback, but you should not rely on beta features for safety-critical, legal, regulatory, or high-stakes decisions without independent review.'] },
      { heading: '3. Accounts and Access', paragraphs: ['You are responsible for safeguarding your account credentials and for activity under your account. You must provide accurate information, notify us promptly of suspected unauthorized access, and ensure that users you invite comply with these Terms.'] },
      { heading: '4. Your Content', paragraphs: ['You retain ownership of content you submit to the Services. You grant us a limited, non-exclusive right to host, process, reproduce, and display that content solely to provide, maintain, and improve the Services for you and your authorized users.', 'You are responsible for obtaining all rights, permissions, and lawful bases needed to submit content, including video, transcripts, learner information, and third-party materials.'] },
      { heading: '5. Acceptable Use', paragraphs: ['You may not use the Services to violate law, infringe intellectual-property or privacy rights, distribute malware, interfere with the Services, bypass security controls, or create content that is unlawful, harmful, deceptive, or discriminatory. You may not use automated means to access the Services except through documented and authorized interfaces.'] },
      { heading: '6. AI-Assisted Features', paragraphs: ['AI-generated outputs may be inaccurate, incomplete, or unsuitable for a particular audience. You are responsible for reviewing and approving generated questions, transcripts, summaries, and other learner-facing material before publishing.'] },
      { heading: '7. Suspension and Termination', paragraphs: ['We may suspend or terminate access where reasonably necessary to protect the Services, users, or third parties; address a breach of these Terms; or comply with law. You may stop using the Services at any time.'] },
      { heading: '8. Disclaimers and Liability', paragraphs: ['To the maximum extent permitted by law, the beta Services are provided "as is" and "as available" without warranties of any kind. We do not guarantee uninterrupted availability, error-free operation, or that AI-generated output will meet your needs.'] },
      { heading: '9. Contact', paragraphs: ['Questions about these Terms can be sent to legal@vlearn.cogverseai.com.'] },
    ],
  },
  security: {
    eyebrow: 'Security Overview',
    title: 'Security at VLearn Studio',
    summary: 'Our current approach to protecting customer data and operating a secure beta service.',
    effectiveDate: 'Last updated August 26, 2026',
    icon: ShieldCheck,
    sections: [
      { heading: '1. Our Security Approach', paragraphs: ['VLearn Studio is designed with least-privilege access, authenticated service requests, and separation between public application code and server-side credentials. We continuously review the product as the beta evolves and prioritize fixes based on risk and impact.'] },
      { heading: '2. Identity and Access', paragraphs: ['User authentication is handled through Firebase Authentication. Access to application data is scoped to authenticated users and governed by server-side authorization checks and database security rules. Administrative access should be limited to authorized personnel and reviewed regularly.'] },
      { heading: '3. Data Protection', paragraphs: ['Data is transmitted using HTTPS. We use managed cloud infrastructure for application data and authentication. Sensitive operational credentials are intended to remain server-side and must not be embedded in browser-delivered code.'] },
      { heading: '4. Application Security', paragraphs: ['We use dependency updates, code review, access controls, and environment-specific configuration as part of our development process. We log and investigate material application errors and security-relevant events where practical for the beta environment.'] },
      { heading: '5. Incident Response', paragraphs: ['If we identify a security incident that materially affects customer data, we will investigate, contain the issue, and notify affected customers as required by applicable law and our contractual commitments.'] },
      { heading: '6. Responsible Disclosure', paragraphs: ['If you believe you have found a vulnerability, please report it responsibly to security@vlearn.cogverseai.com with enough detail for us to reproduce the issue. Do not access, modify, or delete data that does not belong to you, and do not disrupt the Services.'] },
      { heading: '7. Beta Status', paragraphs: ['This page describes current practices and is not a certification, audit report, or contractual security commitment. We do not claim SOC 2, ISO 27001, HIPAA, FERPA, or other compliance certifications unless confirmed in a separately executed agreement.'] },
    ],
  },
};

export function LegalDocumentScreen({ document }: { document: LegalDocument }) {
  const { navigate } = useRouter();
  const content = documents[document];
  const Icon = content.icon;

  return (
    <main className="min-h-screen bg-[#f4f1ea] px-4 py-6 text-[#1b2925] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="flex items-center justify-between">
          <button type="button" onClick={() => navigate('/')} className="flex items-center gap-2 text-sm font-extrabold text-[#33453e] transition hover:text-[#e85f22]">
            <VLearnLogo size={30} />  VLearn Studio
          </button>
          <button type="button" onClick={() => navigate('/')} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52615b] transition hover:text-[#e85f22]">
            <ArrowLeft size={14} /> Back to home
          </button>
        </header>

        <section className="mt-10 overflow-hidden rounded-[1.75rem] border border-[#d8d4ca] bg-[#fffdfa] shadow-[0_22px_65px_rgba(40,53,45,0.09)]">
          <div className="bg-[#18302a] px-6 py-10 text-white sm:px-10 sm:py-14">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.14em] text-[#bde4da]"><Icon size={14} /> {content.eyebrow}</span>
            <h1 className="mt-5 text-4xl font-black tracking-[-0.045em] sm:text-5xl">{content.title}</h1>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/75 sm:text-base">{content.summary}</p>
            <p className="mt-6 text-xs font-bold text-[#bde4da]">{content.effectiveDate}</p>
          </div>
          <article className="space-y-8 px-6 py-8 sm:px-10 sm:py-11">
            <p className="border-l-4 border-[#e85f22] pl-4 text-sm leading-relaxed text-[#52615b]">This document is provided for transparency during the VLearn Studio beta. Please have qualified legal or security counsel review it before relying on it as a final production policy.</p>
            {content.sections.map((section) => (
              <section key={section.heading}>
                <h2 className="text-lg font-black tracking-[-0.02em] text-[#1b2925]">{section.heading}</h2>
                <div className="mt-3 space-y-3 text-sm leading-7 text-[#53625c]">
                  {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.items && <ul className="list-disc space-y-1 pl-5">{section.items.map((item) => <li key={item}>{item}</li>)}</ul>}
                </div>
              </section>
            ))}
          </article>
          <footer className="flex flex-col gap-3 border-t border-[#e7e2d8] bg-[#faf8f3] px-6 py-5 text-xs text-[#697670] sm:flex-row sm:items-center sm:justify-between sm:px-10">
            <span>Copyright {new Date().getFullYear()} VLearn Studio. All rights reserved.</span>
            <a href="mailto:legal@vlearn.cogverseai.com" className="font-bold text-[#197d70] hover:text-[#e85f22]">Contact VLearn Studio</a>
          </footer>
        </section>
      </div>
    </main>
  );
}
