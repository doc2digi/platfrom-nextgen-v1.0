import './publishing.css';
import { AssignLessonPanel } from '../../../../../../../packages/legacy-shared/src/components/AssignLessonPanel';
import { PublishedLessonShareActions } from '../../../../../../../packages/legacy-shared/src/components/PublishedLessonShareActions';
import { DeletePublishedLessonButton } from '../../../../../../../packages/legacy-shared/src/components/DeletePublishedLessonButton';
import { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowRight, Check, Copy, Download, ExternalLink, FileCode2, Link2, Loader2, Mail, Package, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import type { InteractiveVideoProject, ProjectPublishingConfig } from '../../../../../../../packages/domain/src/project/types';
import type { AuthorDeploymentSummary, PublicationDeliveryMode, LearnerLibraryVisibility, PublishedDeployment, PublishTargetPlatform } from '../../../../../../../packages/domain/src/deployment';
import { isRestrictedOrganizationDeliveryMode } from '../../../../../../../packages/domain/src/deployment';
import { toPublishedRuntimeProject } from '../../../../../../../packages/domain/src/deployment';
import { buildPublishedVideoManifest } from '../../../../../../../packages/domain/src/publishing';
import { getScormRuntimeUrl, archivePublishedDeployment, createPublishedDeployment, listProjectDeployments } from '../../../../../../../packages/infrastructure/src/client/deploymentService';
import { buildEmbedCode } from '../../../../../../../packages/runtimes/video/src/embed';
import { buildScorm12Package, downloadScorm12Package } from '../../../../../../../packages/infrastructure/src/scorm12';
import { useAuth } from '../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { type NavigableRoute, useRouter } from '../../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

interface PublishPanelProps {
  project: InteractiveVideoProject;
  onPublishingConfigChange?: (config: ProjectPublishingConfig) => void;
  onPublished?: (deployment: PublishedDeployment) => void;
  compact?: boolean;
}

interface PlatformPreset {
  id: PublishTargetPlatform;
  label: string;
  description: string;
  mode: PublicationDeliveryMode;
  brandMark: string;
  brandClass: string;
  status?: 'ready' | 'beta';
}

const PLATFORM_PRESETS: PlatformPreset[] = [
  {
    id: 'share-link',
    label: 'Share link',
    description: 'Hosted lesson URL',
    mode: 'share-link',
    brandMark: '↗',
    brandClass: 'bg-[#16766a] text-white',
    status: 'ready',
  },
  {
    id: 'moodle',
    label: 'Moodle',
    description: 'SCORM 1.2 package',
    mode: 'scorm12',
    brandMark: 'm',
    brandClass: 'bg-[#f98012] text-white',
    status: 'ready',
  },
  {
    id: 'docebo',
    label: 'Docebo',
    description: 'SCORM 1.2 package',
    mode: 'scorm12',
    brandMark: 'd',
    brandClass: 'bg-[#00a6a6] text-white',
    status: 'ready',
  },
  {
    id: 'talentlms',
    label: 'TalentLMS',
    description: 'SCORM 1.2 package',
    mode: 'scorm12',
    brandMark: 'T',
    brandClass: 'bg-[#6266d8] text-white',
    status: 'ready',
  },
  {
    id: 'absorb',
    label: 'Absorb LMS',
    description: 'SCORM 1.2 package',
    mode: 'scorm12',
    brandMark: 'A',
    brandClass: 'bg-[#1885c7] text-white',
    status: 'ready',
  },
  {
    id: 'cornerstone',
    label: 'Cornerstone',
    description: 'SCORM 1.2 package',
    mode: 'scorm12',
    brandMark: 'C',
    brandClass: 'bg-[#ec6a32] text-white',
    status: 'ready',
  },
  {
    id: 'lifterlms',
    label: 'LifterLMS',
    description: 'Hosted iframe embed',
    mode: 'embed',
    brandMark: 'L',
    brandClass: 'bg-[#2266b0] text-white',
    status: 'ready',
  },
  {
    id: 'canvas',
    label: 'Canvas LMS',
    brandMark: 'C',
    brandClass: 'bg-[#e13d36] text-white',
    description: 'Iframe embed · LTI 1.3 next',
    mode: 'embed',
    status: 'beta',
  },
  {
    id: 'google-classroom',
    label: 'Google Classroom',
    brandMark: 'G',
    brandClass: 'bg-[#4285f4] text-white',
    description: 'Published lesson link · Add-on next',
    mode: 'share-link',
    status: 'beta',
  },
  {
    id: 'web',
    label: 'Website / Custom LMS',
    description: 'Hosted iframe embed',
    mode: 'embed',
    brandMark: '</>',
    brandClass: 'bg-[#263a33] text-white',
    status: 'ready',
  },
];

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
}

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(timestamp));
}

