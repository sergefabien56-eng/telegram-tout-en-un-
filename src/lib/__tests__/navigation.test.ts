import { describe, expect, it } from "vitest";
import {
  allRubrics,
  NAV_RUBRICS,
  NAV_SECTIONS,
  basePath,
  visibleRubrics,
} from "@/navigation.config";
import { NAV_ICONS } from "@/components/nav-icons";

/**
 * La configuration de navigation est la source unique : elle doit être
 * cohérente.
 *
 * Le contrat de la restructuration :
 * - **huit** modules, inchangés ;
 * - **deux ou trois rubriques** par module ;
 * - aucune vue à plat dans la barre latérale : toute vue appartient à une
 *   rubrique ;
 * - une vue « à venir » est annoncée, jamais cliquable.
 */
describe("navigation.config", () => {
  const rubriques = allRubrics();

  it("conserve les huit modules", () => {
    expect(NAV_SECTIONS.map((section) => section.key)).toEqual([
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
    ]);
  });

  it("donne deux ou trois rubriques à chaque module", () => {
    for (const section of NAV_SECTIONS) {
      const nombre = (NAV_RUBRICS[section.key] ?? []).length;
      expect(nombre, `module ${section.key}`).toBeGreaterThanOrEqual(2);
      expect(nombre, `module ${section.key}`).toBeLessThanOrEqual(3);
    }
  });

  it("a des clés de rubrique uniques", () => {
    const keys = rubriques.map((rubric) => rubric.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("nomme les rubriques de chaque module comme demandé", () => {
    const libelles = (section: string) =>
      (NAV_RUBRICS[section as "A"] ?? []).map((rubric) => rubric.label);

    expect(libelles("A")).toEqual(["Vue d'ensemble", "Activité & alertes", "Mon espace"]);
    expect(libelles("B")).toEqual([
      "Commandes",
      "Expéditions & retours",
      "Villes & localités",
    ]);
    expect(libelles("C")).toEqual([
      "Boutiques Jumia",
      "Ajouter un produit",
      "Réseaux sociaux",
    ]);
    expect(libelles("D")).toEqual(["Produits & catalogue", "Gestion du stock"]);
    expect(libelles("E")).toEqual([
      "Vue financière",
      "Gestion comptable",
      "Exports financiers",
    ]);
    expect(libelles("F")).toEqual(["Rapports", "Téléchargements"]);
    expect(libelles("G")).toEqual(["Assistante MIMI", "Automatisations & alertes"]);
    expect(libelles("H")).toEqual([
      "Utilisateurs & accès",
      "Suivi & sécurité",
      "Paramètres",
    ]);
  });

  it("regroupe les vues demandées dans chaque rubrique", () => {
    const vues = (cle: string) =>
      allRubrics()
        .find((rubric) => rubric.key === cle)
        ?.views.map((view) => view.label);

    expect(vues("overview")).toEqual([
      "Vue d'ensemble",
      "Indicateurs financiers",
      "Performances globales",
    ]);
    expect(vues("activity-alerts")).toEqual(["Activités récentes", "Alertes importantes"]);
    expect(vues("my-space")).toEqual(["Recherche dans mon espace", "Apparence"]);
    expect(vues("orders")).toEqual([
      "Toutes les commandes",
      "À traiter",
      "Clients",
    ]);
    expect(vues("shipments-returns")).toEqual(["Expédiées", "Retours"]);
    expect(vues("cities")).toEqual(["Villes & localités"]);
    expect(vues("jumia-shops")).toEqual([
      "Toutes les boutiques",
      "Ajouter une boutique Jumia",
      "Synchronisations",
    ]);
    expect(vues("catalog")).toEqual(["Produits", "Catégories", "Prix", "Stocks"]);
    expect(vues("stock-management")).toEqual(["Mouvements", "Entrepôts", "Inventaires"]);
    expect(vues("finance-view")).toEqual(["Vue financière", "Relevés Jumia"]);
    expect(vues("accounting")).toEqual(["Dépenses", "Achats", "Rapprochements"]);
    expect(vues("reports")).toEqual([
      "Tous les rapports",
      "Par boutique",
      "Par produit",
      "Rentabilité",
    ]);
    expect(vues("downloads")).toEqual(["Téléchargements", "Exports de commandes"]);
    expect(vues("mimi")).toEqual(["Assistante MIMI"]);
    expect(vues("automations")).toEqual(["Règles", "Tâches planifiées", "Notifications"]);
    expect(vues("users-access")).toEqual([
      "Utilisateurs",
      "Rôles",
      "Membres de la boutique",
    ]);
    expect(vues("monitoring-security")).toEqual([
      "Journal d'activité",
      "Système",
      "Diagnostic des boutiques",
      "Sécurité du compte",
    ]);
    expect(vues("settings")).toEqual(["Paramètres"]);
  });

  it("ne référence que des icônes existantes", () => {
    for (const rubric of rubriques) {
      expect(NAV_ICONS[rubric.icon], `${rubric.key} : icône inconnue`).toBeTruthy();
    }
  });

  it("a des clés de vue uniques dans tout le catalogue", () => {
    const keys = rubriques.flatMap((rubric) => rubric.views.map((view) => view.key));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("ne marque « à venir » que les fonctions non développées", () => {
    const soon = rubriques
      .filter((rubric) => rubric.soon)
      .map((rubric) => rubric.label)
      .sort();
    expect(soon).toEqual(["Gestion comptable", "Paramètres", "Réseaux sociaux"]);

    const vuesSoon = rubriques
      .flatMap((rubric) => rubric.views)
      .filter((view) => view.soon)
      .map((view) => view.label)
      .sort();
    expect(vuesSoon).toEqual([
      "Achats",
      "Dépenses",
      "Paramètres",
      "Rapprochements",
      "Règles",
      "Réseaux sociaux",
      "Tâches planifiées",
    ]);
  });

  it("n'offre jamais de lien vers une rubrique entièrement à venir", () => {
    // Une rubrique « à venir » ne mène nulle part : elle est affichée sans
    // action possible. Si une de ses vues était réelle, la rubrique serait
    // un lien — et le menu proposerait une page en construction.
    for (const rubric of rubriques) {
      if (!rubric.soon) continue;
      expect(
        rubric.views.every((view) => view.soon),
        `${rubric.key} : une rubrique à venir ne contient que des vues à venir`,
      ).toBe(true);
    }
  });

  it("n'offre jamais de lien vers une vue à venir", () => {
    // Une vue « à venir » est signalée dans le sélecteur, jamais cliquable :
    // le composant la rend en texte, avec sa mention « Bientôt ».
    for (const rubric of rubriques) {
      for (const view of rubric.views) {
        if (view.soon) continue;
        expect(view.href.startsWith("/"), `${view.key} : adresse invalide`).toBe(true);
      }
    }
  });

  it("attache chaque vue à une page réelle (chemin non vide)", () => {
    for (const rubric of rubriques) {
      for (const view of rubric.views) {
        expect(view.href.startsWith("/"), `${view.key} : adresse invalide`).toBe(true);
        expect(basePath(view.href).length).toBeGreaterThan(1);
      }
      expect(rubric.href.startsWith("/"), `${rubric.key} : adresse invalide`).toBe(true);
    }
  });

  it("filtre les vues non autorisées, sans masquer une rubrique encore utile", () => {
    // Un lecteur du stock seul garde la rubrique « Produits & catalogue »
    // (il y lit les stocks) mais pas les vues de catalogue.
    const lectureStock = visibleRubrics(new Set(["inventory:read"]));
    const catalogue = lectureStock.find((rubric) => rubric.key === "catalog");
    expect(catalogue).toBeDefined();
    expect(catalogue?.views.map((view) => view.label)).toEqual(["Stocks"]);

    // Un lecteur du catalogue seul ne voit plus l'onglet Stocks.
    const lectureCatalogue = visibleRubrics(new Set(["products:read"]));
    const catalogueSeul = lectureCatalogue.find((rubric) => rubric.key === "catalog");
    expect(catalogueSeul?.views.map((view) => view.label)).toEqual([
      "Produits",
      "Catégories",
      "Prix",
    ]);
  });

  it("cache les rubriques dont aucune vue n'est accessible", () => {
    const lectureVentes = visibleRubrics(new Set(["orders:read"]));
    expect(lectureVentes.find((rubric) => rubric.key === "orders")).toBeDefined();
    expect(lectureVentes.find((rubric) => rubric.key === "catalog")).toBeUndefined();
    expect(lectureVentes.find((rubric) => rubric.key === "reports")).toBeUndefined();
  });
});
