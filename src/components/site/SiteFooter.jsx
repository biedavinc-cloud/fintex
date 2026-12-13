import { Link } from "@tanstack/react-router";
import FintexLogo from "@/components/brand/FintexLogo";
import { telHref, useContact } from "@/hooks/useContact";

const COLUMNS = [
  {
    title: "Marchés",
    links: [
      { label: "Forex", to: "/markets" },
      { label: "Indices", to: "/markets" },
      { label: "Métaux", to: "/markets" },
      { label: "Énergies", to: "/markets" },
      { label: "CFD crypto", to: "/markets" },
    ],
  },
  {
    title: "Plateforme",
    links: [
      { label: "Terminal de trading", to: "/terminal" },
      { label: "Tableau de bord", to: "/tableau-bord" },
      { label: "Comptes", to: "/accounts" },
      { label: "Portefeuille", to: "/portfolio" },
      { label: "Programme partenaires", to: "/partenaires" },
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
  const contact = useContact();
  return (
    <footer id="contact" className="dark bg-navy text-white">
      <div className="mx-auto max-w-[1240px] px-5 py-16 lg:px-8">
        <div className="grid gap-10 border-b border-white/10 pb-12 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
          <div>
            <FintexLogo dark size={38} />
            <p className="mt-4 max-w-[280px] text-[13px] leading-relaxed text-white/55">
              Courtier multi-actifs basé à Chypre, agréé et régulé par l'Autorité des marchés de capitaux des Émirats arabes unis (CMA), licence de catégorie 1 n° 20200000258.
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
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/40">Desk clients</p>
            <ul className="mt-4 space-y-2.5 text-[13.5px] text-white/70">
              {contact.support_phone && (
                <li>
                  <a href={telHref(contact.support_phone)} className="hover:text-white">
                    {contact.support_phone}
                  </a>
                </li>
              )}
              <li>
                <a href={`mailto:${contact.support_email}`} className="hover:text-white">
                  {contact.support_email}
                </a>
              </li>
              {contact.office_address && <li>{contact.office_address}</li>}
              {contact.support_hours && <li>{contact.support_hours}</li>}
            </ul>
          </div>
        </div>

        <div className="mt-8 space-y-4 text-[11.5px] leading-relaxed text-white/40">
          <p>
            <span className="font-semibold text-white/60">Avertissement sur les risques :</span> les CFD et produits à effet de levier comportent un risque élevé et ne conviennent pas à tous les investisseurs. Vous pouvez perdre davantage que votre mise initiale. Les performances passées ne préjugent pas des résultats futurs. Assurez-vous de bien comprendre les risques encourus.
          </p>
          <p>
            Fintex Capital Financial Markets LLC est agréée et régulée aux Émirats arabes unis en tant que courtier de catégorie 1, licence n° 20200000258. Les fonds des clients sont conservés sur des comptes ségrégués auprès de banques de premier rang. Cotations : OKX, KuCoin et Kraken (crypto, Forex), gold-api (métaux), Yahoo Finance (indices, énergies, actions).
          </p>
          <p>
            <span className="font-semibold text-white/60">Informations sur la société :</span> Metaloft Technologies Ltd est une société à responsabilité limitée constituée en Union des Comores sous le numéro d'immatriculation 15955, dont le siège social est situé à Hamchako, Mutsamudu, île autonome d'Anjouan, Union des Comores, et titulaire d'une licence internationale de courtage et de chambre de compensation délivrée par l'Anjouan Offshore Finance Authority sous le numéro L15955/MT.
          </p>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-white/10 pt-6 text-[11.5px] text-white/35 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Fintex Capital Financial Markets LLC. Tous droits réservés.</p>
          <p>CMA Cat. 1 · Licence 20200000258 · AOFA Licence L15955/MT</p>
        </div>
      </div>
    </footer>
  );
}