import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import ThemeToggle from "@/components/site/ThemeToggle";
import { useAreaTheme } from "@/lib/ThemeContext";
import { t } from "@/i18n/core";
import { Link, useRouterState } from "@tanstack/react-router";
import { Activity, ArrowLeft, Bell, KeyRound, LayoutDashboard, MessageSquare, Newspaper, Settings, ShieldCheck, UserCog, Users, Wallet, Percent, Bot, ScrollText, Mail, Plug, Sparkles, Handshake } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { FintexMark } from "@/components/brand/FintexLogo";

const NAV = [
  { to: "/admin", label: "Vue d'ensemble", icon: LayoutDashboard },
  { to: "/admin/clients", label: "Clients", icon: Users },
  { to: "/admin/trades", label: "Contrôle des trades", icon: Activity },
  { to: "/admin/kyc", label: "Vérifications KYC", icon: ShieldCheck },
  { to: "/admin/paiements", label: "Paiements", icon: Wallet },
  { to: "/admin/partenaires", label: "Partenaires CPA", icon: Handshake },
  { to: "/admin/support-tickets", label: "Support", icon: MessageSquare },
  { to: "/admin/alertes-prix", label: "Alertes prix", icon: Bell },
  { to: "/admin/blog", label: "Blog & contenus", icon: Newspaper },
  { to: "/admin/equipe", label: "Équipe & rôles", icon: UserCog },
  { to: "/admin/journal", label: "Journal d'audit", icon: ScrollText },
  { to: "/admin/crm", label: "Connecteurs CRM", icon: Plug },
  { to: "/admin/emailing", label: "Emailing", icon: Mail },
  { to: "/admin/parametres", label: "Paramètres", icon: Settings },
  { to: "/admin/tarification", label: "Tarification", icon: Percent, superAdmin: true },
  { to: "/admin/automatisation", label: "Bots & protection", icon: Bot },
  { to: "/admin/psp", label: "Coffres-forts PSP", icon: KeyRound, superAdmin: true },
  { to: "/admin/ia", label: "Analyste IA (Gemini)", icon: Sparkles, superAdmin: true },
];

export default function AdminShell({ children }) {
  useAreaTheme("dark");
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user, logout } = useAuth();
  const nav = NAV.filter((item) => !item.superAdmin || user?.staff_role === "super_admin");

  return (
    <div className="min-h-screen bg-ui-bg text-ui-strong">
      <div className="lg:flex">
        <aside className="sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col border-r border-ui-line bg-ui-inset lg:flex">
          <div className="flex h-14 items-center gap-2 border-b border-ui-line px-4">
            <FintexMark size={24} />
            <span className="font-display text-[15px] font-extrabold tracking-tight text-ui-strong">Fintex</span>
            <span className="border border-[#C8A96A]/40 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.16em] text-[#C8A96A]">
              Admin
            </span>
          </div>
          <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
            {nav.map((item) => {
              const active = item.to === "/admin" ? pathname === "/admin" : pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 px-2.5 py-2 text-[12px] transition-colors ${
                    active
                      ? "bg-ui-raised text-ui-strong shadow-[inset_2px_0_0_#C8A96A]"
                      : "text-ui-muted hover:bg-ui-panel hover:text-ui-strong"
                  }`}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-ui-line px-3 py-3">
            <p className="truncate text-[10px] text-ui-subtle">{user?.email}</p>
            <div className="mt-2 flex items-center gap-1.5">
              <Link
                to="/terminal"
                className="flex flex-1 items-center justify-center gap-1.5 border border-ui-line px-2 py-1.5 text-[10px] font-semibold text-ui-muted hover:text-ui-strong"
              >
                <ArrowLeft className="h-3 w-3" /> Terminal
              </Link>
              <button
                type="button"
                onClick={() => logout()}
                className="border border-ui-line px-2 py-1.5 text-[10px] font-semibold text-ui-muted hover:text-[#EF4444]"
              >
                Sortir
              </button>
            </div>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-ui-line bg-ui-inset/95 px-3 backdrop-blur lg:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[#C8A96A]">
                Back-office
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <LanguageSwitch tone="app" />
              <ThemeToggle tone="app" className="h-8 w-8" />
              <span className="hidden text-[10px] text-ui-subtle sm:block">{user?.email}</span>
            </div>
          </header>
          {/* Mobile: full-width scrollable section bar under the header */}
          <nav className="sticky top-14 z-20 flex gap-1 overflow-x-auto border-b border-ui-line bg-ui-inset/95 px-3 py-1.5 backdrop-blur [scrollbar-width:none] lg:hidden">
            {nav.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`shrink-0 whitespace-nowrap px-2.5 py-1.5 text-[10.5px] font-semibold ${
                  (item.to === "/admin" ? pathname === "/admin" : pathname.startsWith(item.to))
                    ? "bg-ui-raised text-ui-strong"
                    : "text-ui-subtle"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <main className="px-3 py-4 lg:px-6 lg:py-5">{children}</main>
        </div>
      </div>
    </div>
  );
}