import { describe, expect, it } from "vitest";
import {
  getNavEntries,
  getNavItems,
  getNavRubrics,
  NAV_ITEMS,
  visibleNavFamilies,
} from "@/navigation.config";

/**
 * Restructuration du module « Catalogue et stocks ».
 *
 * Ce n'est qu'un **regroupement de navigation** : les sept vues, leurs
 * routes et leurs permissions sont inchangées. Ces tests verrouillent ce
 * contrat — un regroupement ne perd ni une vue, ni un contrôle d'accès.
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

  it("regroupe les sept vues sans en perdre aucune", () => {
    const rubriques = getNavRubrics("D", new Set(["*"]));
    const vues = rubriques.flatMap((rubric) => rubric.views);
    expect(vues).toHaveLength(7);
    for (const { key, href } of attendu) {
      expect(vues.find((vue) => vue.key === key)?.href).toBe(href);
    }
    // Les quatre vues de catalogue d'un côté, les trois de stock de l'autre.
    expect(rubriques[0]?.views.map((vue) => vue.key)).toEqual([
      "products",
      "catalog-categories",
      "catalog-prices",
      "inventory",
    ]);
    expect(rubriques[1]?.views.map((vue) => vue.key)).toEqual([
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

  it("n'affiche plus les vues à plat sous le module", () => {
    // Toutes les vues sont dans une rubrique : le module n'affiche donc
    // aucune entrée directe.
    expect(getNavEntries("D", new Set(["*"]))).toHaveLength(0);
  });

  it("respecte les permissions : les vues non autorisées disparaissent", () => {
    const lectureCatalogue = getNavRubrics("D", new Set(["products:read"]));
    expect(lectureCatalogue.map((rubric) => rubric.label)).toEqual(["Produits & catalogue"]);
    // « Stocks » exige `inventory:read` : il n'apparaît pas.
    expect(lectureCatalogue[0]?.views.map((vue) => vue.key)).toEqual([
      "products",
      "catalog-categories",
      "catalog-prices",
    ]);

    const lectureStock = getNavRubrics("D", new Set(["inventory:read"]));
    expect(lectureStock.map((rubric) => rubric.label)).toEqual([
      "Produits & catalogue",
      "Gestion du stock",
    ]);
    // Sans `products:read`, seules les vues de stock sont visibles.
    expect(lectureStock[0]?.views.map((vue) => vue.key)).toEqual(["inventory"]);
    expect(lectureStock[1]?.views).toHaveLength(3);
  });

  it("masque une rubrique dont aucune vue n'est visible", () => {
    // Ni `products:read` ni `inventory:read` : plus rien à montrer.
    expect(getNavRubrics("D", new Set([]))).toHaveLength(0);
  });

  it("laisse les autres modules inchangés", () => {
    const modules = visibleNavFamilies(new Set(["*"])).flatMap((entry) => entry.modules);
    const catalogue = modules.find((module) => module.key === "D");
    expect(catalogue?.rubrics).toHaveLength(2);
    expect(catalogue?.entries).toHaveLength(0);
    // Les sept vues sont toujours dans la liste plate du module.
    expect(catalogue?.items).toHaveLength(7);

    // Les autres modules n'ont pas de rubrique : leurs entrées sont directes.
    for (const autre of modules.filter((entree) => entree.key !== "D")) {
      expect(autre.rubrics).toHaveLength(0);
      expect(autre.entries).toEqual(autre.items);
    }
  });

  it("conserve les huit modules et leurs vues d'origine", () => {
    expect(new Set(NAV_ITEMS.map((item) => item.section))).toEqual(
      new Set(["A", "B", "C", "D", "E", "F", "G", "H"]),
    );
    // Aucune clé dupliquée : une vue reste une vue.
    expect(new Set(NAV_ITEMS.map((item) => item.key)).size).toBe(NAV_ITEMS.length);
  });
});
