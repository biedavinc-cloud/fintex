// GET /api/health — which runtime bindings are configured (booleans only, never values) and database reachability.
import { createFileRoute } from "@tanstack/react-router";
import { queryOne } from "@/lib/db.server";
import { emailEnabled } from "@/lib/email.server";
import { bindingNames, getEnv, getFilesBucket } from "@/lib/env.server";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const env = getEnv();
        let database = false;
        try {
          database = Boolean(await queryOne("select 1 as ok"));
        } catch {
          database = false;
        }
        const checks = {
          database,
          vault_key: Boolean(env.VAULT_KEY),
          files_bucket: Boolean(getFilesBucket()),
          email: emailEnabled(),
        };
        const ok = checks.database && checks.vault_key && checks.files_bucket;
        return Response.json({ ok, checks, r2_bindings: bindingNames() }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
