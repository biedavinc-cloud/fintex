// Transactional email. Uses the Cloudflare Email Service binding `EMAIL` (send_email in wrangler.jsonc,
// sender domain onboarded) when present, otherwise Resend if RESEND_API_KEY is set. Without either,
// emailEnabled() is false and the auth flows fall back to codes the desk can hand over.
import { getEnv } from "@/lib/env.server";
import { getLang, translate } from "@/i18n/core";

export function emailEnabled() {
  const env = getEnv();
  return Boolean((env.EMAIL && env.MAIL_FROM) || (env.RESEND_API_KEY && env.MAIL_FROM));
}

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function layout(title, lines) {
  const body = lines.map((line) => `<p style="margin:0 0 14px;line-height:1.55">${line}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#060D18;font-family:Inter,Arial,sans-serif;color:#E5E7EB">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px">
    <p style="font-weight:800;font-size:17px;color:#fff;margin:0 0 24px">Fintex Capital</p>
    <h1 style="font-size:20px;color:#fff;margin:0 0 18px">${escapeHtml(title)}</h1>${body}
    <p style="margin-top:28px;font-size:12px;color:#6B7280">${escapeHtml(translate("Vous recevez cet e-mail suite à une action sur votre compte Fintex Capital. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message."))}</p>
  </div></body></html>`;
}

export async function sendEmail({ to, subject, title, lines, text }) {
  const env = getEnv();
  if (!emailEnabled()) return false;
  // Sent in the language of the request that triggers it (English by default).
  const lang = getLang();
  subject = translate(subject, lang);
  title = title && translate(title, lang);
  lines = lines.map((line) => translate(line, lang));
  const html = layout(title ?? subject, lines.map(escapeHtml));
  const plain = text ?? lines.join("\n\n");
  try {
    if (env.EMAIL) {
      await env.EMAIL.send({ to, from: { email: env.MAIL_FROM, name: "Fintex Capital" }, subject, html, text: plain });
      return true;
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `Fintex Capital <${env.MAIL_FROM}>`, to: [to], subject, html, text: plain }),
    });
    if (!response.ok) console.error("email_send_failed", response.status, await response.text());
    return response.ok;
  } catch (error) {
    console.error("email_send_failed", error?.code ?? "", error?.message ?? error);
    return false;
  }
}

export function appUrl(request, path) {
  const base = getEnv().APP_URL || (request ? new URL(request.url).origin : "");
  return `${base.replace(/\/$/, "")}${path}`;
}
