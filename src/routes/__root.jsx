import { t } from "@/i18n/core";
import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { NotFound } from "@/components/NotFound";
import { PwaManager } from "@/components/pwa/PwaManager";
import { getLang } from "@/i18n/core";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/lib/AuthContext";
import { THEME_BOOT_SCRIPT, ThemeProvider } from "@/lib/ThemeContext";
import appCss from "@/index.css?url";
import { getPricing } from "@/lib/pricing";

export const Route = createRootRoute({
  // Per-page <title>/meta come from each route's head(); this is the shared base.
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: t("Fintex Capital · Trading CFD multi-actifs") },
      {
        name: "description",
        content: t(
          "Fintex Capital : tradez Forex, indices, métaux, énergies et crypto CFD en direct depuis un seul compte, sur le web et sur mobile."
        ),
      },
      { name: "theme-color", content: "#060D18" },
      { name: "color-scheme", content: "dark light" },
      { name: "application-name", content: "Fintex" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "Fintex" },
      { name: "format-detection", content: "telephone=no" },
      { property: "og:site_name", content: "Fintex Capital" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://fintexcapital.vip/icons/og-image.png" },
    ],
    links: [
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/icons/icon-96.png", type: "image/png", sizes: "96x96" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
  component: RootComponent,
});

function RootComponent() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Outlet />
        <Toaster />
        <PwaManager />
      </AuthProvider>
    </ThemeProvider>
  );
}

// The document. There is no index.html: the server renders <html> from here.
function RootDocument({ children }) {
  return (
    <html lang={getLang()} suppressHydrationWarning>
      <head>
        {/* Day / night before the first paint. */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <HeadContent />
        {/* Desk pricing for the first render in the browser (see lib/pricing.js). */}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: `window.__FX_PRICING__=${JSON.stringify(getPricing()).replace(/</g, "\\u003c")};` }}
        />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}