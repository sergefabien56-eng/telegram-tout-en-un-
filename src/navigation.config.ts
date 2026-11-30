/**
 * Configuration de navigation — source unique pour le Web et la Mini App.
 * Voir docs/design-system.md.
 *
 * **Modèle** : huit modules, chacun regroupé en **deux ou trois rubriques**.
 * Dans la barre latérale, un module est un **bouton repliable** et ses
 * rubriques sont les seules entrées qu'il contient. Les **vues** que ces
 * rubriques regroupent ne sont **pas** des entrées de menu : elles sont
 * retrouvées **à l'intérieur** de la page, par un sélecteur (menu déroulant
 * compact ou onglets internes).
 *
 * - `permission` : convention `module:action`, vérifiée côté serveur. Un lien
 *   caché ne remplace jamais ce contrôle.
 * - `permissions` : plusieurs permissions acceptées (**une seule suffit**).
 *   Utilisé quand une rubrique regroupe des vues de permissions différentes :
 *   la rubrique reste visible dès que l'une de ses vues l'est, sinon une vue
 *   deviendrait introuvable.
 * - `soon: true` : la fonction n'est pas encore développée. L'entrée reste
 *   visible mais marquée « À venir », sans action possible (jamais de bouton
 *   mort ni de donnée simulée).
 * - `href` peut porter une ancre (`/page#partie`) quand la vue est une
 *   section d'une page existante.
 */

/** Les huit modules. */
export type NavSection = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H";

/**
 * Une **vue** : une page réelle, avec sa route, son contrôle d'accès et son
 * contenu propre. Une vue n'est jamais une entrée de menu.
 */
export type NavView = {
  key: string;
  label: string;
  /** Route de la vue (avec ancre facultative). */
  href: string;
  /** Permission requise pour cette vue. */
  permission?: string;
  /** Fonction non développée : proposée mais jamais cliquable. */
  soon?: boolean;
};

/**
 * Une **rubrique** : une entrée de menu, qui mène à une page et regroupe des
 * vues.
 */
export type NavRubric = {
  key: string;
  label: string;
  /** Page d'accueil de la rubrique (sans ancre). */
  href: string;
  /** Nom d'icône Lucide (résolu via `@/components/nav-icons`). */
  icon: string;
  section: NavSection;
  /** Permission requise (module:action). Absent = visible par défaut. */
  permission?: string;
  /** Permissions acceptées : une seule suffit. */
  permissions?: string[];
  /** Fonction non développée : emplacement réservé, sans action possible. */
  soon?: boolean;
  /** Vues regroupées par la rubrique. */
  views: NavView[];
  /**
   * Chemins supplémentaires qui rattachent la page à cette rubrique
   * (sous-vues d'une page, anciennes adresses).
   */
  paths?: string[];
  /**
   * Préfixes de chemins rattachés à cette rubrique (pages de détail par
   * exemple). L'entrée la **plus spécifique** l'emporte.
   */
  pathPrefixes?: string[];
};

export const NAV_SECTIONS: { key: NavSection; label: string }[] = [
  { key: "A", label: "Tableau de bord" },
  { key: "B", label: "Ventes & commandes" },
  { key: "C", label: "Boutiques & plateformes" },
  { key: "D", label: "Catalogue & stocks" },
  { key: "E", label: "Finances & comptabilité" },
  { key: "F", label: "Analyses & rapports" },
  { key: "G", label: "Automatisation & IA" },
  { key: "H", label: "Administration" },
];

/**
 * Familles de modules — **regroupement visuel** de la barre latérale.
 *
 * Les huit modules restent inchangés : mêmes routes, mêmes permissions, un
 * menu déroulant par module. Les familles ne sont que des **titres visuels** :
 * elles ne sont pas cliquables et n'ajoutent aucun niveau de menu.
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

/**
 * Les rubriques des huit modules.
 *
 * Chaque module expose **deux ou trois rubriques**. Les vues qu'elles
 * regroupent restent des **pages réelles** : mêmes routes, mêmes permissions,
 * mêmes contenus, mêmes actions.
 */
