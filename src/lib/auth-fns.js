// Authentication server functions: e-mail + password accounts, sessions in an HttpOnly cookie.
import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import {
  SESSION_COOKIE,
  clearAttempts,
  createSession,
  destroySession,
  destroyUserSessions,
  publicUser,
  readCookie,
  recordAttempt,
  sessionCookieOptions,
  tooManyAttempts,
} from "@/lib/auth.server";
import { consumeCode, consumeLinkToken, issueCode, issueLinkToken } from "@/lib/auth-tokens.server";
import { hashPassword, sha256, verifyPassword } from "@/lib/crypto.server";
import { audit, query, queryOne } from "@/lib/db.server";
import { appUrl, emailEnabled, sendEmail } from "@/lib/email.server";
import { toUser } from "@/lib/entities.server";
import { normalizePhone } from "@/lib/phone";


const EMAIL = z.string().trim().toLowerCase().email().max(160);
const PASSWORD = z
  .string()
  .min(8, "Le mot de passe doit contenir au moins 8 caractères.")
  .max(128)
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), "Le mot de passe doit contenir des lettres et des chiffres.");

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// remember = false: browser-session cookie and a 24 h server session; true: 30 days.
async function startSession(userId, { remember = true } = {}) {
  const request = getRequest();
  const token = await createSession(userId, request, { remember });
  const options = sessionCookieOptions(request);
  if (!remember) delete options.maxAge;
  setCookie(SESSION_COOKIE, token, options);
}

const TURNSTILE = z.string().max(2048).optional();

// Public Turnstile configuration for the auth forms (null while not configured).
export const getTurnstileConfig = createServerFn({ method: "GET" }).handler(async () => {
  const { turnstileSiteKey } = await import("@/lib/turnstile.server");
  return { siteKey: turnstileSiteKey() };
});

async function human(token, action) {
  const { assertHuman } = await import("@/lib/turnstile.server");
  await assertHuman(token, action, getRequest());
}

async function sendVerificationCode(user) {
  const code = await issueCode(user.id, "verify_email", 15);
  return sendEmail({
    to: user.email,
    subject: `${code} · votre code de vérification Fintex Capital`,
    title: "Vérifiez votre adresse e-mail",
    preheader: "Votre code de vérification est valable 15 minutes.",
    eyebrow: "Sécurité du compte",
    lines: [
      "Saisissez ce code pour confirmer votre adresse e-mail et activer votre compte Fintex Capital.",
      "Vous pouvez aussi confirmer votre adresse en un clic avec le bouton ci-dessous.",
    ],
    code,
    codeHint: "Valable 15 minutes · usage unique",
    cta: {
      label: "Vérifier mon adresse e-mail",
      url: appUrl(getRequest(), `/verify-email?email=${encodeURIComponent(user.email)}&code=${code}`),
    },
    note: "Vous n'êtes pas à l'origine de cette demande ? Ignorez cet e-mail : aucun compte ne sera activé sans ce code.",
  });
}

// Sent once the email address is verified.
async function sendWelcomeEmail(row) {
  const first = (row.full_name ?? "").split(" ")[0];
  return sendEmail({
    to: row.email,
    subject: "Bienvenue chez Fintex Capital",
    title: first ? `Bienvenue, ${first}` : "Bienvenue chez Fintex Capital",
    preheader: "Votre compte est actif : compte démo de $10,000 et bonus de bienvenue sur votre premier dépôt.",
    eyebrow: "Bienvenue",
    lines: [
      "Votre compte Fintex Capital est actif. Plus de 60 instruments CFD (Forex, indices, métaux, énergies, crypto, actions US) vous attendent sur une plateforme rapide, en web et sur mobile.",
      "Entraînez-vous sans risque sur votre compte démo crédité de **$10,000 virtuels**, puis passez au réel quand vous êtes prêt.",
      "Votre premier dépôt confirmé reçoit automatiquement un **bonus de bienvenue** : jusqu'à 50 % en crypto (USDT).",
    ],
    rows: [
      ["Compte démo", "$10,000 virtuels"],
      ["Dépôt minimum", "$200"],
      ["Bonus de bienvenue", "50 % crypto · 20 % autres moyens"],
    ],
    cta: { label: "Accéder à mon espace", url: appUrl(getRequest(), "/onboarding") },
    note: "Les CFD comportent un risque élevé de perte en capital : ne tradez que des fonds que vous pouvez vous permettre de perdre.",
  });
}

const clientIp = () => getRequest()?.headers?.get("cf-connecting-ip") ?? "unknown";

