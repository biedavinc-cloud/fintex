// Email marketing: campaigns written in the back-office are sent to a client segment in small batches by the
// background sweep (no request ever sends thousands of emails at once), with a one-click unsubscribe link
// (List-Unsubscribe header too). Clients who unsubscribed (app_users.data.marketing_opt_out) are never mailed.
import { query, queryOne } from "@/lib/db.server";
import { emailEnabled, linkTo, sendEmail, unsubscribeUrl, verifyUnsubscribe } from "@/lib/email.server";

export const SEGMENTS = {
  all: { label: "Tous les clients", where: "true" },
  funded: {
    label: "Clients ayant déposé",
    where: "exists (select 1 from records o where o.entity = 'PaymentOrder' and o.created_by_id = u.id and o.data->>'type' = 'deposit' and o.data->>'status' = 'completed')",
  },
  unfunded: {
    label: "Inscrits sans dépôt",
    where: "not exists (select 1 from records o where o.entity = 'PaymentOrder' and o.created_by_id = u.id and o.data->>'type' = 'deposit' and o.data->>'status' = 'completed')",
  },
  demo: {
    label: "Utilisateurs du compte démo",
    where: "exists (select 1 from records a where a.entity = 'TradingAccount' and a.created_by_id = u.id and a.data->>'account_type' = 'demo')",
  },
  kyc_pending: {
    label: "KYC non validé",
    where: "coalesce((select p.data->>'kyc_status' from records p where p.entity = 'ClientProfile' and p.created_by_id = u.id limit 1), 'not_started') <> 'approved'",
  },
  inactive: {
    label: "Inactifs depuis 30 jours",
    where: "coalesce((u.data->>'last_seen_at')::timestamptz, u.created_date) < now() - interval '30 days'",
  },
};

const BASE_WHERE = "u.role = 'user' and u.disabled = false and coalesce((u.data->>'marketing_opt_out')::boolean, false) = false";

export async function segmentSize(segment) {
  const where = SEGMENTS[segment]?.where ?? "false";
  const row = await queryOne(`select count(*)::int as n from app_users u where ${BASE_WHERE} and ${where}`);
  return row?.n ?? 0;
}

export function campaignMessage(campaign, recipient, unsubscribe) {
  const first = (recipient.full_name ?? "").split(" ")[0];
  const greeting = campaign.greeting !== false ? [`${campaign.lang === "en" ? "Hello" : "Bonjour"}${first ? ` ${first}` : ""},`] : [];
  return {
    to: recipient.email,
    subject: campaign.subject,
    title: campaign.title || campaign.subject,
    preheader: campaign.preheader || "",
    eyebrow: campaign.eyebrow || "",
    lines: [...greeting, ...String(campaign.body ?? "").split(/\n{2,}/).map((line) => line.trim()).filter(Boolean)],
    highlight: campaign.highlight_value ? { label: campaign.highlight_label || "", value: campaign.highlight_value, hint: campaign.highlight_hint || "" } : null,
    cta: campaign.cta_url ? { label: campaign.cta_label || "Découvrir", url: campaign.cta_url } : null,
    unsubscribeUrl: unsubscribe,
    translateContent: false,
    lang: campaign.lang === "fr" ? "fr" : "en",
    accent: campaign.accent || undefined,
  };
}

// One batch of every campaign being sent; called by the sweep. Returns how many emails went out.
export async function processCampaigns({ batch = 10 } = {}) {
  if (!emailEnabled()) return 0;
  const campaigns = await query(
    "select id, data from records where entity = 'EmailCampaign' and data->>'status' = 'sending' order by created_date limit 2"
  );
  let sent = 0;
  for (const row of campaigns) {
    const campaign = row.data;
    // "list": a campaign sent to named clients only (emails chosen by the desk), same rules otherwise.
    const listed = campaign.segment === "list" ? (Array.isArray(campaign.emails) ? campaign.emails.map((email) => String(email).toLowerCase()) : []) : null;
    const where = listed ? "lower(u.email) = any($3::text[])" : SEGMENTS[campaign.segment]?.where ?? "false";
    const recipients = await query(
      `select u.id, u.email, u.full_name from app_users u where ${BASE_WHERE} and ${where} and u.id > $1 order by u.id limit $2`,
      listed ? [campaign.cursor ?? "", batch, listed] : [campaign.cursor ?? "", batch]
    );
    const base = await linkTo("");
    let delivered = 0;
    let failed = 0;
    for (const recipient of recipients) {
      const ok = await sendEmail(campaignMessage(campaign, recipient, await unsubscribeUrl(recipient.id, base)));
      if (ok) delivered += 1;
      else failed += 1;
    }
    sent += delivered;
    const done = recipients.length < batch;
    await query(
      `update records set updated_date = now(), data = data || jsonb_build_object(
          'cursor', $2::text, 'sent_count', coalesce((data->>'sent_count')::int, 0) + $3,
          'failed_count', coalesce((data->>'failed_count')::int, 0) + $4,
          'status', case when $5 then 'sent' else 'sending' end,
          'finished_at', case when $5 then now()::text else null end)
        where id = $1`,
      [row.id, recipients.length ? recipients[recipients.length - 1].id : campaign.cursor ?? "", delivered, failed, done]
    );
  }
  return sent;
}

const page = (title, text) =>
  new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;background:#EEF2F6;font-family:-apple-system,Segoe UI,Inter,Arial,sans-serif">
<div style="max-width:520px;margin:60px auto;background:#fff;border-radius:16px;padding:32px;text-align:center">
<div style="font-weight:800;font-size:16px;color:#0B1220">FINTEX <span style="color:#10B981">CAPITAL</span></div>
<h1 style="font-size:20px;color:#0B1220;margin:22px 0 10px">${title}</h1><p style="color:#475569;font-size:14px;line-height:1.6">${text}</p>
<a href="/" style="display:inline-block;margin-top:14px;color:#10B981;font-weight:700;text-decoration:none">fintexcapital.vip</a></div></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );

// GET (link in the email) or POST (one-click, RFC 8058).
export async function handleUnsubscribe(request) {
  const url = new URL(request.url);
  const userId = url.searchParams.get("u") ?? "";
  const token = url.searchParams.get("t") ?? "";
  if (!(await verifyUnsubscribe(userId, token))) return page("Lien invalide", "Ce lien de désabonnement n'est pas valide ou a été modifié.");
  await query(
    `update app_users set data = coalesce(data, '{}'::jsonb) || jsonb_build_object('marketing_opt_out', true, 'marketing_opt_out_at', now()::text) where id = $1`,
    [userId]
  );
  const { dispatchCrmEvent } = await import("@/lib/crm.server");
  await dispatchCrmEvent(null, "client.updated", { client_id: userId, marketing_opt_out: true });
  return page(
    "Désabonnement confirmé · Unsubscribed",
    "Vous ne recevrez plus nos e-mails marketing. Les e-mails liés à votre compte (sécurité, paiements) continuent.<br><br>You will no longer receive marketing emails. Account emails (security, payments) continue."
  );
}
