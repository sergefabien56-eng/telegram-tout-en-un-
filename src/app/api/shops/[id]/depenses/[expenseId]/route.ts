import { audit } from "@/lib/audit";
import { requireFinanceAccess, toMinorOrNull } from "@/lib/accounting/api";
import { deleteExpense, updateExpense } from "@/lib/accounting/expenses";
import { businessDateToInstant, expenseUpdateSchema } from "@/lib/accounting/schemas";
import { fail, ok, requestIp, requestUserAgent } from "@/lib/http";

type Params = { params: Promise<{ id: string; expenseId: string }> };

/**
 * PATCH /api/shops/:id/depenses/:expenseId — corrige une dépense.
 *
 * La dépense doit appartenir à la boutique visée : sinon la réponse est un
 * `404`, jamais la donnée d'une autre boutique.
 */
export async function PATCH(request: Request, { params }: Params) {
  const { id, expenseId } = await params;
  const access = await requireFinanceAccess(id, "finance:write");
  if (!access.ok) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Corps de requête invalide (JSON attendu).");
  }

  const parsed = expenseUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      422,
      "Modification invalide.",
      parsed.error.issues.map((issue) => issue.message),
    );
  }

  const values: Record<string, unknown> = {};
  if (parsed.data.label !== undefined) values.label = parsed.data.label;
  if (parsed.data.category !== undefined) values.category = parsed.data.category;
  if (parsed.data.supplier !== undefined) values.supplier = parsed.data.supplier;
  if (parsed.data.reference !== undefined) values.reference = parsed.data.reference;
  if (parsed.data.note !== undefined) values.note = parsed.data.note;
  if (parsed.data.incurredAt !== undefined) {
    values.incurredAt = businessDateToInstant(parsed.data.incurredAt);
  }
  if (parsed.data.amount !== undefined) {
    const amountMinor = toMinorOrNull(parsed.data.amount, access.shop.currency);
    if (amountMinor === null || amountMinor <= 0) {
      return fail(422, "Montant impossible à représenter dans cette devise.");
    }
    values.amountMinor = amountMinor;
  }

  const row = await updateExpense(id, expenseId, values);
  if (!row) return fail(404, "Dépense introuvable dans cette boutique.");

  await audit({
    userId: access.userId,
    shopId: id,
    entityType: "expense",
    entityId: row.id,
    action: "accounting.expense_updated",
    result: "success",
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: { shopId: id, changes: values },
  });

  return ok({ expense: row });
}

/**
 * DELETE /api/shops/:id/depenses/:expenseId — supprime une dépense.
 *
 * La suppression est définitive : elle est journalisée dans l'audit avec le
 * contenu supprimé, pour que la trace reste complète.
 */
export async function DELETE(request: Request, { params }: Params) {
  const { id, expenseId } = await params;
  const access = await requireFinanceAccess(id, "finance:write");
  if (!access.ok) return access.response;

  const deleted = await deleteExpense(id, expenseId);
  if (!deleted) return fail(404, "Dépense introuvable dans cette boutique.");

  await audit({
    userId: access.userId,
    shopId: id,
    entityType: "expense",
    entityId: expenseId,
    action: "accounting.expense_deleted",
    result: "success",
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: { shopId: id },
  });

  return ok({ deleted: true });
}
