import { useEffect, useState } from "react";
import { Building2, Loader2 } from "lucide-react";
import { useRouter } from "../../../../../packages/legacy-shared/src/app/providers/RouterProvider";
import { AccountHydrationFailureScreen } from "./AccountHydrationFailureScreen";
import { useAuth } from "../../../../../packages/legacy-shared/src/app/providers/AuthProvider";
import { getAccountLandingRoute } from '../../../../../packages/domain/src/auth/accountAccess';
import { OrganizationService } from "../../../../../packages/infrastructure/src/client/organizationService";
import { clearOrganizationInvitationToken, getOrganizationInvitationToken } from '../../../../../packages/infrastructure/src/client/organizationInvitationToken';

export function InvitationAcceptanceScreen() {
  const { pendingInvitation: discoveredInvitation, clearPendingInvitation, refreshAccountProfile, accountAccess, isLoading, hydrationStatus, isAuthenticated, needsOnboarding, signOut } =
    useAuth();
  const { navigate } = useRouter();
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [acceptedOrgId, setAcceptedOrgId] = useState<string | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [landingRoute, setLandingRoute] = useState<ReturnType<typeof getAccountLandingRoute>>(getAccountLandingRoute(accountAccess.role));
  const [error, setError] = useState<string | null>(null);
  const [invitationToken] = useState(getOrganizationInvitationToken);
  const [matchedInvitation, setMatchedInvitation] = useState<typeof discoveredInvitation>(null);
  const [checking, setChecking] = useState(Boolean(invitationToken));
  const [checkVersion, setCheckVersion] = useState(0);
  const [showResendHelp, setShowResendHelp] = useState(false);
  useEffect(() => {
    if (accepted || isLoading || hydrationStatus === 'failed') return;
    if (!invitationToken || !isAuthenticated) { setChecking(false); return; }
    let active = true;
    setChecking(true);
    setError(null);
    void OrganizationService.getPendingInvitation(invitationToken).then(invitation => {
      if (active) {
        setMatchedInvitation(invitation);
        if (invitation?.status === 'accepted') {
          setAcceptedOrgId(invitation.orgId);
          setLandingRoute(getAccountLandingRoute(invitation.role as Parameters<typeof getAccountLandingRoute>[0]));
          setAccepted(true);
        }
      }
    }).catch(() => {
      if (active) { setMatchedInvitation(null); setError('Unable to check your invitation. Please try again.'); }
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [invitationToken, isLoading, hydrationStatus, isAuthenticated, checkVersion, accepted]);
  const pendingInvitation = invitationToken ? matchedInvitation : discoveredInvitation;
  const back = () => {
    clearOrganizationInvitationToken();
    clearPendingInvitation();
    navigate(!isAuthenticated ? '/auth/sign-in' : needsOnboarding ? '/auth/setup' : landingRoute);
  };
  const signIn = async () => {
    setBusy(true);
    try {
      if (isAuthenticated) await signOut();
      navigate('/auth/sign-in');
    } catch {
      setError('Unable to sign out. Please try again.');
    } finally { setBusy(false); }
  };
  const syncProfile = async (orgId: string) => {
    const profile = await refreshAccountProfile();
    if (profile?.accountScope !== 'organization' || profile.orgId !== orgId || !profile.accountRole?.startsWith('organization_')) {
      throw new Error('Membership accepted. Your account is still synchronizing. Retry to open your workspace.');
    }
    const destination = getAccountLandingRoute(profile.accountRole);
    setLandingRoute(destination);
    setProfileReady(true);
    clearOrganizationInvitationToken();
    clearPendingInvitation();
    return destination;
  };
  const openWorkspace = async () => {
    if (profileReady) { navigate(landingRoute); return; }
    if (!acceptedOrgId) return;
    setBusy(true); setError(null);
    try {
      await OrganizationService.acceptInvitation(acceptedOrgId, invitationToken);
      navigate(await syncProfile(acceptedOrgId));
    } catch {
      setError('Unable to open your workspace. Retry, or contact your organization administrator.');
    } finally { setBusy(false); }
  };
  if (hydrationStatus === 'failed') return <AccountHydrationFailureScreen />;
  if (accepted)
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f6f3ee] p-5">
        <section className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">
            ✓
          </div>
          <h1 className="mt-5 text-2xl font-black text-[#17231f]">
            Invitation accepted
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#737d77]">
            You are now part of this organization. You can close this screen or
            open your workspace.
          </p>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{error}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => void openWorkspace()}
            className="mt-6 h-11 w-full rounded-xl bg-[#fc7303] text-sm font-extrabold text-white"
          >
            {busy ? 'Syncing account...' : error ? 'Retry and open workspace' : 'Open workspace'}
          </button>
        </section>
      </main>
    );
  if (isLoading || checking)
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f6f3ee] p-5">
        <div role="status" className="flex items-center gap-2 text-sm font-bold text-[#58635e]">
          <Loader2 size={16} className="animate-spin" /> Checking your
          invitation…
        </div>
      </main>
    );
  if (!pendingInvitation) return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f3ee] p-5">
      <section className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-xl">
        <h1 className="text-2xl font-black text-[#17231f]">{!isAuthenticated ? 'Sign in to review your invitation' : invitationToken ? 'Invitation unavailable' : 'No pending invitation'}</h1>
        <p className="mt-3 text-sm text-[#737d77]">{error || (!isAuthenticated ? 'Use the email address that received the invitation.' : invitationToken ? 'This invitation is invalid, expired, or belongs to another email. Open the latest invitation and sign in with the email that received it.' : 'There is no pending invitation for this account. If you received one, open the latest link from your email.')}</p>
        <button type="button" disabled={busy} onClick={() => void signIn()} className="mt-6 h-11 w-full rounded-xl bg-[#fc7303] text-sm font-extrabold text-white disabled:opacity-60">Sign in with invited email</button>
        {isAuthenticated && <button type="button" disabled={busy} onClick={() => {
          if (invitationToken) setCheckVersion(value => value + 1);
          else { setBusy(true); void refreshAccountProfile().catch(() => setError('Unable to check your invitation. Please try again.')).finally(() => setBusy(false)); }
        }} className="mt-3 text-sm font-bold text-[#16766a] disabled:opacity-60">Check again</button>}
        <button type="button" disabled={busy} onClick={() => setShowResendHelp(true)} className="mt-3 block w-full text-sm font-bold text-[#16766a]">How to get a new invitation</button>
        {showResendHelp && <p role="status" className="mt-3 rounded-xl bg-[#e9f5f1] p-3 text-sm text-[#58635e]">Ask the person who invited you or your organization administrator to resend the invitation to your email. Then open the newest link.</p>}
        <button type="button" disabled={busy} onClick={back} className="mt-4 text-xs font-bold text-[#6f7973]">{!isAuthenticated ? 'Back to sign in' : needsOnboarding ? 'Back to account setup' : 'Back to workspace'}</button>
      </section>
    </main>
  );
  const accept = async () => {
    setBusy(true);
    setError(null);
    let membershipConfirmed = false;
    try {
      const token = invitationToken;
      if (!token)
        throw new Error(
          "Open the secure invitation link from your email before accepting this invitation.",
        );
      const result = await OrganizationService.acceptInvitation(
        pendingInvitation.orgId,
        token,
      );
      membershipConfirmed = true;
      setAcceptedOrgId(pendingInvitation.orgId);
      setLandingRoute(getAccountLandingRoute(result?.role || pendingInvitation.role as Parameters<typeof getAccountLandingRoute>[0]));
      setAccepted(true);
      navigate(await syncProfile(pendingInvitation.orgId));
    } catch (reason) {
      setError(
        membershipConfirmed ? 'Your invitation was accepted, but account synchronization failed. Retry to open your workspace.' : reason instanceof Error
          ? reason.message
          : "Unable to accept invitation.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f3ee] p-5">
      <section className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-xl">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e9f5f1] text-[#16766a]">
          <Building2 />
        </span>
        <h1 className="mt-5 text-2xl font-black text-[#17231f]">
          Join {pendingInvitation.organizationName}
        </h1>
        <p className="mt-2 text-sm text-[#737d77]">
          You’ve been invited as a {pendingInvitation.role}. Accept to open this
          organization workspace.
        </p>
        {error && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void accept()}
          className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#fc7303] text-sm font-extrabold text-white disabled:opacity-60"
        >
          {busy && <Loader2 size={16} className="animate-spin" />} Accept
          invitation
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            clearPendingInvitation();
            navigate(landingRoute);
          }}
          className="mt-3 text-xs font-bold text-[#6f7973]"
        >
          Not now
        </button>
      </section>
    </main>
  );
}
