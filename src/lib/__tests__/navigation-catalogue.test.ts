import { describe, expect, it } from "vitest";
import {
  activeNavRubric,
  activeRubricView,
  getRubricForPath,
  getRubriqueMode,
  getRubricViews,
  NAV_RUBRICS,
  visibleRubrics,
} from "@/navigation.config";

/**
 * Module « Catalogue & stocks » — deux rubriques, deux modes de présentation.
 *
 * - « Produits & catalogue » : **menu déroulant compact** ;
 * - « Gestion du stock » : **onglets internes**.
 *
 * Les sept vues restent des pages réelles, avec leurs permissions.
 */
describe("rubriques du module Catalogue & stocks", () => {
  const rubriques = NAV_RUBRICS.D ?? [];

  it("compte exactement deux rubriques", () => {
    expect(rubriques).toHaveLength(2);
  });

  it("porte les deux libellés demandés", () => {
    expect(rubriques.map((rubric) => rubric.label)).toEqual([
      "Produits & catalogue",
      "Gestion du stock",
    ]);
  });

  it("présente « Produits & catalogue » en menu déroulant et « Gestion du stock » en onglets", () => {
    expect(getRubriqueMode("catalog")).toBe("menu");
    expect(getRubriqueMode("stock-management")).toBe("onglets");
  });

  it("utilise le menu déroulant pour toutes les autres rubriques", () => {
    expect(getRubriqueMode("orders")).toBe("menu");
    expect(getRubriqueMode("inconnue")).toBe("menu");
  });

  it("conserve les sept vues et leurs routes", () => {
    const catalogue = rubriques[0]!;
    const stock = rubriques[1]!;
    expect(catalogue.views.map((view) => view.href)).toEqual([
      "/produits",
      "/categories",
      "/prix",
      "/stocks",
    ]);
    expect(stock.views.map((view) => view.href)).toEqual([
      "/mouvements",
      "/entrepots",
      "/inventaires",
    ]);
  });

  it("conserve les permissions d'origine des sept vues", () => {
    const catalogue = rubriques[0]!;
    const stock = rubriques[1]!;
    expect(catalogue.views.map((view) => view.permission)).toEqual([
      "products:read",
      "products:read",
      "products:read",
      "inventory:read",
    ]);
    expect(stock.views.map((view) => view.permission)).toEqual([
      "inventory:read",
      "inventory:read",
      "inventory:read",
    ]);
  });

  it("rattache chaque vue à sa rubrique", () => {
    expect(getRubricForPath("/produits")?.key).toBe("catalog");
    expect(getRubricForPath("/categories")?.key).toBe("catalog");
    expect(getRubricForPath("/prix")?.key).toBe("catalog");
    expect(getRubricForPath("/stocks")?.key).toBe("catalog");
    expect(getRubricForPath("/mouvements")?.key).toBe("stock-management");
    expect(getRubricForPath("/entrepots")?.key).toBe("stock-management");
    expect(getRubricForPath("/inventaires")?.key).toBe("stock-management");
    expect(getRubricForPath("/dashboard")?.key).toBe("overview");
  });

  it("marque la vue affichée", () => {
    const catalogue = rubriques[0]!;
    expect(activeRubricView(catalogue, "/prix")?.label).toBe("Prix");
    expect(activeRubricView(catalogue, "/inconnu")).toBeUndefined();
  });

  it("laisse la rubrique active sur toutes ses vues", () => {
    const catalogue = rubriques[0]!;
    expect(activeNavRubric([catalogue], "/produits")?.key).toBe("catalog");
    expect(activeNavRubric([catalogue], "/stocks")?.key).toBe("catalog");
    expect(activeNavRubric([catalogue], "/mouvements")).toBeUndefined();
  });

  it("filtre les vues par permission", () => {
    const catalogue = rubriques[0]!;
    const stock = rubriques[1]!;
    expect(getRubricViews(catalogue, new Set(["inventory:read"])).map((v) => v.key)).toEqual([
      "inventory",
    ]);
    expect(getRubricViews(catalogue, new Set(["products:read"])).map((v) => v.key)).toEqual([
      "products",
      "catalog-categories",
      "catalog-prices",
    ]);
    expect(getRubricViews(stock, new Set(["inventory:read"]))).toHaveLength(3);
    expect(getRubricViews(stock, new Set(["products:read"]))).toHaveLength(0);
  });

  it("ouvre toutes les entrées au propriétaire", () => {
    const visibles = visibleRubrics(new Set(["*"]));
    const catalogue = visibles.find((rubric) => rubric.key === "catalog");
    expect(catalogue?.views).toHaveLength(4);
  });
});
