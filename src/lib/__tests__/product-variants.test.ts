import { describe, expect, it } from "vitest";
import {
  VARIANTES_NOMBRE_MAX,
  ajouterVariante,
  controlerVariantes,
  detecterAttributVariation,
  deplacerVariante,
  ligneVarianteVide,
  normaliserVariantes,
  retirerVariante,
  valeurVariationParDefaut,
  type Variante,
  type VarianteLigne,
} from "@/lib/product-variants";
import type { AttributJumia } from "@/lib/product-fields";

/**
 * Règles des variantes.
 *
 * Elles découlent de la documentation officielle Jumia (« Create Products »)
 * et de la lecture réelle des ensembles d'attributs : un ensemble porte au
 * plus un attribut de variation, et ce sont les fiches d'un même ensemble
 * qui partagent le `parentSku` et les images.
 */

/** Ensemble réel : l'attribut de variation est nommé `variation`. */
const ensembleAvecVariation: AttributJumia[] = [
  { name: "name", description: null, type: 0, mandatory: true, variation: false, options: [] },
  {
    name: "variation",
    description: null,
    type: 0,
    mandatory: true,
    variation: true,
    options: [],
  },
];

/** Ensemble réel « Fashion » : la variation est portée par `size`. */
const ensembleTaille: AttributJumia[] = [
  { name: "name", description: null, type: 0, mandatory: true, variation: false, options: [] },
  {
    name: "size",
    description: null,
    type: 4,
    mandatory: true,
    variation: true,
    options: [
      { name: "Small", default: false },
      { name: "Medium", default: false },
      { name: "Large", default: false },
    ],
  },
];

function variante(overrides: Partial<Variante> = {}): Variante {
  return {
    valeur: "Unique",
    sellerSku: "SKU-001",
    price: 8999,
    stock: 3,
    ...overrides,
  };
}

describe("détection de l'attribut de variation", () => {
  it("trouve l'attribut marqué comme tel", () => {
    expect(detecterAttributVariation(ensembleAvecVariation)?.name).toBe("variation");
    expect(detecterAttributVariation(ensembleTaille)?.name).toBe("size");
  });

  it("renvoie null quand la catégorie n'en porte pas", () => {
    const sansVariation: AttributJumia[] = [
      {
        name: "color",
        description: null,
        type: 0,
        mandatory: true,
        variation: false,
        options: [],
      },
    ];
    expect(detecterAttributVariation(sansVariation)).toBeNull();
  });
});

describe("valeur de variation proposée", () => {
  it("propose « Unique » pour une fiche seule", () => {
    expect(valeurVariationParDefaut(ensembleAvecVariation[1]!, 0, 1)).toBe("Unique");
  });

  it("numérote les variantes dès qu'il y en a plusieurs", () => {
    expect(valeurVariationParDefaut(ensembleAvecVariation[1]!, 0, 2)).toBe("Variante 1");
    expect(valeurVariationParDefaut(ensembleAvecVariation[1]!, 1, 2)).toBe("Variante 2");
  });

  it("n'invente rien quand la liste est fermée", () => {
    // Une taille doit venir de la liste Jumia, pas d'une suggestion.
    expect(valeurVariationParDefaut(ensembleTaille[1]!, 0, 1)).toBe("");
  });
});

