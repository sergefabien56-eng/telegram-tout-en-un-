/**
 * Configuration de navigation — source unique pour le Web et la Mini App.
 * Voir docs/design-system.md.
 *
 * Une seule liste : chaque entrée est une rubrique appartenant à un module
 * (`NAV_SECTIONS`). Les coquilles (web + Mini App) ne font que filtrer et
 * présenter cette liste ; elles ne contiennent aucune rubrique en dur.
 *
 * - `permission` : convention `module:action`, vérifiée côté serveur. Un lien
 *   caché ne remplace jamais ce contrôle.
 * - `soon: true` : la fonction réelle n'est pas encore développée. L'entrée
 *   reste visible mais marquée « À venir », sans action possible (jamais de
 *   bouton mort ni de donnée simulée).
 * - `href` peut porter une ancre (`/page#partie`) quand la rubrique est une
 *   section d'une page existante.
 *
 * **Rubriques** : un module peut regrouper ses vues sous quelques rubriques
 * (`NavRubric`) — c'est le cas du module « Catalogue et stocks ». Une rubrique
 * n'est pas une page : c'est un intitulé qui porte un menu déroulant de
 * vues, chacune avec sa propre route et ses propres permissions.
 */

export type NavSection = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H";

export type NavItem = {
  key: string;
  label: string;
  href: string;
  /** Nom d'icône Lucide (résolu via `@/components/nav-icons`). */
  icon: string;
  section: NavSection;
  /** Permission requise (module:action). Absent = visible par défaut. */
  permission?: string;
  /** Fonction non développée : affichée avec la mention « À venir ». */
  soon?: boolean;
  /**
   * Chemins supplémentaires qui rattachent la page à cette entrée.
   *
   * Les sous-rubriques (Historique, Annulées, En attente…) ont chacune leur
   * propre page : le menu doit savoir laquelle de ses rubriques est active.
   */
  paths?: string[];
  /**
   * Préfixes de chemins rattachés à cette entrée (pages de détail par
   * exemple). L'entrée la **plus spécifique** l'emporte.
   */
  pathPrefixes?: string[];
};

export const NAV_SECTIONS: { key: NavSection; label: string }[] = [
  { key: "A", label: "Pilotage" },
  { key: "B", label: "Ventes et commandes" },
  { key: "C", label: "Boutiques et plateformes" },
  { key: "D", label: "Catalogue et stocks" },
  { key: "E", label: "Finances et comptabilité" },
  { key: "F", label: "Analyses et rapports" },
  { key: "G", label: "Automatisation et IA" },
  { key: "H", label: "Administration" },
];

/**
 * Familles de modules — **regroupement visuel** de la barre latérale.
 *
 * Les huit modules (les sections A à H) restent inchangés : mêmes routes,
 * mêmes permissions, mêmes sous-menus, un menu déroulant par module. Les
 * familles ne sont que des **titres visuels** : elles ne sont pas
 * cliquables et n'ajoutent aucun niveau de menu.
 *
 * L'ordre est celui demandé : Pilotage, Commerce, Finances & analyses,
 * Système.
 */
export type NavFamilyKey = "pilotage" | "commerce" | "finances" | "systeme";

export type NavFamily = {
  key: NavFamilyKey;
  /** Numéro discret affiché en tête de famille (01 à 04). */
  number: string;
  /** Titre lisible de la famille. */
  label: string;
  /** Sous-titre court (masqué sur écran étroit et dans le tiroir Telegram). */
  subtitle: string;
  /** Signature affichée sur ordinateur uniquement. */
  signature?: string;
  /** Modules rattachés à la famille, dans l'ordre d'affichage. */
  sections: NavSection[];
};

export const NAV_FAMILIES: NavFamily[] = [
  {
    key: "pilotage",
    number: "01",
    label: "Pilotage",
    subtitle: "Vue d'ensemble de l'activité",
    signature: "Centre de contrôle",
    sections: ["A"],
  },
  {
    key: "commerce",
    number: "02",
    label: "Commerce",
    subtitle: "Ventes, boutiques et catalogue",
    sections: ["B", "C", "D"],
  },
  {
    key: "finances",
    number: "03",
    label: "Finances & analyses",
    subtitle: "Comptabilité et rapports",
    sections: ["E", "F"],
  },
  {
    key: "systeme",
    number: "04",
    label: "Système",
    subtitle: "Automatisation et administration",
    sections: ["G", "H"],
  },
];

