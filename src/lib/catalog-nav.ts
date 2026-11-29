import { getSessionUser } from "@/lib/session";
import { listUserShops } from "@/lib/shops";
import { isRole, ROLE_PERMISSIONS } from "@/lib/permissions";
import {
  getNavTabs,
  getRubriqueMode,
  getTabRubriqueForPath,
  type RubriqueMode,
} from "@/navigation.config";

/**
 * Navigation interne d'une rubrique du module « Catalogue & stocks ».
 *
 * Les permissions sont calculées **côté serveur**, comme dans la barre
 * latérale : une vue non autorisée n'est jamais proposée. La page conserve
 * son propre contrôle d'accès — la navigation ne fait que l'annoncer.
 *
 * Le mode de présentation (menu déroulant compact ou onglets internes) est
 * écrit dans `navigation.config.ts` : les pages ne le redéfinissent pas.
 */
export async function readCatalogNav(userId: string, pathname: string) {
  const shops = await listUserShops(userId);
  const permissions = new Set<string>();
  for (const shop of shops) {
    if (isRole(shop.role)) {
      for (const permission of ROLE_PERMISSIONS[shop.role]) permissions.add(permission);
    }
  }
  if (shops.some((shop) => shop.role === "owner")) permissions.add("*");

  const rubrique = getTabRubriqueForPath(pathname);
  if (!rubrique) return { rubrique: null, mode: "onglets" as RubriqueMode, vues: [] };

  const vues = getNavTabs(rubrique, permissions);
  return {
    rubrique,
    mode: getRubriqueMode(rubrique),
    vues: vues.map((vue) => ({ href: vue.href, label: vue.label })),
  };
}

/**
 * Navigation de la page courante, prête à être rendue.
 *
 * `vues` contient les vues **autorisées** de la rubrique : dans « Produits
 * & catalogue » (menu déroulant compact) comme dans « Gestion du stock »
 * (onglets internes).
 */
export async function catalogNavFor(pathname: string) {
  const user = await getSessionUser();
  if (!user) return { rubrique: null, mode: "onglets" as RubriqueMode, vues: [] };
  return readCatalogNav(user.id, pathname);
}
