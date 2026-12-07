import { t } from "@/i18n/core";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Circle, Clock, GraduationCap } from "lucide-react";
import { useTradingState } from "@/hooks/useTradingState";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge } from "@/components/app/ui";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const Route = createFileRoute("/_authed/education")({
  head: () => ({ meta: [{ title: t("Guide de trading · Fintex Capital") }] }),
  component: EducationPage,
});

const MODULES = [
  {
    level: "Débutant",
    tone: "up",
    title: t("Comprendre les CFD"),
    lessons: [
      {
        title: t("Qu'est-ce qu'un CFD ?"),
        duration: "6 min",
        points: [
          "Un CFD (Contract for Difference) est un accord entre vous et le courtier sur la variation de prix d'un actif, sans détention de l'actif.",
          "Vous pouvez être long (achat) si vous anticipez une hausse, ou short (vente) si vous anticipez une baisse.",
          "Le résultat est égal à la variation de prix multipliée par la taille de la position.",
        ],
      },
      {
        title: t("Lots, pips et valeur du pip"),
        duration: "8 min",
        points: [
          "Le volume se mesure en lots : 1 lot forex standard représente 100 000 unités de devise de base.",
          "Un pip est la plus petite variation de prix conventionnelle : 0,0001 sur EUR/USD, 0,01 sur USD/JPY.",
          "La valeur du pip dépend de l'instrument et du volume : elle est affichée dans le ticket d'ordre.",
        ],
      },
      {
        title: t("Spread, bid et ask"),
        duration: "5 min",
        points: [
          "Le bid est le prix auquel vous vendez, l'ask le prix auquel vous achetez.",
          "L'écart entre les deux est le spread : c'est le coût principal d'un trade sans commission.",
          "Vous entrez au ask en achat et au bid en vente ; à la clôture, c'est le prix opposé qui s'applique.",
        ],
      },
    ],
  },
  {
    level: "Intermédiaire",
    tone: "info",
    title: t("Marge et effet de levier"),
    lessons: [
      {
        title: t("Calcul de la marge requise"),
        duration: "7 min",
        points: [
          "La marge est la garantie immobilisée pour ouvrir une position : notionnel × taux de marge.",
          "Avec un levier de 1:400, une position forex de 100 000 $ immobilise 250 $ de marge.",
          "La marge libre correspond à l'écart entre les fonds propres et la marge déjà utilisée.",
        ],
      },
      {
        title: t("Niveau de marge et appels"),
        duration: "6 min",
        points: [
          "Le niveau de marge est le rapport entre les fonds propres et la marge utilisée.",
          "Un niveau faible signifie que les pertes flottantes consomment votre marge disponible.",
          "Réduire la taille des positions ou clôturer les pertes limite ce risque.",
        ],
      },
      {
        title: t("Dimensionner une position"),
        duration: "9 min",
        points: [
          "Définissez d'abord le risque en devise (par exemple 1 % du capital).",
          "Divisez ce risque par la distance au stop-loss exprimée en pips × valeur du pip.",
          "Le résultat donne le volume maximum à utiliser pour ce trade.",
        ],
      },
    ],
  },
  {
    level: "Avancé",
    tone: "warn",
    title: t("Stratégie et discipline"),
    lessons: [
      {
        title: t("Construire un plan de trading"),
        duration: "10 min",
        points: [
          "Un plan définit les instruments suivis, les horaires, les conditions d'entrée et de sortie.",
          "Il fixe aussi le risque par trade, la perte journalière maximale et le nombre de trades quotidiens.",
          "Le respect du plan compte davantage que la qualité d'une analyse isolée.",
        ],
      },
      {
        title: t("Analyse technique appliquée"),
        duration: "12 min",
        points: [
          "Les supports et résistances délimitent des zones où la probabilité de réaction augmente.",
          "Les moyennes mobiles servent de filtre de tendance, pas de signal d'entrée isolé.",
          "Le volume confirme ou invalide un mouvement de prix.",
        ],
      },
      {
        title: t("Journal de trading"),
        duration: "8 min",
        points: [
          "Notez chaque trade : thèse, entrée, sortie, résultat et émotion ressentie.",
          "L'analyse de l'historique révèle les schémas perdants récurrents.",
          "La page Analyse de performance de la plateforme fournit les statistiques de base.",
        ],
      },
    ],
  },
];

