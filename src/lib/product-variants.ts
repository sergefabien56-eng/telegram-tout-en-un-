/**
 * Règles des **variantes** — source unique, partagée par le formulaire
 * (client) et la route d'envoi (serveur).
 *
 * Une variante, chez Jumia, n'est pas un produit à part : c'est une **fiche
 * du même ensemble**, rattachée à une fiche mère par le `parentSku`. Les
 * règles viennent de la documentation officielle (Vendor Center, section
 * « Create Products ») et de la lecture réelle des ensembles d'attributs.
 *
 * 1. **Regroupement** — « fill this field with the SellerSKU of the first
 *    product ». Le `parentSku` est donc le SKU de la **première** variante.
 * 2. **Unicité** — « The variation and the seller SKU needs to be different » :
 *    chaque variante a son propre SKU **et** sa propre valeur de variation.
 * 3. **Images partagées** — « Products with the same parent SKU should pass
 *    the same set of product images » : toutes les variantes d'un ensemble
 *    portent **le même jeu d'images**.
 * 4. **Une seule variation par ensemble d'attributs** — « Each Attribute set
 *    can have only one simple attribute that is the variation ». Cet attribut
 *    est lu dans l'ensemble réel (`variation: true`), jamais supposé.
 * 5. **Même valeur des deux côtés** — « if name / description / variation
 *    (or an attribute marked with "variation": true) shows in an attribute
 *    set, it will be taken in with higher priority compared to the common
 *    attribute of the same name at product level. Please apply the same
 *    value for both ». La valeur de variation est donc envoyée **dans
 *    `attributes[]`** *et* **au niveau du produit**, avec la même valeur.
 *
 * Preuve terrain : les produits réellement synchronisés portent tous les
 * deux (`variation: "…"` au niveau du produit et `attributes[]` contenant
 * `{ name: "variation", value: "…" }`), y compris sur une fiche unique.
 *
 * L'application **durcit** au-delà de l'API : elle refuse un ensemble sans
 * valeur de variation, un SKU dupliqué, une valeur hors liste fermée, et
 * elle limite le nombre de variantes par produit.
 */

import {
  estListeFermee,
  libelleDe,
  type AttributJumia,
  type ProblemeFiche,
} from "@/lib/product-fields";

/**
 * Nombre maximal de variantes par produit.
 *
 * Jumia n'énonce pas de plafond dans la documentation lue ; la limite du
 * flux (~1 000 produits) n'a pas sa place ici. C'est une **garde locale** :
 * au-delà, la fiche devient impossible à vérifier par l'utilisateur.
 */
export const VARIANTES_NOMBRE_MAX = 20;

/** Longueur minimale du SKU vendeur d'une variante (règle de la plateforme). */
export const VARIANTE_SKU_LONGUEUR_MIN = 3;

/** Longueur maximale du SKU vendeur d'une variante (règle de la plateforme). */
export const VARIANTE_SKU_LONGUEUR_MAX = 64;

/** Une variante, telle que saisie puis transmise. */
export type Variante = {
  /**
   * Valeur de l'attribut de variation (ex. « M », « Bleu », « 50 mm »).
   * C'est elle qui distingue les fiches d'un même ensemble.
   */
  valeur: string;
  /** SKU vendeur propre à la variante. */
  sellerSku: string;
  /** Prix de la variante, dans la devise de la fiche. */
  price: number;
  /** Stock de la variante. */
  stock: number;
};

/**
 * L'attribut de variation de l'ensemble d'attributs.
 *
 * La plateforme n'en autorise qu'**un** par ensemble : on prend le premier
 * marqué `variation: true`, tel que renvoyé par l'API.
 */
export function detecterAttributVariation(attributes: AttributJumia[]): AttributJumia | null {
  return attributes.find((attribut) => attribut.variation) ?? null;
}

