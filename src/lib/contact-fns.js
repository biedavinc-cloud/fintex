// Public customer-service details (back-office > Paramètres > Service client), shown on the site, the
// platform and in emails. No sign-in needed: only these display fields are returned.
import { createServerFn } from "@tanstack/react-start";

export const DEFAULT_CONTACT = {
  support_email: "support@fintexcapital.vip",
  support_phone: "",
  support_whatsapp: "",
  support_hours: "Lun–ven · 09:00–18:00 (GMT+4)",
  office_address: "Limassol, Chypre",
};

export const getPublicContact = createServerFn({ method: "GET" }).handler(async () => {
  const { getPlatformSettings } = await import("@/lib/crm.server");
  const settings = (await getPlatformSettings(null).catch(() => null)) ?? {};
  const pick = (key) => (typeof settings[key] === "string" && settings[key].trim() ? settings[key].trim() : DEFAULT_CONTACT[key]);
  return Object.fromEntries(Object.keys(DEFAULT_CONTACT).map((key) => [key, pick(key)]));
});
