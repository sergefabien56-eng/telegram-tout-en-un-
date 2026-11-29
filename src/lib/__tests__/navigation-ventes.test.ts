import { describe, expect, it } from "vitest";
import {
  activeNavRubric,
  getRubricForPath,
  NAV_RUBRICS,
  NAV_SECTIONS,
  visibleRubrics,
} from "@/navigation.config";

/**
 * Navigation « Ventes & commandes ».
 *
 * La restructuration impose **exactement trois rubriques** dans le module B :
 * « Commandes », « Expéditions & retours » et « Villes & localités ». Les
 * sous-vues (Annulées, En attente, Prêtes à expédier, Étiquettes à imprimer,
 * Clients, Exports) restent des **pages** : elles ne sont pas supprimées.
 */
describe("section « Ventes & commandes »", () => {
  const sectionB = NAV_RUBRICS.B ?? [];

  it("contient exactement trois rubriques", () => {
    expect(sectionB).toHaveLength(3);
  });

  it("nomme les trois rubriques demandées", () => {
    expect(sectionB.map((rubric) => rubric.label)).toEqual([
      "Commandes",
      "Expéditions & retours",
      "Villes & localités",
    ]);
  });

  it("pointe chaque rubrique vers sa propre page", () => {
    expect(sectionB.map((rubric) => rubric.href)).toEqual([
      "/commandes",
      "/commandes/expediees",
      "/commandes/villes",
    ]);
  });

  it("exige la permission de lecture des commandes", () => {
    for (const rubric of sectionB) {
      expect(rubric.views.every((view) => view.permission === "orders:read")).toBe(true);
    }
  });

  it("conserve l'ancienne section « Ventes & commandes »", () => {
    const section = NAV_SECTIONS.find((entry) => entry.key === "B");
    expect(section?.label).toBe("Ventes & commandes");
  });
});

describe("fonctions opérationnelles conservées", () => {
  it("garde la page Clients accessible, dans la rubrique « Commandes »", () => {
    const clients = getRubricForPath("/commandes/clients");
    expect(clients?.label).toBe("Commandes");
    expect(clients?.views.some((view) => view.href === "/commandes/clients")).toBe(true);
  });

  it("garde l'export des commandes accessible, dans la rubrique « Téléchargements »", () => {
    const exports = getRubricForPath("/commandes/exports");
    expect(exports?.label).toBe("Téléchargements");
    expect(exports?.views.some((view) => view.href === "/commandes/exports")).toBe(true);
  });

  it("garde les sous-vues d'« À traiter » rattachées à la rubrique « Commandes »", () => {
    const commandes = getRubricForPath("/commandes/a-traiter/etiquettes");
    expect(commandes?.label).toBe("Commandes");
    expect(commandes?.paths).toContain("/commandes/a-traiter/etiquettes");
    expect(commandes?.paths).toContain("/commandes/a-traiter/en-attente");
    expect(commandes?.paths).toContain("/commandes/a-traiter/pretes-a-expedier");
    expect(commandes?.paths).toContain("/commandes/annulees");
  });

  it("garde les anciennes adresses « Factures » rattachées", () => {
    const commandes = getRubricForPath("/commandes/factures");
    expect(commandes?.label).toBe("Commandes");
  });
});

describe("rubrique active", () => {
  const sectionB = NAV_RUBRICS.B ?? [];

  it("active la rubrique de la sous-page la plus spécifique", () => {
    expect(activeNavRubric(sectionB, "/commandes")?.key).toBe("orders");
    expect(activeNavRubric(sectionB, "/commandes/annulees")?.key).toBe("orders");
    expect(activeNavRubric(sectionB, "/commandes/a-traiter")?.key).toBe("orders");
    expect(activeNavRubric(sectionB, "/commandes/a-traiter/en-attente")?.key).toBe("orders");
    expect(activeNavRubric(sectionB, "/commandes/a-traiter/pretes-a-expedier")?.key).toBe(
      "orders",
    );
    expect(activeNavRubric(sectionB, "/commandes/a-traiter/etiquettes")?.key).toBe("orders");
    expect(activeNavRubric(sectionB, "/commandes/expediees")?.key).toBe("shipments-returns");
    expect(activeNavRubric(sectionB, "/commandes/retours")?.key).toBe("shipments-returns");
    expect(activeNavRubric(sectionB, "/commandes/villes")?.key).toBe("cities");
  });

  it("rattache la page de détail d'une commande à sa rubrique", () => {
    expect(activeNavRubric(sectionB, "/commandes/abc-123")?.key).toBe("orders");
  });

  it("ne confond pas Clients et Exports avec les rubriques de commandes", () => {
    expect(activeNavRubric(sectionB, "/commandes/clients")?.key).toBe("orders");
    expect(activeNavRubric(sectionB, "/commandes/exports")?.key).toBe("orders");
  });

  it("n'expose le module qu'aux rôles qui peuvent lire les commandes", () => {
    const lecture = visibleRubrics(new Set(["orders:read"]));
    expect(lecture.find((rubric) => rubric.key === "orders")).toBeDefined();
    expect(lecture.find((rubric) => rubric.key === "cities")).toBeDefined();
    expect(lecture.find((rubric) => rubric.key === "catalog")).toBeUndefined();
  });
});
