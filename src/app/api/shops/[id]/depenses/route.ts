import { audit } from "@/lib/audit";
import { requireFinanceAccess, toMinorOrNull } from "@/lib/accounting/api";
import { createExpense, listExpenses } from "@/lib/accounting/expenses";
import { parsePeriod } from "@/lib/accounting/period";
import { businessDateToInstant, expenseSchema } from "@/lib/accounting/schemas";
import { fail, ok, requestIp, requestUserAgent } from "@/lib/http";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/shops/:id/depenses — dépenses saisies de la boutique.
 *
 * La période (`?periode=AAAA-MM`) filtre la date d'engagement, pas la date
 * de saisie. Sans période, toutes les dépenses sont renvoyées.
 */
export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireFinanceAccess(id, "finance:read");
  if (!access.ok) return access.response;

  const period = parsePeriod(new URL(request.url).searchParams.get("periode"));
  const rows = await listExpenses(
    id,
    period ? { from: period.from, toExclusive: period.toExclusive } : undefined,
  );
  return ok({ expenses: rows, periode: period?.key ?? null });
}

/**
 * POST /api/shops/:id/depenses — enregistre une dépense.
 *
 * Écriture réservée à `finance:write` (rôle `accountant` compris). Chaque
 * écriture est journalisée dans l'audit.
 */
export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireFinanceAccess(id, "finance:write");
  if (!access.ok) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Corps de requête invalide (JSON attendu).");
  }

  const parsed = expenseSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      422,
      "Dépense invalide.",
      parsed.error.issues.map((issue) => issue.message),
    );
  }

  const amountMinor = toMinorOrNull(parsed.data.amount, access.shop.currency);
  if (amountMinor === null || amountMinor <= 0) {
    return fail(422, "Montant impossible à représenter dans cette devise.");
  }

  const row = await createExpense(id, access.userId, {
    label: parsed.data.label,
    category: parsed.data.category,
    amountMinor,
    currency: access.shop.currency,
    incurredAt: businessDateToInstant(parsed.data.incurredAt),
    supplier: parsed.data.supplier,
    reference: parsed.data.reference,
    note: parsed.data.note,
  });

  await audit({
    userId: access.userId,
    shopId: id,
    entityType: "expense",
    entityId: row.id,
    action: "accounting.expense_created",
    result: "success",
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: {
      shopId: id,
      label: row.label,
      category: row.category,
      amountMinor: row.amountMinor,
      currency: row.currency,
      incurredAt: row.incurredAt.toISOString(),
    },
  });

  return ok({ expense: row }, { status: 201 });
}
