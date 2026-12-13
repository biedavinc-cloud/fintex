// Transactional and marketing email. Uses the Cloudflare Email Service binding `EMAIL` (send_email in
// wrangler.jsonc, sender domain onboarded) when present, otherwise Resend if RESEND_API_KEY is set. Without
// either, emailEnabled() is false and the auth flows fall back to codes the desk can hand over.
//
// Every email shares one branded layout (table-based, inline styles: it renders in Gmail, Outlook and Apple
// Mail, light and dark). Content blocks: preheader, title, paragraphs, one-time code, highlight amount,
// detail rows, call-to-action button, and for marketing an unsubscribe link.
import { getEnv } from "@/lib/env.server";
import { getLang, translate } from "@/i18n/core";

export const BRAND = {
  name: "Fintex Capital",
  domain: "fintexcapital.vip",
  green: "#10B981",
  ink: "#0B1220",
  gold: "#C8A96A",
};

export function emailEnabled() {
  const env = getEnv();
  return Boolean((env.EMAIL && env.MAIL_FROM) || (env.RESEND_API_KEY && env.MAIL_FROM));
}

const escapeHtml = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// **bold** inside a paragraph (already escaped).
const inline = (text) => escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong style="color:#0B1220">$1</strong>');

// Logo served by the platform itself (APP_URL once the domain is attached).
const logoUrl = () => `${(getEnv().APP_URL || "https://fintex.pages.dev").replace(/\/$/, "")}/icons/icon-96.png`;

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";

