import { t } from "@/i18n/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";

export const Route = createFileRoute("/_authed/conditions-utilisation")({
  head: () => ({ meta: [{ title: t("Conditions & confidentialité · Fintex Capital") }] }),
  component: TermsPage,
});

const SECTIONS = [
  {
    id: "objet",
    title: t("1. Objet et acceptation"),
    body: [
      "Les présentes conditions régissent l'utilisation de la plateforme de négociation de contrats sur la différence (CFD) exploitée par Fintex Capital Financial Markets LLC, société établie à Limassol (Chypre) et agréée par l'Autorité des marchés financiers des Émirats arabes unis (CMA) sous le numéro de licence 20200000248.",
      "Metaloft Technologies Ltd est une société à responsabilité limitée constituée en Union des Comores sous le numéro d'immatriculation 15955, dont le siège social est situé à Hamchako, Mutsamudu, île autonome d'Anjouan, Union des Comores, et titulaire d'une licence internationale de courtage et de chambre de compensation délivrée par l'Anjouan Offshore Finance Authority sous le numéro L15955/MT.",
      "L'ouverture d'un compte et l'émission d'un ordre valent acceptation pleine et entière de ces conditions. Si vous n'acceptez pas l'un de ces termes, vous ne devez pas utiliser la plateforme.",
    ],
  },
  {
    id: "eligibilite",
    title: t("2. Éligibilité"),
    body: [
      "Le service est réservé aux personnes physiques majeures, juridiquement capables, agissant pour leur propre compte.",
      "Certaines juridictions sont exclues du service pour des raisons réglementaires. Il vous appartient de vérifier que votre résidence fiscale autorise la négociation de CFD à effet de levier.",
    ],
  },
  {
    id: "compte",
    title: t("3. Compte et vérification d'identité"),
    body: [
      "Vous vous engagez à fournir des informations exactes et à les maintenir à jour. Toute déclaration inexacte peut entraîner la suspension immédiate du compte.",
      "Conformément aux obligations de lutte contre le blanchiment, un dossier de vérification d'identité (KYC) doit être soumis avant tout retrait. Le desk conformité peut demander un justificatif de domicile ou l'origine des fonds.",
      "Vous êtes seul responsable de la confidentialité de vos identifiants et de l'usage de votre compte. Toute opération exécutée depuis votre session est réputée effectuée par vous.",
    ],
  },
  {
    id: "ordres",
    title: t("4. Ordres et exécution"),
    body: [
      "Les ordres sont exécutés au prix de marché disponible, dans la limite de la liquidité. Un écart d'exécution (slippage) peut survenir lors de mouvements rapides ou d'annonces économiques.",
      "Les ordres stop-loss et take-profit sont exécutés automatiquement lorsqu'ils sont atteints. Ils ne garantissent pas un prix d'exécution précis en cas de gap de marché.",
      "Fintex Capital peut refuser ou annuler un ordre en cas d'erreur manifeste de prix, de défaillance technique ou de suspicion d'abus de marché.",
    ],
  },
  {
    id: "levier",
    title: t("5. Effet de levier, marge et risque"),
    body: [
      "La négociation de CFD à effet de levier présente un risque élevé de perte rapide en capital. Vous pouvez perdre la totalité des fonds déposés.",
      "La marge requise est immobilisée à l'ouverture de chaque position. Lorsque le niveau de marge devient insuffisant, la plateforme peut réduire ou clôturer vos positions sans préavis.",
      "Les performances passées ne préjugent en rien des résultats futurs. Aucune information publiée sur la plateforme ne constitue un conseil en investissement personnalisé.",
    ],
  },
  {
    id: "fonds",
    title: t("6. Dépôts, retraits et conservation"),
    body: [
      "Le dépôt minimum est de 200 USD, le retrait minimum de 10 USD (seuils ajustables par le desk et affichés dans Dépôts & retraits). Les dépôts sont crédités après confirmation du paiement : automatiquement pour PayUnit, PayPal et USDT, après vérification du desk pour le virement.",
      "Les retraits ne sont possibles qu'après validation du dossier KYC et vers un moyen de paiement dont vous êtes titulaire.",
      "Les fonds des clients sont conservés sur des comptes ségrégués auprès d'établissements bancaires de premier rang, distincts des fonds propres de la société.",
    ],
  },
  {
    id: "frais",
    title: t("7. Frais et coûts"),
    body: [
      "Les coûts applicables comprennent le spread, les commissions par lot selon le palier de compte, le coût de financement quotidien et, le cas échéant, les frais de conversion de devise.",
      "Le détail complet figure sur la page Tableau des frais. Aucun frais de dépôt n'est prélevé.",
    ],
  },
  {
    id: "conformite",
    title: t("8. Conformité et lutte anti-blanchiment"),
    body: [
      "Fintex Capital applique une politique de vigilance à l'égard de la clientèle, de surveillance des transactions et de déclaration des opérations suspectes aux autorités compétentes.",
      "Nous pouvons suspendre un compte, demander des justificatifs supplémentaires ou refuser une opération jusqu'à clarification, sans engager notre responsabilité.",
    ],
  },
  {
    id: "donnees",
    title: t("9. Données personnelles et confidentialité"),
    body: [
      "Les données collectées (identité, coordonnées, documents, historique de négociation, données techniques) servent à exécuter le contrat, satisfaire nos obligations réglementaires et améliorer le service.",
      "Les documents d'identité sont stockés de manière privée et chiffrée. L'accès est limité aux équipes conformité et support habilitées.",
      "Vous disposez d'un droit d'accès, de rectification, de portabilité et d'effacement dans les limites permises par la réglementation applicable. Les données sont conservées cinq ans après la clôture du compte, conformément aux obligations légales.",
      "Aucune donnée n'est vendue. Les sous-traitants (paiement, hébergement, CRM) sont liés par des engagements de confidentialité et de sécurité.",
    ],
  },
  {
    id: "cookies",
    title: t("10. Cookies et traceurs"),
    body: [
      "La plateforme utilise des cookies strictement nécessaires à la session, à la sécurité et à la préférence de langue. Les traceurs de mesure d'audience ne sont activés qu'avec votre consentement.",
    ],
  },
  {
    id: "responsabilite",
    title: t("11. Responsabilité et disponibilité"),
    body: [
      "La plateforme est fournie en l'état. Fintex Capital ne garantit pas une disponibilité ininterrompue et ne saurait être tenue responsable des pertes résultant d'une interruption, d'une défaillance de connexion ou d'un cas de force majeure.",
      "Notre responsabilité ne peut excéder le montant des fonds déposés sur votre compte au moment du fait générateur, sauf disposition légale impérative contraire.",
    ],
  },
  {
    id: "resiliation",
    title: t("12. Résiliation et droit applicable"),
    body: [
      "Vous pouvez clôturer votre compte à tout moment, sous réserve de l'absence de positions ouvertes et d'obligations en cours. Fintex Capital peut suspendre ou résilier le compte en cas de manquement aux présentes conditions.",
      "Les présentes conditions sont soumises au droit chypriote. Tout litige relève des tribunaux compétents de Limassol, après tentative de résolution amiable avec le service client.",
    ],
  },
];

