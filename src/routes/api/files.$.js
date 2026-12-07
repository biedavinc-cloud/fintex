// Private documents (KYC) on R2.
//   POST /api/files/upload   multipart "file" → { file_uri }   (signed-in user, stored under kyc/<userId>/)
//   GET  /api/files/<key>    streams the file to its owner or to back-office staff
import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { getFilesBucket } from "@/lib/env.server";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/files/$")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ request, params, context }) => {
        if (params._splat !== "upload") return json({ error: "Introuvable" }, 404);
        const length = Number(request.headers.get("content-length") || 0);
        if (length > MAX_BYTES + 64 * 1024) return json({ error: "Fichier trop volumineux (10 Mo maximum)." }, 413);

        const form = await request.formData();
        const file = form.get("file");
        if (!file || typeof file === "string") return json({ error: "Aucun fichier reçu." }, 400);
        if (file.size > MAX_BYTES) return json({ error: "Fichier trop volumineux (10 Mo maximum)." }, 413);
        const ext = ALLOWED[file.type];
        if (!ext) return json({ error: "Format non accepté : JPG, PNG, WEBP, HEIC ou PDF." }, 415);

        const bucket = getFilesBucket();
        if (!bucket) {
          console.error("files_upload", "binding R2 FILES absent");
          return json({ error: "Le stockage des documents n'est pas encore activé. Réessayez plus tard ou contactez le support." }, 503);
        }
        const key = `kyc/${context.user.id}/${crypto.randomUUID()}.${ext}`;
        await bucket.put(key, file.stream(), {
          httpMetadata: { contentType: file.type },
          customMetadata: { owner: context.user.id, name: String(file.name ?? "").slice(0, 160) },
        });
        return json({ file_uri: `r2://${key}`, file_name: file.name });
      },

      GET: async ({ params, context }) => {
        const key = String(params._splat ?? "");
        const match = /^kyc\/([^/]+)\/[A-Za-z0-9-]+\.[a-z]+$/.exec(key);
        if (!match) return json({ error: "Introuvable" }, 404);
        if (match[1] !== context.user.id && context.user.role !== "admin") return json({ error: "Accès refusé" }, 403);

        const bucket = getFilesBucket();
        if (!bucket) return json({ error: "Stockage indisponible" }, 503);
        const object = await bucket.get(key);
        if (!object) return json({ error: "Introuvable" }, 404);
        return new Response(object.body, {
          headers: {
            "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
            "Content-Disposition": "inline",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
          },
        });
      },
    },
  },
});
