import { describe, expect, it } from "vitest";
import {
  CATALOG_RUBRICS,
  CATALOG_RUBRIQUE_MODES,
  CATALOG_TABS,
  getNavItems,
  getNavRubrics,
  getNavTabs,
  getRubriqueMode,
  getTabRubriqueForPath,
  NAV_ITEMS,
  visibleNavFamilies,
} from "@/navigation.config";

/**
 * Restructuration du module « Catalogue et stocks ».
 *
 * Ce n'est qu'un **regroupement de navigation** : les sept vues, leurs
 * routes et leurs permissions sont inchangées. Ces tests verrouillent ce
 * contrat — un regroupement ne perd ni une vue, ni un contrôle d'accès.
 *
 * Le modèle retenu : **deux rubriques** visibles dans le menu, et les sept
 * vues retrouvées **dans la page**, sous forme d'onglets.
 */
describe("navigation — module « Catalogue et stocks »", () => {
  const attendu = [
    { key: "products", href: "/produits", permission: "products:read" },
    { key: "catalog-categories", href: "/categories", permission: "products:read" },
    { key: "catalog-prices", href: "/prix", permission: "products:read" },
    { key: "inventory", href: "/stocks", permission: "inventory:read" },
    { key: "stock-moves", href: "/mouvements", permission: "inventory:read" },
    { key: "warehouses", href: "/entrepots", permission: "inventory:read" },
    { key: "inventories", href: "/inventaires", permission: "inventory:read" },
  ];

  it("expose exactement deux rubriques", () => {
    const rubriques = getNavRubrics("D", new Set(["*"]));
    expect(rubriques.map((rubric) => rubric.label)).toEqual([
      "Produits & catalogue",
      "Gestion du stock",
    ]);
  });

  it("répartit les sept vues en onglets, sans en perdre aucune", () => {
    const onglets = Object.values(CATALOG_TABS).flat();
    expect(onglets).toHaveLength(7);
    for (const { key, href } of attendu) {
      expect(onglets.find((onglet) => onglet.key === key)?.href).toBe(href);
    }
    // Les quatre vues de catalogue d'un côté, les trois de stock de l'autre.
    expect(CATALOG_TABS.catalog?.map((onglet) => onglet.key)).toEqual([
      "products",
      "catalog-categories",
      "catalog-prices",
      "inventory",
    ]);
    expect(CATALOG_TABS["stock-management"]?.map((onglet) => onglet.key)).toEqual([
      "stock-moves",
      "warehouses",
      "inventories",
    ]);
  });

  it("ne perd aucune route ni permission d'origine", () => {
    const items = getNavItems("D", new Set(["*"]));
    expect(items).toHaveLength(7);
    for (const { key, href, permission } of attendu) {
      const item = items.find((entree) => entree.key === key);
      expect(item?.href).toBe(href);
      expect(item?.permission).toBe(permission);
    }
  });

  it("ne conserve aucun onglet par permission d'origine", () => {
    for (const { key, permission } of attendu) {
      const onglet = Object.values(CATALOG_TABS)
        .flat()
        .find((entree) => entree.key === key);
      expect(onglet?.permission).toBe(permission);
    }
  });

  it("n'affiche plus les vues à plat sous le module", () => {
    const modules = visibleNavFamilies(new Set(["*"])).flatMap((entry) => entry.modules);
    const catalogue = modules.find((module) => module.key === "D");
    // Les sept vues sont dans une rubrique : le module n'affiche donc
    // aucune entrée directe — elles sont dans les onglets.
    expect(catalogue?.directItems).toHaveLength(0);
    expect(catalogue?.rubrics).toHaveLength(2);
  });

  it("respecte les permissions : les onglets non autorisés disparaissent", () => {
    const lectureCatalogue = getNavTabs("catalog", new Set(["products:read"]));
    expect(lectureCatalogue.map((onglet) => onglet.key)).toEqual([
      "products",
      "catalog-categories",
      "catalog-prices",
    ]);
    // « Stocks » exige `inventory:read` : il n'apparaît pas.

    const lectureStock = getNavTabs("catalog", new Set(["inventory:read"]));
    expect(lectureStock.map((onglet) => onglet.key)).toEqual(["inventory"]);

    const lectureGestion = getNavTabs("stock-management", new Set(["inventory:read"]));
    expect(lectureGestion.map((onglet) => onglet.key)).toEqual([
      "stock-moves",
      "warehouses",
      "inventories",
    ]);
  });

  it("masque une rubrique dont aucun onglet n'est visible", () => {
    // Ni `products:read` ni `inventory:read` : plus rien à montrer.
    expect(getNavRubrics("D", new Set([]))).toHaveLength(0);
  });

  it("garde une rubrique dès qu'un seul de ses onglets est accessible", () => {
    // Un lecteur du catalogue seul voit « Produits & catalogue »…
    const catalogue = getNavRubrics("D", new Set(["products:read"]));
    expect(catalogue.map((rubric) => rubric.label)).toEqual(["Produits & catalogue"]);
    // … et un lecteur du stock seul voit les deux rubriques : « Stocks »
    // appartient à « Produits & catalogue » et doit rester atteignable.
    const stock = getNavRubrics("D", new Set(["inventory:read"]));
    expect(stock.map((rubric) => rubric.label)).toEqual([
      "Produits & catalogue",
      "Gestion du stock",
    ]);
    expect(getNavTabs("catalog", new Set(["inventory:read"])).map((o) => o.key)).toEqual([
      "inventory",
    ]);
    // La permission « * » ouvre tout.
    expect(getNavRubrics("D", new Set(["*"]))).toHaveLength(2);
  });

  it("retrouve la rubrique d'une page à partir de sa route", () => {
    expect(getTabRubriqueForPath("/produits")).toBe("catalog");
    expect(getTabRubriqueForPath("/categories")).toBe("catalog");
    expect(getTabRubriqueForPath("/prix")).toBe("catalog");
    expect(getTabRubriqueForPath("/stocks")).toBe("catalog");
    expect(getTabRubriqueForPath("/mouvements")).toBe("stock-management");
    expect(getTabRubriqueForPath("/entrepots")).toBe("stock-management");
    expect(getTabRubriqueForPath("/inventaires")).toBe("stock-management");
    expect(getTabRubriqueForPath("/dashboard")).toBeNull();
  });

  it("laisse les autres modules inchangés", () => {
    const modules = visibleNavFamilies(new Set(["*"])).flatMap((entry) => entry.modules);
    const catalogue = modules.find((module) => module.key === "D");
    expect(catalogue?.rubrics).toHaveLength(2);
    expect(catalogue?.directItems).toHaveLength(0);
    // Les sept vues sont toujours dans la liste plate du module.
    expect(catalogue?.items).toHaveLength(7);

    // Les autres modules n'ont pas de rubrique : leurs entrées sont directes.
    for (const autre of modules.filter((entree) => entree.key !== "D")) {
      expect(autre.rubrics).toHaveLength(0);
      expect(autre.directItems).toEqual(autre.items);
    }
  });

  it("conserve les huit modules et leurs vues d'origine", () => {
    expect(new Set(NAV_ITEMS.map((item) => item.section))).toEqual(
      new Set(["A", "B", "C", "D", "E", "F", "G", "H"]),
    );
    // Aucune clé dupliquée : une vue reste une vue.
    expect(new Set(NAV_ITEMS.map((item) => item.key)).size).toBe(NAV_ITEMS.length);
  });

  it("déclare des rubriques-liens, sans vue à plat", () => {
    for (const rubric of CATALOG_RUBRICS) {
      // Chaque rubrique mène à sa page d'accueil et reste active sur les
      // pages de ses onglets (via `paths`).
      expect(rubric.href).toMatch(/^\//);
      expect(rubric.paths?.length ?? 0).toBeGreaterThan(0);
      expect("views" in rubric).toBe(false);
    }
  });

  it("présente « Produits & catalogue » en menu déroulant, « Gestion du stock » en onglets", () => {
    // La présentation de chaque rubrique est écrite une seule fois, dans la
    // configuration : les pages ne la redéfinissent pas.
    expect(getRubriqueMode("catalog")).toBe("menu");
    expect(getRubriqueMode("stock-management")).toBe("onglets");
    expect(Object.keys(CATALOG_RUBRIQUE_MODES).sort()).toEqual([
      "catalog",
      "stock-management",
    ]);
    // Une rubrique inconnue reste en onglets : le comportement par défaut
    // n'est jamais un menu déroulant.
    expect(getRubriqueMode("inconnue")).toBe("onglets");
  });
});
