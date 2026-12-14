import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { toast } from "@/lib/toast";

const DISMISS_KEY = "fx_install_dismissed_at";
const DISMISS_DAYS = 14;

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

const isIos = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !/crios|fxios/i.test(window.navigator.userAgent);

function recentlyDismissed() {
  try {
    const at = Number(window.localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at < DISMISS_DAYS * 86400000;
  } catch {
    return false;
  }
}

/**
 * Progressive Web App: registers the service worker (production only), offers installation on phones
 * (native prompt on Android/Chrome, Share › « Sur l'écran d'accueil » on iOS Safari) and announces updates.
 */
export function PwaManager() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [mode, setMode] = useState(null); // "native" | "ios" | null

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return undefined;
    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        // A new version is applied by itself: as soon as the tab is hidden (no interruption while the client
        // is looking at the screen), or right away from the toast.
        let waiting = null;
        const apply = () => waiting?.postMessage("SKIP_WAITING");
        const announce = (worker) => {
          waiting = worker;
          toast("Nouvelle version disponible", {
            description: "Elle s'installe automatiquement ; vous pouvez aussi l'appliquer maintenant.",
            duration: 15000,
            action: { label: "Mettre à jour", onClick: apply },
          });
        };
        if (registration.waiting && navigator.serviceWorker.controller) announce(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) announce(worker);
          });
        });
        // Check for a new version on return to the foreground and every 15 minutes; apply it when hidden.
        const onVisible = () => {
          if (document.visibilityState === "visible") registration.update().catch(() => {});
          else apply();
        };
        document.addEventListener("visibilitychange", onVisible);
        setInterval(() => registration.update().catch(() => {}), 15 * 60_000);
      })
      .catch(() => {});
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return undefined;
    const small = window.matchMedia?.("(max-width: 900px)").matches;
    const onPrompt = (event) => {
      event.preventDefault();
      setPromptEvent(event);
      if (small) setTimeout(() => setMode("native"), 6000);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    let timer;
    if (isIos() && small) timer = setTimeout(() => setMode("ios"), 8000);
    const onInstalled = () => setMode(null);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      clearTimeout(timer);
    };
  }, []);

  const dismiss = () => {
    setMode(null);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Private browsing: the banner simply comes back next visit.
    }
  };

  const install = async () => {
    if (!promptEvent) return;
    promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    setPromptEvent(null);
    if (choice?.outcome === "accepted") setMode(null);
    else dismiss();
  };

  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          role="dialog"
          aria-label="Installer l'application Fintex Capital"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 28 }}
          className="fixed inset-x-3 z-[60] mx-auto max-w-[440px] overflow-hidden rounded-2xl border border-white/10 bg-[#0B1626]/95 p-4 text-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_90%_at_100%_100%,rgba(16,185,129,0.18),transparent_70%)]" />
          <div className="relative flex items-start gap-3">
            <img src="/icons/icon-96.png" alt="" className="h-12 w-12 shrink-0 rounded-[13px] shadow-[0_10px_30px_-10px_rgba(16,185,129,0.6)]" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold tracking-[-0.01em]">Fintex sur votre écran d'accueil</p>
              {mode === "native" ? (
                <p className="mt-0.5 text-[12px] leading-relaxed text-white/60">
                  Accès en un geste au terminal, plein écran, sans barre de navigateur.
                </p>
              ) : (
                <p className="mt-0.5 text-[12px] leading-relaxed text-white/60">
                  Touchez <Share className="mx-0.5 inline h-3.5 w-3.5 -translate-y-px" aria-label="Partager" /> puis{" "}
                  <span className="whitespace-nowrap font-semibold text-white/85">
                    <SquarePlus className="mr-0.5 inline h-3.5 w-3.5 -translate-y-px" />
                    Sur l'écran d'accueil
                  </span>
                  .
                </p>
              )}
            </div>
            <button type="button" onClick={dismiss} aria-label="Fermer" className="-mr-1 -mt-1 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          {mode === "native" && (
            <div className="relative mt-3 flex gap-2">
              <button
                type="button"
                onClick={install}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#10B981] py-2.5 text-[12px] font-bold uppercase tracking-[0.12em] text-[#04231A] active:scale-[0.98]"
              >
                <Download className="h-4 w-4" /> Installer
              </button>
              <button type="button" onClick={dismiss} className="rounded-full px-4 text-[12px] font-semibold text-white/60 hover:text-white">
                Plus tard
              </button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