export const NAV_RUBRICS: Record<NavSection, NavRubric[]> = {
  // --- A. Tableau de bord ----------------------------------------------
  A: [
    {
      key: "overview",
      label: "Vue d'ensemble",
      href: "/dashboard",
      icon: "LayoutDashboard",
      section: "A",
      views: [
        { key: "dashboard", label: "Vue d'ensemble", href: "/dashboard" },
        {
          key: "financial-indicators",
          label: "Indicateurs financiers",
          href: "/dashboard#indicateurs",
        },
        {
          key: "performances",
          label: "Performances globales",
          href: "/performances",
          permission: "reports:read",
        },
      ],
    },
    {
      key: "activity-alerts",
      label: "Activité & alertes",
      href: "/activites",
      icon: "Activity",
      section: "A",
      views: [
        { key: "activity", label: "Activités récentes", href: "/activites" },
        { key: "alerts", label: "Alertes importantes", href: "/alertes" },
      ],
    },
    {
      key: "my-space",
      label: "Mon espace",
      href: "/recherche",
      icon: "Search",
      section: "A",
      views: [
        { key: "search", label: "Recherche dans mon espace", href: "/recherche" },
        { key: "appearance", label: "Apparence", href: "/apparence" },
      ],
    },
  ],

  // --- B. Ventes & commandes --------------------------------------------
  B: [
    {
      key: "orders",
      label: "Commandes",
      href: "/commandes",
      icon: "ShoppingCart",
      section: "B",
      permission: "orders:read",
      views: [
        {
          key: "orders-all",
          label: "Toutes les commandes",
          href: "/commandes",
          permission: "orders:read",
        },
        {
          key: "orders-action",
          label: "À traiter",
          href: "/commandes/a-traiter",
          permission: "orders:read",
        },
        {
          key: "orders-customers",
          label: "Clients",
          href: "/commandes/clients",
          permission: "orders:read",
        },
      ],
      // Les sous-vues restent rattachées à la rubrique « Commandes » : la
      // page « À traiter » garde ses propres sous-vues (En attente, Prêtes à
      // expédier, Étiquettes à imprimer) et l'historique garde Annulées.
      paths: [
        "/commandes/annulees",
        "/commandes/a-traiter/en-attente",
        "/commandes/a-traiter/pretes-a-expedier",
        "/commandes/a-traiter/etiquettes",
        "/commandes/factures",
        "/commandes/a-traiter/factures",
      ],
      pathPrefixes: ["/commandes/"],
    },
    {
      key: "shipments-returns",
      label: "Expéditions & retours",
      href: "/commandes/expediees",
      icon: "Truck",
      section: "B",
      permission: "orders:read",
      views: [
        {
          key: "orders-shipped",
          label: "Expédiées",
          href: "/commandes/expediees",
          permission: "orders:read",
        },
        {
          key: "orders-returns",
          label: "Retours",
          href: "/commandes/retours",
          permission: "orders:read",
        },
      ],
    },
    {
      key: "cities",
      label: "Villes & localités",
      href: "/commandes/villes",
      icon: "MapPin",
      section: "B",
      permission: "orders:read",
      views: [
        {
          key: "orders-cities",
          label: "Villes & localités",
          href: "/commandes/villes",
          permission: "orders:read",
        },
      ],
    },
  ],

  // --- C. Boutiques & plateformes ---------------------------------------
  C: [
    {
      key: "jumia-shops",
      label: "Boutiques Jumia",
      href: "/boutiques",
      icon: "Store",
      section: "C",
      permission: "shops:read",
      views: [
        { key: "shops", label: "Toutes les boutiques", href: "/boutiques" },
        {
          key: "shops-add",
          label: "Ajouter une boutique Jumia",
          href: "/boutiques/ajouter",
          permission: "shops:write",
        },
        {
          key: "shops-sync",
          label: "Synchronisations",
          href: "/boutiques/synchronisations",
          permission: "shops:read",
        },
      ],
    },
    {
      key: "add-product",
      label: "Ajouter un produit",
      href: "/boutiques/produits/nouveau",
      icon: "Package",
      section: "C",
      permission: "products:write",
      views: [
        {
          key: "shops-product-add",
          label: "Ajouter un produit",
          href: "/boutiques/produits/nouveau",
          permission: "products:write",
        },
      ],
      paths: ["/boutiques/produits/"],
    },
    {
      key: "social",
      label: "Réseaux sociaux",
      href: "/boutiques/reseaux-sociaux",
      icon: "Share2",
      section: "C",
      soon: true,
      views: [
        {
          key: "shops-social",
          label: "Réseaux sociaux",
          href: "/boutiques/reseaux-sociaux",
          soon: true,
        },
      ],
    },
  ],

  // --- D. Catalogue & stocks ---------------------------------------------
  D: [
    {
      key: "catalog",
      label: "Produits & catalogue",
      href: "/produits",
      icon: "Package",
      section: "D",
      permissions: ["products:read", "inventory:read"],
      views: [
        { key: "products", label: "Produits", href: "/produits", permission: "products:read" },
        {
          key: "catalog-categories",
          label: "Catégories",
          href: "/categories",
          permission: "products:read",
        },
        { key: "catalog-prices", label: "Prix", href: "/prix", permission: "products:read" },
        { key: "inventory", label: "Stocks", href: "/stocks", permission: "inventory:read" },
      ],
    },
    {
      key: "stock-management",
      label: "Gestion du stock",
      href: "/mouvements",
      icon: "ClipboardCheck",
      section: "D",
      permission: "inventory:read",
      views: [
        {
          key: "stock-moves",
          label: "Mouvements",
          href: "/mouvements",
          permission: "inventory:read",
        },
        {
          key: "warehouses",
          label: "Entrepôts",
          href: "/entrepots",
          permission: "inventory:read",
        },
        {
          key: "inventories",
          label: "Inventaires",
          href: "/inventaires",
          permission: "inventory:read",
        },
      ],
    },
  ],

  // --- E. Finances & comptabilité ---------------------------------------
  E: [
    {
      key: "finance-view",
      label: "Vue financière",
      href: "/finances",
      icon: "Wallet",
      section: "E",
      permission: "finance:read",
      views: [
        { key: "finance", label: "Vue financière", href: "/finances" },
        {
          key: "finance-statements",
          label: "Relevés Jumia",
          href: "/finances#releves",
        },
      ],
    },
    {
      key: "accounting",
      label: "Gestion comptable",
      href: "/depenses",
      icon: "ScrollText",
      section: "E",
      permission: "finance:read",
      views: [
        {
          key: "finance-expenses",
          label: "Dépenses",
          href: "/depenses",
          permission: "finance:read",
        },
        {
          key: "finance-purchases",
          label: "Achats",
          href: "/achats",
          permission: "finance:read",
        },
        {
          key: "finance-reconcile",
          label: "Rapprochements",
          href: "/rapprochements",
          permission: "finance:read",
        },
      ],
    },
    {
      key: "finance-exports",
      label: "Exports financiers",
      href: "/finances#export-finances",
      icon: "Download",
      section: "E",
      permission: "finance:read",
      views: [
        {
          key: "finance-export",
          label: "Exports financiers",
          href: "/finances#export-finances",
        },
      ],
    },
  ],

  // --- F. Analyses & rapports --------------------------------------------
  F: [
    {
      key: "reports",
      label: "Rapports",
      href: "/rapports",
      icon: "BarChart3",
      section: "F",
      permission: "reports:read",
      views: [
        {
          key: "reports-all",
          label: "Tous les rapports",
          href: "/rapports",
          permission: "reports:read",
        },
        {
          key: "reports-shop",
          label: "Par boutique",
          href: "/rapports#boutique",
          permission: "reports:read",
        },
        {
          key: "reports-product",
          label: "Par produit",
          href: "/rapports#produit",
          permission: "reports:read",
        },
        {
          key: "reports-profitability",
          label: "Rentabilité",
          href: "/rentabilite",
          permission: "finance:read",
        },
      ],
    },
    {
      key: "downloads",
      label: "Téléchargements",
      href: "/telechargements",
      icon: "Download",
      section: "F",
      views: [
        { key: "reports-downloads", label: "Téléchargements", href: "/telechargements" },
        {
          key: "orders-export",
          label: "Exports de commandes",
          href: "/commandes/exports",
          permission: "orders:read",
        },
      ],
    },
  ],

  // --- G. Automatisation et IA --------------------------------------------
  G: [
    {
      key: "mimi",
      label: "Assistante MIMI",
      href: "/mimi",
      icon: "Sparkles",
      section: "G",
      permission: "mimi:use",
      views: [
        { key: "mimi", label: "Assistante MIMI", href: "/mimi", permission: "mimi:use" },
      ],
    },
    {
      key: "automations",
      label: "Automatisations & alertes",
      href: "/notifications",
      icon: "Bell",
      section: "G",
      views: [
        { key: "automation-rules", label: "Règles", href: "/regles", soon: true },
        {
          key: "automation-tasks",
          label: "Tâches planifiées",
          href: "/taches",
          soon: true,
        },
        { key: "notifications", label: "Notifications", href: "/notifications" },
      ],
    },
  ],

  // --- H. Administration --------------------------------------------------
  H: [
    {
      key: "users-access",
      label: "Utilisateurs & accès",
      href: "/utilisateurs",
      icon: "Users",
      section: "H",
      permission: "admin:read",
      views: [
        {
          key: "admin-users",
          label: "Utilisateurs",
          href: "/utilisateurs",
          permission: "admin:read",
        },
        { key: "admin-roles", label: "Rôles", href: "/roles" },
        {
          key: "admin-members",
          label: "Membres de la boutique",
          href: "/admin#membres",
          permission: "admin:read",
        },
      ],
    },
    {
      key: "monitoring-security",
      label: "Suivi & sécurité",
      href: "/admin",
      icon: "ScrollText",
      section: "H",
      permission: "admin:read",
      views: [
        {
          key: "admin-journal",
          label: "Journal d'activité",
          href: "/admin#journal",
          permission: "admin:read",
        },
        {
          key: "sante",
          label: "Système",
          href: "/sante",
          permission: "admin:read",
        },
        {
          key: "admin-diagnostics",
          label: "Diagnostic des boutiques",
          href: "/admin/diagnostics",
          permission: "admin:read",
        },
        { key: "securite", label: "Sécurité du compte", href: "/securite" },
      ],
    },
    {
      key: "settings",
      label: "Paramètres",
      href: "/parametres",
      icon: "Settings",
      section: "H",
      views: [{ key: "settings", label: "Paramètres", href: "/parametres" }],
    },
  ],
};

