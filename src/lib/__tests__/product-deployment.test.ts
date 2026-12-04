import { describe, expect, it } from "vitest";
import {
  DEPLOIEMENT_BOUTIQUES_MAX,
  ETATS_DEPLOIEMENT,
  ciblesAReprendre,
  evaluerCible,
  fusionnerResultats,
  messageCibleEcartee,
  normaliserEtat,
  resumerDeploiement,
  skuDeLaFiche,
  skusDeLaFiche,
  type ContenuFiche,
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

describe("SKU de la fiche", () => {
  function contenu(overrides: Partial<ContenuFiche> = {}): ContenuFiche {
    return {
      name: "Asperseur agricole rotatif en PVC 50 mm",
      description: "Description suffisamment longue pour passer la validation.",
      pointsForts: [],
      brandCode: "1045133",
      brandName: "Generic",
      categoryCode: "1006931",
      categoryName: "Sachima",
      images: [{ url: "https://example.test/image.jpg" }],
      attributes: [],
      sellerSku: "SKU-MERE",
      price: 8999,
      stock: 3,
      variants: [],
      ...overrides,
    };
  }

  it("transmet le SKU de la fiche mère même sans variante", () => {
    // Une catégorie sans attribut de variation donne une fiche unique :
    // son SKU est le seul identifiant transmis à Jumia.
    expect(skuDeLaFiche(contenu())).toBe("SKU-MERE");
  });

  it("retombe sur le SKU de la première variante si la fiche mère l'ignore", () => {
    const fiche = contenu({
      sellerSku: "  ",
      variants: [{ valeur: "Unique", sellerSku: "SKU-V1", price: 8999, stock: 3 }],
    });
    expect(skuDeLaFiche(fiche)).toBe("SKU-V1");
  });

  it("déduplique les SKU soumis", () => {
    const fiche = contenu({
      variants: [
        { valeur: "Unique", sellerSku: "SKU-MERE", price: 8999, stock: 3 },
        { valeur: "Variante 2", sellerSku: "SKU-V2", price: 9999, stock: 2 },
      ],
    });
    expect(skusDeLaFiche(fiche).sort()).toEqual(["sku-mere", "sku-v2"]);
  });

  it("contrôle le doublon sur le SKU de la fiche mère, sans variante", () => {
    // Sans cela, un SKU déjà envoyé passerait entre les mailles.
    expect(skusDeLaFiche(contenu())).toEqual(["sku-mere"]);
  });
});

describe("états d'un déploiement", () => {
  it("distingue les états, du clic à la publication", () => {
    expect(Object.keys(ETATS_DEPLOIEMENT).sort()).toEqual([
      "a_envoyer",
      "acceptee",
      "echec_technique",
      "en_attente",
      "en_cours",
      "envoyee",
      "inconnue",
      "publiee",
      "refusee",
    ]);
  });

  it("ne confond jamais « envoyée » et « publiée »", () => {
    expect(ETATS_DEPLOIEMENT.envoyee.label).not.toBe(ETATS_DEPLOIEMENT.publiee.label);
    expect(ETATS_DEPLOIEMENT.envoyee.detail).toContain("Jumia a reçu la demande");
    expect(ETATS_DEPLOIEMENT.publiee.detail).toContain("en ligne");
  });

  it("présente le contrôle qualité en attente comme « en attente »", () => {
    // « Acceptée » sans QC tranché ferait croire à une validation.
    expect(ETATS_DEPLOIEMENT.en_attente.label).toContain("attente");
    expect(ETATS_DEPLOIEMENT.en_attente.label).not.toBe(ETATS_DEPLOIEMENT.acceptee.label);
    expect(ETATS_DEPLOIEMENT.en_attente.tone).toBe("info");
  });

  it("distingue un refus de fond d'un incident technique", () => {
    expect(ETATS_DEPLOIEMENT.refusee.tone).toBe("danger");
    expect(ETATS_DEPLOIEMENT.echec_technique.tone).toBe("danger");
    expect(ETATS_DEPLOIEMENT.refusee.detail).toContain("Jumia a refusé");
    expect(ETATS_DEPLOIEMENT.echec_technique.detail).toContain("de notre côté");
  });

  it("donne un libellé et une description à chaque état", () => {
    for (const [etat, meta] of Object.entries(ETATS_DEPLOIEMENT)) {
      expect(meta.label.length, etat).toBeGreaterThan(0);
      expect(meta.detail.length, etat).toBeGreaterThan(0);
      expect(["muted", "info", "success", "danger"]).toContain(meta.tone);
    }
  });
});

describe("normalisation des états anciens", () => {
  it("ramène `en_traitement` vers le vocabulaire actuel", () => {
    expect(normaliserEtat("en_traitement")).toBe("en_cours");
  });

  it("ramène `rejetee` vers le vocabulaire actuel", () => {
    expect(normaliserEtat("rejetee")).toBe("refusee");
  });

  it("laisse intact un état déjà actuel", () => {
    for (const etat of Object.keys(ETATS_DEPLOIEMENT)) {
      expect(normaliserEtat(etat)).toBe(etat);
    }
  });

  it("ne suppose rien quand l'état est absent ou inconnu", () => {
    expect(normaliserEtat(null)).toBe("inconnue");
    expect(normaliserEtat(undefined)).toBe("inconnue");
    expect(normaliserEtat("")).toBe("inconnue");
    expect(normaliserEtat("etat_qui_nexiste_pas")).toBe("inconnue");
  });
});

describe("reprise des cibles en échec", () => {
  it("ne reprend que les boutiques en échec technique", () => {
    const aReprendre = ciblesAReprendre([
      resultat({ shopId: "a", statut: "envoyee" }),
      resultat({ shopId: "b", statut: "erreur_technique" }),
      resultat({ shopId: "c", statut: "erreur_technique" }),
    ]);
    expect(aReprendre).toEqual(["b", "c"]);
  });

  it("ne reprend jamais une boutique refusée : son refus porte sur la fiche", () => {
    const aReprendre = ciblesAReprendre([
      resultat({ shopId: "a", statut: "refusee" }),
      resultat({ shopId: "b", statut: "refusee" }),
    ]);
    expect(aReprendre).toEqual([]);
  });

  it("mélange les trois statuts sans jamais reprendre un refus", () => {
    const aReprendre = ciblesAReprendre([
      resultat({ shopId: "envoyee", statut: "envoyee" }),
      resultat({ shopId: "refusee", statut: "refusee" }),
      resultat({ shopId: "incidente", statut: "erreur_technique" }),
    ]);
    expect(aReprendre).toEqual(["incidente"]);
  });

  it("n'exclut pas une boutique de référence non précisée", () => {
    const aReprendre = ciblesAReprendre([
      resultat({ shopId: "a", statut: "erreur_technique" }),
      resultat({ shopId: "b", statut: "envoyee" }),
    ]);
    expect(aReprendre).toEqual(["a"]);
  });

  it("exclut la boutique de référence : sa fiche vit dans l'application", () => {
    const aReprendre = ciblesAReprendre(
      [
        resultat({ shopId: "reference", statut: "erreur_technique" }),
        resultat({ shopId: "autre", statut: "erreur_technique" }),
      ],
      "reference",
    );
    expect(aReprendre).toEqual(["autre"]);
  });

  it("ne reprend rien quand toutes les boutiques sont parties", () => {
    expect(
      ciblesAReprendre([
        resultat({ shopId: "a", statut: "envoyee" }),
        resultat({ shopId: "b", statut: "envoyee" }),
      ]),
    ).toEqual([]);
  });

  it("ne reprend rien quand toutes les boutiques ont été refusées", () => {
    expect(
      ciblesAReprendre([
        resultat({ shopId: "a", statut: "refusee" }),
        resultat({ shopId: "b", statut: "refusee" }),
      ]),
    ).toEqual([]);
  });
});

describe("fusion des résultats après reprise", () => {
  it("remplace le résultat d'une boutique en échec", () => {
    const fusion = fusionnerResultats(
      [
        resultat({ shopId: "a", statut: "envoyee" }),
        resultat({ shopId: "b", statut: "erreur_technique", message: "Réseau." }),
      ],
      [resultat({ shopId: "b", statut: "envoyee", message: "Reprise réussie." })],
    );
    expect(fusion).toHaveLength(2);
    expect(fusion.find((row) => row.shopId === "b")?.statut).toBe("envoyee");
    expect(fusion.find((row) => row.shopId === "b")?.message).toBe("Reprise réussie.");
  });

  it("conserve le résultat d'une boutique déjà servie", () => {
    const fusion = fusionnerResultats(
      [resultat({ shopId: "a", statut: "envoyee", message: "Demande envoyée." })],
      [],
    );
    expect(fusion).toHaveLength(1);
    expect(fusion[0]?.message).toBe("Demande envoyée.");
  });

  it("n'ajoute pas de doublon", () => {
    const fusion = fusionnerResultats(
      [resultat({ shopId: "a" }), resultat({ shopId: "b" })],
      [resultat({ shopId: "a" }), resultat({ shopId: "c" })],
    );
    expect(fusion.map((row) => row.shopId).sort()).toEqual(["a", "b", "c"]);
  });
});
