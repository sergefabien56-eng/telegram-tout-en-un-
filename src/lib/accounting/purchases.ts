import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * Accès aux **achats** saisis (en-tête + lignes).
 *
 * Le total d'un achat n'est pas stocké : il se déduit de ses lignes
 * (`quantité × prix d'achat unitaire`). Une valeur redondante finirait par
 * diverger de ses lignes ; ici, la ligne est la seule vérité.
 */

export type PurchaseRow = typeof schema.purchases.$inferSelect;
export type PurchaseLineRow = typeof schema.purchaseLines.$inferSelect;

export type PurchaseWithLines = {
  purchase: PurchaseRow;
  lines: PurchaseLineRow[];
  /** Total des lignes, en unités mineures. */
  totalMinor: number;
};

export type PurchasePeriodFilter = {
  from?: Date | null;
  toExclusive?: Date | null;
};

/** Achats d'une boutique, du plus récent au plus ancien, avec leurs lignes. */
export async function listPurchases(
  shopId: string,
  period?: PurchasePeriodFilter,
): Promise<PurchaseWithLines[]> {
  const db = getDb();
  const conditions = [eq(schema.purchases.shopId, shopId)];
  if (period?.from) conditions.push(gte(schema.purchases.purchasedAt, period.from));
  if (period?.toExclusive) conditions.push(lt(schema.purchases.purchasedAt, period.toExclusive));

  const purchases = await db
    .select()
    .from(schema.purchases)
    .where(and(...conditions))
    .orderBy(desc(schema.purchases.purchasedAt), desc(schema.purchases.createdAt));

  if (purchases.length === 0) return [];

  const lines = await db
    .select()
    .from(schema.purchaseLines)
    .where(eq(schema.purchaseLines.shopId, shopId))
    .orderBy(asc(schema.purchaseLines.createdAt));

  const byPurchase = new Map<string, PurchaseLineRow[]>();
  for (const line of lines) {
    const list = byPurchase.get(line.purchaseId) ?? [];
    list.push(line);
    byPurchase.set(line.purchaseId, list);
  }

  return purchases.map((purchase) => {
    const purchaseLines = byPurchase.get(purchase.id) ?? [];
    return {
      purchase,
      lines: purchaseLines,
      totalMinor: purchaseLines.reduce(
        (total, line) => total + line.quantity * line.unitPriceMinor,
        0,
      ),
    };
  });
}

export type PurchaseValues = {
  supplierName: string;
  reference: string | null;
  purchasedAt: Date;
  currency: string;
  status: string;
  note: string | null;
};

export type PurchaseLineValues = {
  variantId: string | null;
  sellerSku: string | null;
  description: string;
  quantity: number;
  unitPriceMinor: number;
  currency: string;
};

/** Enregistre un achat et ses lignes. */
export async function createPurchase(
  shopId: string,
  userId: string,
  values: PurchaseValues,
  lines: PurchaseLineValues[],
): Promise<PurchaseWithLines> {
  const db = getDb();
  const [purchase] = await db
    .insert(schema.purchases)
    .values({ ...values, shopId, createdById: userId })
    .returning();
  if (!purchase) throw new Error("Insertion de l'achat impossible.");

  const inserted = lines.length
    ? await db
        .insert(schema.purchaseLines)
        .values(lines.map((line) => ({ ...line, purchaseId: purchase.id, shopId })))
        .returning()
    : [];

  return {
    purchase,
    lines: inserted,
    totalMinor: inserted.reduce((total, line) => total + line.quantity * line.unitPriceMinor, 0),
  };
}

/**
 * Modifie un achat.
 *
 * Si de nouvelles lignes sont fournies, elles **remplacent** les anciennes :
 * un achat se corrige en resaisissant ses lignes, jamais en y ajoutant un
 * doublon.
 */
export async function updatePurchase(
  shopId: string,
  purchaseId: string,
  values: Partial<PurchaseValues>,
  lines?: PurchaseLineValues[],
): Promise<PurchaseWithLines | null> {
  const db = getDb();
  const [purchase] = await db
    .update(schema.purchases)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(schema.purchases.id, purchaseId), eq(schema.purchases.shopId, shopId)))
    .returning();
  if (!purchase) return null;

  if (lines) {
    await db.delete(schema.purchaseLines).where(eq(schema.purchaseLines.purchaseId, purchaseId));
    if (lines.length > 0) {
      await db
        .insert(schema.purchaseLines)
        .values(lines.map((line) => ({ ...line, purchaseId, shopId })));
    }
  }

  const current = await db
    .select()
    .from(schema.purchaseLines)
    .where(eq(schema.purchaseLines.purchaseId, purchaseId))
    .orderBy(asc(schema.purchaseLines.createdAt));

  return {
    purchase,
    lines: current,
    totalMinor: current.reduce((total, line) => total + line.quantity * line.unitPriceMinor, 0),
  };
}

/** Supprime un achat et ses lignes (hors périmètre : `false`). */
export async function deletePurchase(shopId: string, purchaseId: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .delete(schema.purchases)
    .where(and(eq(schema.purchases.id, purchaseId), eq(schema.purchases.shopId, shopId)))
    .returning({ id: schema.purchases.id });
  return rows.length > 0;
}

export type VariantLookup = {
  id: string;
  sellerSku: string | null;
  productId: string;
  name: string;
  purchasePriceMinor: number | null;
};

/**
 * Retrouve une déclinaison **dans la boutique** (par identifiant ou par SKU).
 *
 * Sert à rattacher une ligne d'achat au catalogue et à comparer le prix payé
 * au prix d'achat de référence — sans jamais écrire dans le catalogue.
 */
export async function findVariant(
  shopId: string,
  criteria: { variantId?: string | null; sellerSku?: string | null },
): Promise<VariantLookup | null> {
  if (!criteria.variantId && !criteria.sellerSku) return null;
  const db = getDb();
  const conditions = [eq(schema.products.shopId, shopId)];
  if (criteria.variantId) conditions.push(eq(schema.productVariants.id, criteria.variantId));
  else conditions.push(eq(schema.productVariants.sellerSku, criteria.sellerSku as string));

  const rows = await db
    .select({
      id: schema.productVariants.id,
      sellerSku: schema.productVariants.sellerSku,
      productId: schema.productVariants.productId,
      purchasePriceMinor: schema.productVariants.purchasePriceMinor,
      name: schema.products.name,
    })
    .from(schema.productVariants)
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .where(and(...conditions))
    .limit(1);

  return rows[0] ?? null;
}

/** Dates d'achat d'une boutique (pour la liste des périodes disponibles). */
export async function purchaseDates(shopId: string): Promise<Date[]> {
  const db = getDb();
  const rows = await db
    .select({ purchasedAt: schema.purchases.purchasedAt })
    .from(schema.purchases)
    .where(eq(schema.purchases.shopId, shopId))
    .orderBy(asc(schema.purchases.purchasedAt));
  return rows.map((row) => row.purchasedAt);
}
