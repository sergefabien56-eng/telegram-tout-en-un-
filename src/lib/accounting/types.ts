/**
 * Types et règles partagées de la gestion comptable.
 *
 * Ce module est **pur** : ni base de données, ni Node, ni React. Il peut
 * donc être importé par un composant client (catégories de dépenses, libellés
 * de statuts) comme par le serveur (moteur de rapprochement).
 */

/**
 * Catégories de dépenses.
 *
 * Elles servent à ** regrouper** les sorties saisies, pas à les contraindre :
 * une catégorie inconnue ne casse rien, elle est simplement affichée telle
 * quelle. Le serveur valide néanmoins la liste ci-dessous pour éviter les
 * fautes de frappe.
 */
export const EXPENSE_CATEGORIES = [
  { key: "logistique", label: "Logistique" },
  { key: "emballage", label: "Emballage" },
  { key: "transport", label: "Transport" },
  { key: "marketing", label: "Marketing" },
  { key: "fournitures", label: "Fournitures" },
  { key: "main_doeuvre", label: "Main-d'œuvre" },
  { key: "impots", label: "Impôts et taxes" },
  { key: "frais", label: "Frais bancaires" },
  { key: "autre", label: "Autre" },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["key"];

export const EXPENSE_CATEGORY_KEYS: readonly string[] = EXPENSE_CATEGORIES.map((c) => c.key);

/** Libellé lisible d'une catégorie (repli sur la clé si inconnue). */
export function expenseCategoryLabel(key: string): string {
  return EXPENSE_CATEGORIES.find((c) => c.key === key)?.label ?? key;
}

/**
 * Libellé lisible d'une devise, pour les libellés de formulaire.
 *
 * Le franc CFA s'affiche « FCFA » comme dans le reste de l'application
 * (`formatMoney`), et non « XOF » : le vendeur ne connaît pas le code ISO.
 */
export function currencyLabel(currency: string): string {
  const upper = currency.toUpperCase();
  if (upper === "XOF" || upper === "XAF") return "FCFA";
  if (upper === "GNF") return "GNF";
  return upper;
}

/** Statuts d'un bon de commande / facture fournisseur. */
export const PURCHASE_STATUSES = [
  { key: "received", label: "Reçu" },
  { key: "cancelled", label: "Annulé" },
] as const;

export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number]["key"];

export const PURCHASE_STATUS_KEYS: readonly string[] = PURCHASE_STATUSES.map((s) => s.key);

export function purchaseStatusLabel(key: string): string {
  return PURCHASE_STATUSES.find((s) => s.key === key)?.label ?? key;
}

/**
 * Statut d'un versement Jumia, déduit de la comparaison entre la clôture
 * publiée par Jumia et le montant effectivement versé.
 *
 * - `rapproche` : versé, pour le montant exact de la clôture ;
 * - `partiel` : versé, mais pour un montant inférieur à la clôture ;
 * - `surverse` : versé, pour un montant supérieur à la clôture ;
 * - `verse_nul` : Jumia marque le relevé payé, mais aucun montant n'est
 *  attached — donnée incomplète, signalée comme telle ;
 * - `non_verse` : le relevé n'est pas encore payé ;
 * - `cloture_negative` : la clôture est négative, donc aucun versement
 *   n'est attendu (Jumia retient le solde).
 */
export type PayoutStatus =
  "rapproche" | "partiel" | "surverse" | "verse_nul" | "non_verse" | "cloture_negative";

export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  rapproche: "Rapproché",
  partiel: "Partiellement versé",
  surverse: "Versement supérieur à la clôture",
  verse_nul: "Marqué payé sans montant",
  non_verse: "Non versé",
  cloture_negative: "Clôture négative",
};

/** Statut d'une sortie de trésorerie face aux encaissements disponibles. */
export type OutflowStatus = "rapproche" | "partiel" | "non_rapproche";

export const OUTFLOW_STATUS_LABELS: Record<OutflowStatus, string> = {
  rapproche: "Rapproché",
  partiel: "Partiellement rapproché",
  non_rapproche: "Non rapproché",
};

/**
 * Relevé Jumia, réduit aux champs dont le rapprochement a besoin.
 *
 * Ce type est volontairement **plat** : le moteur ne connaît ni la base, ni
 * Drizzle. Il reçoit des données et rend un résultat, ce qui le rend
 * testable et déterministe.
 */
