import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const FAQS = [
  {
    q: "Sur quelles plateformes puis-je trader ?",
    a: "Le terminal Fintex fonctionne dans tout navigateur récent et s'installe comme une application sur iPhone, Android et ordinateur (PWA) : mêmes cotations en direct, mêmes ordres, même compte.",
  },
  {
    q: "Quels types de compte proposez-vous ?",
    a: "Trois niveaux — Prime, Pro et Elite — pour les débutants, les traders actifs et les gros volumes. Tous donnent accès à l'ensemble des instruments ; seuls les spreads et le service changent.",
  },
  {
    q: "Quel est le dépôt minimum pour commencer ?",
    a: "Le dépôt minimum est de $200, crédité en USD. Vous choisissez votre type de compte lors du dépôt : Pro à partir de $500, Elite à partir de $5 000. Le niveau s'active dès que le dépôt est crédité.",
  },
  {
    q: "Comment mes ordres sont-ils exécutés ?",
    a: "Les ordres au marché sont exécutés au prix en direct au moment de leur réception, à l'achat ou à la vente selon le spread de votre niveau. Stop-loss, take-profit et ordres en attente sont surveillés en continu par nos serveurs, même application fermée.",
  },
  {
    q: "Puis-je trader avec effet de levier ?",
    a: "Oui, jusqu'à 1:400 sur le Forex selon l'instrument et votre profil de risque. La marge requise est affichée avant chaque ordre.",
  },
  {
    q: "Puis-je m'entraîner avant de trader avec de l'argent réel ?",
    a: "Oui. Chaque client dispose d'un compte démo crédité de $10,000 virtuels, aux prix réels du marché. Vous passez du démo au réel en un clic et pouvez réinitialiser le solde démo à tout moment.",
  },
  {
    q: "Proposez-vous un bonus de bienvenue ?",
    a: "Oui : votre premier dépôt confirmé reçoit automatiquement un bonus de 50 % s'il est effectué en crypto (USDT) et de 20 % avec les autres moyens de paiement. Le bonus devient retirable après le volume de trading indiqué dans votre espace.",
  },
  {
    q: "Fintex Capital est-il régulé ?",
    a: "Fintex Capital Financial Markets LLC est agréée par la CMA des Émirats arabes unis (catégorie 1, licence 20200000248). Metaloft Technologies Ltd détient une licence internationale de courtage et de chambre de compensation de l'Anjouan Offshore Finance Authority (licence L15955/MT).",
  },
  {
    q: "Mes fonds sont-ils ségrégués ?",
    a: "Les fonds des clients sont conservés sur des comptes ségrégués auprès de banques de premier rang aux Émirats, séparés des fonds propres de la société, sous la supervision de la CMA (catégorie 1).",
  },
];

export default function FaqSection() {
  return (
    <section className="bg-card py-16 lg:py-24">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-5 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
        <div>
          <p className="eyebrow">Frequently asked</p>
          <h2 className="mt-3 font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-[36px]">
            Common questions, briefly answered.
          </h2>
          <p className="mt-4 max-w-[320px] text-[13px] leading-relaxed text-ink/50">
            Une question ? Notre desk répond chaque jour ouvré, en français et en anglais.
          </p>
        </div>

        <Accordion type="single" collapsible className="w-full">
          {FAQS.map((faq, index) => (
            <AccordionItem key={faq.q} value={`item-${index}`} className="border-border">
              <AccordionTrigger className="py-4 text-left font-display text-[14.5px] font-bold text-ink hover:no-underline">
                {faq.q}
              </AccordionTrigger>
              <AccordionContent className="pb-4 text-[13px] leading-relaxed text-ink/55">{faq.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}