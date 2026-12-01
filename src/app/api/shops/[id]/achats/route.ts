import { audit } from "@/lib/audit";
import { requireFinanceAccess, toMinorOrNull } from "@/lib/accounting/api";
import { createPurchase, findVariant, listPurchases } from "@/lib/accounting/purchases";
import { parsePeriod } from "@/lib/accounting/period";
import { businessDateToInstant, purchaseSchema } from "@/lib/accounting/schemas";
import { fail, ok, requestIp, requestUserAgent } from "@/lib/http";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/shops/:id/achats — achats saisis de la boutique, avec leurs lignes.
 *
 * Le total renvoyé est déduit des lignes : il n'existe pas de total stocké.
 */
export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireFinanceAccess(id, "finance:read");
  if (!access.ok) return access.response;

  const period = parsePeriod(new URL(request.url).searchParams.get("periode"));
  const rows = await listPurchases(
    id,
    period ? { from: period.from, toExclusive: period.toExclusive } : undefined,
  );
  return ok({ achats: rows, periode: period?.key ?? null });
}

/**
 * POST /api/shops/:id/achats — enregistre un achat et ses lignes.
 *
 * Une ligne peut être rattachée à une déclinaison du catalogue ; ce
 * rattachement est **vérifié** (la déclinaison doit être de la boutique) et
 * sert à comparer le prix payé au prix d'achat de référence. Il n'écrit
 * jamais dans le catalogue.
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

  const parsed = purchaseSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      422,
      "Achat invalide.",
      parsed.error.issues.map((issue) => issue.message),
    );
  }

  const lines = [];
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

  const entry = await createPurchase(
    id,
    access.userId,
    {
      supplierName: parsed.data.supplierName,
      reference: parsed.data.reference,
      purchasedAt: businessDateToInstant(parsed.data.purchasedAt),
      currency: access.shop.currency,
      status: parsed.data.status,
      note: parsed.data.note,
    },
    lines,
  );

  await audit({
    userId: access.userId,
    shopId: id,
    entityType: "purchase",
    entityId: entry.purchase.id,
    action: "accounting.purchase_created",
    result: "success",
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: {
      shopId: id,
      supplierName: entry.purchase.supplierName,
      totalMinor: entry.totalMinor,
      currency: entry.purchase.currency,
      lines: entry.lines.length,
      purchasedAt: entry.purchase.purchasedAt.toISOString(),
    },
  });

  return ok({ achat: entry }, { status: 201 });
}
