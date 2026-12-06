// The browser's only direct door to business data. Each entity exposes an explicit list of operations;
// every call runs as the signed-in visitor (ownership rules in entities.server.js) and client-writable
// fields are whitelisted, so a client can never set a balance, a status or another user's id.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

const pick = (data, fields) => Object.fromEntries(Object.entries(data ?? {}).filter(([key]) => fields.includes(key)));
const deny = () => {
  throw Object.assign(new Error("Opération non autorisée"), { status: 403 });
};

const ALERT_FIELDS = ["symbol", "direction", "target_price", "note"];

const POLICIES = {
  SupportTicket: {
    filter: "own",
    list: "admin",
    create: (data) => ({
      ...pick(data, ["subject", "category", "priority", "message"]),
      status: "open",
    }),
  },
  PriceAlert: {
    filter: "own",
    list: "admin",
    create: (data) => ({ ...pick(data, ALERT_FIELDS), status: "active" }),
    update: (data, isAdmin) =>
      isAdmin ? pick(data, ["status"]) : pick(data, [...ALERT_FIELDS, "status", "triggered_at", "triggered_price"]),
    delete: true,
  },
  BlogPost: {
    filter: "public",
    list: "admin",
    create: "admin",
    update: "admin",
    delete: "admin",
  },
  KycDocument: {
    filter: "own",
    delete: "own-unverified",
  },
  User: { list: "admin" },
};

const BLOG_FIELDS = ["title", "slug", "excerpt", "content", "cover_image", "category", "status", "published_at", "author", "read_minutes"];

const safeUser = (user) => ({
  id: user.id,
  email: user.email,
  full_name: user.full_name,
  role: user.role,
  staff_role: user.staff_role,
  created_date: user.created_date,
});

export const entityRpc = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      entity: z.enum(Object.keys(POLICIES)),
      op: z.enum(["list", "filter", "get", "create", "update", "delete"]),
      args: z.array(z.any()).max(3).default([]),
    })
  )
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const isAdmin = context.user.role === "admin";
    const policy = POLICIES[data.entity];
    const rule = policy[data.op];
    if (!rule) deny();
    if (rule === "admin" && !isAdmin) deny();
    const api = db.entities[data.entity];
    const [a, b, c] = data.args;

    if (data.entity === "User") return (await api.list(a, b)).map(safeUser);

    switch (data.op) {
      case "list":
        return api.list(typeof a === "string" ? a : undefined, Number(b) || undefined);
      case "filter": {
        const conditions = typeof a === "object" && a ? { ...a } : {};
        if (rule === "own" && !isAdmin) conditions.created_by_id = context.user.id;
        if (rule === "public" && !isAdmin) conditions.status = "published";
        return api.filter(conditions, b, c);
      }
      case "create": {
        if (data.entity === "BlogPost") return api.create(pick(a, BLOG_FIELDS));
        return api.create(rule(a, isAdmin));
      }
      case "update": {
        if (typeof a !== "string") deny();
        if (data.entity === "BlogPost") return api.update(a, pick(b, BLOG_FIELDS));
        return api.update(a, rule(b, isAdmin));
      }
      case "delete": {
        if (typeof a !== "string") deny();
        if (rule === "own-unverified" && !isAdmin) {
          const doc = await api.get(a);
          if (doc.status === "verified") throw new Error("Un document validé ne peut pas être supprimé.");
        }
        return api.delete(a);
      }
      default:
        return deny();
    }
  });