function TermsPage() {
  return (
    <AppShell>
      <PageHeader
        eyebrow="Cadre juridique"
        title="Conditions générales & confidentialité"
        subtitle="Dernière mise à jour : décembre 2026. Ce document encadre l'utilisation de la plateforme et le traitement de vos données."
      />

      <div className="grid gap-3 lg:grid-cols-[230px_1fr]">
        <nav className="hidden h-fit border border-ui-line bg-ui-panel p-2 lg:sticky lg:top-[68px] lg:block">
          <p className="px-2 py-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-ui-subtle">Sommaire</p>
          {SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="block px-2 py-1.5 text-[10.5px] text-ui-muted transition-colors hover:bg-ui-raised hover:text-ui-strong"
            >
              {section.title}
            </a>
          ))}
        </nav>

        <div className="space-y-3">
          {SECTIONS.map((section) => (
            <section key={section.id} id={section.id} className="border border-ui-line bg-ui-panel px-4 py-3.5">
              <h2 className="font-display text-[14px] font-bold text-ui-strong">{section.title}</h2>
              <div className="mt-2 space-y-2">
                {section.body.map((paragraph) => (
                  <p key={paragraph.slice(0, 30)} className="text-[11.5px] leading-relaxed text-ui-muted">
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}

          <div className="border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-3">
            <p className="text-[10.5px] leading-relaxed text-ui-body">
              <span className="font-semibold text-[#F59E0B]">Avertissement sur les risques :</span> les CFD sont des
              produits à effet de levier. La majorité des comptes de particuliers perd de l'argent. N'investissez que
              des sommes que vous pouvez vous permettre de perdre.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/faq-trading" className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold text-ui-muted hover:text-ui-strong">
              FAQ trading
            </Link>
            <Link to="/contact-support" className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold text-ui-muted hover:text-ui-strong">
              Contact support
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}