/** Module (section) et ses rubriques visibles. */
export type NavModule = {
  key: NavSection;
  label: string;
  /** Toutes les vues du module (rubriques comprises) : sert au repérage de la page active. */
  items: NavItem[];
  /** Vues affichées directement sous le module (celles qui ne sont dans aucune rubrique). */
  entries: NavItem[];
  /** Rubriques du module : chacune ouvre un menu déroulant de vues. */
  rubrics: NavRubric[];
};

/**
 * Rubrique — deuxième niveau de regroupement dans un module.
 *
 * Une rubrique n'est **pas** une page : c'est un intitulé qui porte un menu
 * déroulant de vues. Chaque vue conserve sa route, sa permission et son
 * contrôle d'accès d'origine : rien n'est fusionné, rien n'est perdu.
 */
export type NavRubric = {
  key: string;
  label: string;
  icon: string;
  /** Vues accessibles dans la rubrique (chacune a sa propre page). */
  views: NavItem[];
};

/**
 * Familles et modules réellement visibles pour un jeu de permissions.
 *
 * Une famille sans module visible est masquée : la barre latérale ne
 * montre jamais une famille vide. Un module dont toutes les vues sont
 * regroupées sous des rubriques n'affiche que ces rubriques.
 */
export function visibleNavFamilies(
  permissions: ReadonlySet<string>,
): { family: NavFamily; modules: NavModule[] }[] {
  return NAV_FAMILIES.map((family) => ({
    family,
    modules: family.sections
      .map((key) => NAV_SECTIONS.find((section) => section.key === key))
      .filter((section): section is (typeof NAV_SECTIONS)[number] => Boolean(section))
      .map((section) => {
        const items = getNavItems(section.key, permissions);
        return {
          key: section.key,
          label: section.label,
          items,
          entries: getNavEntries(section.key, permissions),
          rubrics: getNavRubrics(section.key, permissions),
        };
      })
      .filter((module) => module.items.length > 0),
  })).filter((entry) => entry.modules.length > 0);
}

/**
 * Rubriques du module « Catalogue et stocks ».
 *
 * Les sept vues qui existaient restent **les mêmes** — mêmes routes, mêmes
 * permissions, mêmes contrôles d'accès. Seule leur **présentation** change :
 * deux rubriques, chacune avec son menu déroulant.
 *
 * - « Produits & catalogue » : Produits, Catégories, Prix, Stocks ;
 * - « Gestion du stock » : Mouvements, Entrepôts, Inventaires.
 *
 * Les trois vues de « Gestion du stock » ne sont **pas** la même chose qu'un
 * stock : un mouvement (quand et pourquoi une quantité a changé), un
 * emplacement (où le stock se trouve) et un inventaire (comptage physique)
 * restent trois écrans distincts.
 */
const CATALOG_RUBRICS: NavRubric[] = [
  {
    key: "catalog",
    label: "Produits & catalogue",
    icon: "Package",
    views: [
      {
        key: "products",
        label: "Produits",
        href: "/produits",
        icon: "Package",
        section: "D",
        permission: "products:read",
      },
      {
        key: "catalog-categories",
        label: "Catégories",
        href: "/categories",
        icon: "Tag",
        section: "D",
        permission: "products:read",
      },
      {
        key: "catalog-prices",
        label: "Prix",
        href: "/prix",
        icon: "TrendingUp",
        section: "D",
        permission: "products:read",
      },
      {
        key: "inventory",
        label: "Stocks",
        href: "/stocks",
        icon: "Boxes",
        section: "D",
        permission: "inventory:read",
      },
    ],
  },
  {
    key: "stock-management",
    label: "Gestion du stock",
    icon: "ClipboardCheck",
    views: [
      {
        key: "stock-moves",
        label: "Mouvements",
        href: "/mouvements",
        icon: "ArrowLeftRight",
        section: "D",
        permission: "inventory:read",
      },
      {
        key: "warehouses",
        label: "Entrepôts",
        href: "/entrepots",
        icon: "Warehouse",
        section: "D",
        permission: "inventory:read",
      },
      {
        key: "inventories",
        label: "Inventaires",
        href: "/inventaires",
        icon: "ClipboardCheck",
        section: "D",
        permission: "inventory:read",
      },
    ],
  },
];