export const getMe = createServerFn({ method: "GET" }).handler(async ({ context }) => publicUser(context.sessionUser));

export const register = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: EMAIL,
      password: PASSWORD,
      full_name: z.string().trim().min(2).max(120),
      country: z.string().trim().max(60).optional(),
      phone: z.string().trim().max(30).optional(),
      ref_code: z.string().trim().max(16).optional(),
      turnstile: TURNSTILE,
    })
  )
  .handler(async ({ data }) => {
    const phone = normalizePhone(data.phone, data.country);
    if (!phone.ok) throw fail(phone.message, 400);
    data = { ...data, phone: phone.e164 };
    await human(data.turnstile, "signup");
    const ipKey = `register:${clientIp()}`;
    if (await tooManyAttempts(ipKey, 10, 60)) throw fail("Trop de tentatives. Réessayez dans une heure.", 429);
    await recordAttempt(ipKey);

    const existing = await queryOne("select * from app_users where email = $1", [data.email]);
    if (existing) {
      if (!existing.email_verified && emailEnabled()) {
        await sendVerificationCode(existing);
        return { verify: true, email: data.email };
      }
      throw fail("Un compte existe déjà avec cette adresse e-mail. Connectez-vous.", 409);
    }

    const verifyByEmail = emailEnabled();
    const row = await queryOne(
      `insert into app_users (email, password_hash, full_name, email_verified, data)
       values ($1, $2, $3, $4, $5::jsonb) returning *`,
      [
        data.email,
        await hashPassword(data.password),
        data.full_name,
        !verifyByEmail,
        JSON.stringify({ country: data.country ?? "", phone: data.phone ?? "" }),
      ]
    );
    const user = toUser(row);
    // Partner programme: the code typed in the form wins over the referral link cookie. Attribution is final.
    const typed = data.ref_code?.trim();
    const linked = readCookie(getRequest(), "fx_ref");
    if (typed || linked) {
      const { attributeReferral } = await import("@/lib/partners.server");
      try {
        const done = typed ? await attributeReferral(user.id, { code: typed, source: "code", ip: clientIp() }) : null;
        if (!done && linked) await attributeReferral(user.id, { code: linked, source: "link", ip: clientIp() });
      } catch (error) {
        console.error("partner_attribution", error?.message ?? error);
      }
    }
    const { dispatchCrmEvent } = await import("@/lib/crm.server");
    await dispatchCrmEvent(null, "client.registered", { client_id: user.id, source: { country: data.country ?? "", phone: data.phone ?? "" } });
    if (verifyByEmail) {
      await sendVerificationCode(user);
      return { verify: true, email: user.email };
    }
    await startSession(user.id);
    return { signedIn: true };
  });

export const verifyEmail = createServerFn({ method: "POST" })
  .validator(z.object({ email: EMAIL, code: z.string().trim().regex(/^\d{6}$/) }))
  .handler(async ({ data }) => {
    const row = await queryOne("select * from app_users where email = $1 and disabled = false", [data.email]);
    if (!row || !(await consumeCode(row.id, "verify_email", data.code))) {
      throw fail("Code invalide ou expiré. Demandez un nouveau code.");
    }
    await query("update app_users set email_verified = true, updated_date = now() where id = $1", [row.id]);
    await sendWelcomeEmail(row).catch(() => null);
    await startSession(row.id);
    return { signedIn: true };
  });

export const resendVerification = createServerFn({ method: "POST" })
  .validator(z.object({ email: EMAIL }))
  .handler(async ({ data }) => {
    const key = `resend:${data.email}`;
    if (await tooManyAttempts(key, 5, 30)) throw fail("Trop de demandes. Réessayez plus tard.", 429);
    await recordAttempt(key);
    const row = await queryOne("select * from app_users where email = $1 and email_verified = false", [data.email]);
    if (row) await sendVerificationCode(toUser(row));
    return { ok: true };
  });

