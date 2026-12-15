import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getTurnstileConfig } from "@/lib/auth-fns";
import { getLang } from "@/i18n/core";
import { useTheme } from "@/lib/ThemeContext";

// Cloudflare Turnstile, rendered explicitly so that each form keeps its own widget and resets it after a
// submission (tokens are single-use). Renders nothing while Turnstile is not configured on the server.
let scriptPromise = null;
function loadScript() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("turnstile"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function useTurnstileEnabled() {
  const { data } = useQuery({ queryKey: ["turnstile-config"], queryFn: () => getTurnstileConfig(), staleTime: 10 * 60_000 });
  return { ready: Boolean(data), siteKey: data?.siteKey ?? null };
}

const TurnstileWidget = forwardRef(function TurnstileWidget({ action, onToken, className = "" }, ref) {
  const { siteKey } = useTurnstileEnabled();
  const box = useRef(null);
  const widgetId = useRef(null);
  const [failed, setFailed] = useState(false);

  useImperativeHandle(ref, () => ({
    reset() {
      onToken?.(null);
      if (widgetId.current != null) window.turnstile?.reset(widgetId.current);
    },
  }));

  // The check box follows the day / night theme (re-rendered when the visitor switches).
  const { theme } = useTheme();
  useEffect(() => {
    if (!siteKey) return undefined;
    let cancelled = false;
    loadScript()
      .then((turnstile) => {
        if (cancelled || !box.current || widgetId.current != null) return;
        widgetId.current = turnstile.render(box.current, {
          sitekey: siteKey,
          action,
          theme: theme === "light" ? "light" : "dark",
          language: getLang(),
          appearance: "always",
          size: "flexible",
          callback: (token) => onToken?.(token),
          "expired-callback": () => onToken?.(null),
          "error-callback": () => onToken?.(null),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widgetId.current != null) {
        window.turnstile?.remove(widgetId.current);
        widgetId.current = null;
      }
    };
    // eslint-disable-next-line
  }, [siteKey, action, theme]);

  if (!siteKey) return null;
  return (
    <div className={className}>
      <div ref={box} className="min-h-[65px]" />
      {failed && <p className="mt-1 text-xs text-red-400">La vérification anti-robot n'a pas pu se charger : vérifiez votre connexion puis rechargez la page.</p>}
    </div>
  );
});

export default TurnstileWidget;
