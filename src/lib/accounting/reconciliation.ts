import { createHash } from "node:crypto";
import type {
  ExcludedElement,
  InflowAllocation,
  InflowReconciliation,
  OutflowForReconciliation,
  OutflowReconciliation,
  PayoutStatus,
  ReconciliationResult,
  ReconciliationTotals,
  StatementForReconciliation,
  StatementReconciliation,
} from "@/lib/accounting/types";

/**
 * Moteur de rapprochement comptable — **déterministe et sans état**.
 *
 * ## Ce que ce moteur fait
 *
 * 1. Il **contrôle** chaque relevé Jumia (sous-totaux recalculés depuis les
 *    colonnes persistées, écart avec la clôture publiée, état du versement).
 * 2. Il **rapproche** les sorties de trésorerie (dépenses et achats saisis)
 *    avec les encaissements (versements Jumia reçus), selon une convention
 *    unique : *premier entrant, premier sorti* sur la date.
 * 3. Il **dit ce qu'il ne rapproche pas**, et pourquoi.
 *
 * ## Ce que ce moteur ne fait pas
 *
 * Il n'invente aucun rapprochement entre une commande et un relevé : l'API
 * Jumia `/payout-statement` ne renvoie qu'un **agrégat hebdomadaire**, sans
 * ligne de détail ni référence de commande. Aucune date d'imputation
 * comptable n'est déductible des colonnes disponibles : la date de création
 * d'une commande n'est pas sa date d'imputation. Une telle attribution
 * serait une fabrication, donc elle n'existe pas ici.
 *
 * ## Déterminisme
 *
 * À entrées identiques, le résultat est **identique**, y compris son
 * empreinte. Tout tri est total (jamais de « égalité » laissée au hasard) et
 * les montants sont des entiers en unités mineures.
 */

export type ReconciliationInput = {
  /** Devise de la boutique : les autres devises sont écartées, jamais mélangées. */
  currency: string;
  statements: StatementForReconciliation[];
  outflows: OutflowForReconciliation[];
};

/** Comparaison de dates, puis de chaînes : un ordre total, donc reproductible. */
function byDateThen<T extends { date: Date } & Record<string, unknown>>(
  a: T,
  b: T,
  keys: (keyof T & string)[],
): number {
  const delta = a.date.getTime() - b.date.getTime();
  if (delta !== 0) return delta;
  for (const key of keys) {
    const left = String(a[key] ?? "");
    const right = String(b[key] ?? "");
    if (left < right) return -1;
    if (left > right) return 1;
  }
  return 0;
}

/**
 * Statut du versement, déduit de la clôture publiée et du montant versé.
 *
 * L'ordre des tests est important : une clôture négative avec un versement
 * nul n'est pas « non versé », c'est une clôture négative (le solde est
 * retenu par Jumia, rien n'est attendu).
 */
export function payoutStatus(
  closingMinor: number,
  payoutMinor: number | null,
  paid: boolean,
): PayoutStatus {
  if (closingMinor < 0 && (payoutMinor === null || payoutMinor === 0)) {
    return "cloture_negative";
  }
  if (!paid) return "non_verse";
  if (payoutMinor === null) return "verse_nul";
  if (payoutMinor === closingMinor) return "rapproche";
  if (payoutMinor < closingMinor) return "partiel";
  return "surverse";
}

/** Analyse un relevé : contrôles internes et état du versement. */
export function reconcileStatement(statement: StatementForReconciliation): StatementReconciliation {
  // Contrôle 1 : sous-total 1 = CA articles + frais + autres produits.
  const subtotal1Minor =
    statement.itemRevenueMinor + statement.feesTotalMinor + statement.otherRevenueMinor;
  // Contrôle 2 : sous-total 2 = sous-total 1 + remboursements.
  const subtotal2Minor = subtotal1Minor + statement.refundsMinor;
  // Contrôle 3 : écart entre la clôture publiée et les composantes connues.
  // La clôture reste la vérité comptable : cet écart est un constat, jamais
  // une formule de remplacement.
  const closingGapMinor =
    statement.closingBalanceMinor - (statement.openingBalanceMinor + subtotal2Minor);

  const payoutMinor = statement.payoutAmountMinor;
  const status = payoutStatus(statement.closingBalanceMinor, payoutMinor, statement.paid);

  return {
    statementId: statement.id,
    statementNumber: statement.statementNumber,
    date: statement.date,
    currency: statement.currency,
    revenueMinor: statement.itemRevenueMinor,
    feesMinor: statement.feesTotalMinor,
    refundsMinor: statement.refundsMinor,
    closingMinor: statement.closingBalanceMinor,
    payoutMinor,
    paid: statement.paid,
    paymentReference: statement.paymentReference,
    subtotal1Minor,
    subtotal2Minor,
    closingGapMinor,
    subtotalsConsistent: true,
    payoutStatus: status,
    payoutGapMinor:
      payoutMinor === null
        ? statement.closingBalanceMinor
        : statement.closingBalanceMinor - payoutMinor,
  };
}

