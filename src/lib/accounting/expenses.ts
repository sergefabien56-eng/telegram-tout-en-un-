import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * Accès aux **dépenses** saisies.
 *
 * Toute lecture et toute écriture passe par `shopId` : une dépense hors
 * périmètre n'est jamais renvoyée, jamais modifiable. Le filtre de période
 * s'applique à la date d'engagement (`incurred_at`), pas à la date de saisie.
 */

export type ExpenseRow = typeof schema.expenses.$inferSelect;

export type ExpensePeriodFilter = {
  from?: Date | null;
  toExclusive?: Date | null;
};

/** Dépenses d'une boutique, de la plus récente à la plus ancienne. */
export async function listExpenses(
  shopId: string,
  period?: ExpensePeriodFilter,
): Promise<ExpenseRow[]> {
  const db = getDb();
  const conditions = [eq(schema.expenses.shopId, shopId)];
  if (period?.from) conditions.push(gte(schema.expenses.incurredAt, period.from));
  if (period?.toExclusive) conditions.push(lt(schema.expenses.incurredAt, period.toExclusive));
  return db
    .select()
    .from(schema.expenses)
    .where(and(...conditions))
    .orderBy(desc(schema.expenses.incurredAt), desc(schema.expenses.createdAt));
}

/** Dépenses d'une boutique, de la plus ancienne à la plus récente. */
export async function listExpensesChronological(
  shopId: string,
  period?: ExpensePeriodFilter,
): Promise<ExpenseRow[]> {
  const rows = await listExpenses(shopId, period);
  return [...rows].sort((a, b) => a.incurredAt.getTime() - b.incurredAt.getTime());
}

export type ExpenseValues = {
  label: string;
  category: string;
  amountMinor: number;
  currency: string;
  incurredAt: Date;
  supplier: string | null;
  reference: string | null;
  note: string | null;
};

/** Enregistre une dépense. */
export async function createExpense(
  shopId: string,
  userId: string,
  values: ExpenseValues,
): Promise<ExpenseRow> {
  const db = getDb();
  const [row] = await db
    .insert(schema.expenses)
    .values({ ...values, shopId, createdById: userId })
    .returning();
  if (!row) throw new Error("Insertion de la dépense impossible.");
  return row;
}

/** Modifie une dépense (hors périmètre : `null`). */
export async function updateExpense(
  shopId: string,
  expenseId: string,
  values: Partial<ExpenseValues>,
): Promise<ExpenseRow | null> {
  const db = getDb();
  const [row] = await db
    .update(schema.expenses)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(schema.expenses.id, expenseId), eq(schema.expenses.shopId, shopId)))
    .returning();
  return row ?? null;
}

/** Supprime une dépense (hors périmètre : `false`). */
export async function deleteExpense(shopId: string, expenseId: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .delete(schema.expenses)
    .where(and(eq(schema.expenses.id, expenseId), eq(schema.expenses.shopId, shopId)))
    .returning({ id: schema.expenses.id });
  return rows.length > 0;
}

/** Dépenses groupées par catégorie (totaux de la période). */
export async function summarizeExpensesByCategory(
  shopId: string,
  period?: ExpensePeriodFilter,
): Promise<{ category: string; totalMinor: number; count: number }[]> {
  const rows = await listExpenses(shopId, period);
  const map = new Map<string, { category: string; totalMinor: number; count: number }>();
  for (const row of rows) {
    const current = map.get(row.category) ?? { category: row.category, totalMinor: 0, count: 0 };
    current.totalMinor += row.amountMinor;
    current.count += 1;
    map.set(row.category, current);
  }
  return [...map.values()].sort((a, b) => b.totalMinor - a.totalMinor);
}

/** Dates d'engagement des dépenses (pour la liste des périodes disponibles). */
export async function expenseDates(shopId: string): Promise<Date[]> {
  const db = getDb();
  const rows = await db
    .select({ incurredAt: schema.expenses.incurredAt })
    .from(schema.expenses)
    .where(eq(schema.expenses.shopId, shopId))
    .orderBy(asc(schema.expenses.incurredAt));
  return rows.map((row) => row.incurredAt);
}
