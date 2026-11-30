import { NextResponse } from "next/server";
import { fail } from "@/lib/http";
import { toMinorUnits } from "@/lib/orders";
import { getShopAccess } from "@/lib/permissions";
import { getSessionUser } from "@/lib/session";
import { listUserShops } from "@/lib/shops";

/**
 * Garde d'accès des API de gestion comptable.
 *
 * Toutes les routes comptables obéissent à la même règle :
 * - l'utilisateur doit être authentifié ;
 * - il doit avoir la permission demandée **sur la boutique visée** ;
 * - la boutique doit exister dans ses accès (donc dans son périmètre).
 *
 * Le refus est explicite : `401` sans session, `403` sans permission. Jamais
 * de fuite sur l'existence d'une boutique hors périmètre.
 */

export type FinanceAccess =
  | {
      ok: true;
      userId: string;
      shop: { id: string; name: string; currency: string };
    }
  | { ok: false; response: NextResponse };

export async function requireFinanceAccess(
  shopId: string,
  permission: "finance:read" | "finance:write",
): Promise<FinanceAccess> {
  const user = await getSessionUser();
  if (!user) return { ok: false, response: fail(401, "Non authentifié.") };

  const access = await getShopAccess(user.id, shopId);
  if (!access) {
    return { ok: false, response: fail(404, "Boutique introuvable ou hors périmètre.") };
  }
  if (!access.permissions.has(permission)) {
    return {
      ok: false,
      response: fail(
        403,
        permission === "finance:write"
          ? "Permission insuffisante pour modifier la comptabilité."
          : "Permission insuffisante pour consulter la comptabilité.",
      ),
    };
  }

  const shops = await listUserShops(user.id);
  const shop = shops.find((row) => row.id === shopId);
  if (!shop) return { ok: false, response: fail(404, "Boutique introuvable ou hors périmètre.") };

  return {
    ok: true,
    userId: user.id,
    shop: { id: shop.id, name: shop.name, currency: shop.currency ?? "XOF" },
  };
}

/**
 * Convertit un montant saisi (unités majeures) en unités mineures entières.
 *
 * La conversion est celle du reste de l'application (`toMinorUnits`) : le
 * franc CFA n'a pas de décimale, les autres devises en ont deux. Une saisie
 * impossible à représenter est refusée (`null`), jamais tronquée.
 */
export function toMinorOrNull(amount: number, currency: string): number | null {
  return toMinorUnits(amount, currency);
}
