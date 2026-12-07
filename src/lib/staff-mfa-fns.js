// Mandatory second factor for the back-office. A staff member signs in with the password, then proves the
// authenticator code: only then does the session become an administrator session (see lib/auth.server.js).
// First sign-in: the authenticator is enrolled (QR code / key), confirmed by a first valid code.
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function server() {
  const [db, auth, totp] = await Promise.all([
    import("@/lib/db.server"),
    import("@/lib/auth.server"),
    import("@/lib/totp.server"),
  ]);
  return { ...db, ...auth, ...totp };
}

function assertPendingStaff(user, PENDING_MFA) {
  if (user.role !== PENDING_MFA && user.role !== "admin") throw fail("Réservé à l'équipe Fintex.", 403);
}

// State of the second factor for the signed-in staff member; prepares an enrollment if there is none.
export const getStaffMfa = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const s = await server();
    assertPendingStaff(context.user, s.PENDING_MFA);
    const row = await s.queryOne("select data->'mfa' as mfa from app_users where id = $1", [context.user.id]);
    const mfa = row?.mfa ?? {};
    if (mfa.enrolled_at) return { enrolled: true, verified: context.user.role === "admin" };
    // Enrollment: a new secret is kept (encrypted) as pending until a first code confirms it.
    let secret;
    if (mfa.pending) {
      secret = await s.openTotp(context.user.id, mfa.pending);
    } else {
      secret = s.newTotpSecret();
      const sealed = await s.sealTotp(context.user.id, secret);
      await s.query(
        "update app_users set data = jsonb_set(data, '{mfa}', $2::jsonb, true), updated_date = now() where id = $1",
        [context.user.id, JSON.stringify({ pending: sealed })]
      );
    }
    return { enrolled: false, secret, uri: s.totpUri(secret, context.user.email) };
  });

// Checks the 6-digit code: confirms the enrollment if needed and turns this session into a staff session.
export const verifyStaffMfa = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ code: z.string().min(6).max(10) }))
  .handler(async ({ data, context }) => {
    const s = await server();
    assertPendingStaff(context.user, s.PENDING_MFA);
    const key = `mfa:${context.user.id}`;
    if (await s.tooManyAttempts(key, 5, 15)) throw fail("Trop de codes erronés. Réessayez dans 15 minutes.", 429);
    const row = await s.queryOne("select data->'mfa' as mfa from app_users where id = $1", [context.user.id]);
    const mfa = row?.mfa ?? {};
    const sealed = mfa.enrolled_at ? mfa.secret : mfa.pending;
    if (!sealed) throw fail("Aucun authentificateur à vérifier : rechargez la page.", 409);
    const secret = await s.openTotp(context.user.id, sealed);
    const step = await s.verifyTotp(secret, data.code);
    // A code is valid once: replaying the last accepted code is refused.
    if (step === null || (mfa.last_step && step <= mfa.last_step)) {
      await s.recordAttempt(key);
      throw fail("Code incorrect ou expiré.", 401);
    }
    await s.clearAttempts(key);
    const next = mfa.enrolled_at
      ? { ...mfa, last_step: step }
      : { secret: sealed, enrolled_at: new Date().toISOString(), last_step: step };
    await s.query("update app_users set data = jsonb_set(data, '{mfa}', $2::jsonb, true), updated_date = now() where id = $1", [
      context.user.id,
      JSON.stringify(next),
    ]);
    await s.markSessionMfa(getRequest());
    await s.audit(context.user, mfa.enrolled_at ? "staff.mfa_verified" : "staff.mfa_enrolled", context.user.id, {});
    return { ok: true };
  });

// Super admin: resets a staff member's authenticator (lost phone) and closes all of their sessions.
export const resetStaffMfa = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ userId: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    const s = await server();
    if (context.user.role !== "admin" || context.user.staff_role !== "super_admin") throw fail("Réservé au super administrateur.", 403);
    if (data.userId === context.user.id) throw fail("Vous ne pouvez pas réinitialiser votre propre authentificateur.", 400);
    await s.query("update app_users set data = data - 'mfa', updated_date = now() where id = $1 and role = 'admin'", [data.userId]);
    await s.destroyUserSessions(data.userId);
    await s.audit(context.user, "staff.mfa_reset", data.userId, {});
    return { ok: true };
  });
