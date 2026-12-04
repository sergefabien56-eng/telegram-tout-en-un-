import { describe, expect, it } from "vitest";
import {
  ATTRIBUT_POINTS_FORTS,
  ATTRIBUTS_EXIGES_PAR_APPLICATION,
  estListeFermee,
  estObligatoirePourLaFiche,
  pointsFortsVersHtml,
  typeSaisiePourAttribut,
  verifierAttributs,
  verifierFormeFiche,
  type AttributJumia,
} from "@/lib/product-fields";
import {
  construireAttributsEnvoi,
  controlerFiche,
  ordonnerAttributs,
} from "@/lib/product-preparation";

/**
 * Règles de contenu produit.
 *
 * Ces tests s'appuient sur les attributs **réellement renvoyés** par
 * `GET /catalog/attribute-sets/{id}` relevés sur le compte de test
 * (`name`, `description`, `short_description`, `product_weight` obligatoires ;
 * `color`, `color_family`, `main_material`, `material_family`,
 * `package_content` facultatifs côté plateforme).
 */

/** Attributs de la catégorie « Sachima », relevés sur l'API Jumia réelle. */
const ATTRIBUTS_SACHIMA: AttributJumia[] = [
  {
    name: "name",
    description: "Name of the product…",
    type: 0,
    mandatory: true,
    variation: false,
    options: [],
  },
  {
    name: "description",
    description: "Description of the product…",
    type: 1,
    mandatory: true,
    variation: false,
    options: [],
  },
  {
    name: ATTRIBUT_POINTS_FORTS,
    description: "Key features as bullet points. Minimum 4 bullet points…",
    type: 1,
    mandatory: true,
    variation: false,
    options: [],
  },
  {
    name: "product_weight",
    description: "Weight (kg)",
    type: 0,
    mandatory: true,
    variation: false,
    options: [],
  },
  {
    name: "color",
    description: "Main color of product is mandatory for product listing.",
    type: 0,
    mandatory: false,
    variation: false,
    options: [],
  },
  {
    name: "color_family",
    description: "Color family of product. Mandatory for a good content score",
    type: 3,
    mandatory: false,
    variation: false,
    options: [
      { name: "Black", default: false },
      { name: "Blue", default: false },
    ],
  },
  {
    name: "main_material",
    description: "Material of the product",
    type: 0,
    mandatory: false,
    variation: false,
    options: [],
  },
  {
    name: "material_family",
    description: "Material family of product",
    type: 3,
    mandatory: false,
    variation: false,
    options: [{ name: "Cotton", default: false }],
  },
  {
    name: "package_content",
    description: "Whats in the box?",
    type: 1,
    mandatory: false,
    variation: false,
    options: [],
  },
  {
    name: "variation",
    description: "Variation",
    type: 0,
    mandatory: false,
    variation: true,
    options: [],
  },
];

/** Fiche complète et conforme. */
const FICHE_VALIDE = {
  name: "Asperseur agricole rotatif en PVC 50 mm",
  description:
    "Asperseur professionnel rotatif 360 degrés en PVC rigide, avec montage fileté et débit regulier pour l'arrosage intensif des parcelles.",
  pointsForts: ["Rotatif 360 degrés", "Corps en PVC rigide", "Ø 50 mm", "Montage fileté"],
  attributeValues: {
    product_weight: "0.35",
    color: "Noir",
    color_family: "Black",
    main_material: "PVC",
    material_family: "Cotton",
    package_content: "1 asperseur",
  },
};