/** Rubriques par module. Un module sans rubrique affiche ses vues directement. */
export const NAV_RUBRICS: Partial<Record<NavSection, NavRubric[]>> = {
  D: CATALOG_RUBRICS,
};

export const NAV_ITEMS: NavItem[] = [
  // --- A. Pilotage --------------------------------------------------------
  // Chaque entrée pointe vers **une page** : plus de lien vers une ancre
  // d'une page unique ( sept liens, un seul écran ).
  {
    key: "dashboard",
    label: "Tableau de bord",
    href: "/dashboard",
    icon: "LayoutDashboard",
    section: "A",
  },
  {
    key: "alerts",
    label: "Alertes",
    href: "/alertes",
    icon: "Bell",
    section: "A",
  },
  {
    key: "performances",
    label: "Performances",
    href: "/performances",
    icon: "BarChart3",
    section: "A",
    permission: "reports:read",
  },
  {
    key: "activity",
    label: "Activités",
    href: "/activites",
    icon: "Activity",
    section: "A",
  },
  {
    key: "search",
    label: "Recherche",
    href: "/recherche",
    icon: "Search",
    section: "A",
  },
  {
    key: "appearance",
    label: "Apparence",
    href: "/apparence",
    icon: "Palette",
    section: "A",
  },

  // --- B. Ventes et commandes ---------------------------------------------
  // **Quatre rubriques exactement**, conformément au cahier des charges.
  // Les fonctions qui étaient des entrées de menu (Retours, Factures,
  // Clients, Exports) sont **conservées** : elles sont désormais atteintes
  // par les sous-rubriques de A, B et C (voir le plan de migration
  // `docs/plan-refonte-ventes-commandes.md`).
  {
    key: "orders",
    label: "Toutes les commandes",
    href: "/commandes",
    icon: "ShoppingCart",
    section: "B",
    permission: "orders:read",
    paths: ["/commandes/annulees"],
    pathPrefixes: ["/commandes/"],
  },
  {
    key: "orders-action",
    label: "À traiter",
    href: "/commandes/a-traiter",
    icon: "ClipboardList",
    section: "B",
    permission: "orders:read",
    paths: [
      "/commandes/a-traiter/en-attente",
      "/commandes/a-traiter/pretes-a-expedier",
      "/commandes/a-traiter/etiquettes",
    ],
    pathPrefixes: ["/commandes/a-traiter/"],
  },
  {
    key: "orders-shipped",
    label: "Expédiées",
    href: "/commandes/expediees",
    icon: "Truck",
    section: "B",
    permission: "orders:read",
    paths: ["/commandes/expediees", "/commandes/retours"],
  },
  {
    key: "orders-cities",
    label: "Villes & localités",
    href: "/commandes/villes",
    icon: "MapPin",
    section: "B",
    permission: "orders:read",
  },

  // --- C. Boutiques et plateformes ----------------------------------------
  // **Quatre rubriques exactement**, conformément au cahier des charges.
  //
  // Les opérations qui étaient des entrées de menu (Comptes Jumia, Connexions
  // Jumia, Synchronisations, Réglages boutiques) ne sont **pas supprimées** :
  // elles sont désormais portées par les rubriques ci-dessous.
  //   - Comptes Jumia et rattachement d'une boutique distante : rubriques
  //     « Ajouter une boutique Jumia » ;
  //   - Synchronisations : liens depuis « Toutes les boutiques » et depuis
  //     l'écran « Ajouter une boutique Jumia » (page conservée) ;
  //   - Réglages boutiques : fonction jamais développée — elle n'apparaît
  //     plus comme une rubrique principale.
  {
    key: "shops",
    label: "Toutes les boutiques",
    href: "/boutiques",
    icon: "Store",
    section: "C",
    permission: "shops:read",
  },
  {
    key: "shops-add",
    label: "Ajouter une boutique Jumia",
    href: "/boutiques/ajouter",
    icon: "Plus",
    section: "C",
    permission: "shops:write",
  },
  {
    key: "shops-product-add",
    label: "Ajouter un produit",
    href: "/boutiques/produits/nouveau",
    icon: "Package",
    section: "C",
    permission: "products:write",
    pathPrefixes: ["/boutiques/produits/"],
  },
  {
    key: "shops-social",
    label: "Réseaux sociaux",
    href: "/boutiques/reseaux-sociaux",
    icon: "Share2",
    section: "C",
    soon: true,
  },

  // --- D. Catalogue et stocks ---------------------------------------------
  // Les sept vues sont **inchangées** (mêmes routes, mêmes permissions) :
  // elles sont simplement regroupées sous deux rubriques, chacune portant
  // un menu déroulant de vues distinctes.
  ...CATALOG_RUBRICS.flatMap((rubric) => rubric.views),

  // --- E. Finances et comptabilité ----------------------------------------
  {
    key: "finance",
    label: "Vue financière",
    href: "/finances",
    icon: "Wallet",
    section: "E",
    permission: "finance:read",
  },
  {
    key: "finance-statements",
    label: "Relevés Jumia",
    href: "/finances#releves",
    icon: "FileText",
    section: "E",
    permission: "finance:read",
  },
  {
    key: "finance-expenses",
    label: "Dépenses",
    href: "/depenses",
    icon: "TrendingDown",
    section: "E",
    permission: "finance:read",
    soon: true,
  },
  {
    key: "finance-purchases",
    label: "Achats",
    href: "/achats",
    icon: "ShoppingBag",
    section: "E",
    permission: "finance:read",
    soon: true,
  },
  {
    key: "finance-reconcile",
    label: "Rapprochements",
    href: "/rapprochements",
    icon: "ScrollText",
    section: "E",
    permission: "finance:read",
    soon: true,
  },
  {
    key: "finance-export",
    label: "Exports financiers",
    href: "/finances#export-finances",
    icon: "Download",
    section: "E",
    permission: "finance:read",
  },

  // --- F. Analyses et rapports --------------------------------------------
  {
    key: "reports",
    label: "Tous les rapports",
    href: "/rapports",
    icon: "BarChart3",
    section: "F",
    permission: "reports:read",
  },
  {
    key: "reports-shop",
    label: "Par boutique",
    href: "/rapports#boutique",
    icon: "Store",
    section: "F",
    permission: "reports:read",
  },
  {
    key: "reports-product",
    label: "Par produit",
    href: "/rapports#produit",
    icon: "Package",
    section: "F",
    permission: "reports:read",
  },
  {
    key: "reports-profitability",
    label: "Rentabilité",
    href: "/rentabilite",
    icon: "TrendingUp",
    section: "F",
    permission: "finance:read",
  },
  {
    key: "reports-downloads",
    label: "Téléchargements",
    href: "/telechargements",
    icon: "Download",
    section: "F",
  },
  {
    key: "orders-export",
    label: "Exports de commandes",
    href: "/commandes/exports",
    icon: "Download",
    section: "F",
    permission: "orders:read",
  },
  {
    key: "orders-customers",
    label: "Clients",
    href: "/commandes/clients",
    icon: "Users",
    section: "F",
    permission: "orders:read",
  },

  // --- G. Automatisation et IA -------------------------------------------
  {
    key: "mimi",
    label: "Assistante MIMI",
    href: "/mimi",
    icon: "Sparkles",
    section: "G",
    permission: "mimi:use",
  },
  {
    key: "automation-rules",
    label: "Règles",
    href: "/regles",
    icon: "ScrollText",
    section: "G",
    soon: true,
  },
  {
    key: "automation-tasks",
    label: "Tâches planifiées",
    href: "/taches",
    icon: "CalendarClock",
    section: "G",
    soon: true,
  },
  {
    key: "notifications",
    label: "Notifications",
    href: "/notifications",
    icon: "Bell",
    section: "G",
  },

  // --- H. Administration --------------------------------------------------
  {
    key: "admin-users",
    label: "Utilisateurs",
    href: "/utilisateurs",
    icon: "Users",
    section: "H",
    permission: "admin:read",
  },
  {
    key: "admin-roles",
    label: "Rôles",
    href: "/roles",
    icon: "KeyRound",
    section: "H",
  },
  {
    key: "admin-members",
    label: "Membres de la boutique",
    href: "/admin#membres",
    icon: "Users",
    section: "H",
    permission: "admin:read",
  },
  {
    key: "admin-journal",
    label: "Journal d'activité",
    href: "/admin#journal",
    icon: "ScrollText",
    section: "H",
    permission: "admin:read",
  },
  {
    key: "admin-diagnostics",
    label: "Diagnostic des boutiques",
    href: "/admin/diagnostics",
    icon: "Stethoscope",
    section: "H",
    permission: "admin:read",
  },
  {
    key: "settings",
    label: "Paramètres",
    href: "/parametres",
    icon: "Settings",
    section: "H",
    soon: true,
  },
  {
    key: "securite",
    label: "Sécurité du compte",
    href: "/securite",
    icon: "ShieldCheck",
    section: "H",
  },
  {
    key: "sante",
    label: "Système",
    href: "/sante",
    icon: "Activity",
    section: "H",
    permission: "admin:read",
  },
];

