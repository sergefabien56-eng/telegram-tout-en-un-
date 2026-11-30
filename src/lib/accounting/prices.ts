import { and, eq, gte, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { normalizeOrderStatus, STATUS_LIVREES } from "@/lib/order-status";

/**
 * Prix d'achat du catalogue et couverture des marges.
 *
 * Le prix d'achat d'un SKU est une **saisie du vendeur** (`/prix`) : Jumia ne
 * le fournit pas. Tant qu'il manque, le coût de revient et la marge ne sont
 * pas calculables — et cette page le dit au lieu d'afficher un zéro.
 */

export type VariantPriceRow = {
  id: string;
  sellerSku: string | null;
  variationName: string | null;
  productName: string;
  currency: string;
  priceMinor: number | null;
  salePriceMinor: number | null;
  purchasePriceMinor: number | null;
  stockGlobal: number | null;
};

/** Déclinaisons d'une boutique avec leurs prix. */
export async function listVariantPrices(shopId: string): Promise<VariantPriceRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.productVariants.id,
      sellerSku: schema.productVariants.sellerSku,
      variationName: schema.productVariants.variationName,
      productName: schema.products.name,
      currency: schema.productVariants.currency,
      priceMinor: schema.productVariants.priceMinor,
      salePriceMinor: schema.productVariants.salePriceMinor,
      purchasePriceMinor: schema.productVariants.purchasePriceMinor,
      stockGlobal: schema.productVariants.stockGlobal,
    })
    .from(schema.productVariants)
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .where(eq(schema.products.shopId, shopId));

  return rows.map((row) => ({
    ...row,
    variationName: row.variationName ?? null,
  }));
}

export type PurchasePriceSummary = {
  /** Nombre de déclinaisons de la boutique. */
  total: number;
  /** Déclinaisons dont le prix d'achat est renseigné. */
  withPurchasePrice: number;
  /** Déclinaisons sans prix d'achat : c'est ce qui manque, pas un zéro. */
  missing: number;
  /** Déclinaisons pour lesquelles une marge est calculable. */
  marginAvailable: number;
  /** Taux de marge moyen, en points de base (10 000 = 100 %). */
  marginRateBp: number | null;
  /** Marge unitaire moyenne des déclinaisons éligibles. */
  averageMarginMinor: number | null;
};

/**
 * Résume la couverture des prix d'achat.
 *
 * Fonction **pure** : elle ne lit pas la base, elle ne fait qu'expliquer les
 * lignes reçues. La marge n'est calculée que sur les déclinaisons qui
 * disposent **à la fois** d'un prix de vente et d'un prix d'achat.
 */
export function summarizePurchasePrices(rows: readonly VariantPriceRow[]): PurchasePriceSummary {
  let withPurchasePrice = 0;
  let marginAvailable = 0;
  let totalSale = 0;
  let totalMargin = 0;

  for (const row of rows) {
    if (row.purchasePriceMinor !== null) withPurchasePrice += 1;
    const sale = row.salePriceMinor ?? row.priceMinor;
    if (sale !== null && sale > 0 && row.purchasePriceMinor !== null) {
      marginAvailable += 1;
      totalSale += sale;
      totalMargin += sale - row.purchasePriceMinor;
    }
  }

  const eligible = rows.filter((row) => {
    const sale = row.salePriceMinor ?? row.priceMinor;
    return sale !== null && sale > 0 && row.purchasePriceMinor !== null;
  });

  return {
    total: rows.length,
    withPurchasePrice,
    missing: rows.length - withPurchasePrice,
    marginAvailable,
    marginRateBp: totalSale > 0 ? Math.round((totalMargin * 10_000) / totalSale) : null,
    averageMarginMinor: eligible.length ? Math.round(totalMargin / eligible.length) : null,
  };
}

/** Marge unitaire d'une déclinaison, ou `null` si elle n'est pas calculable. */
export function variantMargin(row: VariantPriceRow): number | null {
  const sale = row.salePriceMinor ?? row.priceMinor;
  if (sale === null || row.purchasePriceMinor === null) return null;
  return sale - row.purchasePriceMinor;
}

export type CostOfSold = {
  /** Coût d'achat des articles vendus **et livrés** (unités mineures). */
  costMinor: number;
  /** Chiffre d'affaires payé des mêmes articles. */
  revenueMinor: number;
  /** Articles vendus dont le prix d'achat est connu. */
  pricedLines: number;
  /** Articles vendus sans prix d'achat : leur coût manque. */
  unpricedLines: number;
  /** Marge brute des articles livrés, en points de base (null si incomplète). */
  marginRateBp: number | null;
  /** Vrai si tous les articles vendus ont un prix d'achat. */
  complete: boolean;
};

/**
 * Coût de revient des articles **livrés**.
 *
 * Le coût d'achat n'est connu que pour les SKU renseignés : tant qu'un seul
 * article vendu manque, le résultat est **incomplet** et la marge globale
 * n'est pas publiée. On affiche alors ce qui est connu, et on dit ce qui
 * manque.
 */
