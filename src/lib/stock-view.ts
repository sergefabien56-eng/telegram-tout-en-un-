import { listVariants, type VariantRow } from "@/lib/catalog";
import { getCurrentShop } from "@/lib/current-shop";
import { getShopAccess } from "@/lib/permissions";
import { listUserShops } from "@/lib/shops";

/**
 * Données communes aux trois écrans de « Gestion du stock ».
 *
 * - Mouvements : quand une quantité a été relevée (et par qui : Jumia) ;
 * - Entrepôts : où se trouve le stock (emplacement du vendeur, Jumia Express) ;
 * - Inventaires : comparaison entre le comptage physique et la quantité
 *   enregistrée.
 *
 * Ces trois écrans ne montrent **que des faits enregistrés** : une quantité
 * inconnue est `null` et s'affiche « — », jamais 0.
 */

/** Une déclinaison et son produit. */
export type StockFact = { variant: VariantRow; productName: string };

type ShopRow = Awaited<ReturnType<typeof listUserShops>>[number];

export type StockContext = {
  shop: ShopRow;
  /** Déclinaisons de la boutique, avec leur produit. */
  rows: StockFact[];
  /** Déclinaisons dont la quantité a été relevée. */
  known: number;
  /** Déclinaisons sans quantité relevée : « — », jamais 0. */
  unknown: number;
  /** Somme des quantités connues, `null` si aucune n'est connue. */
  total: number | null;
  /** Lecture la plus récente, `null` si rien n'a jamais été lu. */
  lastReadingAt: Date | null;
  /** La boutique est rattachée à Jumia. */
  linked: boolean;
};

export type StockContextResult =
  | { kind: "ok"; context: StockContext }
  | { kind: "sans-boutique" }
  | { kind: "permission" };

/**
 * Lit les faits de stock de la boutique courante.
 *
 * Le contrôle d'accès est fait **ici**, une fois pour tous : les trois
 * écrans exigent `inventory:read` sur la boutique courante.
 */
export async function readStockContext(userId: string): Promise<StockContextResult> {
  const { shop } = await getCurrentShop(userId);
  if (!shop) return { kind: "sans-boutique" };

  const access = await getShopAccess(userId, shop.id);
  if (!access?.permissions.has("inventory:read")) return { kind: "permission" };

  const rows = await listVariants(shop.id, 500);

  let known = 0;
  let unknown = 0;
  let somme = 0;
  let lastReadingAt: Date | null = null;
  for (const { variant } of rows) {
    if (variant.stockGlobal === null) {
      unknown += 1;
      continue;
    }
    known += 1;
    somme += variant.stockGlobal;
    if (variant.stockUpdatedAt && (!lastReadingAt || variant.stockUpdatedAt > lastReadingAt)) {
      lastReadingAt = variant.stockUpdatedAt;
    }
  }

  return {
    kind: "ok",
    context: {
      shop,
      rows,
      known,
      unknown,
      total: known > 0 ? somme : null,
      lastReadingAt,
      linked: Boolean(shop.remoteShopId),
    },
  };
}

/** Ancienneté d'un relevé, en clair. */
export function anciennete(date: Date | null, maintenant = new Date()): string {
  if (!date) return "Jamais";
  const minutes = Math.round((maintenant.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const heures = Math.round(minutes / 60);
  if (heures < 24) return `il y a ${heures} h`;
  const jours = Math.round(heures / 24);
  return `il y a ${jours} j`;
}
