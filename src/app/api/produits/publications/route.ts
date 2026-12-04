import { fail, ok } from "@/lib/http";
import { getSessionUser } from "@/lib/session";
import { listUserShops } from "@/lib/shops";
import { listPublicationsForShops } from "@/lib/product-publications";
import { isRole, roleHasPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/produits/publications — suivi **multiboutique**.
 *
 * Un même produit peut être déployé sur plusieurs boutiques : le suivi doit
 * alors se lire **boutique par boutique**, côte à côte. Chaque ligne porte
 * sa boutique, son état et son flux.
 *
 * Le périmètre est borné aux boutiques où l'appelant a le droit de lire :
 * aucune ligne d'une autre boutique ne peut apparaître.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");

  const accessibles = await listUserShops(user.id);
  const lisibles = accessibles
    .filter((shop) => isRole(shop.role) && roleHasPermission(shop.role, "products:read"))
    .map((shop) => shop.id);

  if (lisibles.length === 0) {
    return ok({ publications: [] });
  }

  return ok({ publications: await listPublicationsForShops(lisibles) });
}