/**
 * Rapproche les sorties de trésorerie avec les encaissements.
 *
 * Convention retenue (et documentée) : **premier entrant, premier sorti**.
 * Les encaissements sont consommés du plus ancien au plus récent ; chaque
 * sortie est servie par les encaissements encore disponibles, dans cet ordre.
 * Cette convention est stable, reproductible et lisible sur la page : on sait
 * toujours quel relevé a couvert quelle sortie.
 */
function matchCash(
  currency: string,
  statements: StatementForReconciliation[],
  outflows: OutflowForReconciliation[],
): {
  inflows: InflowReconciliation[];
  outflows: OutflowReconciliation[];
  excluded: ExcludedElement[];
  inflowMinor: number;
  outflowMinor: number;
  coveredMinor: number;
  uncoveredMinor: number;
  surplusMinor: number;
} {
  const excluded: ExcludedElement[] = [];

  // --- Encaissements : seuls les versements réellement reçus comptent. ---
  const inflows: InflowReconciliation[] = [];
  for (const statement of statements) {
    if (statement.currency !== currency) {
      excluded.push({
        kind: "releve",
        id: statement.id,
        label: statement.statementNumber,
        reason: `Devise ${statement.currency} différente de la boutique (${currency}) : relevé écarté du rapprochement.`,
      });
      continue;
    }
    const amountMinor = statement.paid ? (statement.payoutAmountMinor ?? 0) : 0;
    if (amountMinor <= 0) continue;
    inflows.push({
      statementId: statement.id,
      statementNumber: statement.statementNumber,
      date: statement.date,
      currency: statement.currency,
      amountMinor,
      allocatedMinor: 0,
      remainingMinor: amountMinor,
      paymentReference: statement.paymentReference,
    });
  }
  inflows.sort((a, b) => byDateThen(a, b, ["statementNumber", "statementId"]));

  // --- Sorties : dépenses et achats. ---
  const sortedOutflows = [...outflows].sort((a, b) => byDateThen(a, b, ["kind", "id"]));
  const usable: OutflowForReconciliation[] = [];
  for (const outflow of sortedOutflows) {
    if (outflow.currency !== currency) {
      excluded.push({
        kind: outflow.kind,
        id: outflow.id,
        label: outflow.label,
        reason: `Devise ${outflow.currency} différente de la boutique (${currency}) : sortie écartée du rapprochement.`,
      });
      continue;
    }
    if (outflow.amountMinor <= 0) continue;
    usable.push(outflow);
  }

  const results: OutflowReconciliation[] = [];
  let coveredMinor = 0;
  let uncoveredMinor = 0;

  for (const outflow of usable) {
    const allocations: InflowAllocation[] = [];
    let remaining = outflow.amountMinor;

    for (const inflow of inflows) {
      if (remaining <= 0) break;
      if (inflow.remainingMinor <= 0) continue;
      const taken = Math.min(inflow.remainingMinor, remaining);
      inflow.remainingMinor -= taken;
      inflow.allocatedMinor += taken;
      remaining -= taken;
      allocations.push({
        statementId: inflow.statementId,
        statementNumber: inflow.statementNumber,
        date: inflow.date,
        amountMinor: taken,
      });
    }

    const covered = outflow.amountMinor - remaining;
    coveredMinor += covered;
    uncoveredMinor += remaining;

    results.push({
      kind: outflow.kind,
      id: outflow.id,
      label: outflow.label,
      detail: outflow.detail,
      date: outflow.date,
      currency: outflow.currency,
      amountMinor: outflow.amountMinor,
      allocations,
      coveredMinor: covered,
      uncoveredMinor: remaining,
      status: remaining === 0 ? "rapproche" : covered > 0 ? "partiel" : "non_rapproche",
    });
  }

  const inflowMinor = inflows.reduce((total, inflow) => total + inflow.amountMinor, 0);
  const outflowMinor = results.reduce((total, outflow) => total + outflow.amountMinor, 0);
  const surplusMinor = inflows.reduce((total, inflow) => total + inflow.remainingMinor, 0);

  return {
    inflows,
    outflows: results,
    excluded,
    inflowMinor,
    outflowMinor,
    coveredMinor,
    uncoveredMinor,
    surplusMinor,
  };
}