describe("règles d'obligation", () => {
  it("exige les attributs que Jumia déclare obligatoires", () => {
    const name = ATTRIBUTS_SACHIMA.find((row) => row.name === "name")!;
    expect(estObligatoirePourLaFiche(name)).toBe(true);
  });

  it("exige aussi les attributs que la plateforme laisse facultatifs (durcissement)", () => {
    for (const nom of ATTRIBUTS_EXIGES_PAR_APPLICATION) {
      const attribut = ATTRIBUTS_SACHIMA.find((row) => row.name === nom);
      expect(attribut, `attribut ${nom} absent du jeu de test`).toBeDefined();
      // La règle de l'application est au moins aussi stricte que celle de la
      // plateforme : `product_weight` est déjà obligatoire côté Jumia, les
      // trois autres sont exigés par l'application seule.
      expect(estObligatoirePourLaFiche(attribut!)).toBe(true);
    }
  });

  it("durcit les trois attributs que Jumia laisse facultatifs", () => {
    const facultatifsPlateforme = ["color", "main_material", "package_content"];
    for (const nom of facultatifsPlateforme) {
      const attribut = ATTRIBUTS_SACHIMA.find((row) => row.name === nom)!;
      expect(attribut.mandatory, `${nom} est obligatoire sur la plateforme`).toBe(false);
      expect(estObligatoirePourLaFiche(attribut)).toBe(true);
    }
  });

  it("ne rend pas obligatoires les attributs hors durcissement", () => {
    const variation = ATTRIBUTS_SACHIMA.find((row) => row.name === "variation")!;
    expect(estObligatoirePourLaFiche(variation)).toBe(false);
  });

  it("reconnaît les listes fermées", () => {
    expect(estListeFermee(ATTRIBUTS_SACHIMA.find((row) => row.name === "color_family")!)).toBe(
      true,
    );
    expect(estListeFermee(ATTRIBUTS_SACHIMA.find((row) => row.name === "color")!)).toBe(false);
  });
});

describe("type de saisie déduit de l'attribut", () => {
  it("saisit les points forts comme une liste de puces", () => {
    const attribut = ATTRIBUTS_SACHIMA.find((row) => row.name === ATTRIBUT_POINTS_FORTS)!;
    expect(typeSaisiePourAttribut(attribut)).toBe("liste");
  });

  it("saisit une zone de texte pour le type 1", () => {
    const attribut = ATTRIBUTS_SACHIMA.find((row) => row.name === "package_content")!;
    expect(typeSaisiePourAttribut(attribut)).toBe("zone_texte");
  });

  it("saisit une liste pour une sélection fermée", () => {
    const attribut = ATTRIBUTS_SACHIMA.find((row) => row.name === "color_family")!;
    expect(typeSaisiePourAttribut(attribut)).toBe("multi_liste");
  });
});

