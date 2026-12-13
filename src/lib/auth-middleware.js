import { createMiddleware } from "@tanstack/react-start";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";

// Server-only modules are loaded lazily so this file stays importable from the browser bundle
// (server functions reference it, and their client stubs keep the import).
const loadServer = () => Promise.all([import("@/lib/auth.server"), import("@/lib/entities.server")]);

// Every server function and server route gets `context.getDb()`: a data store acting as the visitor
// (entity access rules apply), with `.asServiceRole` for trusted server-side work.
async function buildContext(request) {
  const [{ getSessionUser }, { createStore }] = await loadServer();
  const user = await getSessionUser(request);
  // The trading account the client has switched to (real by default): scopes positions, orders and history.
  const kind = /(?:^|;\s*)fx_account=(real|demo)/.exec(request.headers.get("cookie") ?? "")?.[1] ?? "real";
  const store = createStore({ user, accountKind: kind });
  return { getDb: () => store, sessionUser: user };
}

// Cross-site request guard: a mutating request from another origin is refused, on top of SameSite cookies.
function sameOrigin(request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export const dbFunctionMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const request = getRequest();
  return next({ context: await buildContext(request) });
});

// Page and route requests stay lazy: a public page never touches the database.
export const dbRequestMiddleware = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  if (!sameOrigin(request)) return new Response("Origine refusée", { status: 403 });
  let pending;
  return next({ context: { getRequestContext: () => (pending ??= buildContext(request)) } });
});

const unauthorized = () => {
  setResponseStatus(401);
  return Object.assign(new Error("Connexion requise"), { status: 401, code: "UNAUTHORIZED" });
};

// Add to a server function that needs a signed-in caller; it sets `context.user`.
export const requireUser = createMiddleware({ type: "function" }).server(async ({ next, context }) => {
  const user = context.sessionUser;
  if (!user) throw unauthorized();
  return next({ context: { user } });
});

// Back-office only (role admin). Fine-grained staff roles are checked in the handler.
export const requireAdmin = createMiddleware({ type: "function" }).server(async ({ next, context }) => {
  const user = context.sessionUser;
  if (!user) throw unauthorized();
  if (user.role !== "admin") {
    setResponseStatus(403);
    throw Object.assign(new Error("Accès réservé aux administrateurs"), { status: 403 });
  }
  return next({ context: { user } });
});

// The same for a server route (src/routes/api/*): answers anonymous callers with 401.
export const requireUserRoute = createMiddleware({ type: "request" }).server(async ({ next, context }) => {
  const { sessionUser, getDb } = await context.getRequestContext();
  if (!sessionUser) return Response.json({ error: "Connexion requise" }, { status: 401 });
  return next({ context: { user: sessionUser, getDb } });
});
