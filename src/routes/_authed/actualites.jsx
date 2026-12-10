import { t } from "@/i18n/core";
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";
import { INSTRUMENTS, formatPrice, formatChange } from "@/lib/instruments";
import { useLiveChanges, useLivePrices } from "@/hooks/useLivePrices";
import { useTradingState } from "@/hooks/useTradingState";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge } from "@/components/app/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authed/actualites")({
  head: () => ({ meta: [{ title: t("Actualités marchés · Fintex Capital") }] }),
  component: NewsPage,
});

const ALL = INSTRUMENTS.map((inst) => inst.symbol);

const ARTICLES = [
  {
    id: "or",
    category: "Matières premières",
    title: t("L'or se maintient au-dessus de 3 780 $, porté par la demande de valeurs refuges"),
    excerpt:
      "Le métal jaune conserve ses gains alors que les rendements obligataires se stabilisent et que les investisseurs ajustent leurs positions avant la réunion de la Fed.",
    time: "il y a 18 min",
    author: "Desk marchés · Chypre",
    body: [
      "L'or spot évolue dans une fourchette étroite mais élevée, soutenu par un flux constant d'achats de couverture. Les opérateurs surveillent la zone des 3 780 $ comme support immédiat et celle des 3 820 $ comme résistance.",
      "Sur le plan technique, la moyenne mobile à 50 périodes reste ascendante et le volume se maintient au-dessus de sa moyenne mensuelle. Une clôture au-dessus de la résistance ouvrirait la voie à une extension du mouvement.",
      "Les investisseurs institutionnels privilégient une exposition modérée avant les annonces macroéconomiques de la semaine, ce qui limite l'amplitude des variations.",
    ],
  },
  {
    id: "dollar",
    category: "Devises",
    title: t("EUR/USD : le dollar reprend l'initiative avant les chiffres de l'emploi américain"),
    excerpt:
      "La paire reste cantonnée sous 1,0850 tandis que le marché intègre un statu quo de la Fed et des données d'emploi contrastées.",
    time: "il y a 42 min",
    author: "Analyse FX",
    body: [
      "L'euro cède une partie de ses gains de la veille face à un dollar plus ferme. Les traders attendent le rapport ADP puis les chiffres officiels de l'emploi pour calibrer leurs anticipations de taux.",
      "Un chiffre supérieur aux attentes renforcerait le billet vert, tandis qu'un chiffre décevant pourrait relancer le rebond de la monnaie unique vers 1,0900.",
      "Les volumes restent modérés et la volatilité implicite progresse à l'approche des publications.",
    ],
  },
  {
    id: "indices",
    category: "Indices",
    title: t("Wall Street hésite : les technologies reculent, les valeurs cycliques résistent"),
    excerpt:
      "Le S&P 500 et le NASDAQ évoluent en baisse modérée, les investisseurs arbitrant entre valorisations élevées et résultats trimestriels solides.",
    time: "il y a 1 h",
    author: "Desk actions",
    body: [
      "Les indices américains ont ouvert en léger repli, pénalisés par la correction des valeurs de croissance. Les secteurs de l'énergie et de l'industrie limitent toutefois la baisse.",
      "Les contrats CFD US500 et US100 restent très liquides, avec des spreads stables tout au long de la séance.",
      "La publication des résultats de plusieurs poids lourds technologiques cette semaine constitue le principal catalyseur à court terme.",
    ],
  },
  {
    id: "petrole",
    category: "Énergies",
    title: t("Le brut WTI se stabilise autour de 78 $ avant les stocks américains"),
    excerpt:
      "Les cours du pétrole évoluent peu, le marché évaluant l'offre de l'OPEP+ et la demande asiatique avant les données hebdomadaires de l'EIA.",
    time: "il y a 2 h",
    author: "Énergie",
    body: [
      "Le WTI conserve le support des 77,50 $ après une séance volatile. Le Brent reste légèrement mieux orienté, soutenu par des spreads physiques fermes.",
      "Une baisse des stocks supérieure aux attentes pourrait propulser les cours vers 79,50 $, alors qu'une hausse inattendue fragiliserait le support.",
      "Le gaz naturel reste sous pression avec des températures supérieures à la normale en Europe.",
    ],
  },
  {
    id: "crypto",
    category: "Crypto",
    title: t("Bitcoin au-dessus de 96 000 $ : les flux institutionnels soutiennent le marché"),
    excerpt:
      "La première capitalisation mondiale progresse de plus de 2 % sur la séance, portée par des entrées continues sur les produits cotés.",
    time: "il y a 3 h",
    author: "Actifs numériques",
    body: [
      "Le bitcoin poursuit son mouvement haussier et teste la zone des 96 500 $. Les altcoins suivent avec des amplitudes plus marquées.",
      "Les CFDs crypto de la plateforme permettent de s'exposer à la variation de prix avec une marge de 10 %, sans détenir l'actif sous-jacent.",
      "La volatilité reste élevée : un dimensionnement prudent des positions est recommandé.",
    ],
  },
  {
    id: "banques-centrales",
    category: "Banques centrales",
    title: t("BCE et Fed : deux décisions, un même message de patience"),
    excerpt:
      "Les deux institutions devraient maintenir leurs taux cette semaine, tout en laissant la porte ouverte à un assouplissement au premier trimestre.",
    time: "il y a 5 h",
    author: "Recherche macro",
    body: [
      "Les marchés anticipent un statu quo de part et d'autre, avec une attention particulière portée au ton des communiqués et aux projections d'inflation.",
      "Une communication plus dovale soutiendrait les actions et pèserait sur les devises concernées, tandis qu'un discours ferme aurait l'effet inverse.",
      "Les annonces sont inscrites au calendrier économique de la plateforme, avec leur niveau d'impact.",
    ],
  },
];