/**
 * Mode de présentation d'une rubrique, **dans la page**.
 *
 * - `menu` : un **menu déroulant compact** — bouton portant le nom de la vue
 *   affichée, menu court listant les vues de la rubrique ;
 * - `onglets` : des **onglets internes** — c'est le mode de « Gestion du
 *   stock », présenté ainsi dans la maquette.
 *
 * Le mode est écrit ici, une seule fois : les pages le lisent, elles ne le
 * redéfinissent pas.
 */
export type RubriqueMode = "menu" | "onglets";

export const RUBRIC_MODES: Record<string, RubriqueMode> = {
  "stock-management": "onglets",
  // La gestion comptable regroupe trois vues (Dépenses, Achats,
  // Rapprochements) : elles sont proposées en onglets à l'intérieur de la
  // page, pas en entrées de menu séparées.
  accounting: "onglets",
};

/** Mode de présentation d'une rubrique (par défaut : menu déroulant). */
export function getRubriqueMode(rubrique: string): RubriqueMode {
  return RUBRIC_MODES[rubrique] ?? "menu";
}

/** Toutes les rubriques, tous modules confondus. */
export function allRubrics(): NavRubric[] {
  return NAV_SECTIONS.flatMap((section) => NAV_RUBRICS[section.key] ?? []);
}