const GLOSSARY = [
  { term: "CFD", definition: "Contrat sur la différence : produit dérivé suivant le prix d'un actif sous-jacent." },
  { term: "Pip", definition: "Plus petite variation de prix conventionnelle d'une paire de devises." },
  { term: "Spread", definition: "Écart entre le prix d'achat (ask) et le prix de vente (bid)." },
  { term: "Marge", definition: "Garantie immobilisée pour maintenir une position ouverte." },
  { term: "Levier", definition: "Rapport entre la taille de la position et la marge immobilisée." },
  { term: "Stop-loss", definition: "Ordre de clôture automatique destiné à limiter la perte." },
  { term: "Take-profit", definition: "Ordre de clôture automatique destiné à sécuriser un gain." },
  { term: "Slippage", definition: "Écart entre le prix attendu et le prix d'exécution effectif." },
];

function EducationPage() {
  const { account } = useTradingState();
  const [done, setDone] = useState([]);
  const totalLessons = MODULES.reduce((sum, module) => sum + module.lessons.length, 0);

  const toggle = (key) => {
    setDone((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  };

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Académie"
        title="Guide de trading"
        subtitle="Un parcours progressif pour comprendre les CFD, maîtriser la marge et construire une méthode disciplinée."
        actions={<Badge tone="info">{totalLessons} leçons</Badge>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Modules" value={MODULES.length} hint="Débutant à avancé" />
        <StatCard label="Leçons terminées" value={`${done.length}/${totalLessons}`} tone="up" />
        <StatCard label="Progression" value={`${Math.round((done.length / totalLessons) * 100)}%`} />
        <StatCard label="Format" value="8–12 min" hint="Lecture courte et appliquée" />
      </div>

      <div className="mt-3 space-y-3">
        {MODULES.map((module) => (
          <Panel
            key={module.level}
            title={`${module.level} · ${module.title}`}
            subtitle={`${module.lessons.length} leçons`}
            actions={<Badge tone={module.tone}>{module.level}</Badge>}
            bodyClassName="p-0"
          >
            <Accordion type="single" collapsible className="w-full">
              {module.lessons.map((lesson, index) => {
                const key = `${module.level}-${index}`;
                const complete = done.includes(key);
                return (
                  <AccordionItem key={key} value={key} className="border-[#1F2937] px-4 last:border-0">
                    <AccordionTrigger className="py-3 text-left hover:no-underline">
                      <span className="flex flex-1 items-center gap-2">
                        {complete ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-[#4B5563]" />
                        )}
                        <span className="text-[12px] font-semibold text-[#F9FAFB]">{lesson.title}</span>
                        <span className="ml-auto flex items-center gap-1 pr-2 text-[9.5px] text-[#6B7280]">
                          <Clock className="h-3 w-3" /> {lesson.duration}
                        </span>
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="pb-3">
                      <ul className="space-y-1.5 pl-6">
                        {lesson.points.map((point) => (
                          <li key={point.slice(0, 20)} className="list-disc text-[11.5px] leading-relaxed text-[#9CA3AF]">
                            {point}
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => toggle(key)}
                        className={`mt-3 ml-6 border px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] ${
                          complete
                            ? "border-[#10B981]/50 text-[#10B981]"
                            : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                        }`}
                      >
                        {complete ? "Terminé" : "Marquer comme terminé"}
                      </button>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          </Panel>
        ))}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Glossaire" subtitle="Le vocabulaire essentiel">
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {GLOSSARY.map((item) => (
              <div key={item.term} className="border-b border-[#1F2937]/60 pb-1.5">
                <p className="text-[11px] font-semibold text-[#F9FAFB]">{item.term}</p>
                <p className="text-[10.5px] leading-relaxed text-[#9CA3AF]">{item.definition}</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Mettre en pratique" subtitle="Passer de la théorie au terminal">
          <div className="space-y-3">
            <div className="flex items-start gap-2">
              <GraduationCap className="mt-0.5 h-4 w-4 text-[#10B981]" />
              <p className="text-[11.5px] leading-relaxed text-[#9CA3AF]">
                Ouvrez une position de 0,01 lot pour observer l'effet du spread et de la marge sans risque
                significatif sur votre compte démo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/terminal"
                className="bg-[#10B981] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
              >
                Ouvrir le terminal
              </Link>
              <Link
                to="/gestion-risques"
                className="border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Gérer mes risques
              </Link>
            </div>
            <p className="text-[10px] leading-relaxed text-[#6B7280]">
              Les CFD sont des produits à effet de levier : la majorité des comptes de particuliers perd de l'argent.
              N'investissez que des sommes que vous pouvez vous permettre de perdre.
            </p>
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}