function NewsPage() {
  const { account } = useTradingState();
  const prices = useLivePrices(ALL);
  const changes = useLiveChanges();
  const [selected, setSelected] = useState(null);

  const movers = [...INSTRUMENTS]
    .sort((a, b) => Math.abs(changes[b.symbol] ?? 0) - Math.abs(changes[a.symbol] ?? 0))
    .slice(0, 4);

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Marchés en direct"
        title="Actualités marchés"
        subtitle="Fil d'information en continu et analyses du desk, alignés sur les prix en temps réel de la plateforme."
      />

      <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-3">
          <Panel title="Fil en direct" subtitle="Généré à partir des prix de la plateforme">
            <div className="space-y-2">
              {movers.map((inst) => {
                const price = prices[inst.symbol];
                const positive = changes[inst.symbol] >= 0;
                return (
                  <div key={inst.symbol} className="flex items-center gap-3 border-b border-[#1F2937]/70 pb-2 last:border-0 last:pb-0">
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center ${
                        positive ? "bg-[#10B981]/15 text-[#10B981]" : "bg-[#EF4444]/15 text-[#EF4444]"
                      }`}
                    >
                      {positive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                    </span>
                    <p className="flex-1 text-[11.5px] leading-snug text-[#D1D5DB]">
                      <span className="font-semibold text-[#F9FAFB]">{inst.symbol}</span>{" "}
                      {t(`${positive ? "progresse" : "recule"} de ${Math.abs(changes[inst.symbol] ?? 0).toFixed(2)}% à`)}{" "}
                      <span className="tnum">{formatPrice(price, inst.digits)}</span> · {inst.name}
                    </p>
                    <span className="shrink-0 text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">live</span>
                  </div>
                );
              })}
            </div>
          </Panel>

          {ARTICLES.map((article) => (
            <button
              key={article.id}
              type="button"
              onClick={() => setSelected(article)}
              className="block w-full border border-[#1F2937] bg-[#111827] p-4 text-left transition-colors hover:border-[#10B981]/30"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge tone="info">{article.category}</Badge>
                <span className="text-[9.5px] text-[#6B7280]">{article.time}</span>
              </div>
              <h2 className="mt-2 font-display text-[15px] font-bold leading-snug text-[#F9FAFB]">{article.title}</h2>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#9CA3AF]">{article.excerpt}</p>
              <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#10B981]">
                Lire l'analyse <ArrowUpRight className="h-3 w-3" />
              </span>
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <Panel title="Indicateurs clés" subtitle="Mise à jour continue">
            <div className="space-y-1.5">
              {INSTRUMENTS.slice(0, 8).map((inst) => {
                const price = prices[inst.symbol];
                const positive = changes[inst.symbol] >= 0;
                return (
                  <div key={inst.symbol} className="flex items-center justify-between border-b border-[#1F2937]/60 pb-1.5 last:border-0">
                    <span className="text-[10.5px] text-[#9CA3AF]">{inst.symbol}</span>
                    <span className="tnum text-[10.5px] text-[#F9FAFB]">{formatPrice(price, inst.digits)}</span>
                    <span className={`tnum text-[10px] font-semibold ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                      {formatChange(changes[inst.symbol])}
                    </span>
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel title="Avertissement" subtitle="Information, pas conseil">
            <p className="text-[10.5px] leading-relaxed text-[#9CA3AF]">
              Les contenus publiés sont fournis à titre informatif et ne constituent pas une recommandation
              d'investissement. Le trading de CFD comporte un risque de perte en capital. Les cotations proviennent de flux de marché en direct (Binance, Kraken, gold-api, Yahoo Finance).
            </p>
          </Panel>
        </div>
      </div>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[85vh] max-w-[680px] overflow-y-auto border-[#1F2937] bg-[#0B111C] text-[#F9FAFB]">
          {selected && (
            <>
              <DialogHeader>
                <Badge tone="info">{selected.category}</Badge>
                <DialogTitle className="mt-2 text-left font-display text-[19px] font-bold leading-snug text-[#F9FAFB]">
                  {selected.title}
                </DialogTitle>
              </DialogHeader>
              <p className="text-[10px] text-[#6B7280]">
                {selected.author} · {selected.time}
              </p>
              <div className="mt-2 space-y-3">
                {selected.body.map((paragraph) => (
                  <p key={paragraph.slice(0, 24)} className="text-[12px] leading-relaxed text-[#D1D5DB]">
                    {paragraph}
                  </p>
                ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}