/** Rubrique par clé. */
export function getRubric(key: string): NavRubric | undefined {
  return allRubrics().find((rubric) => rubric.key === key);
}

/** Module (section) d'une page : sert à retrouver le fil de navigation. */
export type NavModule = {
  key: NavSection;
  label: string;
  /** Rubriques affichées dans le module (deux ou trois). */
  rubrics: NavRubric[];
};

/**
 * Rubriques visibles pour un jeu de permissions, **vues filtrées**.
 *
 * C'est cette liste que la barre latérale, le tiroir Telegram et le
 * sélecteur de vues de la page partagent : une vue non autorisée n'est
 * jamais proposée, nulle part.
 */
export function visibleRubrics(permissions: ReadonlySet<string>): NavRubric[] {
  return allRubrics()
    .filter((rubric) => canSeeRubric(rubric, permissions))
    .map((rubric) => ({ ...rubric, views: getRubricViews(rubric, permissions) }));
}

/**
 * Familles et modules réellement visibles pour un jeu de permissions.
 *
 * Une famille sans module visible est masquée : la barre latérale ne montre
 * jamais une famille vide. Un module sans rubrique visible est masqué aussi.
 */
export function visibleNavFamilies(
  permissions: ReadonlySet<string>,
): { family: NavFamily; modules: NavModule[] }[] {
  return NAV_FAMILIES.map((family) => ({
    family,
    modules: family.sections
      .map((key) => NAV_SECTIONS.find((section) => section.key === key))
      .filter((section): section is (typeof NAV_SECTIONS)[number] => Boolean(section))
      .map((section) => ({
        key: section.key,
        label: section.label,
        rubrics: (NAV_RUBRICS[section.key] ?? []).filter((rubric) =>
          canSeeRubric(rubric, permissions),
        ),
      }))
      .filter((module) => module.rubrics.length > 0),
  })).filter((entry) => entry.modules.length > 0);
}