export type StatementForReconciliation = {
  id: string;
  statementNumber: string;
  currency: string;
  openingBalanceMinor: number;
  itemRevenueMinor: number;
  shipmentFeeMinor: number;
  feesTotalMinor: number;
  otherRevenueMinor: number;
  refundsMinor: number;
  closingBalanceMinor: number;
  payoutAmountMinor: number | null;
  paid: boolean;
  paymentReference: string | null;
  /** Date comptable du relevé (`remote_created_at`). */
  date: Date;
};

/**
 * Sortie de trésorerie : une dépense ou un achat.
 *
 * Les deux partagent le même traitement de rapprochement ; ils ne diffèrent
 * que par le libellé affiché et par le nom de la table d'origine.
 */
export type OutflowForReconciliation = {
  kind: "depense" | "achat";
  id: string;
  label: string;
  /** Précision affichée (fournisseur, référence, nombre de lignes…). */
  detail: string | null;
  amountMinor: number;
  currency: string;
  /** Date d'engagement de la sortie. */
  date: Date;
};

/** Affectation d'une sortie sur un encaissement. */
export type InflowAllocation = {
  statementId: string;
  statementNumber: string;
  date: Date;
  amountMinor: number;
};

export type StatementReconciliation = {
  statementId: string;
  statementNumber: string;
  date: Date;
  currency: string;
  revenueMinor: number;
  feesMinor: number;
  refundsMinor: number;
  closingMinor: number;
  payoutMinor: number | null;
  paid: boolean;
  paymentReference: string | null;
  /**
   * Sous-total 1 recalculé depuis les colonnes persistées
   * (CA articles + frais + autres produits).
   */
  subtotal1Minor: number;
  /** Sous-total 2 recalculé (sous-total 1 + remboursements). */
  subtotal2Minor: number;
  /**
   * Écart entre la **clôture publiée par Jumia** et la somme des composantes
   * connues. Le solde de clôture reste la vérité comptable : cet écart est un
   * contrôle, pas une formule de remplacement.
   */
  closingGapMinor: number;
  /** Les deux sous-totaux se recalculent-ils exactement ? */
  subtotalsConsistent: boolean;
  payoutStatus: PayoutStatus;
  /** Écart entre la clôture et le versement (positif = montant non versé). */
  payoutGapMinor: number;
};

export type InflowReconciliation = {
  statementId: string;
  statementNumber: string;
  date: Date;
  currency: string;
  amountMinor: number;
  /** Part de l'encaissement affectée à une sortie. */
  allocatedMinor: number;
  /** Part encore disponible. */
  remainingMinor: number;
  paymentReference: string | null;
};

export type OutflowReconciliation = {
  kind: "depense" | "achat";
  id: string;
  label: string;
  detail: string | null;
  date: Date;
  currency: string;
  amountMinor: number;
  allocations: InflowAllocation[];
  /** Montant couvert par un encaissement. */
  coveredMinor: number;
  /** Montant non couvert : aucun encaissement disponible. */
  uncoveredMinor: number;
  status: OutflowStatus;
};

/** Élément écarté du rapprochement, avec le motif de l'exclusion. */
export type ExcludedElement = {
  kind: "releve" | "depense" | "achat";
  id: string;
  label: string;
  reason: string;
};

export type ReconciliationTotals = {
  revenueMinor: number;
  feesMinor: number;
  refundsMinor: number;
  closingMinor: number;
  payoutMinor: number;
  /** Total des versements reçus (encaissements). */
  inflowMinor: number;
  /** Total des sorties saisies. */
  outflowMinor: number;
  /** Part des sorties couverte par un encaissement. */
  coveredMinor: number;
  /** Part des sorties sans encaissement disponible. */
  uncoveredMinor: number;
  /** Encaissements non encore affectés. */
  surplusMinor: number;
  /** Solde de trésorerie : versements reçus − sorties saisies. */
  balanceMinor: number;
};

export type ReconciliationResult = {
  currency: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  statements: StatementReconciliation[];
  inflows: InflowReconciliation[];
  outflows: OutflowReconciliation[];
  excluded: ExcludedElement[];
  totals: ReconciliationTotals;
  /**
   * Empreinte des entrées : deux exécutions sur les mêmes données donnent la
   * même empreinte. Elle permet de figer un rapprochement et de vérifier
   * plus tard que les données n'ont pas bougé.
   */
  fingerprint: string;
};
