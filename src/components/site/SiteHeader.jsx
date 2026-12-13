import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowUpRight, Handshake, LayoutDashboard, LogOut, Menu, MessageSquare } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import FintexLogo from "@/components/brand/FintexLogo";
import ThemeToggle from "@/components/site/ThemeToggle";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import { useAreaTheme } from "@/lib/ThemeContext";

// Four destinations only: the rest (contact, terminal, legal) lives in the footer and the mobile menu.
const NAV = [
  { label: "Marchés", to: "/markets" },
  { label: "Plateformes", to: "/platforms" },
  { label: "Comptes", to: "/accounts" },
  { label: "Partenaires", to: "/partenaires" },
];

function UserMenu({ user, logout }) {
  const initial = (user.full_name || user.email || "?").trim().charAt(0).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Mon compte"
          className="hidden h-9 w-9 place-items-center rounded-full border border-border text-[13px] font-bold text-ink/75 transition-colors hover:border-cta/40 hover:text-cta sm:grid"
        >
          {initial}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate text-[11.5px] font-medium text-muted-foreground">{user.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/tableau-bord" className="cursor-pointer">
            <LayoutDashboard className="mr-2 h-4 w-4" /> Mon espace
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/partenaire" className="cursor-pointer">
            <Handshake className="mr-2 h-4 w-4" /> Programme partenaire
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/contact-support" className="cursor-pointer">
            <MessageSquare className="mr-2 h-4 w-4" /> Contact
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout()} className="cursor-pointer text-cta focus:text-cta">
          <LogOut className="mr-2 h-4 w-4" /> Déconnexion
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Logo({ dark = false }) {
  return <FintexLogo dark={dark} size={32} />;
}

export default function SiteHeader() {
  useAreaTheme("light");
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,box-shadow,border-color] duration-300 ${
        scrolled
          ? "border-border bg-card/92 shadow-[0_18px_40px_-34px_rgba(10,31,68,0.85)] backdrop-blur-xl"
          : "border-transparent bg-card/70 backdrop-blur-md"
      }`}
    >
      <div
        className={`mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 transition-[height] duration-300 lg:px-8 ${
          scrolled ? "h-[60px]" : "h-[72px]"
        }`}
      >
        <div className="flex items-center gap-9">
          <Logo />
          <nav className="hidden items-center gap-6 lg:flex">
            {NAV.map((link) => {
              const active = pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`group relative py-2 text-[13.5px] font-medium transition-colors ${
                    active ? "text-cta" : "text-ink/70 hover:text-ink"
                  }`}
                >
                  {link.label}
                  <span
                    className={`absolute inset-x-0 -bottom-[2px] h-[2px] origin-left rounded-full bg-cta transition-transform duration-300 ${
                      active ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
                    }`}
                  />
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <LanguageSwitch className="hidden md:inline-flex" tone="light" />
          <span className="hidden md:inline-flex">
            <ThemeToggle />
          </span>
          <span className="mx-1 hidden h-5 w-px bg-border md:block" />
          {!user && (
            <Link to="/login" className="hidden px-2 text-[13px] font-semibold text-ink/70 transition-colors hover:text-cta sm:block">
              Connexion
            </Link>
          )}
          <Button
            asChild
            size="sm"
            className="group h-9 rounded-full bg-cta px-4 text-[13px] font-semibold text-cta-foreground shadow-[0_14px_30px_-16px_rgba(193,18,31,0.95)] hover:bg-cta/90"
          >
            <Link to={user ? "/tableau-bord" : "/register"}>
              {user ? "Mon espace" : "Ouvrir un compte"}
              <ArrowUpRight className="ml-1 h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </Button>
          {user && <UserMenu user={user} logout={logout} />}

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="h-10 w-10 lg:hidden" aria-label="Menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[300px] px-6">
              <SheetTitle className="mt-2 text-left">
                <Logo />
              </SheetTitle>
              <nav className="mt-8 flex flex-col gap-1">
                {NAV.map((link) => {
                  const active = pathname === link.to;
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      onClick={() => setOpen(false)}
                      className={`flex items-center justify-between rounded-lg px-3 py-3 text-[15px] font-medium transition-colors ${
                        active ? "bg-cta/10 text-cta" : "text-ink hover:bg-secondary"
                      }`}
                    >
                      {link.label}
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-cta" />}
                    </Link>
                  );
                })}
                <Link
                  to="/contact-support"
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-3 text-[15px] font-medium text-ink transition-colors hover:bg-secondary"
                >
                  Contact
                </Link>
                <Link
                  to="/terminal"
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-3 text-[15px] font-medium text-ink transition-colors hover:bg-secondary"
                >
                  Terminal
                </Link>
                <div className="flex items-center gap-2 px-3 py-3">
                  <LanguageSwitch tone="light" />
                  <ThemeToggle />
                </div>
                {user && (
                  <Link
                    to="/partenaire"
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-3 py-3 text-[15px] font-medium text-ink transition-colors hover:bg-secondary"
                  >
                    Programme partenaire
                  </Link>
                )}
              </nav>
              <div className="mt-6 border-t border-border pt-5 text-[13px] text-muted-foreground">
                {user ? user.email : "Not signed in"}
                {user ? (
                  <Button variant="outline" className="mt-4 w-full rounded-full" onClick={() => logout()}>
                    <LogOut className="mr-2 h-4 w-4" /> Déconnexion
                  </Button>
                ) : (
                  <Button asChild className="mt-4 w-full rounded-full bg-cta text-cta-foreground hover:bg-cta/90">
                    <Link to="/login" onClick={() => setOpen(false)}>
                      Connexion
                    </Link>
                  </Button>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}