// In-app notifications. Created server-side (service role) so the recipient is
// stored on `user_id` regardless of who triggered the event.
export async function notifyUser(base44, userId, { title, message, category = "system", severity = "info", link = "" }) {
  if (!userId || !title) return null;
  try {
    const service = base44.asServiceRole ?? base44;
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
    return null;
  }
}