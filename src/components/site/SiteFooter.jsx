import { Link } from "@tanstack/react-router";
import FintexLogo from "@/components/brand/FintexLogo";

const COLUMNS = [
  {
    title: "Markets",
    links: [
      { label: "Forex", to: "/markets" },
      { label: "Indices", to: "/markets" },
      { label: "Metals", to: "/markets" },
      { label: "Energies", to: "/markets" },
      { label: "Crypto CFDs", to: "/markets" },
    ],
  },
  {
    title: "Platform",
    links: [
      { label: "Trading terminal", to: "/terminal" },
      { label: "Tableau de bord", to: "/tableau-bord" },
      { label: "Comptes", to: "/accounts" },
      { label: "Portefeuille", to: "/portfolio" },
    ],
  },
  {
    title: "Informations",
    links: [
      { label: "Tarifs & spreads", to: "/tableau-frais" },
      { label: "FAQ trading", to: "/faq-trading" },
      { label: "Conditions & confidentialité", to: "/conditions-utilisation" },
      { label: "Contact support", to: "/contact-support" },
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer id="contact" className="bg-navy text-white">
      <div className="mx-auto max-w-[1240px] px-5 py-16 lg:px-8">
        <div className="grid gap-10 border-b border-white/10 pb-12 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
          <div>
            <FintexLogo dark size={38} />
            <p className="mt-4 max-w-[280px] text-[13px] leading-relaxed text-white/55">
              Cyprus-headquartered, multi-asset broker authorised and regulated by the UAE Capital Market Authority (CMA licence 20200000258).
              Category 1 licence 20200000258.
            </p>
          </div>
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/40">{column.title}</p>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link to={link.to} className="text-[13.5px] text-white/70 transition-colors hover:text-white">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/40">Client desk</p>
            <ul className="mt-4 space-y-2.5 text-[13.5px] text-white/70">
              <li>800 MYFintex · 800 692 629</li>
              <li>support@fintexcapital.ae</li>
              <li>Limassol · Cyprus</li>
              <li>Sun–Thu · 08:00–18:00 GST</li>
            </ul>
          </div>
        </div>

        <div className="mt-8 space-y-4 text-[11.5px] leading-relaxed text-white/40">
          <p>
            <span className="font-semibold text-white/60">Risk warning:</span> Trading CFDs and leveraged products carries
            a high level of risk and may not be suitable for all investors. You could lose more than your initial
            investment. Past performance is not an indication of future results. Ensure you understand the risks involved.
          </p>
          <p>
            Fintex Capital Financial Markets LLC is authorised and regulated by the UAE Securities and Commodities
            Authority as a Category 1 broker, licence no. 20200000258. Client funds are held in segregated accounts with
            Tier-1 UAE banks. This platform is a demonstration environment: prices, fills and balances are simulated.
          </p>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-white/10 pt-6 text-[11.5px] text-white/35 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Fintex Capital Financial Markets LLC. All rights reserved.</p>
          <p>CMA Cat. 1 · Licence 20200000258 · Paid-up capital AED 30M</p>
        </div>
      </div>
    </footer>
  );
}