import { cleanErrorMessage } from "@/lib/error-message";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { returnToSearch } from "@/lib/authReturnTo";

// Small pieces the auth pages share.

export function AuthError({ children }) {
  if (!children) return null;
  if (typeof children === "string") children = cleanErrorMessage(children, "Lien invalide ou expiré. Demandez-en un nouveau.");
  return (
    <div role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
      {children}
    </div>
  );
}

export function SubmitButton({ busy, busyLabel, children, ...props }) {
  return (
    <Button
      type="submit"
      className="h-12 w-full rounded-full bg-cta text-[11.5px] font-bold uppercase tracking-[0.16em] text-cta-foreground shadow-[0_18px_40px_-20px_rgba(193,18,31,0.95)] transition-all hover:bg-cta/90 hover:shadow-[0_24px_50px_-20px_rgba(193,18,31,0.9)] active:translate-y-px disabled:opacity-60"
      disabled={busy}
      {...props}
    >
      {busy ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          {busyLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

// A link between auth screens that carries the way back (?returnTo=) along.
export function AuthLink({ to, returnTo, className = "font-semibold text-cta hover:underline", children }) {
  return (
    <Link to={to} search={returnToSearch(returnTo)} className={className}>
      {children}
    </Link>
  );
}

// Server function errors carry the message thrown by the handler.
// Validation errors arrive as a JSON list of issues: show the first one.
export const errorMessage = (error, fallback) => {
  const message = error?.message;
  if (!message) return fallback;
  if (/^\s*[[{]/.test(message)) {
    try {
      const parsed = JSON.parse(message);
      const issue = Array.isArray(parsed) ? parsed[0] : parsed;
      return issue?.message && !/^Invalid/.test(issue.message) ? issue.message : fallback;
    } catch {
      return fallback;
    }
  }
  return message;
};