export function PublishPanel({
  project,
  onPublishingConfigChange,
  onPublished,
  compact = false,
}: PublishPanelProps) {
  const { user, accountAccess } = useAuth();
  const { navigate } = useRouter();
  const [target, setTarget] = useState<PublishTargetPlatform>('share-link');
  const [learnerVisibility, setLearnerVisibility] = useState<LearnerLibraryVisibility>('invite_only');
  const [versionLabel, setVersionLabel] = useState(
    project.publishing?.versionLabel || '1.0',
  );
  const [requiredWatchPercent, setRequiredWatchPercent] = useState(
    project.publishing?.completion?.requiredWatchPercent ?? 90,
  );
  const [passingScorePercent, setPassingScorePercent] = useState(
    project.publishing?.completion?.passingScorePercent ?? 70,
  );
  const [requireInteractions, setRequireInteractions] = useState(
    project.publishing?.completion?.requireRequiredInteractions ?? true,
  );
  const [requirePassingScore, setRequirePassingScore] = useState(
    project.publishing?.completion?.requirePassingScore ?? true,
  );
  const gradedQuestionIds = useMemo(() => project.interactions
    .filter((item) => ['multiple-choice', 'true-false', 'fill-blank'].includes(item.type))
    .map((item) => item.id), [project.interactions]);
  const [certificationEnabled, setCertificationEnabled] = useState(project.publishing?.certification?.enabled ?? false);
  const [certificationQuestionIds, setCertificationQuestionIds] = useState<string[]>(project.publishing?.certification?.questionIds ?? []);
  const [assessmentMinutes, setAssessmentMinutes] = useState(project.publishing?.certification?.timeLimitMinutes ?? 15);
  const [assessmentPassScore, setAssessmentPassScore] = useState(project.publishing?.certification?.passingScorePercent ?? 70);
  const [assessmentAttempts, setAssessmentAttempts] = useState(project.publishing?.certification?.maxAttempts ?? 2);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deployment, setDeployment] = useState<PublishedDeployment | null>(null);
  const [history, setHistory] = useState<AuthorDeploymentSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [archiveCandidate, setArchiveCandidate] = useState<AuthorDeploymentSummary | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [inviteEmails, setInviteEmails] = useState('');
  const [inviteExpiryDays, setInviteExpiryDays] = useState(7);
  const [sendingInvites, setSendingInvites] = useState(false);
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const selectedPreset = useMemo(
    () => PLATFORM_PRESETS.find((preset) => preset.id === target)!,
    [target],
  );
  const restrictedDeliveryUnavailable = isRestrictedOrganizationDeliveryMode(selectedPreset.mode)
    && !['organization_creator', 'organization_admin'].includes(accountAccess.effectiveRole);

  const effectivePublishingConfig: ProjectPublishingConfig = useMemo(
    () => ({
      aiQA: project.publishing?.aiQA,
      versionLabel: versionLabel.trim() || '1.0',
      completion: {
        requiredWatchPercent: clampPercent(requiredWatchPercent),
        requireRequiredInteractions: requireInteractions,
        passingScorePercent: clampPercent(passingScorePercent),
        requirePassingScore,
      },
      certification: {
        enabled: certificationEnabled,
        questionIds: certificationQuestionIds.filter((id) => gradedQuestionIds.includes(id)),
        // Preserve the assessment bank generated/edited in the workspace when
        // the publish dialog reconstructs the publishing configuration.
        questions: project.publishing?.certification?.questions ?? [],
        passingScorePercent: clampPercent(assessmentPassScore),
        timeLimitMinutes: Math.max(1, assessmentMinutes),
        maxAttempts: Math.max(1, assessmentAttempts),
        cooldownMinutes: 0,
        randomizeQuestions: true,
        randomizeOptions: true,
      },
      learnerExperience: {
        showChapters: project.publishing?.learnerExperience?.showChapters ?? true,
        showCaptions: project.publishing?.learnerExperience?.showCaptions ?? true,
        showNotes: project.publishing?.learnerExperience?.showNotes ?? true,
        allowNotes: project.publishing?.learnerExperience?.allowNotes ?? true,
        showAskAI: project.publishing?.learnerExperience?.showAskAI ?? Boolean(project.aiTutorEnabled),
      },
    }),
    [
      passingScorePercent,
      requireInteractions,
      requirePassingScore,
      requiredWatchPercent,
      versionLabel,
      assessmentAttempts, assessmentMinutes, assessmentPassScore, certificationEnabled, certificationQuestionIds, gradedQuestionIds,
      project.publishing?.learnerExperience, project.publishing?.aiQA, project.aiTutorEnabled,
    ],
  );

  const refreshHistory = async () => {
    setHistoryLoading(true);
    try {
      setHistory(await listProjectDeployments(project.id));
    } catch {
      // History is helpful but must not block publishing if an older deployment
      // list cannot be loaded (for example, before an index is created).
    } finally {
      setHistoryLoading(false);
    }
  };

  const confirmArchive = async () => {
    if (!archiveCandidate || archiving) return;
    setArchiving(true);
    setArchiveError(null);
    try {
      await archivePublishedDeployment(archiveCandidate.id);
      setArchiveCandidate(null);
      await refreshHistory();
    } catch (reason) {
      setArchiveError(reason instanceof Error ? reason.message : 'Unable to archive this deployment.');
    } finally {
      setArchiving(false);
    }
  };

  useEffect(() => {
    void refreshHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const getEmbedUrl = (deploymentId: string) =>
    `${window.location.origin}/embed/${encodeURIComponent(deploymentId)}`;

  const copy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    window.setTimeout(() => setCopied(null), 1800);
  };

  const sendInvites = async () => {
    if (!deployment || !user) return;

    const recipients = inviteEmails
      .split(/[\n,;]/)
      .map((email) => email.trim())
      .filter(Boolean)
      .map((email) => ({ email }));

    if (recipients.length === 0) {
      setInviteError('Add at least one email address.');
      return;
    }

    setSendingInvites(true);
    setInviteError(null);
    setInviteMessage(null);

    try {
      const idToken = await user.getIdToken();
      const response = await fetch(`/api/deployments/${encodeURIComponent(deployment.id)}/invites`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          recipients,
          expiresAt: Date.now() + inviteExpiryDays * 24 * 60 * 60 * 1000,
        }),
      });
      const data = (await response.json()) as {
        results?: Array<{ status: 'sent' | 'failed'; email?: string; error?: string }>;
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Unable to send invitations.');
      }

      const sent = data.results?.filter((result) => result.status === 'sent').length ?? 0;
      const failed = (data.results?.length ?? 0) - sent;
      setInviteMessage(
        failed > 0
          ? `${sent} invitations sent. ${failed} could not be delivered.`
          : `${sent} invitation${sent === 1 ? '' : 's'} sent with individual secure links.`,
      );
      const firstFailure = data.results?.find((result) => result.status === 'failed');
      if (firstFailure?.error) {
        setInviteError(`Delivery failed for ${firstFailure.email || 'a recipient'}: ${firstFailure.error}`);
      }
      if (sent > 0) setInviteEmails('');
    } catch (reason) {
      setInviteError(
        reason instanceof Error ? reason.message : 'Unable to send invitations.',
      );
    } finally {
      setSendingInvites(false);
    }
  };

  const publish = async () => {
    setPublishing(true);
    setError(null);
    setDeployment(null);

    try {
      const projectForPublication: InteractiveVideoProject = {
        ...project,
        publishing: effectivePublishingConfig,
      };

      const manifest = buildPublishedVideoManifest(projectForPublication, {
        versionLabel: effectivePublishingConfig.versionLabel,
        completion: effectivePublishingConfig.completion,
      });

      const created = await createPublishedDeployment({
        targetPlatform: selectedPreset.id,
        deliveryMode: selectedPreset.mode,
        learnerVisibility,
        manifest,
        projectSnapshot: toPublishedRuntimeProject(projectForPublication),
      });

      onPublishingConfigChange?.(effectivePublishingConfig);
      onPublished?.(created);
      setDeployment(created);

      const embedUrl = selectedPreset.mode === 'scorm12' ? await getScormRuntimeUrl(created.id) : getEmbedUrl(created.id);

      if (selectedPreset.mode === 'scorm12') {
        const pkg = buildScorm12Package({
          manifest: created.manifest,
          embedUrl,
        });
        downloadScorm12Package(pkg);
      }

      await refreshHistory();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to publish this interactive video.',
      );
    } finally {
      setPublishing(false);
    }
  };

  const embedUrl = deployment ? getEmbedUrl(deployment.id) : '';
  const embedCode = deployment
    ? buildEmbedCode({
        embedUrl,
        title: deployment.manifest.project.title,
        aspectRatio: '16 / 9',
      })
    : '';
  const canShowShareUrl = deployment?.learnerVisibility === 'free_platform';

  const DeliveryIcon = selectedPreset.mode === 'scorm12'
    ? Package
    : selectedPreset.mode === 'embed'
      ? FileCode2
      : Link2;
  const publishReadiness = project.duration > 0 && Boolean(project.videoUrl.trim()) && Boolean(project.title.trim());
  const publishLimitReached = Boolean(error?.includes('published lesson limit'));
  const billingRoute = (accountAccess.scope === 'organization' && accountAccess.orgId
    ? `/app/org/admin/billing?orgId=${encodeURIComponent(accountAccess.orgId)}`
    : '/app/account/billing') as NavigableRoute;

  const renderPreset = (preset: PlatformPreset) => {
            const selected = preset.id === target;
            return (
              <button
                key={preset.id}
                aria-pressed={target === preset.id}
                type="button"
                disabled={isRestrictedOrganizationDeliveryMode(preset.mode) && !['organization_creator', 'organization_admin'].includes(accountAccess.effectiveRole)}
                onClick={() => {
                  setTarget(preset.id);
                  setDeployment(null);
                  setError(null);
                }}
                className={`group relative min-h-[90px] rounded-xl border p-2.5 text-left transition-all ${
                  selected
                    ? 'border-[#fc7303] bg-[#fff7f0] shadow-[0_5px_12px_rgba(252,115,3,0.10)] ring-1 ring-[#fc7303]/20'
                    : 'border-[#E9E6DF] bg-[#fffefd] hover:-translate-y-0.5 hover:border-[#f2b18b] hover:bg-[#fffaf6] hover:shadow-sm'
                } disabled:cursor-not-allowed disabled:opacity-45`}
              >
                <div className="flex items-center gap-2">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-black ${preset.brandMark === '</>' ? 'text-[9px]' : 'text-sm'} ${preset.brandClass}`}>
                    {preset.brandMark}
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-extrabold text-[#101010]">
                    {preset.label}
                  </span>
                  {preset.status === 'beta' && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="Beta" />}
                </div>
                <p className="mt-2 text-xs font-medium text-[#747980]">
                  {preset.description}
                </p>
              </button>
            );

  };

  return (
    <div className={`publish-panel ${compact ? 'publish-panel--compact' : ''}`}>
      <section className="publish-settings publish-destination overflow-hidden rounded-3xl border border-[#e6e3dc] bg-white shadow-[0_14px_40px_rgba(35,42,39,0.05)]">
        <div className="border-b border-[#eeeae2] bg-[linear-gradient(120deg,#fffaf5_0%,#f8fbf9_100%)] px-4 py-4 sm:px-5">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#fc7303] text-xs font-black text-white shadow-sm">1</span>
            <div>
              <h2 className="text-sm font-extrabold text-[#101010]">Where will learners open this lesson?</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#747980]">Choose a destination. We prepare the right delivery format for it.</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
          {PLATFORM_PRESETS.filter(preset => preset.mode === 'share-link').map(renderPreset)}
        </div>
        <details className="publish-destination__more" open={selectedPreset.mode !== 'share-link'}>
          <summary>LMS packages & website embeds</summary>
          <p>{['organization_creator', 'organization_admin'].includes(accountAccess.effectiveRole) ? 'Choose your LMS or website to export this lesson.' : 'These destinations are available in an organization workspace.'}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{PLATFORM_PRESETS.filter(preset => preset.mode !== 'share-link').map(renderPreset)}</div>
        </details>
      </section>

      <section className="publish-settings rounded-3xl border border-[#e6e3dc] bg-white p-4 shadow-[0_14px_40px_rgba(35,42,39,0.04)] sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#16766a] text-xs font-black text-white shadow-sm">2</span>
          <div>
            <h2 className="text-sm font-extrabold text-[#101010]">Who can find it in VLearn?</h2>
            <p className="mt-1 text-xs text-[#747980]">Choose the audience for this publication.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3">
          {([
            ['invite_only', 'Invite only', 'Assign existing learners or invite them by email.'],
            ['free_platform', 'Free platform lesson', 'Any signed-in individual learner can start it from the catalog or your shareable URL.'],
            ['organization', 'Organization library', 'Visible to learners in your organization.'],
          ] as Array<[LearnerLibraryVisibility, string, string]>).map(([value, label, description]) => {
            const unavailable = value === 'organization' && accountAccess.scope !== 'organization';
            return <button key={value} type="button" aria-pressed={learnerVisibility === value} disabled={unavailable} onClick={() => setLearnerVisibility(value)} className={`rounded-2xl border p-3 text-left transition ${learnerVisibility === value ? 'border-[#16766a] bg-[#f1faf7] ring-1 ring-[#16766a]/20' : 'border-[#e6e4de] bg-[#fffefd] hover:border-[#9acdc2]'} disabled:cursor-not-allowed disabled:opacity-45`}>
              <span className="block text-xs font-extrabold text-[#30343A]">{label}</span>
              <span className="mt-1 block text-[10px] leading-relaxed text-[#747980]">{unavailable ? 'Available when publishing from an organization workspace.' : description}</span>
            </button>;
          })}
        </div>
      </section>

      <section className="publish-settings rounded-3xl border border-[#e6e3dc] bg-[#fbfaf7] p-4 shadow-[0_14px_40px_rgba(35,42,39,0.04)] sm:p-5">
        <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#17231f] text-xs font-black text-white shadow-sm">3</span>
          <div>
            <h2 className="text-sm font-extrabold text-[#101010]">Set completion requirements</h2>
            <p className="mt-1 text-xs text-[#747980]">Choose when a learner has completed this lesson.</p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="space-y-1.5 text-xs font-bold text-[#50545A]">
            Version
            <input
              value={versionLabel}
              onChange={(event) => setVersionLabel(event.target.value)}
              className="w-full rounded-xl border border-[#dddcd7] bg-white px-3 py-2.5 text-sm font-semibold outline-none transition focus:border-[#fc7303] focus:ring-2 focus:ring-[#fc7303]/10"
              placeholder="1.0"
            />
          </label>

          <label className="space-y-1.5 text-xs font-bold text-[#50545A]">
            Required watch %
            <input
              type="number"
              min={0}
              max={100}
              value={requiredWatchPercent}
              onChange={(event) => setRequiredWatchPercent(Number(event.target.value))}
              className="w-full rounded-xl border border-[#dddcd7] bg-white px-3 py-2.5 text-sm font-semibold outline-none transition focus:border-[#fc7303] focus:ring-2 focus:ring-[#fc7303]/10"
            />
          </label>

          <label className="space-y-1.5 text-xs font-bold text-[#50545A]">
            Passing score %
            <input
              type="number"
              min={0}
              max={100}
              value={passingScorePercent}
              disabled={!requirePassingScore}
              onChange={(event) => setPassingScorePercent(Number(event.target.value))}
              className="w-full rounded-xl border border-[#dddcd7] bg-white px-3 py-2.5 text-sm font-semibold outline-none transition focus:border-[#fc7303] focus:ring-2 focus:ring-[#fc7303]/10 disabled:bg-[#F2F2EF] disabled:text-[#9A9DA2]"
            />
          </label>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border p-3.5 transition ${requireInteractions ? 'border-[#efba99] bg-[#fffaf5]' : 'border-[#e6e4de] bg-white'}`}>
            <input
              type="checkbox"
              checked={requireInteractions}
              onChange={(event) => setRequireInteractions(event.target.checked)}
              className="mt-0.5 accent-[#fc7303]"
            />
            <span>
              <span className="block text-xs font-extrabold text-[#30343A]">Require mandatory interactions</span>
              <span className="mt-0.5 block text-[10px] leading-relaxed text-[#80848A]">
                Learner must finish interactions marked as required.
              </span>
            </span>
          </label>

          <label className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border p-3.5 transition ${requirePassingScore ? 'border-[#b6d9d1] bg-[#f5fbf9]' : 'border-[#e6e4de] bg-white'}`}>
            <input
              type="checkbox"
              checked={requirePassingScore}
              onChange={(event) => setRequirePassingScore(event.target.checked)}
              className="mt-0.5 accent-[#fc7303]"
            />
            <span>
              <span className="block text-xs font-extrabold text-[#30343A]">Require passing score</span>
              <span className="mt-0.5 block text-[10px] leading-relaxed text-[#80848A]">
                SCORM reports Passed/Failed when scored interactions exist.
              </span>
            </span>
          </label>
        </div>
      </section>

      {!publishReadiness && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold leading-relaxed text-amber-800" role="status">
          Publishing is unavailable until the lesson has a title, video URL, and loaded video duration. Open the editor to finish setup.
        </div>
      )}
      {restrictedDeliveryUnavailable && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3 text-xs font-semibold leading-relaxed text-blue-800" role="status">
          SCORM packages and iframe embeds can be published only by an active organization creator or administrator. Choose a share link or switch to an authorized organization account.
        </div>
      )}

      <aside aria-label="Publication summary" className="publish-summary">
        <p className="publish-summary__eyebrow">REVIEW & PUBLISH</p>
        <h2 className="publish-summary__title">Your next release</h2>
        <dl className="publish-summary__facts">
          <div><dt>Audience</dt><dd>{learnerVisibility === 'invite_only' ? 'Invited learners' : learnerVisibility === 'organization' ? 'Your organization' : 'Individual learners'}</dd></div>
          <div><dt>Version</dt><dd>{versionLabel.trim() || '1.0'}</dd></div>
          <div><dt>Watch requirement</dt><dd>{clampPercent(requiredWatchPercent)}%</dd></div>
          <div><dt>Required activities</dt><dd>{requireInteractions ? 'Must be completed' : 'Optional'}</dd></div>
        </dl>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fc7303] text-white shadow-sm">
            <DeliveryIcon size={19} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#c95719]">{publishReadiness && !restrictedDeliveryUnavailable ? 'Ready to publish' : 'Setup needed'}</p>
            <p className="mt-0.5 text-sm font-extrabold text-[#20242A]">Publish to {selectedPreset.label}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#747980]">
              {selectedPreset.mode === 'scorm12'
                ? 'Publish this version and download a ZIP to upload to your LMS.'
                : selectedPreset.mode === 'embed'
                  ? 'Publish this version and get the code to embed your lesson.'
                  : learnerVisibility === 'invite_only' ? 'Publish this version, then assign or invite your learners.' : learnerVisibility === 'organization' ? 'Publish this version to your organization library.' : 'Publish this version and share the lesson link.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={publishing || !publishReadiness || restrictedDeliveryUnavailable}
          onClick={() => void publish()}
          className="publish-summary__button flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#fc7303] px-5 text-xs font-extrabold text-white shadow-md shadow-[#fc7303]/20 transition hover:bg-[#e36300] disabled:cursor-wait disabled:opacity-60"
        >
          {publishing ? (
            <Loader2 size={16} className="animate-spin" />
          ) : selectedPreset.mode === 'scorm12' ? (
            <Download size={16} />
          ) : (
            <Send size={16} />
          )}
          {publishing
            ? 'Publishing…'
            : selectedPreset.mode === 'scorm12'
              ? 'Publish & download SCORM'
              : 'Publish'}
        </button>
        <p className="publish-summary__note">You can edit the lesson later and publish a new version.</p>
      </aside>

      {error && (
        <div role="alert" className="publish-feedback flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold leading-relaxed text-red-700">
          <span>{error}</span>
          {publishLimitReached && accountAccess.permissions.canManageBilling && (
            <button
              type="button"
              onClick={() => navigate(billingRoute)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#fc7303] px-3 py-2 text-[11px] font-extrabold text-white transition hover:bg-[#e36300]"
            >
              Upgrade plan <ArrowRight size={13} />
            </button>
          )}
        </div>
      )}

      {deployment && (
        <section className="publish-result overflow-hidden rounded-3xl border border-emerald-200 bg-[#f5fbf8] shadow-[0_14px_40px_rgba(29,96,70,0.08)]">
          <div className="flex flex-col gap-3 border-b border-emerald-100 bg-[linear-gradient(120deg,#effaf4_0%,#fbfffc_100%)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                <Check size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.1em] text-emerald-700">Step 3 · Distribute</p>
                <p className="mt-0.5 text-sm font-extrabold text-emerald-950">Your lesson is live</p>
                <p className="mt-0.5 text-[11px] text-emerald-800/70">
                  {canShowShareUrl
                    ? 'Copy the lesson URL, paste an embed, or send individual learner invitations.'
                    : 'Send individual learner invitations to give access to this private lesson.'}
                </p>
              </div>
            </div>
            <span className="max-w-full truncate rounded-full border border-emerald-200 bg-white px-2.5 py-1 font-mono text-[9px] font-bold text-emerald-800/70">
              {deployment.id}
            </span>
          </div>

          <div className="grid gap-4 p-4 sm:p-5">
            <AssignLessonPanel deploymentId={deployment.id} />
            {deployment.deliveryMode === 'scorm12' && <button type="button" disabled={publishing} className="rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-bold text-emerald-800 disabled:opacity-50" onClick={async () => {
              setPublishing(true); setError(null);
              try { downloadScorm12Package(buildScorm12Package({ manifest: deployment.manifest, embedUrl: await getScormRuntimeUrl(deployment.id) })); }
              catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to download SCORM package.'); }
              finally { setPublishing(false); }
            }}>Download this SCORM package again</button>}
            {['organization_creator', 'organization_admin'].includes(accountAccess.effectiveRole) && <div className="rounded-2xl border border-emerald-100 bg-white p-3.5">
              <p className="text-xs font-extrabold text-[#252a30]">Canvas / Moodle LTI target link</p>
              <p className="mt-1 text-xs text-[#7b8186]">Use this exact lesson URL as the target link in your registered LTI 1.3 tool. Your organization administrator must configure the LMS connection first.</p>
              <input aria-label="LTI target link" readOnly value={embedUrl} onFocus={event => event.target.select()} className="mt-3 w-full rounded-xl border border-[#dce9e1] bg-[#fbfefc] px-3 py-2.5 text-xs text-[#40454B]" />
            </div>}
            {canShowShareUrl && <div className="space-y-4">
              {canShowShareUrl && <div className="rounded-2xl border border-emerald-100 bg-white p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-extrabold text-[#252a30]">Shareable lesson link</p>
                    <p className="mt-0.5 text-[10px] text-[#7b8186]">Learners verify their email before the lesson begins.</p>
                  </div>
                  <Link2 size={16} className="shrink-0 text-emerald-700" />
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    readOnly
                    value={embedUrl}
                    className="min-w-0 flex-1 rounded-xl border border-[#dce9e1] bg-[#fbfefc] px-3 py-2.5 text-xs text-[#40454B]"
                  />
                  <div className="grid grid-cols-2 gap-2 sm:flex">
                    <button
                      type="button"
                      onClick={() => void copy('url', embedUrl)}
                      className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-50"
                    >
                      {copied === 'url' ? <Check size={14} /> : <Copy size={14} />}
                      Copy
                    </button>
                    <a
                      href={embedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800"
                    >
                      <ExternalLink size={14} />
                      Preview
                    </a>
                  </div>
                </div>
              </div>}

              {canShowShareUrl && selectedPreset.mode === 'embed' && (
                <div className="rounded-2xl border border-emerald-100 bg-white p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-[#252a30]">Embed on a website</p>
                      <p className="mt-0.5 text-[10px] text-[#7b8186]">Paste this iframe wherever your site accepts HTML.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copy('embed', embedCode)}
                      className="flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-50"
                    >
                      {copied === 'embed' ? <Check size={14} /> : <Copy size={14} />}
                      Copy iframe
                    </button>
                  </div>
                  <pre className="mt-3 max-h-36 overflow-auto whitespace-pre-wrap rounded-xl border border-[#dce9e1] bg-[#10231d] p-3 font-mono text-[10px] leading-relaxed text-[#d5eee2]">
                    {embedCode}
                  </pre>
                </div>
              )}
            </div>}

            {!canShowShareUrl && <div className="space-y-3 rounded-2xl border border-emerald-100 bg-white p-3.5 shadow-sm">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#fff3e8] text-[#fc7303]">
                <Mail size={15} />
              </div>
              <div>
                <p className="text-xs font-extrabold text-[#30343A]">Invite learners by email</p>
                <p className="mt-1 text-[11px] text-[#69746e]">New learners verify their email to access an invited lesson. Existing learners can be assigned directly above.</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#70757C]">
                  Each learner gets a single-use sign-in link. Their learner account is created after they verify their email.
                </p>
              </div>
            </div>

            <textarea
              value={inviteEmails}
              onChange={(event) => setInviteEmails(event.target.value)}
              rows={4}
              placeholder="learner@example.com\nteam.member@example.com"
              className="w-full resize-y rounded-xl border border-[#DDDDD8] bg-[#FFFEFC] px-3 py-2.5 text-xs leading-relaxed text-[#30343A] outline-none placeholder:text-[#A0A4AA] focus:border-[#fc7303]"
            />

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex items-center gap-2 text-[11px] font-bold text-[#5C6168]">
                Link expires in
                <select
                  value={inviteExpiryDays}
                  onChange={(event) => setInviteExpiryDays(Number(event.target.value))}
                  className="rounded-lg border border-[#DDDCD7] bg-white px-2 py-1.5 text-xs font-semibold text-[#30343A] outline-none focus:border-[#fc7303]"
                >
                  <option value={1}>1 day</option>
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                </select>
              </label>
              <button
                type="button"
                disabled={sendingInvites || !inviteEmails.trim()}
                onClick={() => void sendInvites()}
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#fc7303] px-4 text-xs font-extrabold text-white transition hover:bg-[#e36300] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sendingInvites ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                {sendingInvites ? 'Sending...' : 'Send invitations'}
              </button>
            </div>

            <p className="text-[10px] leading-relaxed text-[#858A91]">
              Separate up to 500 email addresses with a new line, comma, or semicolon.
            </p>
            {inviteMessage && <p className="text-xs font-bold text-emerald-700">{inviteMessage}</p>}
            {inviteError && <p className="text-xs font-bold text-red-700">{inviteError}</p>}
            </div>}
          </div>
        </section>
      )}

      <section className="publish-history rounded-3xl border border-[#e6e3dc] bg-white p-4 shadow-[0_14px_40px_rgba(35,42,39,0.04)] sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#81857f]">Release archive</p>
            <h2 className="mt-1 text-sm font-extrabold text-[#101010]">Publication history</h2>
            <p className="mt-0.5 text-[11px] text-[#7A7F86]">
              Manage earlier versions and their learner access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshHistory()}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#6A6F75] hover:bg-[#F5F5F2]"
            aria-label="Refresh publication history"
          >
            <RefreshCw size={14} className={historyLoading ? 'animate-spin' : ''} />
          </button>
        </div>

        {history.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-[#DCDCD7] bg-[#FAFAF8] p-6 text-center text-xs text-[#858A91]">
            No published versions yet.
          </div>
        ) : (
          <div className="mt-3 divide-y divide-[#ECECE8] overflow-hidden rounded-2xl border border-[#E6E6E2] bg-[#fffefd]">
            {history.slice(0, 8).map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-[#30343A]">v{item.versionLabel}</span>
                    <span className="rounded-full bg-[#F3F3F0] px-2 py-0.5 text-[9px] font-black uppercase text-[#6F747A]">
                      {item.targetPlatform}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                      item.status === 'published'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-[#F0F0ED] text-[#888C91]'
                    }`}>
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-[#8A8E94]">{formatDate(item.createdAt)}</p>
                </div>

                {item.status === 'published' && <div className="flex flex-wrap gap-2"><PublishedLessonShareActions deploymentId={item.id} title={`${item.projectTitle} · v${item.versionLabel}`} visibility={item.learnerVisibility} onSharingChanged={visibility => { setHistory(current => current.map(entry => entry.id === item.id ? { ...entry, learnerVisibility: visibility as AuthorDeploymentSummary['learnerVisibility'] } : entry)); setDeployment(current => current?.id === item.id ? { ...current, learnerVisibility: visibility as AuthorDeploymentSummary['learnerVisibility'] } : current); }} /></div>}
                <DeletePublishedLessonButton deploymentId={item.id} title={`${item.projectTitle} · v${item.versionLabel}`} onDeleted={() => { setHistory(current => current.filter(entry => entry.id !== item.id)); setDeployment(current => current?.id === item.id ? null : current); }} />
                {item.status === 'published' && (
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveCandidate(item);
                      setArchiveError(null);
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#8B8F95] hover:bg-red-50 hover:text-red-600"
                    title="Archive deployment"
                    aria-label="Archive deployment"
                  >
                    <Archive size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex items-start gap-3 rounded-2xl border border-[#c9ded7] bg-[#f4faf7] p-3.5 text-[11px] leading-relaxed text-[#31564a]">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#dff1e9] text-[#22634e]">
          <ShieldCheck size={15} />
        </span>
        <p className="pt-0.5">
          Each published version keeps its own lesson content and completion rules. Your existing links and LMS packages continue using the version you published.
        </p>
      </div>

      {archiveCandidate && (
        <div className="fixed inset-0 z-[130] flex items-end bg-[#17231f]/55 p-3 backdrop-blur-sm sm:items-center sm:justify-center sm:p-5" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="archive-deployment-title"
            className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
              <Archive size={19} />
            </div>
            <h2 id="archive-deployment-title" className="mt-4 text-lg font-extrabold text-[#20242A]">
              Archive this published version?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#646970]">
              Version {archiveCandidate.versionLabel} will stop launching. Existing embeds and LMS packages linked to this deployment will no longer work.
            </p>
            {archiveError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">{archiveError}</p>}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={archiving}
                onClick={() => setArchiveCandidate(null)}
                className="min-h-10 rounded-xl border border-[#e2e0db] px-4 text-xs font-bold text-[#5e6662] transition hover:bg-[#f7f5f0] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archiving}
                onClick={() => void confirmArchive()}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white transition hover:bg-rose-700 disabled:opacity-60"
              >
                {archiving && <Loader2 size={14} className="animate-spin" />}
                {archiving ? 'Archiving…' : 'Archive version'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