export async function costOfSold(shopId: string): Promise<CostOfSold> {
  const db = getDb();
  const [variants, items] = await Promise.all([
    listVariantPrices(shopId),
    db
      .select({
        sellerSku: schema.orderItems.sellerSku,
        paidMinor: schema.orderItems.paidPriceMinor,
        status: schema.orders.status,
      })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
      .where(eq(schema.orderItems.shopId, shopId)),
  ]);

  const purchaseBySku = new Map<string, number>();
  for (const variant of variants) {
    if (variant.sellerSku && variant.purchasePriceMinor !== null) {
      purchaseBySku.set(variant.sellerSku, variant.purchasePriceMinor);
    }
  }

  let costMinor = 0;
  let revenueMinor = 0;
  let pricedLines = 0;
  let unpricedLines = 0;

  for (const item of items) {
    if (!STATUS_LIVREES.includes(normalizeOrderStatus(item.status))) continue;
    const paid = item.paidMinor ?? 0;
    revenueMinor += paid;
    const cost = item.sellerSku ? purchaseBySku.get(item.sellerSku) : undefined;
    if (cost === undefined) {
      unpricedLines += 1;
      continue;
    }
    costMinor += cost;
    pricedLines += 1;
  }

  const complete = unpricedLines === 0;
  return {
    costMinor,
    revenueMinor,
    pricedLines,
    unpricedLines,
    marginRateBp:
      complete && revenueMinor > 0
        ? Math.round(((revenueMinor - costMinor) * 10_000) / revenueMinor)
        : null,
    complete,
  };
}

/**
 * Chiffre d'affaires payé des articles des commandes livrées.
 *
 * Sert au **contrôle de couverture** de la page Rapprochements : la comparaison
 * avec le chiffre d'affaires des relevés Jumia est un constat de périmètre,
 * jamais un rapprochement (voir `compareRevenueCoverage`).
 *
 * La période optionnelle filtre sur la **date de création** de la commande :
 * c'est la seule date d'imputation disponible côté commandes, et elle n'est
 * pas celle de Jumia. Le contrôle le dit explicitement.
 */
export async function deliveredRevenue(
  shopId: string,
  period?: { from?: Date | null; toExclusive?: Date | null },
): Promise<{
  revenueMinor: number;
  orderCount: number;
}> {
  const db = getDb();
  const conditions = [eq(schema.orderItems.shopId, shopId)];
  if (period?.from) conditions.push(gte(schema.orders.remoteCreatedAt, period.from));
  if (period?.toExclusive) conditions.push(lt(schema.orders.remoteCreatedAt, period.toExclusive));

  const rows = await db
    .select({
      orderId: schema.orders.id,
      status: schema.orders.status,
      paidMinor: schema.orderItems.paidPriceMinor,
    })
    .from(schema.orderItems)
    .innerJoin(schema.orders, eq(schema.orderItems.orderId, schema.orders.id))
    .where(and(...conditions));

  const orders = new Set<string>();
  let revenueMinor = 0;
  for (const row of rows) {
    if (!STATUS_LIVREES.includes(normalizeOrderStatus(row.status))) continue;
    orders.add(row.orderId);
    revenueMinor += row.paidMinor ?? 0;
  }
  return { revenueMinor, orderCount: orders.size };
}

/** Variantes d'une boutique dont le SKU correspond (pour rattacher un achat). */
export async function variantsBySku(
  shopId: string,
  skus: readonly string[],
): Promise<Map<string, VariantPriceRow>> {
  if (skus.length === 0) return new Map();
  const rows = await listVariantPrices(shopId);
  const wanted = new Set(skus);
  const map = new Map<string, VariantPriceRow>();
  for (const row of rows) {
    if (row.sellerSku && wanted.has(row.sellerSku)) map.set(row.sellerSku, row);
  }
  return map;
}

/** Recherche d'une déclinaison par identifiant, dans la boutique. */
export async function variantById(
  shopId: string,
  variantId: string,
): Promise<VariantPriceRow | null> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.productVariants.id,
      sellerSku: schema.productVariants.sellerSku,
      variationName: schema.productVariants.variationName,
      productName: schema.products.name,
      currency: schema.productVariants.currency,
      priceMinor: schema.productVariants.priceMinor,
      salePriceMinor: schema.productVariants.salePriceMinor,
      purchasePriceMinor: schema.productVariants.purchasePriceMinor,
      stockGlobal: schema.productVariants.stockGlobal,
    })
    .from(schema.productVariants)
    .innerJoin(schema.products, eq(schema.productVariants.productId, schema.products.id))
    .where(and(eq(schema.productVariants.id, variantId), eq(schema.products.shopId, shopId)))
    .limit(1);
  return rows[0] ?? null;
}