export const login = createServerFn({ method: "POST" })
  .validator(z.object({ email: EMAIL, password: z.string().min(1).max(128), remember: z.boolean().optional(), turnstile: TURNSTILE }))
  .handler(async ({ data }) => {
    await human(data.turnstile, "login");
    const emailKey = `login:${data.email}`;
    const ipKey = `login-ip:${clientIp()}`;
    if ((await tooManyAttempts(emailKey, 8, 15)) || (await tooManyAttempts(ipKey, 30, 15))) {
      throw fail("Trop de tentatives de connexion. Réessayez dans 15 minutes.", 429);
    }
    const row = await queryOne("select * from app_users where email = $1", [data.email]);
    const valid = row && !row.disabled && (await verifyPassword(data.password, row.password_hash));
    if (!valid) {
      await recordAttempt(emailKey);
      await recordAttempt(ipKey);
      throw fail("E-mail ou mot de passe incorrect.", 401);
    }
    await clearAttempts(emailKey);
    if (!row.email_verified && emailEnabled()) {
      await sendVerificationCode(toUser(row));
      return { verify: true, email: row.email };
    }
    await startSession(row.id, { remember: data.remember !== false });
    return { signedIn: true };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const request = getRequest();
  await destroySession(readCookie(request, SESSION_COOKIE));
  deleteCookie(SESSION_COOKIE, { path: "/" });
  return { ok: true };
});

export const requestPasswordReset = createServerFn({ method: "POST" })
  .validator(z.object({ email: EMAIL, turnstile: TURNSTILE }))
  .handler(async ({ data }) => {
    await human(data.turnstile, "reset");
    if (!emailEnabled()) return { ok: true, emailEnabled: false };
    const key = `reset:${data.email}`;
    if (await tooManyAttempts(key, 5, 60)) return { ok: true, emailEnabled: true };
    await recordAttempt(key);
    const row = await queryOne("select * from app_users where email = $1 and disabled = false", [data.email]);
    if (row) {
      const token = await issueLinkToken(row.id, "reset_password", 1);
      await sendEmail({
        to: row.email,
        subject: "Réinitialisation de votre mot de passe Fintex Capital",
        title: "Réinitialiser votre mot de passe",
        preheader: "Lien valable 1 heure.",
        eyebrow: "Sécurité du compte",
        lines: ["Une réinitialisation du mot de passe a été demandée pour votre compte. Choisissez un nouveau mot de passe avec le bouton ci-dessous : le lien est valable 1 heure."],
        cta: { label: "Choisir un nouveau mot de passe", url: appUrl(getRequest(), `/reset-password?token=${encodeURIComponent(token)}`) },
        note: "Vous n'êtes pas à l'origine de cette demande ? Ignorez cet e-mail : votre mot de passe reste inchangé.",
      });
    }
    return { ok: true, emailEnabled: true };
  });

// Passwordless sign-in: a single-use link valid 15 minutes, sent by email. The answer is the same whether the
// address exists or not (no account enumeration). Staff accounts still go through their second factor.
export const requestMagicLink = createServerFn({ method: "POST" })
  .validator(z.object({ email: EMAIL, returnTo: z.string().max(300).optional(), turnstile: TURNSTILE }))
  .handler(async ({ data }) => {
    await human(data.turnstile, "magic_link");
    if (!emailEnabled()) return { ok: true, emailEnabled: false };
    const ipKey = `magic:${clientIp()}`;
    const key = `magic:${data.email}`;
    if ((await tooManyAttempts(key, 5, 60)) || (await tooManyAttempts(ipKey, 20, 60))) return { ok: true, emailEnabled: true };
    await recordAttempt(key);
    await recordAttempt(ipKey);
    const row = await queryOne("select * from app_users where email = $1 and disabled = false", [data.email]);
    if (row) {
      const token = await issueLinkToken(row.id, "magic_login", 0.25);
      const back = data.returnTo && data.returnTo.startsWith("/") && !data.returnTo.startsWith("//") ? `&returnTo=${encodeURIComponent(data.returnTo)}` : "";
      const request = getRequest();
      const ip = request?.headers?.get("cf-connecting-ip") ?? "";
      const where = [request?.cf?.city, request?.cf?.country].filter(Boolean).join(", ");
      await sendEmail({
        to: row.email,
        subject: "Votre lien de connexion Fintex Capital",
        title: "Connectez-vous en un clic",
        preheader: "Lien sécurisé, valable 15 minutes, utilisable une seule fois.",
        eyebrow: "Connexion sécurisée",
        lines: [
          row.full_name ? `Bonjour ${row.full_name.split(" ")[0]},` : "Bonjour,",
          "Cliquez sur le bouton ci-dessous pour accéder à votre espace Fintex Capital, sans mot de passe. Le lien est valable 15 minutes et ne fonctionne qu'une seule fois.",
        ],
        cta: { label: "Se connecter à Fintex Capital", url: appUrl(request, `/magic-link?token=${encodeURIComponent(token)}${back}`) },
        rows: [
          ["Demandé le", new Date().toUTCString().replace("GMT", "UTC")],
          ...(where ? [["Lieu approximatif", where]] : []),
          ...(ip ? [["Adresse IP", ip]] : []),
        ],
        note: "Vous n'êtes pas à l'origine de cette demande ? Ignorez cet e-mail : personne ne peut se connecter sans ce lien. Ne le transférez à personne.",
      });
    }
    return { ok: true, emailEnabled: true };
  });

