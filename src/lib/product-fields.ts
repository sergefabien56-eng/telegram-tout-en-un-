/**
 * Règles de contenu produit — **source unique**, partagée par le formulaire
 * (client) et la route d'envoi (serveur).
 *
 * Ce module ne contient que des **règles**, jamais de donnée lue en base :
 * il ne dépend d'aucun secret et peut donc être importé des deux côtés.
 *
 * Trois famille de règles cohabitent :
 *
 * 1. Les règles **de la plateforme**, dictées par Jumia pour la catégorie
 *    choisie : `name`, `description`, `short_description`, `product_weight`
 *    sont obligatoires dans les catégories relevées, et d'autres attributes
 *    (taille, couleur fermée…) peuvent l'être aussi. Elles sont lues dans
 *    l'ensemble d'attributs réel, jamais supposées.
 *
 * 2. Les règles **de l'application**, plus strictes que la plateforme :
 *    l'application exige que couleur, poids, matériau principal et contenu
 *    du pack soient renseignés, même quand Jumia les laisse facultatifs.
 *    C'est un choix produit assumé : il vaut mieux une fiche complète refusée
 *    au contrôle qualité qu'une fiche acceptée puis rejetée.
 *
 * 3. Les règles **de forme**, vérifiables sans la plateforme : nom entre 15
 *    et 70 caractères, description d'au moins 50 caractères, points forts
 *    d'au moins 4 puces. Elles reprennent les descriptions officielles
 *    renvoyées par l'API Jumia elle-même.
 *
 * Aucune de ces règles n'invente de valeur : elles disent ce qui **manque**,
 * jamais ce qu'il faut écrire à la place du vendeur.
 */

/** Type d'attribut Jumia, tel que renvoyé par `GET /catalog/attribute-sets/{id}`. */
export type AttributJumia = {
  name: string;
  description: string | null;
  /** 0 texte · 1 zone de texte · 2 nombre · 3 multi-sélection · 4 sélection… */
  type: number | null;
  mandatory: boolean;
  variation: boolean;
  options: { name: string; default: boolean }[];
};

/** Attribut portant les **points forts** (puces) du produit. */
export const ATTRIBUT_POINTS_FORTS = "short_description";

/** Attributs dont la fiche exige la valeur, en plus des règles de la plateforme. */
export const ATTRIBUTS_EXIGES_PAR_APPLICATION = [
  "color",
  "product_weight",
  "main_material",
  "package_content",
] as const;

/** Nombre minimal de points forts (règle officielle Jumia : « Minimum 4 bullet points »). */
export const POINTS_FORTS_MINIMUMS = 4;

/** Longueur du nom, d'après la description officielle de l'attribut `name`. */
export const NOM_LONGUEUR_MIN = 15;
export const NOM_LONGUEUR_MAX = 70;

/** Longueur minimale de la description, d'après l'attribut `description`. */
export const DESCRIPTION_LONGUEUR_MIN = 50;

/**
 * Libellés français des attributs, avec l'aide affichée sous le champ.
 *
 * Le libellé vient de la **description officielle** de l'attribut quand elle
 * existe : on n'invente pas une consigne que Jumia n'a pas écrite.
 */
export const LIBELLES_ATTRIBUTS: Record<
  string,
  { label: string; aide: string; placeholder?: string }