/**
 * Valeur proposée par défaut pour une variante.
 *
 * - liste fermée (ex. les tailles Jumia) : aucune valeur n'est inventée, le
 *   vendeur doit choisir dans la liste ;
 * - texte libre : une **suggestion** que le vendeur corrige — « Unique »
 *   pour une fiche seule, « Variante 1 », « Variante 2 »… dès qu'il y en a
 *   plusieurs.
 */
export function valeurVariationParDefaut(
  attribut: AttributJumia | null,
  index: number,
  total: number,
): string {
  if (attribut && estListeFermee(attribut)) return "";
  return total <= 1 ? "Unique" : `Variante ${index + 1}`;
}

/**
 * Une ligne de variante **dans le formulaire** : les champs y sont du texte,
 * tel que saisis. La conversion en nombres se fait à l'envoi.
 */
export type VarianteLigne = {
  /** Valeur de variation saisie. */
  valeur: string;
  /** SKU vendeur saisi. */
  sellerSku: string;
  /** Prix saisi (texte). */
  price: string;
  /** Stock saisi (texte). */
  stock: string;
  /**
   * La valeur vient-elle du défaut proposé ? `false` dès que le vendeur
   * l'a modifiée : elle ne sera alors plus remplacée automatiquement.
   */
  valeurAuto: boolean;
};

/** Une ligne de variante vide. */
export function ligneVarianteVide(): VarianteLigne {
  return { valeur: "", sellerSku: "", price: "", stock: "", valeurAuto: true };
}

/**
 * Normalise les lignes selon l'attribut de variation de la catégorie.
 *
 * - sans attribut de variation : une seule fiche est possible, les autres
 *   lignes sont retirées ;
 * - avec un attribut de variation : les valeurs non saisies reçoivent la
 *   valeur proposée (et les lignes ajoutées sont renumérotées).
 */
export function normaliserVariantes(
  lignes: VarianteLigne[],
  attribut: AttributJumia | null,
): VarianteLigne[] {
  const premiere = lignes[0] ?? ligneVarianteVide();
  if (!attribut) return [premiere];
  return lignes.map((ligne, index) => ({
    ...ligne,
    valeur: ligne.valeurAuto
      ? valeurVariationParDefaut(attribut, index, lignes.length)
      : ligne.valeur,
  }));
}

/** Ajoute une variante à la fin de l'ensemble. */
export function ajouterVariante(
  lignes: VarianteLigne[],
  attribut: AttributJumia | null,
): VarianteLigne[] {
  if (lignes.length >= VARIANTES_NOMBRE_MAX) return lignes;
  const suivant = [...lignes, ligneVarianteVide()];
  return normaliserVariantes(suivant, attribut);
}

/** Retire une variante. La fiche mère ne peut pas être retirée. */
export function retirerVariante(lignes: VarianteLigne[], index: number): VarianteLigne[] {
  if (index <= 0) return lignes;
  const suivant = lignes.filter((_, position) => position !== index);
  return suivant.length > 0 ? suivant : lignes;
}

/** Déplace une variante d'un cran : l'ordre détermine la fiche mère. */
export function deplacerVariante(
  lignes: VarianteLigne[],
  index: number,
  delta: number,
): VarianteLigne[] {
  const cible = index + delta;
  if (cible < 0 || cible >= lignes.length) return lignes;
  const suivant = [...lignes];
  const deplacee = suivant[index];
  const echangee = suivant[cible];
  if (deplacee === undefined || echangee === undefined) return lignes;
  suivant[index] = echangee;
  suivant[cible] = deplacee;
  return suivant;
}

/**
 * Contrôle d'un ensemble de variantes.
 *
 * Les mêmes règles s'appliquent côté écran et côté serveur : ce que
 * l'interface annonce est exactement ce qui sera vérifié à l'envoi.
 */
