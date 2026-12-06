import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const FAQS = [
  {
    q: "What trading platforms do you have?",
    a: "Fintex provides access to MetaTrader 5 for rolling spot FX and CFDs, a full Web Trader in any modern browser, and the upcoming Fintex Trading App with native iOS and Android execution.",
  },
  {
    q: "What types of accounts can I choose from?",
    a: "Three principal account levels — Prime, Pro and Elite — tailored to beginners, active retail traders and professional desks. Every tier has access to the full instrument selection.",
  },
  {
    q: "What is the minimum deposit to start trading?",
    a: "Prime starts from $100, Pro from $1,000 and Elite from $10,000. Minimums are confirmed during onboarding and can be funded in USD or AED.",
  },
  {
    q: "How quick are trade executions on your platform?",
    a: "With low-latency infrastructure and direct connections to Tier-1 liquidity providers, execution is routed in under 50ms across every supported asset class.",
  },
  {
    q: "Can I trade with leverage?",
    a: "Yes. Leverage is adjustable and aligned to each client's risk profile and CMA requirements. Maximum leverage is 1:400 on Prime and Pro tiers; Elite is capped at 1:200.",
  },
  {
    q: "Are my funds segregated?",
    a: "Client funds are held in segregated accounts with Tier-1 UAE banks, separate from the company's own capital, under CMA Category 1 oversight.",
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
            Still unsure? Our Limassol dealing desk answers every business day, in English and French.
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