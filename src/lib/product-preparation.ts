/**
 * Préparation de la fiche produit avant envoi.
 *
 * Ce module fait le **même travail côté client et côté serveur** :
 * transformer ce que le vendeur a saisi en une liste d'attributs conforme à
 * l'API Jumia, et dire précisément ce qui manque.
 *
 * La règle qui compte : `name` et `description` ont un champ dédié dans
 * l'interface, mais Jumia les exige **aussi** dans `attributes[]` (ils sont
 * `mandatory` dans l'ensemble d'attributs de la catégorie). Sans injection,
 * la validation serveur les déclare manquants et refuse la fiche. On les
 * injecte donc ici, une fois, pour que la valeur saisie **n'existe qu'à un
 * seul endroit**.
 */

import {
  ATTRIBUT_POINTS_FORTS,
  ATTRIBUTS_CHAMPS_DEDIES,
  estChampDedie,
  estListeFermee,
  estObligatoirePourLaFiche,
  libelleDe,
  pointsFortsVersHtml,
  verifierAttributs,
  verifierFormeFiche,
  type AttributJumia,
  type PointsForts,
  type ProblemeFiche,
} from "@/lib/product-fields";

/** Valeurs brutes saisies dans la fiche. */
export type FicheSaisie = {
  name: string;
  description: string;
  /** Points forts, saisis comme puces. */
  pointsForts: PointsForts;
  /** Valeurs des attributs, par nom d'attribut Jumia. */
  attributeValues: Record<string, string>;
};

/**
 * Construit la liste d'attributs réellement envoyée à Jumia.
 *
 * - les champs dédiés (`name`, `description`) sont injectés ;
 * - les points forts sont convertis en liste HTML ;
 * - les valeurs vides sont retirées : Jumia les refuserait.
 */
export function construireAttributsEnvoi(input: {
  fiche: FicheSaisie;
  attributes: AttributJumia[];
}): { name: string; value: string }[] {
  const valeurs = new Map<string, string>();
  for (const [nom, valeur] of Object.entries(input.fiche.attributeValues)) {
    const propre = valeur.trim();
    if (propre) valeurs.set(nom.trim(), propre);
  }

  // Champs dédiés : une seule source de vérité, la valeur saisie.
  for (const nom of ATTRIBUTS_CHAMPS_DEDIES) {
    const attribut = input.attributes.find((row) => row.name === nom);
    if (!attribut) continue;
    const valeur = nom === "name" ? input.fiche.name.trim() : input.fiche.description.trim();
    if (valeur) valeurs.set(nom, valeur);
  }

  // Points forts : puces converties en liste HTML.
  const attributPointsForts = input.attributes.find((row) => row.name === ATTRIBUT_POINTS_FORTS);
  if (attributPointsForts) {
    const html = pointsFortsVersHtml(input.fiche.pointsForts);
    if (html) valeurs.set(ATTRIBUT_POINTS_FORTS, html);
    else valeurs.delete(ATTRIBUT_POINTS_FORTS);
  }

  // L'attribut de variation **n'est pas** un attribut partagé : sa valeur
  // change d'une variante à l'autre. Il est ajouté variante par variante
  // dans la charge utile ; le retirer ici évite d'envoyer deux fois la
  // même valeur (et deux valeurs contradictoires).
  const attributVariation = input.attributes.find((row) => row.variation);
  if (attributVariation) valeurs.delete(attributVariation.name);

  return [...valeurs.entries()].map(([name, value]) => ({ name, value }));
}

/**
 * Contrôle complet de la fiche : forme d'abord, puis attributs.
 *
 * Les problèmes sont renvoyés avec un libellé lisible : ils sont affichés
 * tels quels au vendeur, sans être réinterprétés.
 *
 * `valeursVariation` porte les valeurs des variantes : l'attribut de
 * variation n'est pas un attribut partagé, sa valeur change d'une variante
 * à l'autre. Il est donc valued à part — sans quoi une catégorie dont
 * l'attribut de variation est obligatoire serait refusée alors que le
 * vendeur l'a bien renseignée.
 */
export function controlerFiche(input: {
  fiche: FicheSaisie;
  attributes: AttributJumia[];
  /** Valeur de variation de chaque variante, dans l'ordre. */
  valeursVariation?: string[];
}): ProblemeFiche[] {
  const envoi = construireAttributsEnvoi(input);

  // L'attribut de variation est renseigné par les variantes : on le
  // réintègre dans les valeurs contrôlées, à partir de la première
  // variante renseignée.
  const attributVariation = input.attributes.find((row) => row.variation);
  const premiereVariation = (input.valeursVariation ?? []).find((valeur) => valeur.trim());
  const valeurs =
    attributVariation && premiereVariation
      ? [...envoi, { name: attributVariation.name, value: premiereVariation.trim() }]
      : envoi;

  const problemes = [
    ...verifierFormeFiche(input.fiche),
    ...verifierAttributs({ attributes: input.attributes, values: valeurs }),
  ];

  // Un champ dédié reste obligatoire même si la catégorie ne le liste pas :
  // le nom et la description sont exigés par le flux de création lui-même.
  if (!input.fiche.name.trim()) {
    problemes.push({
      champ: "name",
      label: "Nom du produit",
      raison: "Le nom est obligatoire.",
    });
  }
  if (!input.fiche.description.trim()) {
    problemes.push({
      champ: "description",
      label: "Description",
      raison: "La description est obligatoire.",
    });
  }

  return problemes;
}

/**
 * Attributs à afficher dans le formulaire, dans l'ordre d'affichage.
 *
 * On montre d'abord les attributs **connus** (couleur, poids, matériau…),
 * puis les autres, en gardant à chaque fois l'ordre de la plateforme.
 */
export function ordonnerAttributs(attributes: AttributJumia[]): AttributJumia[] {
  const connus = [
    ATTRIBUT_POINTS_FORTS,
    "color",
    "color_family",
    "product_weight",
    "main_material",
    "material_family",
    "package_content",
    "product_measures",
  ];
  const rang = (nom: string) => {
    const index = connus.indexOf(nom);
    return index === -1 ? connus.length : index;
  };
  return [...attributes].sort((a, b) => {
    const ecart = rang(a.name) - rang(b.name);
    if (ecart !== 0) return ecart;
    return attributes.indexOf(a) - attributes.indexOf(b);
  });
}

/** Résumé lisible de l'état d'un attribut, pour l'interface. */
export function etatAttribut(
  attribut: AttributJumia,
  valeur: string,
): { obligatoire: boolean; listeFermee: boolean; rempli: boolean } {
  return {
    obligatoire: estObligatoirePourLaFiche(attribut),
    listeFermee: estListeFermee(attribut),
    rempli: valeur.trim().length > 0,
  };
}

/** Re-export pratique pour l'interface. */
export { estChampDedie, libelleDe };
export type { AttributJumia, ProblemeFiche };