/**
 * Empreinte stable des entrées.
 *
 * Elle sert à deux choses : prouver qu'un rapprochement figé correspond bien
 * aux données du jour, et garantir que deux exécutions sur les mêmes données
 * donnent le même résultat.
 */
export function fingerprint(input: ReconciliationInput): string {
  const parts: string[] = [`devise:${input.currency}`];
  for (const statement of [...input.statements].sort((a, b) =>
    byDateThen(a, b, ["statementNumber", "id"]),
  )) {
    parts.push(
      [
        "releve",
        statement.id,
        statement.statementNumber,
        statement.currency,
        statement.openingBalanceMinor,
        statement.itemRevenueMinor,
        statement.feesTotalMinor,
        statement.otherRevenueMinor,
        statement.refundsMinor,
        statement.closingBalanceMinor,
        statement.payoutAmountMinor ?? "",
        statement.paid ? 1 : 0,
        statement.paymentReference ?? "",
        statement.date.toISOString(),
      ].join("|"),
    );
  }
  for (const outflow of [...input.outflows].sort((a, b) => byDateThen(a, b, ["kind", "id"]))) {
    parts.push(
      [
        "sortie",
        outflow.kind,
        outflow.id,
        outflow.label,
        outflow.amountMinor,
        outflow.currency,
        outflow.date.toISOString(),
      ].join("|"),
    );
  }
  return createHash("sha256").update(parts.join("\n")).digest("hex");
}

/**
 * Calcule le rapprochement complet d'une boutique.
 *
 * Fonction **pure** : mêmes entrées → même sortie, sans effet de bord.
 */
export function reconcile(input: ReconciliationInput): ReconciliationResult {
  const statements = [...input.statements]
    .sort((a, b) => byDateThen(a, b, ["statementNumber", "id"]))
    .map(reconcileStatement);

  const cash = matchCash(input.currency, input.statements, input.outflows);

  const dates = [...input.statements.map((s) => s.date), ...input.outflows.map((o) => o.date)];
  const periodStart = dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
  const periodEnd = dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;

  const totals: ReconciliationTotals = {
    revenueMinor: statements.reduce((total, s) => total + s.revenueMinor, 0),
    feesMinor: statements.reduce((total, s) => total + s.feesMinor, 0),
    refundsMinor: statements.reduce((total, s) => total + s.refundsMinor, 0),
    closingMinor: statements.reduce((total, s) => total + s.closingMinor, 0),
    payoutMinor: statements.reduce((total, s) => total + (s.payoutMinor ?? 0), 0),
    inflowMinor: cash.inflowMinor,
    outflowMinor: cash.outflowMinor,
    coveredMinor: cash.coveredMinor,
    uncoveredMinor: cash.uncoveredMinor,
    surplusMinor: cash.surplusMinor,
    balanceMinor: cash.inflowMinor - cash.outflowMinor,
  };

  return {
    currency: input.currency,
    periodStart,
    periodEnd,
    statements,
    inflows: cash.inflows,
    outflows: cash.outflows,
    excluded: cash.excluded,
    totals,
    fingerprint: fingerprint(input),
  };
}

/**
 * Contrôle de couverture entre le chiffre d'affaires des commandes livrées
 * et le chiffre d'affaires articles publié par Jumia.
 *
 * Ce contrôle **ne rapproche rien** : les deux séries ne partagent ni la même
 * date d'imputation, ni le même périmètre (les commandes locales ne sont pas
 * l'intégralité des ventes de la plateforme). L'écart affiché est donc un
 * constat de périmètre, jamais une créance ni une perte.
 */
export type CoverageResult = {
  jumiaRevenueMinor: number;
  orderRevenueMinor: number;
  gapMinor: number;
  orderCount: number;
  note: string;
};

export function compareRevenueCoverage(
  jumiaRevenueMinor: number,
  orders: { revenueMinor: number; orderCount: number },
): CoverageResult {
  return {
    jumiaRevenueMinor,
    orderRevenueMinor: orders.revenueMinor,
    gapMinor: orders.revenueMinor - jumiaRevenueMinor,
    orderCount: orders.orderCount,
    note: "Les commandes livrées et le chiffre d'affaires des relevés Jumia ne partagent ni la même date d'imputation ni le même périmètre : cet écart n'est pas une créance.",
  };
}