describe("contrôle des variantes", () => {
  it("accepte un ensemble cohérent", () => {
    const problemes = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [
        variante({ valeur: "Unique", sellerSku: "SKU-001" }),
        variante({ valeur: "Variante 2", sellerSku: "SKU-002" }),
      ],
    });
    expect(problemes).toHaveLength(0);
  });

  it("exige une valeur de variation", () => {
    const problemes = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [variante({ valeur: "  " })],
    });
    expect(problemes).toHaveLength(1);
    expect(problemes[0]?.raison).toContain("valeur de variation est obligatoire");
  });

  it("refuse deux fois la même valeur de variation", () => {
    const problemes = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [
        variante({ valeur: "Unique", sellerSku: "SKU-001" }),
        variante({ valeur: "unique", sellerSku: "SKU-002" }),
      ],
    });
    expect(problemes.some((row) => row.raison.includes("même valeur de variation"))).toBe(true);
  });

  it("refuse deux fois le même SKU vendeur", () => {
    const problemes = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [
        variante({ valeur: "Unique", sellerSku: "SKU-001" }),
        variante({ valeur: "Variante 2", sellerSku: "sku-001" }),
      ],
    });
    expect(problemes.some((row) => row.raison.includes("même SKU vendeur"))).toBe(true);
  });

  it("refuse un SKU trop court ou trop long", () => {
    const court = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [variante({ sellerSku: "AB" })],
    });
    expect(court[0]?.raison).toContain("au moins 3 caractères");

    const long = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [variante({ sellerSku: "S".repeat(65) })],
    });
    expect(long[0]?.raison).toContain("64 caractères");
  });

  it("refuse une valeur hors liste fermée", () => {
    const problemes = controlerVariantes({
      attributes: ensembleTaille,
      variantes: [variante({ valeur: "Géant" })],
    });
    expect(problemes[0]?.raison).toContain("liste Jumia");
  });

  it("accepte une valeur de la liste fermée", () => {
    const problemes = controlerVariantes({
      attributes: ensembleTaille,
      variantes: [variante({ valeur: "Medium" })],
    });
    expect(problemes).toHaveLength(0);
  });

  it("refuse un prix nul ou négatif", () => {
    const problemes = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [variante({ price: 0 })],
    });
    expect(problemes[0]?.raison).toContain("supérieur à zéro");
  });

  it("refuse un stock négatif", () => {
    const problemes = controlerVariantes({
      attributes: ensembleAvecVariation,
      variantes: [variante({ stock: -1 })],
    });
    expect(problemes[0]?.raison).toContain("négatif");
  });

  it("refuse plusieurs fiches quand la catégorie n'a pas de variation", () => {
    const problemes = controlerVariantes({
      attributes: [],
      variantes: [
        variante({ sellerSku: "SKU-001" }),
        variante({ valeur: "Autre", sellerSku: "SKU-002" }),
      ],
    });
    expect(problemes.some((row) => row.raison.includes("pas d'attribut de variation"))).toBe(true);
  });

  it("n'exige pas de valeur de variation quand la catégorie n'en porte pas", () => {
    // Sans attribut de variation, la fiche est unique : exiger une valeur
    // rendrait la fiche impossible à envoyer.
    const problemes = controlerVariantes({
      attributes: [],
      variantes: [variante({ valeur: "", sellerSku: "SKU-001" })],
    });
    expect(problemes).toHaveLength(0);
  });

  it("borne le nombre de variantes", () => {
    const variantes = Array.from({ length: VARIANTES_NOMBRE_MAX + 1 }, (_, index) =>
      variante({ valeur: `V${index}`, sellerSku: `SKU-${index}` }),
    );
    const problemes = controlerVariantes({ attributes: ensembleAvecVariation, variantes });
    expect(problemes.some((row) => row.raison.includes("au plus"))).toBe(true);
  });
});

describe("lignes de variantes du formulaire", () => {
  const lignes: VarianteLigne[] = [
    { ...ligneVarianteVide(), valeur: "Unique", valeurAuto: true },
    { ...ligneVarianteVide(), valeur: "Variante 2", valeurAuto: true },
  ];

  it("renumérote les valeurs non saisies", () => {
    const resultat = normaliserVariantes(lignes, ensembleAvecVariation[1]!);
    expect(resultat[0]?.valeur).toBe("Variante 1");
    expect(resultat[1]?.valeur).toBe("Variante 2");
  });

  it("conserve une valeur saisie par le vendeur", () => {
    const saisie: VarianteLigne[] = [
      { ...ligneVarianteVide(), valeur: "60 mm", valeurAuto: false },
      { ...ligneVarianteVide(), valeur: "Variante 2", valeurAuto: true },
    ];
    const resultat = normaliserVariantes(saisie, ensembleAvecVariation[1]!);
    expect(resultat[0]?.valeur).toBe("60 mm");
  });

  it("ne garde qu'une fiche quand la catégorie n'a pas de variation", () => {
    const resultat = normaliserVariantes(lignes, null);
    expect(resultat).toHaveLength(1);
  });

  it("ajoute une variante à la fin", () => {
    const resultat = ajouterVariante([ligneVarianteVide()], ensembleAvecVariation[1]!);
    expect(resultat).toHaveLength(2);
    expect(resultat[0]?.valeur).toBe("Variante 1");
    expect(resultat[1]?.valeur).toBe("Variante 2");
  });

  it("ne retire jamais la fiche mère", () => {
    const resultat = retirerVariante(lignes, 0);
    expect(resultat).toHaveLength(2);
  });

  it("retire une variante", () => {
    const resultat = retirerVariante(lignes, 1);
    expect(resultat).toHaveLength(1);
  });

  it("déplace une variante", () => {
    const resultat = deplacerVariante(lignes, 1, -1);
    expect(resultat[0]?.valeur).toBe("Variante 2");
    expect(resultat[1]?.valeur).toBe("Unique");
  });

  it("ne déplace pas une variante hors de la liste", () => {
    expect(deplacerVariante(lignes, 0, -1)).toEqual(lignes);
    expect(deplacerVariante(lignes, 1, 1)).toEqual(lignes);
  });
});