/**
 * Une vue est-elle visible pour ce jeu de permissions ?
 *
 * La permission « * » (propriétaire d'au moins une boutique) ouvre toutes les
 * entrées, comme le fait l'affichage du menu.
 */
export function canSeeView(view: NavView, permissions: ReadonlySet<string>): boolean {
  if (permissions.has("*")) return true;
  return !view.permission || permissions.has(view.permission);
}

/**
 * Une rubrique est-elle visible ?
 *
 * Une rubrique qui regroupe des vues de permissions différentes reste visible
 * dès que **l'une** de ses vues est accessible : sans cela, une vue pourrait
 * devenir introuvable. Une rubrique entièrement « à venir » reste visible
 * (c'est un emplacement réservé), mais sans action possible.
 */
export function canSeeRubric(rubric: NavRubric, permissions: ReadonlySet<string>): boolean {
  if (permissions.has("*")) return true;
  return rubric.views.some((view) => canSeeView(view, permissions));
}

/** Vues visibles d'une rubrique (permissions appliquées). */
export function getRubricViews(
  rubric: NavRubric,
  permissions: ReadonlySet<string>,
): NavView[] {
  return rubric.views.filter((view) => canSeeView(view, permissions));
}

/** Chemin de base d'un lien (sans ancre). */
export function basePath(href: string): string {
  const index = href.indexOf("#");
  return index === -1 ? href : href.slice(0, index);
}

/**
 * Rubrique à laquelle appartient une page : sert à retrouver le sélecteur de
 * vues sans le redéclarer dans chaque page.
 *
 * La règle est la plus **spécifique** wins :
 * 1. une vue dont le chemin est exactement celui de la page ;
 * 2. la page d'accueil de la rubrique ;
 * 3. à défaut, la rubrique dont une vue pointe vers cette page.
 */
export function getRubricForPath(pathname: string): NavRubric | undefined {
  return findRubricForPath(allRubrics(), pathname);
}

