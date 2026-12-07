// sonner's toast with the message, description and action label translated (sonner renders them itself,
// outside the translating JSX runtime).
import { toast as base } from "sonner";
import { translate } from "@/i18n/core";

const tr = (value) => (typeof value === "string" ? translate(value) : value);

function options(opts) {
  if (!opts || typeof opts !== "object") return opts;
  const next = { ...opts };
  if (typeof next.description === "string") next.description = translate(next.description);
  if (next.action && typeof next.action.label === "string") next.action = { ...next.action, label: translate(next.action.label) };
  if (next.cancel && typeof next.cancel.label === "string") next.cancel = { ...next.cancel, label: translate(next.cancel.label) };
  return next;
}

const wrap = (fn) => (message, opts) => fn(tr(message), options(opts));

export const toast = Object.assign(wrap(base), {
  ...base,
  success: wrap(base.success),
  error: wrap(base.error),
  info: wrap(base.info),
  warning: wrap(base.warning),
  message: wrap(base.message),
  loading: wrap(base.loading),
});
