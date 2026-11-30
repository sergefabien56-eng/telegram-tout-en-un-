import { and, desc, eq, gte, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { expenseDates, listExpenses } from "@/lib/accounting/expenses";
import { listPurchases, purchaseDates } from "@/lib/accounting/purchases";
import { reconcile, type ReconciliationInput } from "@/lib/accounting/reconciliation";
import { monthsOf, periodLabel } from "@/lib/accounting/period";
import type {
  OutflowForReconciliation,
  ReconciliationResult,
  StatementForReconciliation,
} from "@/lib/accounting/types";

/**
 * Assemblage et conservation des rapprochements.
 *
 * Le moteur (`src/lib/accounting/reconciliation.ts`) est pur : cette couche
 * lui fournit les données persistées, puis enregistre une **photographie**
 * du résultat quand le vendeur demande à le figer.
 */

export type ReconciliationPeriodFilter = {
  from?: Date | null;
  toExclusive?: Date | null;
};

/** Relevés d'une boutique, convertis pour le moteur. */
export async function loadStatements(
  shopId: string,
  period?: ReconciliationPeriodFilter,
): Promise<StatementForReconciliation[]> {
  const db = getDb();
  const conditions = [eq(schema.payoutStatements.shopId, shopId)];
  if (period?.from) conditions.push(gte(schema.payoutStatements.remoteCreatedAt, period.from));
  if (period?.toExclusive) {
    conditions.push(lt(schema.payoutStatements.remoteCreatedAt, period.toExclusive));
  }
  const rows = await db
    .select()
    .from(schema.payoutStatements)
    .where(and(...conditions))
    .orderBy(schema.payoutStatements.remoteCreatedAt);

  return rows.map((row) => ({
    id: row.id,
    statementNumber: row.statementNumber,
    currency: row.currency,
    openingBalanceMinor: row.openingBalanceMinor,
    itemRevenueMinor: row.itemRevenueMinor,
    shipmentFeeMinor: row.shipmentFeeMinor,
    feesTotalMinor: row.feesTotalMinor,
    otherRevenueMinor: row.otherRevenueMinor,
    refundsMinor: row.refundsMinor,
    closingBalanceMinor: row.closingBalanceMinor,
    payoutAmountMinor: row.payoutAmountMinor,
    paid: row.paid,
    paymentReference: row.paymentReference,
    date: row.remoteCreatedAt,
  }));
}

/**
 * Sorties de trésorerie : dépenses saisies et achats saisis.
 *
 * Un achat **annulé** n'est pas une sortie : il est écarté, avec son motif.
 */
export async function loadOutflows(
  shopId: string,
  period?: ReconciliationPeriodFilter,
): Promise<OutflowForReconciliation[]> {
  const [expenses, purchases] = await Promise.all([
    listExpenses(shopId, period),
    listPurchases(shopId, period),
  ]);

  const outflows: OutflowForReconciliation[] = [];

  for (const expense of expenses) {
    outflows.push({
      kind: "depense",
      id: expense.id,
      label: expense.label,
      detail: expense.supplier ?? expense.reference ?? null,
      amountMinor: expense.amountMinor,
      currency: expense.currency,
      date: expense.incurredAt,
    });
  }

  for (const entry of purchases) {
    if (entry.purchase.status === "cancelled") continue;
    outflows.push({
      kind: "achat",
      id: entry.purchase.id,
      label: entry.purchase.supplierName,
      detail:
        entry.lines.length === 1
          ? (entry.lines[0]?.description ?? null)
          : `${entry.lines.length} lignes`,
      amountMinor: entry.totalMinor,
      currency: entry.purchase.currency,
      date: entry.purchase.purchasedAt,
    });
  }

  return outflows;
}

/** Assemble les entrées du moteur pour une boutique et une période. */
export async function loadReconciliationInput(
  shopId: string,
  currency: string,
  period?: ReconciliationPeriodFilter,
): Promise<ReconciliationInput> {
  const [statements, outflows] = await Promise.all([
    loadStatements(shopId, period),
    loadOutflows(shopId, period),
  ]);
  return { currency, statements, outflows };
}

/** Calcule le rapprochement courant d'une boutique. */
export async function computeReconciliation(
  shopId: string,
  currency: string,
  period?: ReconciliationPeriodFilter,
): Promise<ReconciliationResult> {
  const input = await loadReconciliationInput(shopId, currency, period);
  return reconcile(input);
}

export type ReconciliationRunRow = typeof schema.reconciliationRuns.$inferSelect;

/** Fige un rapprochement : photographie signée par l'empreinte des données. */
export async function saveReconciliationRun(
  shopId: string,
  userId: string,
  result: ReconciliationResult,
): Promise<ReconciliationRunRow> {
  const db = getDb();
  const [row] = await db
    .insert(schema.reconciliationRuns)
    .values({
      shopId,
      scope: "cash",
      periodStart: result.periodStart ?? new Date(0),
      periodEnd: result.periodEnd ?? new Date(0),
      currency: result.currency,
      fingerprint: result.fingerprint,
      statementsCount: result.statements.length,
      matchedCount: result.outflows.filter((outflow) => outflow.status === "rapproche").length,
      unmatchedCount: result.outflows.filter((outflow) => outflow.status !== "rapproche").length,
      unmatchedAmountMinor: result.totals.uncoveredMinor,
      surplusMinor: result.totals.surplusMinor,
      detail: JSON.parse(JSON.stringify(result)) as unknown as Record<string, unknown>,
      generatedById: userId,
      generatedAt: new Date(),
    })
    .returning();
  if (!row) throw new Error("Enregistrement du rapprochement impossible.");
  return row;
}

/** Historique des rapprochements figés d'une boutique. */
export async function listReconciliationRuns(
  shopId: string,
  limit = 10,
): Promise<ReconciliationRunRow[]> {
  const db = getDb();
  return db
    .select()
    .from(schema.reconciliationRuns)
    .where(eq(schema.reconciliationRuns.shopId, shopId))
    .orderBy(desc(schema.reconciliationRuns.generatedAt))
    .limit(limit);
}

/**
 * Périodes disponibles pour une boutique : tous les mois couverts par ses
 * relevés, ses dépenses et ses achats.
 *
 * C'est cette liste qui alimente le filtre de période : elle est établie à
 * partir des données présentes, jamais d'un calendrier supposé.
 */
export async function availablePeriods(shopId: string): Promise<{ key: string; label: string }[]> {
  const [statements, expenses, purchases] = await Promise.all([
    loadStatements(shopId),
    expenseDates(shopId),
    purchaseDates(shopId),
  ]);
  const dates = [...statements.map((s) => s.date), ...expenses, ...purchases];
  const keys = monthsOf(dates);
  return keys.reverse().map((key) => ({ key, label: periodLabel(key) }));
}