export function controlerVariantes(input: {
  attributes: AttributJumia[];
  variantes: Variante[];
}): ProblemeFiche[] {
  const problemes: ProblemeFiche[] = [];
  const attribut = detecterAttributVariation(input.attributes);
  const label = attribut ? libelleDe(attribut) : "Variante";
  const variantes = input.variantes;

  if (variantes.length > VARIANTES_NOMBRE_MAX) {
    problemes.push({
      champ: "variantes",
      label: "Variantes",
      raison: `Une fiche accepte au plus ${VARIANTES_NOMBRE_MAX} variantes (il y en a ${variantes.length}).`,
    });
  }

  if (variantes.length > 1 && !attribut) {
    problemes.push({
      champ: "variantes",
      label: "Variantes",
      raison:
        "Cette catégorie n'a pas d'attribut de variation : une seule fiche peut être envoyée.",
    });
  }

  const valeursVues = new Set<string>();
  const skusVus = new Set<string>();

  variantes.forEach((variante, index) => {
    const numero = index + 1;
    const suffixe = numero === 1 ? " (fiche mère)" : ` ${numero}`;
    const valeur = variante.valeur.trim();

    if (!valeur) {
      // La valeur de variation n'a de sens que si la catégorie porte un
      // attribut de variation. Sans lui, la fiche est unique : exiger une
      // valeur rendrait la fiche impossible à envoyer.
      if (attribut) {
        problemes.push({
          champ: `variantes.${index}.valeur`,
          label: `${label}${suffixe}`,
          raison:
            "La valeur de variation est obligatoire : c'est elle qui distingue les fiches d'un même ensemble.",
        });
      }
    } else {
      if (attribut && estListeFermee(attribut)) {
        const autorise = attribut.options.some(
          (option) => option.name.toLowerCase() === valeur.toLowerCase(),
        );
        if (!autorise) {
          problemes.push({
            champ: `variantes.${index}.valeur`,
            label: `${label}${suffixe}`,
            raison: "Valeur absente de la liste Jumia pour cette catégorie.",
          });
        }
      }
      const cle = valeur.toLowerCase();
      if (valeursVues.has(cle)) {
        problemes.push({
          champ: `variantes.${index}.valeur`,
          label: `${label}${suffixe}`,
          raison: "Deux fiches portent la même valeur de variation.",
        });
      }
      valeursVues.add(cle);
    }

    const sku = variante.sellerSku.trim();
    if (sku.length < VARIANTE_SKU_LONGUEUR_MIN) {
      problemes.push({
        champ: `variantes.${index}.sellerSku`,
        label: `SKU vendeur${suffixe}`,
        raison: `Le SKU vendeur doit faire au moins ${VARIANTE_SKU_LONGUEUR_MIN} caractères.`,
      });
    } else if (sku.length > VARIANTE_SKU_LONGUEUR_MAX) {
      problemes.push({
        champ: `variantes.${index}.sellerSku`,
        label: `SKU vendeur${suffixe}`,
        raison: `Le SKU vendeur ne peut pas dépasser ${VARIANTE_SKU_LONGUEUR_MAX} caractères.`,
      });
    } else {
      const cle = sku.toLowerCase();
      if (skusVus.has(cle)) {
        problemes.push({
          champ: `variantes.${index}.sellerSku`,
          label: `SKU vendeur${suffixe}`,
          raison: "Deux fiches portent le même SKU vendeur : Jumia les refuse.",
        });
      }
      skusVus.add(cle);
    }

    if (!Number.isFinite(variante.price) || variante.price <= 0) {
      problemes.push({
        champ: `variantes.${index}.price`,
        label: `Prix${suffixe}`,
        raison: "Le prix doit être supérieur à zéro.",
      });
    }
    if (!Number.isInteger(variante.stock) || variante.stock < 0) {
      problemes.push({
        champ: `variantes.${index}.stock`,
        label: `Stock${suffixe}`,
        raison: "Le stock ne peut pas être négatif.",
      });
    }
  });

  return problemes;
}
