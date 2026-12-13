import { t } from "@/i18n/core";
import { createFileRoute, Link, notFound, Outlet } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";

export const Route = createFileRoute("/_authed/admin")({
  head: () => ({ meta: [{ title: t("Back-office · Fintex Capital") }] }),
  // Strict isolation: a client account never sees the back-office, not even its existence (404), whatever
  // the link. Every server function checks the staff role again on its own (admin-fns, crm-fns, staff-fns…).
  beforeLoad: ({ context }) => {
    if (context.user?.role !== "admin") throw notFound();
  },
  component: AdminLayout,
});

function AdminLayout() {
  const { user } = Route.useRouteContext();

  if (user?.role !== "admin") {
    return (
      <div className="grid min-h-screen place-items-center bg-ui-bg px-4">
        <div className="max-w-[420px] border border-ui-line bg-ui-panel p-6 text-center">
          <ShieldAlert className="mx-auto h-6 w-6 text-[#C8A96A]" />
          <h1 className="mt-3 font-display text-[18px] font-bold text-ui-strong">Accès réservé</h1>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-ui-muted">
            Cet espace est réservé aux administrateurs de Fintex Capital. Contactez le desk conformité si vous pensez
            qu'il s'agit d'une erreur.
          </p>
          <Link
            to="/terminal"
            className="mt-4 inline-flex bg-[#10B981] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
          >
            Retour au terminal
          </Link>
        </div>
      </div>
    );
  }

  return (
    <AdminShell>
      <Outlet />
    </AdminShell>
  );
}