describe("points forts", () => {
  it("produit la liste HTML attendue par Jumia", () => {
    expect(pointsFortsVersHtml(["Rotatif 360°", "PVC rigide"])).toBe(
      "<ul><li>Rotatif 360°</li><li>PVC rigide</li></ul>",
    );
  });

  it("ignore les puces vides", () => {
    expect(pointsFortsVersHtml(["  ", "PVC", "   "])).toBe("<ul><li>PVC</li></ul>");
  });

  it("échappe le HTML pour qu'un texte saisi ne puisse injecter de balise", () => {
    const html = pointsFortsVersHtml(["<script>alert(1)</script>"]);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("exige au moins 4 puces quand elles sont saisies", () => {
    const problemes = verifierFormeFiche({
      name: "Nom assez long pour passer la règle",
      description: "Description suffisamment longue pour passer la règle de forme.",
      pointsForts: ["Un", "Deux"],
    });
    expect(problemes.map((row) => row.champ)).toContain(ATTRIBUT_POINTS_FORTS);
  });

  it("accepte 4 puces ou plus", () => {
    const problemes = verifierFormeFiche({
      name: "Nom assez long pour passer la règle",
      description: "Description suffisamment longue pour passer la règle de forme.",
      pointsForts: ["Un", "Deux", "Trois", "Quatre"],
    });
    expect(problemes).toHaveLength(0);
  });
});

describe("règles de forme", () => {
  it("refuse un nom trop court", () => {
    const problemes = verifierFormeFiche({
      name: "Court",
      description: "x".repeat(60),
      pointsForts: [],
    });
    expect(problemes.map((row) => row.champ)).toContain("name");
  });

  it("refuse un nom trop long", () => {
    const problemes = verifierFormeFiche({
      name: "N".repeat(71),
      description: "x".repeat(60),
      pointsForts: [],
    });
    expect(problemes.map((row) => row.champ)).toContain("name");
  });

  it("refuse une description trop courte", () => {
    const problemes = verifierFormeFiche({
      name: "Nom assez long pour passer la règle",
      description: "Trop court",
      pointsForts: [],
    });
    expect(problemes.map((row) => row.champ)).toContain("description");
  });
});

describe("construction de la charge utile", () => {
  it("injecte le nom et la description dans attributes[], comme l'exige Jumia", () => {
    const envoi = construireAttributsEnvoi({
      attributes: ATTRIBUTS_SACHIMA,
      fiche: FICHE_VALIDE,
    });
    const parNom = new Map(envoi.map((row) => [row.name, row.value]));
    expect(parNom.get("name")).toBe(FICHE_VALIDE.name);
    expect(parNom.get("description")).toBe(FICHE_VALIDE.description);
  });

  it("convertit les points forts en liste HTML", () => {
    const envoi = construireAttributsEnvoi({
      attributes: ATTRIBUTS_SACHIMA,
      fiche: FICHE_VALIDE,
    });
    const parNom = new Map(envoi.map((row) => [row.name, row.value]));
    expect(parNom.get(ATTRIBUT_POINTS_FORTS)).toBe(
      "<ul><li>Rotatif 360 degrés</li><li>Corps en PVC rigide</li><li>Ø 50 mm</li><li>Montage fileté</li></ul>",
    );
  });

  it("n'envoie aucune valeur vide", () => {
    const envoi = construireAttributsEnvoi({
      attributes: ATTRIBUTS_SACHIMA,
      fiche: { ...FICHE_VALIDE, attributeValues: { color: "Noir", main_material: "  " } },
    });
    expect(envoi.every((row) => row.value.trim() !== "")).toBe(true);
  });

  it("permet la validation serveur sur la fiche réellement saisie", () => {
    // C'est le défaut corrigé : sans injection des champs dédiés, la
    // validation déclarait « name », « description » et « short_description »
    // manquants et refusait la fiche.
    const problemes = controlerFiche({ attributes: ATTRIBUTS_SACHIMA, fiche: FICHE_VALIDE });
    expect(problemes).toEqual([]);
  });
});

/**
 * Attributs d'une catégorie qui porte un attribut de variation **obligatoire**
 * (`Home & Office`, `Electronics`, `Industrial & Scientific`… : relevés sur
 * l'API Jumia réelle, l'attribut `variation` y est `mandatory: true`).
 */
const ATTRIBUTS_AVEC_VARIATION: AttributJumia[] = [
  ...ATTRIBUTS_SACHIMA,
  {
    name: "variation",
    description: "Product variation",
    type: 0,
    mandatory: true,
    variation: true,
    options: [],
  },
];

describe("attribut de variation", () => {
  it("n'est pas envoyé parmi les attributs partagés", () => {
    const envoi = construireAttributsEnvoi({
      attributes: ATTRIBUTS_AVEC_VARIATION,
      fiche: {
        ...FICHE_VALIDE,
        attributeValues: { ...FICHE_VALIDE.attributeValues, variation: "Unique" },
      },
    });
    // La valeur de variation change d'une variante à l'autre : elle est
    // portée par les variantes, pas par les attributs communs.
    expect(envoi.find((row) => row.name === "variation")).toBeUndefined();
  });

  it("est considéré comme renseigné quand une variante porte sa valeur", () => {
    const problemes = controlerFiche({
      attributes: ATTRIBUTS_AVEC_VARIATION,
      fiche: FICHE_VALIDE,
      valeursVariation: ["Unique"],
    });
    expect(problemes).toEqual([]);
  });

  it("reste signalé comme manquant quand aucune variante ne porte de valeur", () => {
    const problemes = controlerFiche({
      attributes: ATTRIBUTS_AVEC_VARIATION,
      fiche: FICHE_VALIDE,
      valeursVariation: ["  "],
    });
    expect(problemes.map((row) => row.champ)).toContain("variation");
  });
});

describe("contrôle de la fiche", () => {
  it("signale les attributs obligatoires manquants", () => {
    const problemes = controlerFiche({
      attributes: ATTRIBUTS_SACHIMA,
      fiche: { ...FICHE_VALIDE, attributeValues: {}, pointsForts: [] },
    });
    const champs = problemes.map((row) => row.champ);
    expect(champs).toContain("product_weight");
    expect(champs).toContain(ATTRIBUT_POINTS_FORTS);
    expect(champs).toContain("color");
  });

  it("signale une valeur absente d'une liste fermée", () => {
    const problemes = controlerFiche({
      attributes: ATTRIBUTS_SACHIMA,
      fiche: {
        ...FICHE_VALIDE,
        attributeValues: { ...FICHE_VALIDE.attributeValues, color_family: "Rose fluo" },
      },
    });
    expect(problemes.map((row) => row.champ)).toContain("color_family");
  });

  it("exige la couleur, le poids, le matériau et le contenu du pack", () => {
    const sansCesQuatre = controlerFiche({
      attributes: ATTRIBUTS_SACHIMA,
      fiche: {
        ...FICHE_VALIDE,
        attributeValues: {
          product_weight: "",
          color: "",
          main_material: "",
          package_content: "",
        },
      },
    });
    const champs = sansCesQuatre.map((row) => row.champ);
    expect(champs).toContain("color");
    expect(champs).toContain("product_weight");
    expect(champs).toContain("main_material");
    expect(champs).toContain("package_content");
  });

  it("n'exige pas un attribut absent de la catégorie", () => {
    // Une catégorie sans `package_content` ne doit pas bloquer la fiche.
    const sansPack = ATTRIBUTS_SACHIMA.filter((row) => row.name !== "package_content");
    const problemes = controlerFiche({
      attributes: sansPack,
      fiche: { ...FICHE_VALIDE, attributeValues: {} },
    });
    expect(problemes.map((row) => row.champ)).not.toContain("package_content");
  });

  it("exige le nom et la description même si la catégorie ne les liste pas", () => {
    const problemes = controlerFiche({
      attributes: [],
      fiche: { ...FICHE_VALIDE, name: "", description: "" },
    });
    const champs = problemes.map((row) => row.champ);
    expect(champs).toContain("name");
    expect(champs).toContain("description");
  });
});

describe("ordre d'affichage des attributs", () => {
  it("place la couleur, le poids, le matériau et le pack avant les autres", () => {
    const ordonnes = ordonnerAttributs(ATTRIBUTS_SACHIMA).map((row) => row.name);
    expect(ordonnes.indexOf("color")).toBeLessThan(ordonnes.indexOf("variation"));
    expect(ordonnes.indexOf("product_weight")).toBeLessThan(ordonnes.indexOf("variation"));
  });

  it("conserve l'ordre de la plateforme à rang égal", () => {
    const ordonnes = ordonnerAttributs(ATTRIBUTS_SACHIMA).map((row) => row.name);
    expect(ordonnes.indexOf("name")).toBeLessThan(ordonnes.indexOf("description"));
  });
});

describe("vérification directe des attributs", () => {
  it("ignore les attributs facultatifs non renseignés", () => {
    const problemes = verifierAttributs({
      attributes: ATTRIBUTS_SACHIMA,
      values: [],
    });
    expect(problemes.map((row) => row.champ)).not.toContain("variation");
  });
});
