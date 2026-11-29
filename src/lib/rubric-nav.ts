import { getSessionUser } from "@/lib/session";
import { listUserShops } from "@/lib/shops";
import { isRole, ROLE_PERMISSIONS } from "@/lib/permissions";
import {
  activeRubricView,
  getRubricForPath,
  getRubriqueMode,
  getRubricViews,
  type RubriqueMode,
} from "@/navigation.config";

/**
 * Navigation interne d'une rubrique : les **vues** que la rubrique regroupe.
 *
 * Les permissions sont calculées **côté serveur**, comme dans la barre
 * latérale : une vue non autorisée n'est jamais proposée. La page conserve
 * son propre contrôle d'accès — la navigation ne fait que l'annoncer.
 *
 * Le mode de présentation (menu déroulant compact ou onglets internes) est
 * écrit dans `navigation.config.ts` : les pages ne le redéfinissent pas.
 */
export type RubriqueVue = {
  key: string;
  label: string;
  href: string;
  /** Fonction non développée : proposée, mais jamais cliquable. */
  soon: boolean;
};

export type RubriqueNav = {
  /** Clé de la rubrique, ou `null` si la page n'appartient à aucune rubrique. */
  rubrique: string | null;
  /** Intitulé de la rubrique (contexte du sélecteur). */
  label: string;
  mode: RubriqueMode;
  /** Vues autorisées de la rubrique. */
  vues: RubriqueVue[];
  /** Route de la vue affichée sur la page courante. */
  vueActive: string | null;
};

const VIDE: RubriqueNav = {
  rubrique: null,
  label: "",
  mode: "menu",
  vues: [],
  vueActive: null,
};

/** Navigation d'une rubrique pour un ensemble de permissions donné. */
export async function readRubricNav(userId: string, pathname: string): Promise<RubriqueNav> {
  const shops = await listUserShops(userId);
  const permissions = new Set<string>();
  for (const shop of shops) {
    if (isRole(shop.role)) {
      for (const permission of ROLE_PERMISSIONS[shop.role]) permissions.add(permission);
    }
  }
  if (shops.some((shop) => shop.role === "owner")) permissions.add("*");

  const rubrique = getRubricForPath(pathname);
  if (!rubrique) return VIDE;

  // Une page qui n'est pas une **vue** de la rubrique (sous-vie profonde,
  // page d'accueil d'un module) ne porte pas de sélecteur : elle garde sa
  // propre navigation interne.
  const vueActive = activeRubricView(rubrique, pathname);
  if (!vueActive) return VIDE;

  const vues = getRubricViews(rubrique, permissions);
  return {
    rubrique: rubrique.key,
    label: rubrique.label,
    mode: getRubriqueMode(rubrique.key),
    vues: vues.map((vue) => ({
      key: vue.key,
      label: vue.label,
      href: vue.href,
      soon: vue.soon === true,
    })),
    vueActive: vueActive?.href ?? null,
  };
}

/**
 * Navigation de la page courante, prête à être rendue.
 *
 * `vues` contient les vues **autorisées** de la rubrique : dans « Produits
 * & catalogue » (menu déroulant compact) comme dans « Gestion du stock »
 * (onglets internes).
 */
export async function rubricNavFor(pathname: string): Promise<RubriqueNav> {
  const user = await getSessionUser();
  if (!user) return VIDE;
  return readRubricNav(user.id, pathname);
}