> = {
  name: {
    label: "Nom du produit",
    aide: "Entre 15 et 70 caractères pour un bon score de contenu.",
  },
  description: {
    label: "Description",
    aide: "Au moins 50 caractères pour un bon score de contenu.",
  },
  short_description: {
    label: "Points forts",
    aide: "Au moins 4 puces. Décrivez ce qui est visible et vérifiable.",
  },
  product_weight: {
    label: "Poids",
    aide: "En kilogrammes (0.25 pour 250 g).",
  },
  color: {
    label: "Couleur",
    aide: "Teinte dominante, en toutes lettres (ex. Noir, Bleu marine).",
  },
  color_family: {
    label: "Famille de couleur",
    aide: "Reprise dans la nomenclature Jumia : elle compte pour le score de contenu.",
  },
  main_material: {
    label: "Matériau principal",
    aide: "Matière dominante. À ne renseigner que si elle est connue.",
  },
  material_family: {
    label: "Famille de matériau",
    aide: "Reprise dans la nomenclature Jumia.",
  },
  package_content: {
    label: "Contenu du pack",
    aide: "Ce que contient l’emballage, en toutes lettres.",
  },
  product_measures: {
    label: "Dimensions (L × l × H cm)",
    aide: "Format « 30 x 20 x 10 ». La valeur 0 n’est pas acceptée.",
  },
  model: {
    label: "Référence fabricant",
    aide: "Numéro de pièce du fabricant, s’il existe.",
  },
  product_line: {
    label: "Gamme / sous-marque",
    aide: "Ligne de produit du fabricant.",
  },
  production_country: {
    label: "Pays de production",
    aide: "Reprise dans la nomenclature Jumia.",
  },
  note: {
    label: "Note",
    aide: "Commentaire libre, visible sur la fiche.",
  },
  youtube_id: {
    label: "Vidéo YouTube",
    aide: "Identifiant de la vidéo (la partie après « youtube.com/watch?v= »).",
  },
};

/** Type de saisie adapté à un attribut Jumia. */
export type TypeSaisie = "texte" | "zone_texte" | "liste" | "multi_liste" | "nombre";

/**
 * Type de saisie déduit du type Jumia.
 *
 * 1 (zone de texte) sert notamment aux **points forts**, dont la valeur est
 * une liste de puces en HTML : ils sont saisis en liste, pas en zone libre.
 */
export function typeSaisiePourAttribut(attribut: AttributJumia): TypeSaisie {
  if (attribut.name === ATTRIBUT_POINTS_FORTS) return "liste";
  switch (attribut.type) {
    case 1:
      return "zone_texte";
    case 3:
      return "multi_liste";
    case 4:
      return "liste";
    case 2:
    case 8:
      return "nombre";
    default:
      return "texte";
  }
}

/**
 * Un attribut est-il **obligatoire pour la fiche** ?
 *
 * `mandatory` vient de Jumia. Les attributs listés dans
 * `ATTRIBUTS_EXIGES_PAR_APPLICATION` le sont **aussi**, même si la
 * plateforme les laisse facultatifs : c'est la règle de l'application, plus
 * stricte, appliquée après la lecture du référentiel réel.
 */
export function estObligatoirePourLaFiche(attribut: AttributJumia): boolean {
  if (attribut.mandatory) return true;
  return (ATTRIBUTS_EXIGES_PAR_APPLICATION as readonly string[]).includes(attribut.name);
}

/** L'attribut est-il une liste fermée ? (une valeur hors liste est refusée) */
export function estListeFermee(attribut: AttributJumia): boolean {
  return attribut.options.length > 0;
}

/**
 * Un attribut est-il **porté par un champ dédié** du formulaire ?
 *
 * `name` et `description` ont un champ dédié dans l'interface. Jumia les
 * exige pourtant aussi dans `attributes[]` : sans cela, la validation
 * serveur les déclare manquants et refuse la fiche. Le formulaire les injecte
 * donc dans la charge utile — c'est le seul moyen d'avoir **une seule
 * source de vérité** pour la valeur tout en restant conforme à l'API.
 */
export const ATTRIBUTS_CHAMPS_DEDIES = ["name", "description"] as const;

export function estChampDedie(attribut: AttributJumia): boolean {
  return (ATTRIBUTS_CHAMPS_DEDIES as readonly string[]).includes(attribut.name);
}

/** Un problème bloquant, décrit pour être affiché tel quel au vendeur. */
export type ProblemeFiche = {
  /** Champ concerné : nom d'attribut ou « name » / « description » / « points forts ». */
  champ: string;
  /** Libellé lisible. */
  label: string;
  /** Explication courte : pourquoi c'est bloquant. */
  raison: string;
};

/** Points forts saisis par le vendeur, sous forme de puces. */
export type PointsForts = string[];

/**
 * Transforme les points forts en la valeur attendue par Jumia.
 *
 * L'API attend une **liste HTML** : `<ul><li>…</li></ul>`. Les puces sont
 * échappées pour qu'un texte saisi ne puisse jamais injecter de balise.
 */
