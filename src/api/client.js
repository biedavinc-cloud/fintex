// Browser-side data client. Same call shapes as the server store (entities.X.filter/list/create/update/delete),
// routed through the entityRpc server function, which enforces per-entity permissions server-side.
import { entityRpc } from "@/lib/entity-rpc";
import { changePassword, logout, requestPasswordReset, updateMe } from "@/lib/auth-fns";

const args = (...values) => values.map((v) => (v === undefined ? null : v));

const entity = (name) => ({
  list: (sort, limit) => entityRpc({ data: { entity: name, op: "list", args: args(sort, limit) } }),
  filter: (query, sortOrOptions, limit) =>
    entityRpc({ data: { entity: name, op: "filter", args: args(query, sortOrOptions, limit) } }),
  create: (body) => entityRpc({ data: { entity: name, op: "create", args: [body] } }),
  update: (id, patch) => entityRpc({ data: { entity: name, op: "update", args: [id, patch] } }),
  delete: (id) => entityRpc({ data: { entity: name, op: "delete", args: [id] } }),
});

async function uploadPrivateFile({ file }) {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/files/upload", { method: "POST", body: form, credentials: "same-origin" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Envoi du fichier impossible");
  return body;
}

// Files are served to their owner (and staff) by /api/files/<key>, behind the session cookie.
function fileUrl({ file_uri }) {
  const key = String(file_uri ?? "").replace(/^r2:\/\//, "");
  return { signed_url: `/api/files/${key.split("/").map(encodeURIComponent).join("/")}` };
}

export const db = {
  entities: {
    SupportTicket: entity("SupportTicket"),
    PriceAlert: entity("PriceAlert"),
    BlogPost: entity("BlogPost"),
    KycDocument: entity("KycDocument"),
    User: entity("User"),
  },
  auth: {
    updateMe: (data) => updateMe({ data }),
    changePassword: (data) => changePassword({ data }),
    requestPasswordReset: (email) => requestPasswordReset({ data: { email } }),
    logout: () => logout(),
  },
  files: {
    upload: uploadPrivateFile,
    url: fileUrl,
  },
};
