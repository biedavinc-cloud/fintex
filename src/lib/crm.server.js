// Outbound CRM sync (Zapier, Make, HubSpot workflow or any webhook endpoint).
// Fire-and-forget: a CRM outage never blocks a client operation.

export const CRM_EVENTS = [
  "client.profile_completed",
  "kyc.submitted",
  "kyc.approved",
  "kyc.rejected",
  "deposit.requested",
  "deposit.completed",
  "withdrawal.requested",
  "withdrawal.completed",
  "trade.first",
];

export async function getPlatformSettings(base44) {
  const service = base44.asServiceRole ?? base44;
  const result = await service.entities.PlatformSetting.list("-created_date", 1);
  return (Array.isArray(result) ? result : result?.items ?? [])[0] ?? null;
}

export async function dispatchCrmEvent(base44, event, payload = {}) {
  try {
    const service = base44.asServiceRole ?? base44;
    const settings = await getPlatformSettings(base44);
    if (!settings?.crm_enabled || !settings?.crm_webhook_url) return false;

    const allowed = (settings.crm_events || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (allowed.length && !allowed.includes(event)) return false;

    const response = await fetch(settings.crm_webhook_url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "fintex-capital",
        event,
        occurred_at: new Date().toISOString(),
        ...payload,
      }),
    });

    await service.entities.PlatformSetting.update(settings.id, {
      crm_last_at: new Date().toISOString(),
      crm_last_status: response.ok ? `OK ${response.status}` : `Erreur ${response.status}`,
    });
    return response.ok;
  } catch (error) {
    return false;
  }
}