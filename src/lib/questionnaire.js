// Questionnaire d'adéquation (appropriateness test) required before the first trade.
export const QUESTIONS = [
  {
    id: "experience",
    label: "Depuis combien de temps investissez-vous sur les marchés financiers ?",
    options: ["Aucune expérience", "Moins d'un an", "1 à 3 ans", "Plus de 3 ans"],
    scores: [0, 1, 2, 3],
  },
  {
    id: "products",
    label: "Quels produits avez-vous déjà négociés ?",
    options: ["Aucun", "Actions ou ETF", "Devises, indices ou matières premières", "Produits à effet de levier (CFD, futures)"],
    scores: [0, 1, 2, 3],
  },
  {
    id: "knowledge",
    label: "Comprenez-vous l'effet de levier et l'appel de marge ?",
    options: ["Pas du tout", "Partiellement", "Oui, clairement", "Oui, et je les utilise déjà"],
    scores: [0, 1, 2, 3],
  },
  {
    id: "loss",
    label: "Quelle perte maximale pouvez-vous accepter sur douze mois ?",
    options: ["Aucune perte", "Moins de 10 % du capital", "10 à 30 % du capital", "Plus de 30 % du capital"],
    scores: [0, 1, 2, 3],
  },
  {
    id: "horizon",
    label: "Quel est votre horizon d'investissement habituel ?",
    options: ["Je ne sais pas", "Moins d'un mois", "De 1 à 12 mois", "Plus d'un an"],
    scores: [0, 1, 2, 3],
  },
  {
    id: "funding",
    label: "Les fonds investis représentent-ils une épargne dont vous n'avez pas besoin à court terme ?",
    options: ["Non", "En partie", "Oui, majoritairement", "Oui, intégralement"],
    scores: [0, 1, 2, 3],
  },
];

export const MAX_SCORE = QUESTIONS.reduce((sum, question) => sum + Math.max(...question.scores), 0);

export function scoreAnswers(answers) {
  if (!Array.isArray(answers) || answers.length !== QUESTIONS.length) return 0;
  return answers.reduce((total, index, position) => {
    const question = QUESTIONS[position];
    const score = question.scores[index];
    return total + (typeof score === "number" ? score : 0);
  }, 0);
}

export function riskToleranceFor(score) {
  if (score <= 5) return "Prudent";
  if (score <= 10) return "Modéré";
  if (score <= 14) return "Dynamique";
  return "Agressif";
}