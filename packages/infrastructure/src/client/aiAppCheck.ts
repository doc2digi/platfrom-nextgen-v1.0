let appCheckPromise: Promise<import('firebase/app-check').AppCheck> | undefined;

export async function aiAppCheckHeaders(): Promise<Record<string, string>> {
  const siteKey = (import.meta.env as ImportMetaEnv & { VITE_FIREBASE_APP_CHECK_SITE_KEY?: string }).VITE_FIREBASE_APP_CHECK_SITE_KEY;
  if (!siteKey) return {};
  const { initializeAppCheck, ReCaptchaEnterpriseProvider, getLimitedUseToken } = await import('firebase/app-check');
  appCheckPromise ||= import('firebase/app').then(({ getApp }) => initializeAppCheck(getApp(), {
    provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true,
  }));
  const { token } = await getLimitedUseToken(await appCheckPromise);
  return { 'X-Firebase-AppCheck': token };
}
