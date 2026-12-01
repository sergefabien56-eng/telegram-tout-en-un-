import { audit } from "@/lib/audit";
import { requireFinanceAccess, toMinorOrNull } from "@/lib/accounting/api";
import { deletePurchase, findVariant, updatePurchase } from "@/lib/accounting/purchases";
import { businessDateToInstant, purchaseUpdateSchema } from "@/lib/accounting/schemas";
import { fail, ok, requestIp, requestUserAgent } from "@/lib/http";

type Params = { params: Promise<{ id: string; purchaseId: string }> };

/**
 * PATCH /api/shops/:id/achats/:purchaseId — corrige un achat.
 *
 * Si des lignes sont fournies, elles **remplacent** les lignes existantes :
 * on resaisit un achat, on ne lui empile pas des doublons.
 */
export async function PATCH(request: Request, { params }: Params) {
  const { id, purchaseId } = await params;
  const access = await requireFinanceAccess(id, "finance:write");
  if (!access.ok) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Corps de requête invalide (JSON attendu).");
  }

  const parsed = purchaseUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      422,
      "Modification invalide.",
      parsed.error.issues.map((issue) => issue.message),
    );
  }

  const values: Record<string, unknown> = {};
  if (parsed.data.supplierName !== undefined) values.supplierName = parsed.data.supplierName;
  if (parsed.data.reference !== undefined) values.reference = parsed.data.reference;
  if (parsed.data.note !== undefined) values.note = parsed.data.note;
  if (parsed.data.status !== undefined) values.status = parsed.data.status;
  if (parsed.data.purchasedAt !== undefined) {
    values.purchasedAt = businessDateToInstant(parsed.data.purchasedAt);
  }

  let lines:
    | Array<{
        variantId: string | null;
        sellerSku: string | null;
        description: string;
        quantity: number;
        unitPriceMinor: number;
        currency: string;
      }>
    | undefined;

  if (parsed.data.lines) {
    lines = [];
    for (const [index, line] of parsed.data.lines.entries()) {
      const unitPriceMinor = toMinorOrNull(line.unitPrice, access.shop.currency);
      if (unitPriceMinor === null) {
        return fail(
          422,
          `Prix d'achat impossible à représenter dans cette devise (ligne ${index + 1}).`,
        );
      }
      let variantId: string | null = null;
      let sellerSku: string | null = line.sellerSku ?? null;
      if (line.variantId || sellerSku) {
        const variant = await findVariant(id, { variantId: line.variantId, sellerSku });
        if (!variant) {
          return fail(422, `Déclinaison inconnue dans cette boutique (ligne ${index + 1}).`);
        }
        variantId = variant.id;
        sellerSku = variant.sellerSku ?? sellerSku;
      }
      lines.push({
        variantId,
        sellerSku,
        description: line.description,
        quantity: line.quantity,
        unitPriceMinor,
        currency: access.shop.currency,
      });
    }
  }

  const entry = await updatePurchase(id, purchaseId, values, lines);
  if (!entry) return fail(404, "Achat introuvable dans cette boutique.");

  await audit({
    userId: access.userId,
    shopId: id,
    entityType: "purchase",
    entityId: entry.purchase.id,
    action: "accounting.purchase_updated",
    result: "success",
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: { shopId: id, changes: { ...values, lignes: lines?.length } },
  });

  return ok({ achat: entry });
}

/**
 * DELETE /api/shops/:id/achats/:purchaseId — supprime un achat et ses lignes.
 */
export async function DELETE(request: Request, { params }: Params) {
  const { id, purchaseId } = await params;
  const access = await requireFinanceAccess(id, "finance:write");
  if (!access.ok) return access.response;

  const deleted = await deletePurchase(id, purchaseId);
  if (!deleted) return fail(404, "Achat introuvable dans cette boutique.");

  await audit({
    userId: access.userId,
    shopId: id,
    entityType: "purchase",
    entityId: purchaseId,
    action: "accounting.purchase_deleted",
    result: "success",
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: { shopId: id },
  });

  return ok({ deleted: true });
}
