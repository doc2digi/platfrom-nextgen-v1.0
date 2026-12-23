import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, GraduationCap, Loader2, Plus, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "../../../../../packages/legacy-shared/src/app/providers/RouterProvider";
import { useAuth } from "../../../../../packages/legacy-shared/src/app/providers/AuthProvider";
import { inviteWorkspaceTeammates } from "../../../../../packages/infrastructure/src/client/workspaceInvitationRecovery";
import { OrganizationService } from "../../../../../packages/infrastructure/src/client/organizationService";
import { type OrganizationProfile, type OrganizationType, ORGANIZATION_PRESETS } from "../../../../../packages/domain/src/organization/types";

import { TeamColorPicker } from "./components/TeamColorPicker";
import "./team-onboarding.css";

type Invite = { email: string; name: string; department: string };

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 50);
}

export function OrgOnboardingWizardScreen() {
  const { navigate } = useRouter();
  const { email, displayName, isSuperAdmin, refreshAccountProfile } = useAuth();
  const [step, setStep] = useState(1);
  const [orgType, setOrgType] = useState<OrganizationType>("higher_ed");
  const [orgName, setOrgName] = useState("");
  const [orgSlug, setOrgSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [adminEmail, setAdminEmail] = useState(email || "");
  const [adminName, setAdminName] = useState(displayName || "");
  const [domains, setDomains] = useState(
    email.includes("@") ? email.split("@")[1] : "",
  );
  const [domainsEdited, setDomainsEdited] = useState(false);
  const [creatorTitle, setCreatorTitle] = useState("Professor / Faculty");
  const [learnerTitle, setLearnerTitle] = useState("Student");
  const [primaryColor, setPrimaryColor] = useState("#fc7303");
  const [enableLti, setEnableLti] = useState(false);
  const [issuerUrl, setIssuerUrl] = useState("");
  const [keysetUrl, setKeysetUrl] = useState("");
  const [enableWebhook, setEnableWebhook] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [invites, setInvites] = useState<Invite[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteDepartment, setInviteDepartment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const integrationsRef = useRef<HTMLDetailsElement>(null);
  const identifierRef = useRef<HTMLDetailsElement>(null);
  const contentRef = useRef<HTMLFieldSetElement>(null);
  const previousStepRef = useRef(step);
  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    const heading = contentRef.current?.querySelector<HTMLElement>('.team-setup-heading');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [step]);

  useEffect(() => {
    if (isSuperAdmin) {
      setAdminEmail("");
      setAdminName("");
      setDomains("");
    }
  }, [isSuperAdmin]);

  const steps = useMemo(
    () => ["Team", "Settings", "Review"],
    [],
  );
  const allowedDomains = domains
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const cancelRoute = isSuperAdmin
    ? "/admin/platform/organizations"
    : "/app/org/admin";
  const validAdminEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim());

  const selectType = (type: OrganizationType) => {
    const preset = ORGANIZATION_PRESETS[type];
    setOrgType(type);
    setCreatorTitle(preset.creatorTitle || "Creator");
    setLearnerTitle(preset.learnerTitle || "Learner");
    setPrimaryColor(preset.branding?.primaryColor || "#fc7303");
    setEnableLti(false);
    setEnableWebhook(false);
    setIssuerUrl("");
    setKeysetUrl("");
    setWebhookUrl("");
  };

  const next = () => {
    setError(null);
    if (
      step === 1 &&
      (!orgName.trim() ||
        !orgSlug.trim() ||
        !adminName.trim() ||
        !validAdminEmail)
    ) {
      if (!orgSlug && identifierRef.current) identifierRef.current.open = true;
      return setError(
        isSuperAdmin
          ? "Add the organization administrator's name and separate email. Your platform-admin account must remain platform-scoped."
          : "Add a team name, team identifier, administrator name, and valid email.",
      );
    }
    if (step === 2 && !allowedDomains.length)
      return setError("Add at least one approved email domain.");
    if (
      step === 2 &&
      enableLti &&
      (!issuerUrl.startsWith("https://") || !keysetUrl.startsWith("https://"))
    ) {
      if (integrationsRef.current) integrationsRef.current.open = true;
      return setError("LTI issuer and JWKS URLs must use HTTPS.");
    }
    if (step === 2 && enableWebhook && !webhookUrl.startsWith("https://")) {
      if (integrationsRef.current) integrationsRef.current.open = true;
      return setError("Webhook endpoint must use HTTPS.");
    }
    setStep((current) => Math.min(3, current + 1));
  };

  const addInvite = () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim()))
      return setError("Enter a valid team member email.");
    if (
      invites.some(
        (invite) =>
          invite.email.toLowerCase() === inviteEmail.trim().toLowerCase(),
      )
    )
      return setError("That team member is already listed.");
    setInvites((current) => [
      ...current,
      {
        email: inviteEmail.trim().toLowerCase(),
        name: inviteName.trim() || inviteEmail.split("@")[0],
        department: inviteDepartment.trim() || "General",
      },
    ]);
    setInviteEmail("");
    setInviteName("");
    setInviteDepartment("");
    setError(null);
  };

  const finish = async () => {
    if (isSubmitting) return;
    if (inviteEmail.trim()) { setError('Add the teammate to the invitation list, or clear their email before creating your team.'); return; }
    setError(null);
    setIsSubmitting(true);
    try {
      const payload: Partial<OrganizationProfile> = {
        name: orgName.trim(),
        slug: orgSlug,
        type: orgType,
        allowedDomains,
        creatorTitle,
        learnerTitle,
        adminName: adminName.trim(),
        adminEmail: adminEmail.trim().toLowerCase(),
        branding: {
          orgName: orgName.trim(),
          primaryColor,
          supportEmail: adminEmail.trim().toLowerCase(),
        },
        ltiConfig: {
          enabled: enableLti,
          clientId: "",
          deploymentId: "",
          issuerUrl,
          keysetUrl,
          gradeSyncEnabled: false,
        },
        webhookConfig: {
          enabled: enableWebhook,
          webhookUrl,
          secretKey: "",
          events: ["session.completed", "grade.updated"],
        },
      };
      const result = await OrganizationService.onboardOrganization(payload);
      if (!result.organization)
        throw new Error(result.error || "Unable to create organization.");
      await inviteWorkspaceTeammates(result.organization.id, result.organization.name, invites);
      if (!isSuperAdmin) await refreshAccountProfile();
      OrganizationService.finishOnboardingAttempt();
      if (isSuperAdmin) {
        setIsComplete(true);
        window.setTimeout(
          () => navigate("/admin/platform/organizations"),
          1800,
        );
      } else {
        navigate("/app/org/admin");
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to finish setting up this team.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isComplete)
    return (
      <main
        className="flex min-h-screen items-center justify-center overflow-hidden bg-[#f6f3ee] p-5"
        data-testid="organization-created-success"
      >
        <div className="relative w-full max-w-lg overflow-hidden rounded-[2rem] border border-[#eadfd3] bg-white p-8 text-center shadow-[0_20px_60px_rgba(35,42,39,0.14)]">
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
          >
            {Array.from({ length: 18 }, (_, index) => (
              <span
                key={index}
                className="absolute animate-bounce text-xl"
                style={{
                  left: `${8 + ((index * 47) % 84)}%`,
                  top: `${8 + ((index * 31) % 76)}%`,
                  animationDelay: `${index * 45}ms`,
                }}
              >
                {["✦", "✿", "✧", "•"][index % 4]}
              </span>
            ))}
          </div>
          <div className="relative">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-[#e8f5ef] text-3xl">
              🎉
            </div>
            <p className="mt-5 text-[10px] font-black uppercase tracking-[0.14em] text-[#c35a23]">
              Team created
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-[#17231f]">
              Your team is ready
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#69746e]">
              The nominated administrator will receive an invitation. Returning
              you to the platform dashboard…
            </p>
            <div className="mx-auto mt-6 h-1.5 w-32 overflow-hidden rounded-full bg-[#f0ece5]">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-[#fc7303]" />
            </div>
          </div>
        </div>
      </main>
    );
  return (
    <main
      className="team-onboarding min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8"
      data-testid="org-onboarding-wizard"
    >
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="rounded-2xl bg-[#eaf2ec] p-5 text-[#17231f] sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#cbded1] bg-white/60 px-3 py-1 text-[10px] font-black uppercase tracking-[0.13em] text-[#28634c]">
                <Building2 size={13} /> Team setup
              </span>
              <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-4xl">
                Set up a team
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#52685b]">
                Give your team a name, check its settings, and invite people when you are ready.
              </p>
            </div>
            <div className="text-xs text-[#52685b]">
              <strong className="block text-sm text-[#243c2e]">
                One team, many lessons
              </strong>
              You can change most settings later.
            </div>
          </div>
          <nav
            aria-label="Team setup progress"
            className="mt-5 grid grid-cols-3 gap-1.5 sm:gap-2"
          >
            {steps.map((label, index) => {
              const number = index + 1;
              const reachable = number <= step;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={!reachable || isSubmitting}
                  onClick={() => reachable && setStep(number)}
                  aria-current={step === number ? "step" : undefined}
                  className={`rounded-xl border p-2 text-left sm:p-3 ${step === number ? "border-[#fc7303] bg-[#fc7303]/15" : step > number ? "border-emerald-300/30 bg-emerald-300/10" : "cursor-default border-[#d7e2d9] bg-white/40"}`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-lg text-[10px] font-black ${step > number ? "bg-emerald-400 text-[#17231f]" : step === number ? "bg-[#fc7303] text-white" : "bg-[#dce7df] text-[#5f7466]"}`}
                  >
                    {step > number ? <Check size={13} /> : number}
                  </span>
                  <span className="mt-2 block truncate text-[9px] font-black uppercase tracking-wide text-[#52685b] sm:text-[10px]">
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        </header>

        <fieldset ref={contentRef} disabled={isSubmitting} className="min-w-0 rounded-2xl border border-[#e5e1d9] bg-white p-5 sm:p-6">
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#c35a23]">
                  Step 1 of 3
                </p>
                <h2 tabIndex={-1} className="team-setup-heading mt-1 text-xl font-extrabold">
                  Team details
                </h2>
                <p className="mt-1 text-sm text-[#747d78]">
                  Choose a team type and the name your learners will see.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {(
                  [
                    {
                      id: "higher_ed",
                      label: "School or university",
                      note: "Teachers and students",
                      icon: GraduationCap,
                    },
                    {
                      id: "tutoring_agency",
                      label: "Tutoring team",
                      note: "Tutors, cohorts, and client learners",
                      icon: Sparkles,
                    },
                    {
                      id: "corporate",
                      label: "Workplace training",
                      note: "Trainers and employees",
                      icon: Building2,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectType(item.id)}
                      aria-pressed={orgType === item.id}
                      className={`rounded-2xl border p-4 text-left transition ${orgType === item.id ? "border-[#fc7303] bg-[#fff8f2] ring-1 ring-[#fc7303]/20" : "border-[#e6e2db] hover:border-[#e4b391] hover:bg-[#fdfbf8]"}`}
                    >
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-xl ${orgType === item.id ? "bg-[#fc7303] text-white" : "bg-[#f2f0eb] text-[#63706a]"}`}
                      >
                        <Icon size={17} />
                      </span>
                      <p className="mt-3 text-sm font-extrabold">
                        {item.label}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#77807b]">
                        {item.note}
                      </p>
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-4 border-t border-[#eeeae3] pt-5 sm:grid-cols-2">
                <Field label="Team name" required>
                  <input
                    autoFocus
                    value={orgName}
                    onChange={(event) => {
                      setOrgName(event.target.value);
                      if (!slugEdited) setOrgSlug(slugify(event.target.value));
                    }}
                    placeholder="e.g. Acme Learning Academy"
                  />
                </Field>
                <details ref={identifierRef} className="sm:col-span-2">
                  <summary>Team identifier (optional to edit)</summary>
                  <Field label="Team identifier" required>
                    <input value={orgSlug} onChange={event => { setSlugEdited(true); setOrgSlug(slugify(event.target.value)); }} placeholder="acme-learning" />
                    <p className="mt-2 text-xs font-normal text-[#68766c]">Generated from your team name. Use lowercase English letters, numbers and hyphens.</p>
                  </Field>
                </details>
                <Field label="Administrator name" required>
                  <input
                    value={adminName}
                    onChange={(event) => setAdminName(event.target.value)}
                    placeholder="e.g. Priya Sharma"
                    autoComplete="name"
                  />
                  <p className="mt-1 text-[10px] text-[#909691]">
                    The person responsible for this team.
                  </p>
                </Field>
                <Field label="Administrator email" required>
                  <input
                    type="email"
                    readOnly={!isSuperAdmin}
                    value={adminEmail}
                    onChange={(event) => {
                      const value = event.target.value;
                      setAdminEmail(value);
                      if (!domainsEdited)
                        setDomains(
                          value.includes("@")
                            ? value.split("@")[1].toLowerCase()
                            : "",
                        );
                    }}
                    placeholder="admin@organization.com"
                    aria-invalid={Boolean(adminEmail && !validAdminEmail)}
                  />
                  <p className="mt-1 text-[10px] text-[#909691]">
                    {isSuperAdmin
                      ? "This person receives an invitation to administer the team."
                      : "Must match your signed-in email."}
                  </p>
                </Field>
                <div className="sm:col-span-2">
                  <p className="mb-2 text-xs font-bold text-[#56605b]">Team appearance <span className="font-normal text-[#788279]">(optional)</span></p>
                  <TeamColorPicker value={primaryColor} onChange={setPrimaryColor} />
                </div>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#c35a23]">
                  Step 2 of 3
                </p>
                <h2 tabIndex={-1} className="team-setup-heading mt-1 text-xl font-extrabold">
                  Team settings
                </h2>
                <p className="mt-1 text-sm text-[#747d78]">
                  Check your email domains and the role names your team will use. People join only after an individual invitation is accepted.
                </p>
              </div>
              <div className="rounded-2xl border border-[#e4e1da] bg-[#fbfaf7] p-4">
                <Field label="Approved email domains" required>
                  <input
                    value={domains}
                    onChange={(event) => {
                      setDomainsEdited(true);
                      setDomains(event.target.value);
                    }}
                    placeholder="organization.com, campus.organization.edu"
                  />
                  <p className="mt-2 flex items-start gap-2 text-[11px] leading-relaxed text-[#75807a]">
                    <ShieldCheck
                      size={14}
                      className="mt-0.5 shrink-0 text-emerald-600"
                    />
                    Enter the part after @ in your team email addresses. Separate multiple domains with commas. A domain alone does not grant access.
                  </p>
                  {allowedDomains.length > 0 && (
                    <div
                      className="mt-3 flex flex-wrap gap-2"
                      aria-label="Approved domains preview"
                    >
                      {allowedDomains.map((domain) => (
                        <span
                          key={domain}
                          className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700"
                        >
                          @{domain}
                        </span>
                      ))}
                    </div>
                  )}
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Teachers and creators are called">
                  <input
                    value={creatorTitle}
                    onChange={(event) => setCreatorTitle(event.target.value)}
                  />
                </Field>
                <Field label="Learners are called">
                  <input
                    value={learnerTitle}
                    onChange={(event) => setLearnerTitle(event.target.value)}
                  />
                </Field>
              </div>
            </div>
          )}
          {step === 2 && (
            <details ref={integrationsRef} className="mt-5 space-y-4 border-t border-[#e8e4dc] pt-3">
              <summary>Advanced integrations (optional)</summary>
              <div>
                <p className="mt-1 text-sm text-[#747d78]">
                  You can skip this and configure integrations later. Saving
                  metadata does not enable grade passback or event delivery.
                </p>
              </div>
              <Toggle
                checked={enableLti}
                onChange={setEnableLti}
                label="Record LTI 1.3 metadata"
                note="Useful for documenting a future LMS connection. Grade passback is not enabled by this step."
              />
              {enableLti && (
                <div className="grid gap-4 rounded-2xl border border-[#dce8e3] bg-[#f7fbf9] p-4 sm:grid-cols-2">
                  <Field label="LMS issuer URL">
                    <input
                      value={issuerUrl}
                      onChange={(event) => setIssuerUrl(event.target.value)}
                      placeholder="https://lms.example.edu"
                    />
                  </Field>
                  <Field label="LMS JWKS URL">
                    <input
                      value={keysetUrl}
                      onChange={(event) => setKeysetUrl(event.target.value)}
                      placeholder="https://lms.example.edu/.well-known/jwks.json"
                    />
                  </Field>
                </div>
              )}
              <Toggle
                checked={enableWebhook}
                onChange={setEnableWebhook}
                label="Record webhook endpoint"
                note="This stores your endpoint configuration only. Event delivery needs a dedicated signed webhook workflow."
              />
              {enableWebhook && (
                <div className="rounded-2xl border border-[#dce8e3] bg-[#f7fbf9] p-4">
                  <Field label="Webhook endpoint URL">
                    <input
                      value={webhookUrl}
                      onChange={(event) => setWebhookUrl(event.target.value)}
                      placeholder="https://api.example.com/vlearn/events"
                    />
                  </Field>
                </div>
              )}
            </details>
          )}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#c35a23]">
                  Step 3 of 3
                </p>
                <h2 tabIndex={-1} className="team-setup-heading mt-1 text-xl font-extrabold">
                  Review and invite
                </h2>
                <p className="mt-1 text-sm text-[#747d78]">
                  Invites are optional. You can add more people from the
                  team settings later.
                </p>
              </div>
              <div
                className="grid gap-3 sm:grid-cols-2"
                aria-label="Team summary"
              >
                <ReviewCard
                  label="Team"
                  value={orgName}
                  detail={`${orgType.replaceAll("_", " ")} · ${orgSlug}`}
                  onEdit={() => setStep(1)}
                />
                <ReviewCard
                  label="Administrator"
                  value={adminName}
                  detail={adminEmail}
                  onEdit={() => setStep(1)}
                />
                <ReviewCard
                  label="Access"
                  value={`${allowedDomains.length} approved domain${allowedDomains.length === 1 ? "" : "s"}`}
                  detail={allowedDomains
                    .map((domain) => `@${domain}`)
                    .join(", ")}
                  onEdit={() => setStep(2)}
                />
                <ReviewCard
                  label="Integrations"
                  value={
                    enableLti || enableWebhook
                      ? "Configuration included"
                      : "None for now"
                  }
                  detail={
                    [enableLti && "LTI 1.3", enableWebhook && "Webhook"]
                      .filter(Boolean)
                      .join(" · ") || "Configure later"
                  }
                  onEdit={() => setStep(2)}
                />
              </div>
              <div className="rounded-2xl border border-[#e4e1da] bg-[#fbfaf7] p-4">
                <p className="text-sm font-extrabold">Invite teammates <span className="font-normal text-[#738076]">(optional)</span></p><p className="mt-1 text-xs text-[#738076]">These people will be invited to create lessons. You can invite learners after setup.</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <input
                    type="email"
                    aria-label="Teammate email"
                    value={inviteEmail}
                    onChange={(event) => setInviteEmail(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addInvite();
                      }
                    }}
                    placeholder="name@organization.com"
                  />
                  <input
                    aria-label="Teammate name"
                    value={inviteName}
                    onChange={(event) => setInviteName(event.target.value)}
                    placeholder="Full name"
                  />
                  <div className="flex gap-2">
                    <input
                      aria-label="Teammate department"
                      value={inviteDepartment}
                      onChange={(event) =>
                        setInviteDepartment(event.target.value)
                      }
                      placeholder="Department"
                    />
                    <button
                      type="button"
                      onClick={addInvite}
                      className="flex h-10 shrink-0 items-center gap-1 rounded-xl bg-[#fc7303] px-3 text-xs font-bold text-white"
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>
                </div>
                {invites.length > 0 && (
                  <div className="mt-4 divide-y divide-[#e8e4de] rounded-xl border border-[#e8e4de] bg-white">
                    {invites.map((invite) => (
                      <div
                        key={invite.email}
                        className="flex items-center justify-between gap-3 p-3 text-xs"
                      >
                        <div>
                          <p className="font-extrabold">{invite.name}</p>
                          <p className="mt-0.5 text-[#7c847f]">
                            {invite.email} · {invite.department}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setInvites((current) =>
                              current.filter(
                                (item) => item.email !== invite.email,
                              ),
                            )
                          }
                          className="text-[#8a918d] hover:text-rose-600"
                          aria-label={`Remove ${invite.email}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    size={18}
                    className="mt-0.5 shrink-0 text-emerald-700"
                  />
                  <div className="text-xs leading-relaxed text-emerald-900">
                    <p className="font-extrabold">
                      Ready to create {orgName || "this team"}.
                    </p>
                    <p className="mt-1">
                      {allowedDomains.length} approved domain
                      {allowedDomains.length === 1 ? "" : "s"}, {invites.length}{" "}
                      initial creator invite{invites.length === 1 ? "" : "s"},
                      and{" "}
                      {enableLti || enableWebhook
                        ? "optional metadata"
                        : "no integrations"}{" "}
                      will be saved.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
              {error}
            </p>
          )}
          <footer className="team-setup-footer mt-7 flex items-center justify-between border-t border-[#eeeae3] pt-5">
            <button
              type="button"
              onClick={() =>
                step === 1
                  ? navigate(cancelRoute)
                  : setStep((current) => current - 1)
              }
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] px-4 text-xs font-bold text-[#56605b] transition hover:bg-[#f8f6f1]"
            >
              <ArrowLeft size={14} /> {step === 1 ? "Cancel" : "Back"}
            </button>
            {step < 3 ? (
              <button
                type="button"
                onClick={next}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#b84b00] px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#983d00]"
              >
                Continue{" "}
                <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void finish()}
                disabled={isSubmitting}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#17231f] px-4 text-xs font-extrabold text-white shadow-sm disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Creating
                    team...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} /> Create team
                  </>
                )}
              </button>
            )}
          </footer>
        </fieldset>
      </div>
    </main>
  );
}

function ReviewCard({
  label,
  value,
  detail,
  onEdit,
}: {
  label: string;
  value: string;
  detail: string;
  onEdit: () => void;
}) {
  return (
    <div className="rounded-2xl border border-[#e4e1da] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[9px] font-black uppercase tracking-[0.12em] text-[#8a918d]">
            {label}
          </p>
          <p className="mt-1 break-words text-sm font-extrabold text-[#28372f]">
            {value || "Not provided"}
          </p>
          <p className="mt-1 break-words text-[11px] text-[#747d78]">
            {detail || "Not configured"}
          </p>
        </div>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${label.toLowerCase()}`}
          className="rounded-lg px-2 py-1 text-[10px] font-extrabold text-[#c35a23] hover:bg-[#fff4eb]"
        >
          Edit
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
  required = false,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block text-xs font-bold text-[#56605b]">
      <span>
        {label}
        {required && (
          <span className="ml-1 text-[#c35a23]" aria-hidden="true">
            *
          </span>
        )}
      </span>
      <span className="mt-1.5 block [&>input]:min-h-11 [&>input]:w-full [&>input]:rounded-xl [&>input]:border [&>input]:border-[#dedbd4] [&>input]:bg-[#fbfaf7] [&>input]:px-3 [&>input]:text-base [&>input]:font-semibold [&>input]:text-[#303a35] [&>input]:outline-none [&>input:focus]:border-[#fc7303]">
        {children}
      </span>
    </label>
  );
}
function Toggle({
  checked,
  onChange,
  label,
  note,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  note: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${checked ? "border-[#efbd9c] bg-[#fff9f4]" : "border-[#e4e1da] bg-white"}`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 accent-[#fc7303]"
      />
      <span>
        <span className="block text-sm font-extrabold text-[#303a35]">
          {label}
        </span>
        <span className="mt-1 block text-xs leading-relaxed text-[#77807b]">
          {note}
        </span>
      </span>
    </label>
  );
}
