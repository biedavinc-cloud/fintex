import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const STAFF_ROLES = ["super_admin", "admin", "finance", "compliance", "support"];

const STAFF_ROLE = z.enum(["super_admin", "admin", "finance", "compliance", "support"]);

function assertStaff(context) {
  if (context.user?.role !== "admin") {
    throw Object.assign(new Error("Accès réservé aux administrateurs"), { status: 403 });
  }
}

// User records are read through list(): it is the operation the SDK guarantees on User.
async function getUser(service, userId) {
  const users = asList(await service.entities.User.list("-created_date", 300));
  return users.find((user) => user.id === userId) ?? null;
}

// Only a super admin manages the team. The role is re-read server-side: the session
// copy of the user is never trusted for a privilege decision.
async function currentStaffRole(service, userId) {
  const user = await getUser(service, userId);
  return user?.staff_role ?? null;
}

async function assertSuperAdmin(context, service) {
  assertStaff(context);
  const role = await currentStaffRole(service, context.user.id);
  if (role !== "super_admin") {
    throw Object.assign(new Error("Action réservée aux super administrateurs"), { status: 403 });
  }
}

const staffList = (users) => users.filter((user) => user.role === "admin");

// The desk always needs at least two super admins. Bootstrap: when no admin carries the
// super_admin role yet, the oldest admin account becomes one so the desk is never locked out.
async function ensureBootstrap(service) {
  const staff = staffList(asList(await service.entities.User.list("-created_date", 300)));
  if (staff.some((user) => user.staff_role === "super_admin")) return staff;
  const oldest = [...staff].sort(
    (a, b) => new Date(a.created_date ?? 0).getTime() - new Date(b.created_date ?? 0).getTime()
  )[0];
  if (!oldest) return staff;
  await service.entities.User.update(oldest.id, { staff_role: "super_admin" });
  return staff.map((user) => (user.id === oldest.id ? { ...user, staff_role: "super_admin" } : user));
}

const superAdminCount = (staff) => staff.filter((user) => user.staff_role === "super_admin").length;

export const listStaff = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertStaff(context);
    const service = context.getBase44().asServiceRole;
    const staff = await ensureBootstrap(service);
    const me = staff.find((user) => user.id === context.user.id);
    return {
      staff: staff.map((user) => ({
        id: user.id,
        email: user.email,
        full_name: user.full_name ?? "",
        staff_role: user.staff_role ?? "admin",
        created_date: user.created_date,
        is_self: user.id === context.user.id,
      })),
      super_admins: superAdminCount(staff),
      my_role: me?.staff_role ?? null,
      can_manage: me?.staff_role === "super_admin",
    };
  });

export const setStaffRole = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ userId: z.string().min(1), staff_role: STAFF_ROLE }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    await assertSuperAdmin(context, service);

    const target = await getUser(service, data.userId);
    if (!target || target.role !== "admin") throw new Error("Ce membre ne fait pas partie du back-office.");
    if (target.staff_role === data.staff_role) return { ok: true };

    const staff = await ensureBootstrap(service);
    const supers = superAdminCount(staff);
    if (target.staff_role === "super_admin" && data.staff_role !== "super_admin" && supers <= 2) {
      throw new Error("Au moins deux super administrateurs doivent rester actifs. Nommez un autre super administrateur d'abord.");
    }

    await service.entities.User.update(target.id, { staff_role: data.staff_role });
    return { ok: true };
  });

export const removeStaff = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ userId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    await assertSuperAdmin(context, service);
    if (data.userId === context.user.id) throw new Error("Vous ne pouvez pas retirer votre propre accès.");

    const target = await getUser(service, data.userId);
    if (!target || target.role !== "admin") throw new Error("Ce membre ne fait pas partie du back-office.");

    const staff = await ensureBootstrap(service);
    const supers = superAdminCount(staff);
    if (target.staff_role === "super_admin" && supers <= 2) {
      throw new Error("Au moins deux super administrateurs doivent rester actifs. Retrait refusé.");
    }

    await service.entities.User.update(target.id, { role: "user" });
    return { ok: true };
  });

export const inviteStaff = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ email: z.string().email(), staff_role: STAFF_ROLE }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    await assertSuperAdmin(context, service);

    const email = data.email.trim().toLowerCase();
    const existing = asList(await service.entities.User.list("-created_date", 300)).find(
      (user) => (user.email ?? "").toLowerCase() === email
    );
    if (existing) {
      if (existing.role === "admin") throw new Error("Ce membre a déjà accès au back-office.");
      await service.entities.User.update(existing.id, { role: "admin", staff_role: data.staff_role });
      return { invited: false, upgraded: true };
    }

    await context.getBase44().users.inviteUser(email, "admin");
    return { invited: true, upgraded: false };
  });