export function pointsFortsVersHtml(pointsForts: PointsForts): string {
  const puces = pointsForts.map((puce) => puce.trim()).filter(Boolean);
  if (puces.length === 0) return "";
  return `<ul>${puces.map((puce) => `<li>${echapperHtml(puce)}</li>`).join("")}</ul>`;
}

/** Échappe les caractères HTML d'un texte saisi par le vendeur. */
export function echapperHtml(texte: string): string {
  return texte
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Problèmes de forme, vérifiables sans la plateforme.
 *
 * Les seuils reprennent les descriptions officielles des attributs
 * `name`, `description` et `short_description`.
 */
export function verifierFormeFiche(input: {
  name: string;
  description: string;
  pointsForts: PointsForts;
}): ProblemeFiche[] {
  const problemes: ProblemeFiche[] = [];
  const nom = input.name.trim();
  if (nom.length > 0 && (nom.length < NOM_LONGUEUR_MIN || nom.length > NOM_LONGUEUR_MAX)) {
    problemes.push({
      champ: "name",
      label: "Nom du produit",
      raison: `Le nom doit faire entre ${NOM_LONGUEUR_MIN} et ${NOM_LONGUEUR_MAX} caractères (il en fait ${nom.length}).`,
    });
  }
  const description = input.description.trim();
  if (description.length > 0 && description.length < DESCRIPTION_LONGUEUR_MIN) {
    problemes.push({
      champ: "description",
      label: "Description",
      raison: `La description doit faire au moins ${DESCRIPTION_LONGUEUR_MIN} caractères (elle en fait ${description.length}).`,
    });
  }
  const puces = input.pointsForts.map((puce) => puce.trim()).filter(Boolean);
  if (puces.length > 0 && puces.length < POINTS_FORTS_MINIMUMS) {
    problemes.push({
      champ: ATTRIBUT_POINTS_FORTS,
      label: "Points forts",
      raison: `Il faut au moins ${POINTS_FORTS_MINIMUMS} points forts (il y en a ${puces.length}).`,
    });
  }
  return problemes;
}

/**
 * Problèmes d'attributs : obligatoires manquants, valeurs hors liste fermée.
 *
 * `values` contient les valeurs **déjà injectées** pour les champs dédiés
 * (`name`, `description`) : c'est ce qui permet à cette fonction de dire
 * la vérité sur ce qui manque réellement.
 */
export function verifierAttributs(input: {
  attributes: AttributJumia[];
  values: { name: string; value: string }[];
}): ProblemeFiche[] {
  const parNom = new Map(input.values.map((row) => [row.name.trim(), row.value.trim()]));
  const problemes: ProblemeFiche[] = [];
  for (const attribut of input.attributes) {
    const valeur = parNom.get(attribut.name) ?? "";
    const label = libelleDe(attribut);
    if (!valeur) {
      if (estObligatoirePourLaFiche(attribut)) {
        problemes.push({
          champ: attribut.name,
          label,
          raison: attribut.mandatory
            ? "Jumia l’exige pour cette catégorie."
            : "L’application l’exige : la fiche ne part pas incomplete.",
        });
      }
      continue;
    }
    if (estListeFermee(attribut)) {
      const autorise = attribut.options.some(
        (option) => option.name.toLowerCase() === valeur.toLowerCase(),
      );
      if (!autorise) {
        problemes.push({
          champ: attribut.name,
          label,
          raison: `Valeur absente de la liste Jumia pour cette catégorie.`,
        });
      }
    }
  }
  return problemes;
}

/** Libellé lisible d'un attribut. */
export function libelleDe(attribut: AttributJumia): string {
  const connu = LIBELLES_ATTRIBUTS[attribut.name];
  if (connu) return connu.label;
  // Attribut inconnu : on affiche son nom Jumia tel quel plutôt que d'inventer
  // un libellé qui n'existerait pas.
  return attribut.name;
}

/** Aide affichée sous le champ d'un attribut. */
export function aideDe(attribut: AttributJumia): string {
  const connu = LIBELLES_ATTRIBUTS[attribut.name];
  if (connu?.aide) return connu.aide;
  return attribut.description?.trim() ?? "";
}
