// Turns any error into a sentence a client can read. Server-side validation errors arrive as the raw JSON
// list of failed checks: never show that, show a plain message instead.
export const INVALID_INPUT = "Certaines informations sont invalides. Vérifiez le formulaire et réessayez.";

export function cleanErrorMessage(message, fallback = INVALID_INPUT) {
  if (message == null) return fallback;
  const text = typeof message === "string" ? message.trim() : message?.message ? String(message.message).trim() : null;
  if (text === null) return message;
  if (!text) return fallback;
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      JSON.parse(text);
      return fallback;
    } catch {
      return text;
    }
  }
  return text;
}
