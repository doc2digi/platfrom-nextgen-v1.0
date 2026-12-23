import { useEffect, useRef, useState } from "react";
type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}
let scriptPromise: Promise<void> | undefined;
function loadScript() {
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise)
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = undefined;
        reject(new Error("Unable to load the security check."));
      };
      document.head.appendChild(script);
    });
  return scriptPromise;
}
export function HumanCheck({
  action,
  onToken,
}: {
  action: string;
  onToken: (token: string | null) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  callback.current = onToken;
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    let widget: string | undefined;
    setError("");
    callback.current(null);
    void (async () => {
      const response = await fetch("/api/auth/passwordless/config");
      if (!response.ok) throw new Error("Unable to check sign-in protection.");
      const config = (await response.json()) as {
        siteKey: string;
        captchaRequired: boolean;
        guestCaptchaRequired?: boolean;
      };
      if (disposed) return;
      if (
        !(action === "free_lesson"
          ? config.guestCaptchaRequired
          : config.captchaRequired)
      ) {
        callback.current("");
        return;
      }
      if (!config.siteKey)
        throw new Error(
          action === "free_lesson"
            ? "Guest learning is temporarily unavailable. Sign in to continue."
            : "Sign-in verification is temporarily unavailable. Please try again later.",
        );
      await loadScript();
      if (disposed || !container.current) return;
      widget = window.turnstile!.render(container.current, {
        sitekey: config.siteKey,
        action,
        callback: (token: string) => {
          if (disposed) return;
          setError("");
          callback.current(token);
        },
        "expired-callback": () => callback.current(null),
        "error-callback": (code: string) => {
          if (disposed) return;
          callback.current(null);
          const hint = code === "110200"
            ? "This website is not authorized for the security check. Contact the site administrator."
            : ["110100", "110110", "400020", "400070"].includes(code)
              ? "The security check is incorrectly configured. Contact the site administrator."
              : "Unable to complete the security check. Try disabling browser blockers or using another network.";
          setError(`${hint}${code ? ` (Code: ${code})` : ""}`);
        },
      });
    })().catch((reason) => {
      if (!disposed) setError(reason.message);
    });
    return () => {
      disposed = true;
      if (widget) window.turnstile?.remove(widget);
    };
  }, [action]);
  return (
    <>
      <div ref={container} />
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
    </>
  );
}
