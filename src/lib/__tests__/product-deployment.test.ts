import { describe, expect, it } from "vitest";
import {
  DEPLOIEMENT_BOUTIQUES_MAX,
  evaluerCible,
  messageCibleEcartee,
  resumerDeploiement,
  type FaitsBoutique,
  type ResultatCible,
} from "@/lib/product-deployment";

/**
 * Règles du déploiement multiboutique.
 *
 * Le principe : chaque boutique est traitée **seule**. Une boutique écartée
 * (permission, rattachement, référentiel) ne doit jamais empêcher les autres
 * de partir, et un échec partiel ne doit jamais être présenté comme un
 * succès complet.
 */

const BOUTIQUE_SOLIDE: FaitsBoutique = {
  shopId: "boutique-1",
  nom: "MA BOUTIQUE",
  currency: "XOF",
  rattachee: true,
  autorisee: true,
  categorieConnue: true,
};

function resultat(overrides: Partial<ResultatCible> = {}): ResultatCible {
  return {
    shopId: "boutique-1",
    nom: "MA BOUTIQUE",
    statut: "envoyee",
    message: "Demande envoyée.",
    details: [],
    feedId: "feed-1",
    publicationId: "publication-1",
    ...overrides,
  };
}

describe("éligibilité d'une cible", () => {
  it("accepte une boutique complète", () => {
    expect(evaluerCible(BOUTIQUE_SOLIDE)).toEqual({ eligible: true, motif: null });
  });

  it("écarte une boutique sans permission", () => {
    const evaluation = evaluerCible({ ...BOUTIQUE_SOLIDE, autorisee: false });
    expect(evaluation.eligible).toBe(false);
    expect(evaluation.motif).toContain("Permission insuffisante");
  });

  it("écarte une boutique non rattachée à Jumia", () => {
    const evaluation = evaluerCible({ ...BOUTIQUE_SOLIDE, rattachee: false });
    expect(evaluation.eligible).toBe(false);
    expect(evaluation.motif).toContain("non rattachée");
  });

  it("écarte une boutique dont la catégorie est inconnue", () => {
    const evaluation = evaluerCible({ ...BOUTIQUE_SOLIDE, categorieConnue: false });
    expect(evaluation.eligible).toBe(false);
    expect(evaluation.motif).toContain("référentiel");
  });

  it("annonce d'abord la permission : c'est ce que le vendeur peut corriger", () => {
    const evaluation = evaluerCible({
      ...BOUTIQUE_SOLIDE,
      autorisee: false,
      rattachee: false,
      categorieConnue: false,
    });
    expect(evaluation.motif).toContain("Permission insuffisante");
  });
});

describe("résumé d'un déploiement", () => {
  it("compte les envois, les refus et les incidents", () => {
    const resume = resumerDeploiement([
      resultat({ shopId: "a" }),
      resultat({ shopId: "b", statut: "refusee" }),
      resultat({ shopId: "c", statut: "erreur_technique" }),
    ]);
    expect(resume).toEqual({
      envoyees: 1,
      refusees: 1,
      erreurs: 1,
      total: 3,
      tout_est_parti: false,
    });
  });

  it("déclare le déploiement complet quand toutes les boutiques sont parties", () => {
    const resume = resumerDeploiement([resultat({ shopId: "a" }), resultat({ shopId: "b" })]);
    expect(resume.tout_est_parti).toBe(true);
  });

  it("ne déclare jamais un déploiement vide comme complet", () => {
    const resume = resumerDeploiement([]);
    expect(resume.tout_est_parti).toBe(false);
    expect(resume.total).toBe(0);
  });

  it("ne confond pas un refus et un incident technique", () => {
    const resume = resumerDeploiement([
      resultat({ shopId: "a", statut: "refusee" }),
      resultat({ shopId: "b", statut: "erreur_technique" }),
    ]);
    expect(resume.refusees).toBe(1);
    expect(resume.erreurs).toBe(1);
    expect(resume.envoyees).toBe(0);
    expect(resume.tout_est_parti).toBe(false);
  });
});

describe("message d'une cible écartée", () => {
  it("reprend le motif de l'évaluation", () => {
    const evaluation = evaluerCible({ ...BOUTIQUE_SOLIDE, rattachee: false });
    const cible = { ...BOUTIQUE_SOLIDE, ...evaluation, price: 8999, stock: 3 };
    expect(messageCibleEcartee(cible)).toContain("non rattachée");
  });

  it("ne dit jamais le contraire de l'évaluation", () => {
    const cible = { ...BOUTIQUE_SOLIDE, eligible: true, motif: null, price: 8999, stock: 3 };
    expect(messageCibleEcartee(cible)).toBe("Boutique écartée du déploiement.");
  });
});

describe("limite de boutiques", () => {
  it("borne le déploiement à vingt boutiques", () => {
    expect(DEPLOIEMENT_BOUTIQUES_MAX).toBe(20);
  });
});
