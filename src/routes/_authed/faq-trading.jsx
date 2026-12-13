import { t } from "@/i18n/core";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const Route = createFileRoute("/_authed/faq-trading")({
  head: () => ({ meta: [{ title: t("FAQ trading · Fintex Capital") }] }),
  component: FaqPage,
});

const GROUPS = [
  {
    key: "cfd",
    label: "Comprendre les CFD",
    items: [
      {
        q: "Qu'est-ce qu'un CFD ?",
        a: "Un contrat sur la différence vous permet de spéculer sur la variation d'un actif sans le détenir. Vous gagnez ou perdez selon l'écart entre le prix d'entrée et le prix de sortie, multiplié par la taille de votre position.",
      },
      {
        q: "Comment est calculé mon résultat ?",
        a: "Résultat = (prix de sortie − prix d'entrée) ÷ taille du pip × valeur du pip × nombre de lots, inversé pour une vente. Le résultat est crédité ou débité de votre solde à la clôture.",
      },
      {
        q: "Qu'est-ce qu'un appel de marge ?",
        a: "Lorsque vos fonds propres deviennent insuffisants pour couvrir la marge utilisée, le niveau de marge baisse. Fintex réduit l'exposition ou clôture les positions les plus risquées lorsque le niveau devient critique.",
      },
      {
        q: "Puis-je conserver une position plusieurs jours ?",
        a: "Oui. Les positions restent ouvertes tant que vous ne les clôturez pas, avec un coût de financement quotidien (swap) appliqué selon l'instrument.",
      },
    ],
  },
  {
    key: "funding",
    label: "Dépôts & retraits",
    items: [
      {
        q: "Quel est le montant minimum de dépôt ?",
        a: "200 USD (Prime). Pro demande un dépôt de 500 USD et Elite de 5 000 USD. Les dépôts sont possibles via PayUnit (mobile money, carte), PayPal, USDT TRC20 ou virement bancaire.",
      },
      {
        q: "Quel est le montant minimum de retrait ?",
        a: "10 USD par défaut (le seuil en vigueur est affiché dans Dépôts & retraits). Un retrait exige une vérification d'identité validée et un solde disponible suffisant. Le montant est bloqué dès la demande puis exécuté par le desk.",
      },
      {
        q: "Combien de temps prend la validation ?",
        a: "Les dépôts sont vérifiés par le desk sous quelques heures ouvrées. Vous recevez une notification dès le crédit de votre compte.",
      },
      {
        q: "Puis-je annuler une demande de dépôt ?",
        a: "Oui, tant que le desk ne l'a pas validée. Un retrait annulé est immédiatement recrédité sur votre solde.",
      },
    ],
  },
  {
    key: "account",
    label: "Compte & vérification",
    items: [
      {
        q: "Quels documents sont demandés pour le KYC ?",
        a: "Une pièce d'identité officielle en cours de validité (carte nationale d'identité, passeport, permis de conduire ou titre de séjour, selon votre pays). Un justificatif de domicile peut être demandé avant un retrait important.",
      },
      {
        q: "Puis-je déposer avant la validation du KYC ?",
        a: "Oui, dès que votre dossier est soumis. En revanche, aucun retrait n'est possible avant validation par le desk conformité.",
      },
      {
        q: "Comment changer de type de compte ?",
        a: "Depuis Gestion du compte, le changement de palier est instantané et ne modifie pas votre numéro de compte.",
      },
      {
        q: "Le questionnaire d'adéquation est-il obligatoire ?",
        a: "Oui, il conditionne l'accès au premier ordre. Il évalue votre expérience, votre horizon et votre tolérance au risque.",
      },
    ],
  },
  {
    key: "execution",
    label: "Exécution & frais",
    items: [
      {
        q: "Quel spread appliquez-vous ?",
        a: "À partir de 0,8 pip sur EUR/USD selon le palier. Le spread est variable et reflète la liquidité disponible ; il est visible en permanence dans le ticket d'ordre.",
      },
      {
        q: "Y a-t-il des commissions ?",
        a: "Les coûts sont le spread, une éventuelle commission par lot selon le type de compte et le swap pour les positions gardées la nuit. Tous les montants sont détaillés dans le tableau des frais et affichés dans le ticket avant chaque ordre. Les dépôts sont sans frais.",
      },
      {
        q: "Comment fonctionnent les stop-loss et take-profit ?",
        a: "Ils sont exécutés automatiquement lorsque le prix atteint le seuil, y compris hors présence. Vous pouvez les modifier à tout moment depuis le terminal ou les détails de position.",
      },
      {
        q: "Quels ordres sont disponibles ?",
        a: "Marché, avec stop-loss et take-profit attachés. Les positions peuvent être clôturées partiellement en ajustant le volume via le desk.",
      },
    ],
  },
  {
    key: "security",
    label: "Sécurité",
    items: [
      {
        q: "Mes fonds sont-ils ségrégués ?",
        a: "Les fonds clients sont conservés sur des comptes ségrégués auprès de banques de premier rang, distincts des fonds propres de Fintex Capital.",
      },
      {
        q: "Comment activer la double authentification ?",
        a: "Depuis Centre de sécurité, activez l'authentification à deux facteurs (application d'authentification ou SMS).",
      },
      {
        q: "Que faire en cas d'accès suspect ?",
        a: "Changez immédiatement votre mot de passe, activez la 2FA et ouvrez un ticket prioritaire depuis Contact support.",
      },
    ],
  },
];