function layout({ supportEmail, lang, preheader, eyebrow, title, paragraphs, code, codeHint, highlight, rows, cta, note, footerNote, unsubscribeUrl, accent }) {
  const color = accent || BRAND.green;
  const tr = (text) => translate(text, lang);
  const p = (text) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155">${inline(text)}</p>`;

  const codeBlock = code
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td align="center" style="background:#F1F5F9;border:1px solid #E2E8F0;border-radius:12px;padding:22px 12px">
        <div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:34px;letter-spacing:10px;font-weight:700;color:${BRAND.ink}">${escapeHtml(code)}</div>
        ${codeHint ? `<div style="margin-top:8px;font-size:12.5px;color:#64748B">${escapeHtml(codeHint)}</div>` : ""}
      </td></tr></table>`
    : "";

  const highlightBlock = highlight
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr><td style="background:${BRAND.ink};border-radius:12px;padding:20px 22px">
        <div style="font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#94A3B8;font-weight:600">${escapeHtml(highlight.label)}</div>
        <div style="margin-top:6px;font-size:30px;font-weight:800;color:#FFFFFF">${escapeHtml(highlight.value)}</div>
        ${highlight.hint ? `<div style="margin-top:6px;font-size:13px;color:${color}">${escapeHtml(highlight.hint)}</div>` : ""}
      </td></tr></table>`
    : "";

  const rowsBlock = rows?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid #E2E8F0;border-radius:12px;border-collapse:separate">
        ${rows
          .map(
            ([label, value], index) =>
              `<tr><td style="padding:11px 16px;font-size:13px;color:#64748B;${index ? "border-top:1px solid #EEF2F6;" : ""}">${escapeHtml(label)}</td><td align="right" style="padding:11px 16px;font-size:13px;font-weight:600;color:${BRAND.ink};${index ? "border-top:1px solid #EEF2F6;" : ""}">${escapeHtml(value)}</td></tr>`
          )
          .join("")}
      </table>`
    : "";

  const ctaBlock = cta?.url
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td align="center" style="border-radius:10px;background:${color}">
        <a href="${escapeHtml(cta.url)}" style="display:block;padding:15px 26px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;text-align:center">${escapeHtml(cta.label)} &rarr;</a>
      </td></tr></table>
      <p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#94A3B8">${escapeHtml(tr("Le bouton ne fonctionne pas ? Copiez ce lien :"))}<br><a href="${escapeHtml(cta.url)}" style="color:#64748B;word-break:break-all">${escapeHtml(cta.url)}</a></p>`
    : "";

  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#EEF2F6;font-family:${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader || title)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F6"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
    <tr><td style="background:${BRAND.ink};border-radius:16px 16px 0 0;padding:22px 28px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td><img src="${escapeHtml(logoUrl())}" width="30" height="30" alt="" style="display:inline-block;width:30px;height:30px;border:0;border-radius:8px;vertical-align:middle">
          <span style="margin-left:10px;font-size:16px;font-weight:800;letter-spacing:.3px;color:#FFFFFF;vertical-align:middle">FINTEX <span style="color:${BRAND.green}">CAPITAL</span></span></td>
        <td align="right" style="font-size:11px;color:#64748B;letter-spacing:1px;text-transform:uppercase">${escapeHtml(eyebrow || tr("Multi-asset broker"))}</td>
      </tr></table>
    </td></tr>
    <tr><td style="height:4px;background:linear-gradient(90deg,${color},${BRAND.gold});background-color:${color}"></td></tr>
    <tr><td style="background:#FFFFFF;padding:34px 28px 18px">
      <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:${BRAND.ink};font-weight:800">${escapeHtml(title)}</h1>
      ${paragraphs.slice(0, 1).map(p).join("")}
      ${codeBlock}${highlightBlock}
      ${paragraphs.slice(1).map(p).join("")}
      ${rowsBlock}${ctaBlock}
      ${note ? `<p style="margin:0 0 8px;padding:12px 14px;background:#F8FAFC;border-left:3px solid ${color};font-size:13px;line-height:1.55;color:#475569">${inline(note)}</p>` : ""}
    </td></tr>
    <tr><td style="background:#FFFFFF;border-radius:0 0 16px 16px;padding:0 28px 28px">
      <p style="margin:10px 0 0;padding-top:18px;border-top:1px solid #EEF2F6;font-size:13px;color:#64748B">${escapeHtml(tr("L'équipe Fintex Capital"))} · <a href="https://${BRAND.domain}" style="color:${BRAND.green};text-decoration:none">${BRAND.domain}</a></p>
      <p style="margin:6px 0 0;font-size:12.5px;color:#94A3B8">${escapeHtml(tr("Une question ? Écrivez-nous :"))} <a href="mailto:${escapeHtml(supportEmail)}" style="color:#64748B">${escapeHtml(supportEmail)}</a></p>
    </td></tr>
    <tr><td style="padding:22px 18px 6px;font-size:11px;line-height:1.6;color:#94A3B8">
      ${footerNote ? `<p style="margin:0 0 10px">${escapeHtml(footerNote)}</p>` : ""}
      <p style="margin:0 0 10px">${escapeHtml(
        tr(
          "Avertissement sur les risques : les CFD sont des instruments complexes à effet de levier qui comportent un risque élevé de perte rapide en capital. Assurez-vous de bien comprendre leur fonctionnement avant de trader."
        )
      )}</p>
      <p style="margin:0 0 10px">${escapeHtml(
        tr(
          "Fintex Capital Financial Markets LLC, courtier de catégorie 1 (licence CMA n° 20200000258). Metaloft Technologies Ltd, société immatriculée en Union des Comores sous le n° 15955, Hamchako, Mutsamudu, Anjouan, titulaire de la licence de courtage international et de chambre de compensation n° L15955/MT délivrée par l'Anjouan Offshore Finance Authority."
        )
      )}</p>
      ${
        unsubscribeUrl
          ? `<p style="margin:0">${escapeHtml(tr("Vous recevez cet e-mail car vous êtes client Fintex Capital."))} <a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748B">${escapeHtml(tr("Se désabonner"))}</a></p>`
          : `<p style="margin:0">${escapeHtml(tr("E-mail de service lié à votre compte. Fintex Capital ne vous demandera jamais votre mot de passe ni un code par e-mail ou par téléphone."))}</p>`
      }
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

// message: { to, subject, title, lines?, preheader?, eyebrow?, code?, codeHint?, highlight?, rows?, cta?, note?,
//            footerNote?, unsubscribeUrl?, accent?, text?, lang?, translateContent? }
// Text is written in French (source language) and translated to the recipient's language, unless
// translateContent is false (marketing campaigns written by the desk are sent as written).
export function renderEmail(message) {
  const lang = message.lang ?? getLang();
  const doTranslate = message.translateContent !== false;
  const tr = (text) => (text == null || text === "" ? text : doTranslate ? translate(text, lang) : text);
  const subject = tr(message.subject);
  const title = tr(message.title ?? message.subject);
  const paragraphs = (message.lines ?? []).filter(Boolean).map(tr);
  const highlight = message.highlight ? { label: tr(message.highlight.label), value: message.highlight.value, hint: tr(message.highlight.hint) } : null;
  const rows = (message.rows ?? []).map(([label, value]) => [tr(label), String(value ?? "")]);
  const cta = message.cta?.url ? { label: tr(message.cta.label), url: message.cta.url } : null;
  const html = layout({
    supportEmail: message.supportEmail || "support@fintexcapital.vip",
    lang,
    preheader: tr(message.preheader),
    eyebrow: tr(message.eyebrow),
    title,
    paragraphs,
    code: message.code,
    codeHint: tr(message.codeHint),
    highlight,
    rows,
    cta,
    note: tr(message.note),
    footerNote: tr(message.footerNote),
    unsubscribeUrl: message.unsubscribeUrl,
    accent: message.accent,
  });
  const text =
    message.text ??
    [
      title,
      "",
      ...paragraphs,
      message.code ? `\n${message.code}\n` : "",
      highlight ? `${highlight.label}: ${highlight.value}${highlight.hint ? ` (${highlight.hint})` : ""}` : "",
      ...rows.map(([label, value]) => `${label}: ${value}`),
      cta ? `\n${cta.label}: ${cta.url}` : "",
      message.note ? `\n${tr(message.note)}` : "",
      message.unsubscribeUrl ? `\n${tr("Se désabonner")}: ${message.unsubscribeUrl}` : "",
      "\n— Fintex Capital · https://" + BRAND.domain,
    ]
      .filter((line) => line !== "")
      .join("\n");
  return { subject, html, text };
}

let supportCache = { at: 0, value: null };
async function supportAddress() {
  if (supportCache.value && Date.now() - supportCache.at < 300_000) return supportCache.value;
  try {
    const { getPlatformSettings } = await import("@/lib/crm.server");
    const settings = await getPlatformSettings(null);
    supportCache = { at: Date.now(), value: settings?.support_email?.trim() || "support@fintexcapital.vip" };
  } catch {
    supportCache = { at: Date.now(), value: "support@fintexcapital.vip" };
  }
  return supportCache.value;
}

// MAIL_FROM may be a bare address ("no-reply@fintexcapital.vip") or "Name <address>".
function sender(env) {
  const raw = String(env.MAIL_FROM ?? "").trim();
  const match = /^(.*)<([^>]+)>$/.exec(raw);
  return { email: (match ? match[2] : raw).trim(), name: (match?.[1] ?? "").trim().replace(/^"|"$/g, "") || "Fintex Capital" };
}

export async function sendEmail(message) {
  const env = getEnv();
  if (!emailEnabled()) return false;
  const support = await supportAddress();
  const { subject, html, text } = renderEmail({ supportEmail: support, ...message });
  const headers = message.unsubscribeUrl
    ? { "List-Unsubscribe": `<${message.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
    : undefined;
  try {
    if (env.EMAIL) {
      await env.EMAIL.send({ to: message.to, from: sender(env), replyTo: support, subject, html, text, ...(headers ? { headers } : {}) });
      return true;
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `${sender(env).name} <${sender(env).email}>`, to: [message.to], reply_to: support, subject, html, text, ...(headers ? { headers } : {}) }),
    });
    if (!response.ok) console.error("email_send_failed", response.status, await response.text());
    return response.ok;
  } catch (error) {
    console.error("email_send_failed", error?.code ?? "", error?.message ?? error);
    return false;
  }
}

// Base URL of links in emails: APP_URL (e.g. https://fintexcapital.vip once the domain is attached), else the
// origin of the request that triggers the email.
export function appUrl(request, path) {
  const base = getEnv().APP_URL || (request ? new URL(request.url).origin : "") || "https://fintex.pages.dev";
  return `${base.replace(/\/$/, "")}${path}`;
}

// Links from background jobs (cron, webhooks) where the request origin may be internal.
export async function linkTo(path) {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return appUrl(getRequest(), path);
  } catch {
    return appUrl(null, path);
  }
}

// ---- Unsubscribe tokens (marketing) -----------------------------------------------------------------

async function hmac(value) {
  const secret = getEnv().VAULT_KEY || getEnv().DATABASE_URL || "fintex";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`unsubscribe:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function unsubscribeUrl(userId, base) {
  const token = await hmac(userId);
  return `${(base || (await linkTo(""))).replace(/\/$/, "")}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=${token}`;
}

export async function verifyUnsubscribe(userId, token) {
  if (!userId || !token) return false;
  const expected = await hmac(userId);
  if (expected.length !== token.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ token.charCodeAt(index);
  return diff === 0;
}
