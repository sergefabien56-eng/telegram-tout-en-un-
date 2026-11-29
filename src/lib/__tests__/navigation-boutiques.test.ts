import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  activeNavRubric,
  getRubricForPath,
  NAV_RUBRICS,
  visibleRubrics,
} from "@/navigation.config";

/**
 * Module « Boutiques & Plateformes » — trois rubriques exactement.
 *
 * Les opérations (rattachement d'une boutique, synchronisations) ne sont
 * plus des rubriques principales : elles sont portées par « Boutiques Jumia »
 * et par les pages qu'elles ouvrent. Rien n'est supprimé.
 */
describe("rubriques du module Boutiques & plateformes", () => {
  const rubriques = NAV_RUBRICS.C ?? [];

  it("compte exactement trois rubriques", () => {
    expect(rubriques).toHaveLength(3);
  });

  it("porte les trois libellés demandés", () => {
    expect(rubriques.map((rubric) => rubric.label)).toEqual([
      "Boutiques Jumia",
      "Ajouter un produit",
      "Réseaux sociaux",
    ]);
  });

  it("ne recrée pas de rubriques « Connexions Jumia », « Synchronisations » ou « Réglages boutiques »", () => {
    const libelles = rubriques.map((rubric) => rubric.label);
    expect(libelles).not.toContain("Connexions Jumia");
    expect(libelles).not.toContain("Synchronisations");
    expect(libelles).not.toContain("Réglages boutiques");
    expect(libelles).not.toContain("Comptes Jumia");
  });

  it("conserve les pages existantes : les opérations restent atteignables", () => {
    // La page des synchronisations existe toujours, même si elle n'est plus
    // une rubrique de menu : elle est portée par « Boutiques Jumia ».
    expect(
      existsSync(
        fileURLToPath(
          new URL("../../app/(app)/boutiques/synchronisations/page.tsx", import.meta.url),
        ),
      ),
    ).toBe(true);
    const pageBoutiques = readFileSync(
      fileURLToPath(new URL("../../app/(app)/boutiques/page.tsx", import.meta.url)),
      "utf8",
    );
    expect(pageBoutiques).toContain("/boutiques/synchronisations");
    expect(pageBoutiques).toContain("/boutiques/ajouter");
  });

  it("marque « Réseaux sociaux » comme à venir, sans lien mort", () => {
    const social = rubriques.find((rubric) => rubric.label === "Réseaux sociaux");
    expect(social?.soon).toBe(true);
    expect(social?.views.every((view) => view.soon)).toBe(true);
  });

  it("rattache l'ajout d'un produit à la rubrique correspondante", () => {
    expect(getRubricForPath("/boutiques/produits/nouveau")?.label).toBe("Ajouter un produit");
  });

  it("rattache l'ajout d'une boutique à la rubrique correspondante", () => {
    expect(getRubricForPath("/boutiques/ajouter")?.label).toBe("Boutiques Jumia");
  });

  it("laisse « Toutes les boutiques » active sur la liste", () => {
    expect(getRubricForPath("/boutiques")?.label).toBe("Boutiques Jumia");
  });

  it("active la bonne rubrique dans la barre latérale", () => {
    expect(activeNavRubric(rubriques, "/boutiques")?.label).toBe("Boutiques Jumia");
    expect(activeNavRubric(rubriques, "/boutiques/ajouter")?.label).toBe("Boutiques Jumia");
    expect(activeNavRubric(rubriques, "/boutiques/produits/nouveau")?.label).toBe(
      "Ajouter un produit",
    );
  });

  it("n'expose « Ajouter un produit » qu'aux rôles qui peuvent écrire", () => {
    const lecture = visibleRubrics(new Set(["shops:read"]));
    expect(lecture.find((rubric) => rubric.key === "add-product")).toBeUndefined();

    const ecriture = visibleRubrics(new Set(["shops:read", "products:write"]));
    expect(ecriture.find((rubric) => rubric.key === "add-product")).toBeDefined();
  });
});