function FaqPage() {
  const [group, setGroup] = useState("cfd");
  const [query, setQuery] = useState("");

  const items = useMemo(() => {
    const term = query.toLowerCase().trim();
    if (term) {
      return GROUPS.flatMap((entry) => entry.items).filter((item) =>
        `${item.q} ${item.a}`.toLowerCase().includes(term)
      );
    }
    return GROUPS.find((entry) => entry.key === group)?.items ?? [];
  }, [group, query]);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Support"
        title="FAQ trading"
        subtitle="Réponses aux questions les plus fréquentes sur les CFD, les dépôts, les retraits et la conformité."
        actions={
          <Link
            to="/contact-support"
            className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted hover:text-ui-strong"
          >
            Contacter le desk
          </Link>
        }
      />

      <div className="relative max-w-[420px]">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ui-subtle" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher une question…"
          className="w-full border border-ui-line bg-ui-inset py-2 pl-9 pr-3 text-[12px] text-ui-strong placeholder:text-ui-subtle focus:border-[#10B981]/60 focus:outline-none"
        />
      </div>

      {!query && (
        <div className="mt-3 flex flex-wrap gap-1">
          {GROUPS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setGroup(entry.key)}
              className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                group === entry.key
                  ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                  : "border-ui-line text-ui-muted hover:text-ui-strong"
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 border border-ui-line bg-ui-panel px-4">
        {items.length === 0 ? (
          <p className="py-10 text-center text-[11.5px] text-ui-subtle">Aucune question ne correspond à cette recherche.</p>
        ) : (
          <Accordion type="single" collapsible className="w-full">
            {items.map((item, index) => (
              <AccordionItem key={item.q} value={`item-${index}`} className="border-ui-line last:border-0">
                <AccordionTrigger className="py-3 text-left text-[12px] font-semibold text-ui-strong hover:no-underline">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="pb-3 text-[11.5px] leading-relaxed text-ui-muted">{item.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-ui-line bg-ui-panel px-4 py-3">
        <p className="text-[11px] text-ui-muted">Vous ne trouvez pas votre réponse ? Le desk répond en moins de 4 heures ouvrées.</p>
        <Link to="/contact-support" className="bg-[#10B981] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#06241A]">
          Ouvrir un ticket
        </Link>
      </div>
    </AppShell>
  );
}