/**
 * Entrée de menu correspondant à un chemin.
 *
 * Le chemin exact l'emporte toujours ; à défaut, on retient le préfixe le
 * plus long. Une sous-rubrique (ex. `/commandes/villes`) active donc sa
 * propre rubrique et non la rubrique parente.
 */
export function activeNavItem(items: NavItem[], pathname: string): NavItem | undefined {
  let best: { item: NavItem; score: number } | undefined;
  for (const item of items) {
    const href = item.href.split("#")[0]!;
    const candidates: { path: string; score: number }[] = [];
    if (href === pathname) candidates.push({ path: href, score: 1000 + href.length });
    for (const path of item.paths ?? []) {
      if (path === pathname) candidates.push({ path, score: 600 + path.length });
    }
    for (const prefix of item.pathPrefixes ?? []) {
      if (pathname.startsWith(prefix))
        candidates.push({ path: prefix, score: 500 + prefix.length });
    }
    for (const candidate of candidates) {
      if (!best || candidate.score > best.score) best = { item, score: candidate.score };
    }
  }
  return best?.item;
}

/**
 * Une vue est-elle visible pour ce jeu de permissions ?
 *
 * La permission « * » (propriétaire d'au moins une boutique) ouvre toutes
 * les entrées, comme le fait l'affichage du menu.
 */
