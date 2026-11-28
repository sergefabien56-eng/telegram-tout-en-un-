import { getSessionUser } from "@/lib/session";
import { listUserShops } from "@/lib/shops";
import { isRole, ROLE_PERMISSIONS } from "@/lib/permissions";
import { getNavTabs, getTabRubriqueForPath } from "@/navigation.config";

/**
 * Onglets d'une page du module « Catalogue & stocks ».
 *
 * Les permissions sont calculées **côté serveur**, comme dans la barre
 * latérale : un onglet non autorisé n'est jamais proposé. La page conserve
 * son propre contrôle d'accès — l'onglet ne fait que l'annoncer.
 *
 * Quand l'utilisateur n'a accès à **aucun** onglet de la rubrique, aucun
 * fil n'est rendu : la page affiche son refus, sans menu vide.
 */
export async function readCatalogTabs(userId: string, pathname: string) {
  const shops = await listUserShops(userId);
  const permissions = new Set<string>();
  for (const shop of shops) {
    if (isRole(shop.role)) {
      for (const permission of ROLE_PERMISSIONS[shop.role]) permissions.add(permission);
    }
  }
  if (shops.some((shop) => shop.role === "owner")) permissions.add("*");

  const rubrique = getTabRubriqueForPath(pathname);
  if (!rubrique) return { rubrique: null, tabs: [] };

  const tabs = getNavTabs(rubrique, permissions);
  return { rubrique, tabs };
}

/** Onglets de la page courante, prêts à être rendus. */
export async function catalogTabsFor(pathname: string) {
  const user = await getSessionUser();
  if (!user) return { rubrique: null, tabs: [] };
  const { rubrique, tabs } = await readCatalogTabs(user.id, pathname);
  return {
    rubrique,
    tabs: tabs.map((onglet) => ({ href: onglet.href, label: onglet.label })),
  };
}
