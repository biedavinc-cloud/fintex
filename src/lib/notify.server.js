// In-app notifications. Created server-side (service role) so the recipient is
// stored on `user_id` regardless of who triggered the event.
export async function notifyUser(db, userId, { title, message, category = "system", severity = "info", link = "" }) {
  if (!userId || !title) return null;
  try {
    const service = db.asServiceRole ?? db;
    return await service.entities.Notification.create({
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
    return null;
  }
}