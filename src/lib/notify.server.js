// In-app notifications. Created server-side (service role) so the recipient is stored on `user_id` regardless
// of who triggered the event. Important ones (payments, KYC, account, bonus) are also sent as a branded email,
// unless the client turned email notifications off (Paramètres > notify_email).
const EMAIL_CATEGORIES = new Set(["payment", "kyc", "account", "bonus", "security"]);

export async function notifyUser(db, userId, { title, message, category = "system", severity = "info", link = "", email, cta, rows, highlight }) {
  if (!userId || !title) return null;
  let record = null;
  try {
    let service = db?.asServiceRole ?? db;
    if (!service) service = (await import("@/lib/entities.server")).createStore({ service: true });
    record = await service.entities.Notification.create({
      user_id: userId,
      title,
      message,
      category,
      severity,
      link,
      read: false,
    });
  } catch (error) {
    console.error("notify_failed", error?.message ?? error);
  }
  if (email ?? EMAIL_CATEGORIES.has(category)) {
    await emailNotification(userId, { title, message, link, severity, cta, rows, highlight }).catch((error) =>
      console.error("notify_email_failed", error?.message ?? error)
    );
  }
  return record;
}

async function emailNotification(userId, { title, message, link, severity, cta, rows, highlight }) {
  const { emailEnabled, sendEmail, linkTo } = await import("@/lib/email.server");
  if (!emailEnabled()) return false;
  const { queryOne } = await import("@/lib/db.server");
  const user = await queryOne("select email, full_name, data, disabled from app_users where id = $1", [userId]);
  if (!user?.email || user.disabled || user.data?.notify_email === false) return false;
  const accent = severity === "warning" || severity === "error" ? "#F59E0B" : "#10B981";
  return sendEmail({
    to: user.email,
    subject: title,
    title,
    preheader: message,
    lines: [user.full_name ? `Bonjour ${user.full_name.split(" ")[0]},` : "Bonjour,", message],
    highlight,
    rows,
    cta: cta ?? (link ? { label: "Ouvrir mon espace", url: await linkTo(link) } : null),
    accent,
  });
}