/**
 * Même règle, mais sur une liste **restreinte** de rubriques (celles que
 * l'utilisateur a le droit de voir) : c'est ce qu'utilise le sélecteur de
 * vues de la page.
 */
export function findRubricForPath(
  rubrics: NavRubric[],
  pathname: string,
): NavRubric | undefined {
  const exacte = rubrics.find((rubric) =>
    rubric.views.some(
      (view) => !view.soon && basePath(view.href) === pathname && !view.href.includes("#"),
    ),
  );
  if (exacte) return exacte;
  const accueil = rubrics.find((rubric) => basePath(rubric.href) === pathname);
  if (accueil) return accueil;
  const parVue = rubrics.find((rubric) =>
    rubric.views.some((view) => basePath(view.href) === pathname),
  );
  if (parVue) return parVue;
  return rubrics.find((rubric) => (rubric.paths ?? []).includes(pathname));
}

/**
 * Rubrique active pour une page (barre latérale et tiroir).
 *
 * Une rubrique reste active sur **toutes** ses pages : c'est elle, et non la
 * vue, qui est mise en avant.
 *
 * L'ancre de l'URL est prise en compte : deux rubriques peuvent partager
 * une page (« Vue financière » et « Exports financiers » partagent
 * `/finances`). C'est l'ancre affichée qui distingue alors la rubrique
 * courante.
 */
export function activeNavRubric(
  rubrics: NavRubric[],
  pathname: string,
  hash = "",
): NavRubric | undefined {
  let best: { rubric: NavRubric; score: number } | undefined;
  for (const rubric of rubrics) {
    // Une rubrique « à venir » n'est pas une destination : elle ne peut
    // jamais être active.
    if (rubric.soon) continue;
    const candidates: number[] = [];
    for (const view of rubric.views) {
      // Une vue « à venir » partage l'adresse de sa rubrique : elle n'est
      // pas une destination non plus.
      if (view.soon) continue;
      const chemin = basePath(view.href);
      if (chemin === pathname) {
        if (view.href.includes("#")) {
          // L'ancre affichée désigne la vue : elle l'emporte.
          candidates.push(hash && view.href.endsWith(hash) ? 1200 : 700);
        } else {
          candidates.push(hash ? 950 : 1000);
        }
      }
    }
    if (basePath(rubric.href) === pathname) {
      candidates.push(rubric.href.includes("#") && hash && rubric.href.endsWith(hash) ? 1100 : 900);
    }
    for (const path of rubric.paths ?? []) {
      if (path === pathname) candidates.push(800);
    }
    for (const prefix of rubric.pathPrefixes ?? []) {
      if (pathname.startsWith(prefix)) candidates.push(500 + prefix.length);
    }
    for (const candidate of candidates) {
      if (!best || candidate > best.score) best = { rubric, score: candidate };
    }
  }
  return best?.rubric;
}

/**
 * Vue active d'une rubrique, pour la page courante.
 *
 * La vue est celle dont le chemin correspond à la page ; à défaut, la vue
 * d'accueil de la rubrique.
 */
export function activeRubricView(
  rubric: NavRubric,
  pathname: string,
): NavView | undefined {
  // Une vue « à venir » partage l'adresse de la rubrique : elle ne doit
  // jamais être prise pour la vue affichée.
  return (
    rubric.views.find((view) => !view.soon && basePath(view.href) === pathname) ??
    rubric.views.find((view) => basePath(view.href) === pathname)
  );
}

/**
 * Rubrique active d'une page, tous modules confondus.
 *
 * Sert à ouvrir le bon module dans la barre latérale et à mettre en avant la
 * bonne rubrique, y compris sur une sous-vie profonde.
 */
export function activeRubricFor(pathname: string): NavRubric | undefined {
  return getRubricForPath(pathname);
}

/**
 * Correspondance « ancienne vue → nouvelle rubrique », exposée pour les
 * contrôles automatisés et la documentation de livraison.
 */
export function rubricByViewKey(viewKey: string): NavRubric | undefined {
  return allRubrics().find((rubric) =>
    rubric.views.some((view) => view.key === viewKey),
  );
}