export function canSeeNavItem(item: NavItem, permissions: ReadonlySet<string>): boolean {
  return !item.permission || permissions.has(item.permission) || permissions.has("*");
}

/**
 * Retourne les éléments d'une section, filtrés par permissions.
 *
 * La permission « * » (propriétaire d'au moins une boutique) ouvre toutes
 * les entrées, comme le fait l'affichage du menu.
 */
export function getNavItems(section: NavSection, permissions: ReadonlySet<string>): NavItem[] {
  return NAV_ITEMS.filter(
    (item) => item.section === section && canSeeNavItem(item, permissions),
  );
}

/**
 * Rubriques visibles d'un module.
 *
 * Une rubrique dont aucune vue n'est visible est **masquée** : on n'affiche
 * jamais un menu déroulant vide. Les vues gardent leur permission d'origine.
 */
export function getNavRubrics(
  section: NavSection,
  permissions: ReadonlySet<string>,
): NavRubric[] {
  return (NAV_RUBRICS[section] ?? [])
    .map((rubric) => ({
      ...rubric,
      views: rubric.views.filter((view) => canSeeNavItem(view, permissions)),
    }))
    .filter((rubric) => rubric.views.length > 0);
}

/**
 * Vues d'un module affichées **directement** sous le module : celles qui
 * n'appartiennent à aucune rubrique.
 */
export function getNavEntries(
  section: NavSection,
  permissions: ReadonlySet<string>,
): NavItem[] {
  const regroupes = new Set(
    (NAV_RUBRICS[section] ?? []).flatMap((rubric) => rubric.views.map((view) => view.key)),
  );
  return getNavItems(section, permissions).filter((item) => !regroupes.has(item.key));
}
