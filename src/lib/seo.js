// Search engines and AI assistants: canonical URLs on the production domain, Open Graph / Twitter cards,
// English and French alternates (?lang=), and schema.org data describing the broker.
import { getLang, translate } from "@/i18n/core";

export const SITE_URL = "https://fintexcapital.vip";

const abs = (path) => `${SITE_URL}${path === "/" ? "/" : path}`;

export function seo({ title, description, path = "/", image = "/icons/og-image.png", noindex = false }) {
  const lang = getLang();
  const tTitle = translate(title, lang);
  const tDescription = translate(description, lang);
  const url = lang === "fr" ? `${abs(path)}${path.includes("?") ? "&" : "?"}lang=fr` : abs(path);
  return {
    meta: [
      { title: tTitle },
      { name: "description", content: tDescription },
      { name: "robots", content: noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large" },
      { property: "og:title", content: tTitle },
      { property: "og:description", content: tDescription },
      { property: "og:url", content: url },
      { property: "og:image", content: `${SITE_URL}${image}` },
      { property: "og:locale", content: lang === "fr" ? "fr_FR" : "en_GB" },
      { property: "og:locale:alternate", content: lang === "fr" ? "en_GB" : "fr_FR" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: tTitle },
      { name: "twitter:description", content: tDescription },
      { name: "twitter:image", content: `${SITE_URL}${image}` },
    ],
    links: [
      { rel: "canonical", href: url },
      { rel: "alternate", hrefLang: "en", href: abs(path) },
      { rel: "alternate", hrefLang: "fr", href: `${abs(path)}${path.includes("?") ? "&" : "?"}lang=fr` },
      { rel: "alternate", hrefLang: "x-default", href: abs(path) },
    ],
  };
}

// schema.org: the broker (FinancialService + Organization), the website, and optionally an FAQ page.
export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["FinancialService", "Organization"],
        "@id": `${SITE_URL}/#organization`,
        name: "Fintex Capital",
        legalName: "Fintex Capital Financial Markets LLC",
        url: SITE_URL,
        logo: `${SITE_URL}/icons/icon-512.png`,
        image: `${SITE_URL}/icons/og-image.png`,
        email: "support@fintexcapital.vip",
        description:
          "Multi-asset CFD broker: Forex, indices, metals, energies, crypto and US stocks from one account, on web and mobile. Demo account with $10,000, minimum deposit $200, leverage up to 1:400.",
        areaServed: "Worldwide",
        address: { "@type": "PostalAddress", addressLocality: "Limassol", addressCountry: "CY" },
        hasCredential: [
          { "@type": "EducationalOccupationalCredential", credentialCategory: "Licence", name: "UAE Capital Market Authority (CMA), Category 1 broker, licence 20200000248" },
          {
            "@type": "EducationalOccupationalCredential",
            credentialCategory: "Licence",
            name: "Anjouan Offshore Finance Authority, International Brokerage and Clearing House licence L15955/MT (Metaloft Technologies Ltd)",
          },
        ],
        subOrganization: {
          "@type": "Organization",
          name: "Metaloft Technologies Ltd",
          address: { "@type": "PostalAddress", streetAddress: "Hamchako", addressLocality: "Mutsamudu", addressRegion: "Anjouan", addressCountry: "KM" },
          identifier: "15955",
        },
        knowsLanguage: ["en", "fr"],
        contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: "support@fintexcapital.vip", availableLanguage: ["English", "French"] },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: "Fintex Capital",
        publisher: { "@id": `${SITE_URL}/#organization` },
        inLanguage: ["en", "fr"],
      },
    ],
  };
}

export function faqJsonLd(faqs) {
  const lang = getLang();
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: translate(item.q, lang),
      acceptedAnswer: { "@type": "Answer", text: translate(item.a, lang) },
    })),
  };
}

export const jsonLdScript = (data) => ({ type: "application/ld+json", children: JSON.stringify(data).replace(/</g, "\\u003c") });