export const consumeMagicLink = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(10).max(220) }))
  .handler(async ({ data }) => {
    const used = await consumeLinkToken(data.token, ["magic_login"]);
    if (!used) throw fail("Ce lien de connexion est invalide, déjà utilisé ou expiré. Demandez-en un nouveau.");
    const row = await queryOne("select id, disabled from app_users where id = $1", [used.user_id]);
    if (!row || row.disabled) throw fail("Ce compte est indisponible.", 403);
    await query("update app_users set email_verified = true, last_login_at = now(), updated_date = now() where id = $1", [row.id]);
    await audit({ id: row.id }, "auth.magic_link", row.id);
    await startSession(row.id);
    return { signedIn: true };
  });

export const resetPassword = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(10).max(220), password: PASSWORD }))
  .handler(async ({ data }) => {
    const used = await consumeLinkToken(data.token, ["reset_password", "invite"]);
    if (!used) throw fail("Ce lien est invalide ou a expiré. Demandez un nouveau lien.");
    await query("update app_users set password_hash = $2, email_verified = true, updated_date = now() where id = $1", [
      used.user_id,
      await hashPassword(data.password),
    ]);
    await destroyUserSessions(used.user_id);
    await audit({ id: used.user_id }, used.purpose === "invite" ? "auth.invite_accepted" : "auth.password_reset", used.user_id);
    return { ok: true };
  });

export const changePassword = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ current: z.string().min(1).max(128), next: PASSWORD }))
  .handler(async ({ data, context }) => {
    const row = await queryOne("select password_hash from app_users where id = $1", [context.user.id]);
    if (!(await verifyPassword(data.current, row?.password_hash))) throw fail("Mot de passe actuel incorrect.", 401);
    await query("update app_users set password_hash = $2, updated_date = now() where id = $1", [
      context.user.id,
      await hashPassword(data.next),
    ]);
    await destroyUserSessions(context.user.id, readCookie(getRequest(), SESSION_COOKIE));
    await audit(context.user, "auth.password_changed", context.user.id);
    return { ok: true };
  });

export const signOutEverywhere = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    await destroyUserSessions(context.user.id, readCookie(getRequest(), SESSION_COOKIE));
    return { ok: true };
  });

// Fields a client may change on their own user record. Role and staff role are never accepted here.
export const updateMe = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z
      .object({
        full_name: z.string().trim().min(2).max(120).optional(),
        phone: z.string().trim().max(30).optional(),
        country: z.string().trim().max(60).optional(),
        risk_per_trade: z.number().min(0).max(100).optional(),
        max_daily_loss: z.number().min(0).max(1000000).optional(),
        default_sl_pips: z.number().min(0).max(5000).optional(),
        default_tp_pips: z.number().min(0).max(5000).optional(),
        preferred_asset: z.enum(["Forex", "Indices", "Metals", "Energies", "Crypto", "Stocks"]).optional(),
        trading_experience: z.enum(["Débutant", "Intermédiaire", "Avancé", "Professionnel"]).optional(),
        notify_on_open: z.boolean().optional(),
        notify_on_close: z.boolean().optional(),
        notify_email: z.boolean().optional(),
        confirm_orders: z.boolean().optional(),
      })
      .strict()
  )
  .handler(async ({ data, context }) => {
    if (data.phone !== undefined) {
      const phone = normalizePhone(data.phone, data.country ?? context.user.country);
      if (!phone.ok) throw fail(phone.message, 400);
      data = { ...data, phone: phone.e164 };
    }
    const user = await context.getDb().asServiceRole.entities.User.update(context.user.id, data);
    return publicUser(user);
  });

// The caller's open sessions (device, IP, dates); the current one is flagged.
export const listMySessions = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const current = readCookie(getRequest(), SESSION_COOKIE);
    const currentHash = current ? await sha256(current) : null;
    const rows = await query(
      "select token_hash, created_at, expires_at, ip, user_agent from sessions where user_id = $1 and expires_at > now() order by created_at desc limit 20",
      [context.user.id]
    );
    return rows.map((row) => ({
      current: row.token_hash === currentHash,
      created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
      ip: row.ip,
      user_agent: row.user_agent,
    }));
  });
