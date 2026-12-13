import { useEffect, useState } from "react";
import { t } from "@/i18n/core";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import ThemeToggle from "@/components/site/ThemeToggle";
import { useAreaTheme } from "@/lib/ThemeContext";
import { useQuery } from "@tanstack/react-query";
import AccountSwitcher from "@/components/app/AccountSwitcher";
import { getTradingAccounts } from "@/lib/account-fns";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Banknote,
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  CandlestickChart,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LineChart,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Newspaper,
  Receipt,
  Settings,
  ShieldCheck,
  UserRound,
  Wallet, PanelLeftClose, PanelLeftOpen, Bot, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { FintexMark } from "@/components/brand/FintexLogo";
import { useOnboarding } from "@/hooks/useOnboarding";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const STEP_HINT = {
  profile: "complétez vos informations personnelles",
  kyc: "transmettez votre pièce d'identité",
  deposit: "déposez des fonds pour commencer à trader (minimum 200 $)",
  questionnaire: "complétez le questionnaire d'adéquation",
};

const NAV_GROUPS = [
  {
    label: "Pilotage",
    items: [
      { to: "/tableau-bord", label: "Tableau de bord", icon: LayoutDashboard },
      { to: "/terminal", label: "Terminal", icon: CandlestickChart },
      { to: "/bots", label: "Bots & protection", icon: Bot },
      { to: "/portfolio", label: "Portefeuille", icon: Wallet },
      { to: "/selection-actifs", label: "Sélection d'actifs", icon: LayoutGrid },
    ],
  },
  {
    label: "Positions",
    items: [
      { to: "/details-position", label: "Détails de position", icon: LineChart },
      { to: "/historique-positions", label: "Ordres & positions", icon: History },
      { to: "/gestion-risques", label: "Gestion des risques", icon: ShieldCheck },
      { to: "/alertes-trading", label: "Alertes", icon: BellRing },
    ],
  },
  {
    label: "Compte",
    items: [
      { to: "/gestion-compte", label: "Gestion du compte", icon: UserRound },
      { to: "/gestion-fonds", label: "Dépôts & retraits", icon: Banknote },
      { to: "/historique-financier", label: "Historique financier", icon: Receipt },
      { to: "/historique-transactions", label: "Transactions", icon: History },
      { to: "/verification-kyc", label: "Vérification KYC", icon: BadgeCheck },
      { to: "/centre-securite", label: "Sécurité", icon: Lock },
      { to: "/parametres-trading", label: "Paramètres", icon: Settings },
      { to: "/profil-utilisateur", label: "Profil", icon: UserRound },
    ],
  },
  {
    label: "Analyse",
    items: [
      { to: "/analyste-ia", label: "Analyste IA", icon: Sparkles },
      { to: "/analyse-performance", label: "Performance", icon: BarChart3 },
      { to: "/centre-notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Marchés",
    items: [
      { to: "/calendrier-economique", label: "Calendrier éco.", icon: CalendarClock },
      { to: "/actualites", label: "Actualités", icon: Newspaper },
      { to: "/education", label: "Éducation", icon: GraduationCap },
      { to: "/blog", label: "Blog", icon: BookOpen },
      { to: "/tableau-frais", label: "Tarifs & spreads", icon: Receipt },
    ],
  },
  {
    label: "Aide",
    items: [
      { to: "/faq-trading", label: "FAQ trading", icon: HelpCircle },
      { to: "/support-client", label: "Mes tickets", icon: LifeBuoy },
      { to: "/contact-support", label: "Contact support", icon: MessageSquare },
      { to: "/conditions-utilisation", label: "Conditions", icon: FileText },
    ],
  },
];

function Brand() {
  return (
    <Link to="/tableau-bord" className="flex items-center gap-2">
      <FintexMark size={26} />
      <span className="font-display text-[16px] font-extrabold tracking-tight text-ui-strong">Fintex</span>
      <span className="text-[8.5px] font-semibold uppercase tracking-[0.24em] text-ui-subtle">Capital</span>
    </Link>
  );
}

function NavLinks({ pathname, onNavigate, compact = false }) {
  return (
    <nav className={`flex-1 overflow-y-auto py-4 ${compact ? "space-y-3 px-2" : "space-y-5 px-3"}`}>
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          {compact ? (
            <div className="mx-2 mb-2 h-px bg-ui-line" />
          ) : (
            <p className="px-2 pb-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-ui-faint">{group.label}</p>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  title={compact ? t(item.label) : undefined}
                  aria-label={compact ? t(item.label) : undefined}
                  className={`flex items-center gap-2.5 py-2 text-[12px] transition-colors ${compact ? "justify-center px-0" : "px-2.5"} ${
                    active
                      ? "bg-ui-raised text-ui-strong shadow-[inset_2px_0_0_#10B981]"
                      : "text-ui-muted hover:bg-ui-panel hover:text-ui-strong"
                  }`}
                >
                  <item.icon className={compact ? "h-4 w-4" : "h-3.5 w-3.5"} />
                  {!compact && item.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SidebarFooter({ user, tier, accountType, logout }) {
  return (
    <div className="border-t border-ui-line px-3 py-3">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-ui-subtle">
          {accountType === "demo" ? "Compte démo" : "Compte réel"}
        </span>
        <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#10B981]">{tier ?? "Prime"}</span>
      </div>
      <p className="mt-1.5 truncate text-[10.5px] text-ui-muted">{user?.email}</p>
      {user?.role === "admin" && (
        <Link
          to="/admin"
          className="mt-2 flex items-center justify-center gap-1.5 border border-[#C8A96A]/40 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#C8A96A] hover:bg-[#C8A96A]/10"
        >
          Back-office
        </Link>
      )}
      <div className="mt-2 flex items-center gap-1.5">
        <Link
          to="/"
          className="flex flex-1 items-center justify-center gap-1.5 border border-ui-line px-2 py-1.5 text-[10px] font-semibold text-ui-muted transition-colors hover:text-ui-strong"
        >
          <ArrowLeft className="h-3 w-3" /> Site
        </Link>
        <button
          type="button"
          onClick={() => logout()}
          className="grid h-7 w-7 place-items-center border border-ui-line text-ui-muted transition-colors hover:text-[#EF4444]"
          aria-label="Déconnexion"
        >
          <LogOut className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

export default function AppShell({ children, tier }) {
  useAreaTheme("dark");
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user, logout } = useAuth();
  const { state: onboarding } = useOnboarding();
  const { data: accounts } = useQuery({ queryKey: ["trading-accounts"], queryFn: () => getTradingAccounts(), staleTime: 15_000 });
  const accountType = accounts?.active ?? "real";
  const accountTier = tier ?? onboarding?.account?.tier;
  const [open, setOpen] = useState(false);
  // Desktop sidebar: full or icon rail. The terminal opens with the rail so the chart gets the width;
  // the choice made with the toggle is remembered.
  const [collapsed, setCollapsed] = useState(pathname === "/terminal");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(`fx_nav:${pathname === "/terminal" ? "terminal" : "app"}`);
      if (saved) setCollapsed(saved === "rail");
    } catch {
      // Storage unavailable: keep the default.
    }
  }, [pathname]);
  const toggleNav = () => {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(`fx_nav:${pathname === "/terminal" ? "terminal" : "app"}`, value ? "full" : "rail");
      } catch {
        // Ignore.
      }
      return !value;
    });
  };

  return (
    <div className="min-h-screen bg-ui-bg text-ui-strong">
      <div className="lg:flex">
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-ui-line bg-ui-inset transition-[width] duration-200 lg:flex ${
            collapsed ? "w-[60px]" : "w-[228px]"
          }`}
        >
          <div className={`flex h-14 items-center border-b border-ui-line ${collapsed ? "justify-center" : "px-4"}`}>
            {collapsed ? (
              <Link to="/tableau-bord" aria-label="Fintex Capital">
                <FintexMark size={26} />
              </Link>
            ) : (
              <Brand />
            )}
          </div>
          <NavLinks pathname={pathname} compact={collapsed} />
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5 border-t border-ui-line py-3">
              <Link to="/" title={t("Site")} className="grid h-8 w-8 place-items-center border border-ui-line text-ui-muted hover:text-ui-strong">
                <ArrowLeft className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => logout()}
                title={t("Déconnexion")}
                className="grid h-8 w-8 place-items-center border border-ui-line text-ui-muted hover:text-[#EF4444]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <SidebarFooter user={user} tier={accountTier} accountType={accountType} logout={logout} />
          )}
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-ui-line bg-ui-inset/95 px-3 backdrop-blur lg:px-5">
            <div className="flex items-center gap-2">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="grid h-8 w-8 place-items-center border border-ui-line text-ui-muted lg:hidden"
                    aria-label="Navigation"
                  >
                    <Menu className="h-4 w-4" />
                  </button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[268px] border-ui-line bg-ui-inset p-0">
                  <SheetTitle className="sr-only">Navigation Fintex</SheetTitle>
                  <div className="flex h-full flex-col">
                    <div className="flex h-14 shrink-0 items-center border-b border-ui-line px-4">
                      <Brand />
                    </div>
                    <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} />
                    <SidebarFooter user={user} tier={accountTier} accountType={accountType} logout={logout} />
                  </div>
                </SheetContent>
              </Sheet>
              <button
                type="button"
                onClick={toggleNav}
                className="hidden h-8 w-8 place-items-center border border-ui-line text-ui-muted hover:text-ui-strong lg:grid"
                aria-label={collapsed ? "Déplier le menu" : "Réduire le menu"}
                title={t(collapsed ? "Déplier le menu" : "Réduire le menu")}
              >
                {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </button>
              <span className="font-display text-[13px] font-bold tracking-tight text-ui-strong lg:hidden">
                Fintex Capital
              </span>
              <span className="hidden items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ui-subtle lg:flex">
                <span className="h-1.5 w-1.5 animate-pulse bg-[#10B981]" />
                {accountType === "demo" ? "Marchés ouverts · compte démo" : "Marchés ouverts"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <LanguageSwitch tone="app" />
              <ThemeToggle tone="app" className="h-8 w-8" />
              <AccountSwitcher />
              <span className="hidden max-w-[180px] truncate text-[10.5px] text-ui-subtle xl:block">{user?.email}</span>
            </div>
          </header>

          {onboarding && onboarding.nextStep !== "complete" && (
            <div className="border-b border-[#C8A96A]/30 bg-[#C8A96A]/10 px-3 py-2 lg:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10.5px] text-[#8A6A1F] dark:text-[#E8D8B0]">
                  Activation du compte · {STEP_HINT[onboarding.nextStep] ?? "finalisez votre dossier"}
                </p>
                <Link
                  to={onboarding.nextStep === "deposit" ? "/gestion-fonds" : "/onboarding"}
                  className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#C8A96A] hover:text-ui-strong"
                >
                  {onboarding.nextStep === "deposit" ? "Déposer des fonds →" : "Reprendre l'ouverture de compte →"}
                </Link>
              </div>
            </div>
          )}

          <main className="px-3 py-4 lg:px-5 lg:py-5">{children}</main>
        </div>
      </div>
    </div>
  );
}