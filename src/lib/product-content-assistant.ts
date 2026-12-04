/**
 * Contenu de fiche proposé par MIMI — **points forts, mots-clés et
 * améliorations**.
 *
 * Deux principles, jamais mélangés :
 *
 * 1. **Le modèle ne propose que du contenu** : les points forts (puces) et
 *    les mots-clés. Chaque proposition porte sa provenance et sa fiabilité,
 *    et reste **modifiable** par le vendeur.
 * 2. **Le diagnostic n'est pas inventé** : les « améliorations » viennent des
 *    **règles réelles** de l'application (`controlerFiche`, `verifierImages`),
 *    pas du modèle. MIMI ne dit jamais « il manque X » sans que la règle
 *    l'ait établi.
 *
 * Toute proposition peut être **refusée** : le refus est mémorisé par une
 * clé stable, et la régénération ne redonne pas la même proposition.
 */

import type { ProposalOrigin, ProposalReliability } from "@/lib/product-assistant";

/** Ce que MIMI peut proposer comme contenu de fiche. */
export const CONTENU_PROPOSABLE = ["points_forts", "mots_cles"] as const;

export type ContenuProposable = (typeof CONTENU_PROPOSABLE)[number];

/** Libellé lisible de chaque type de contenu proposé. */
export const CONTENU_LABELS: Record<ContenuProposable, string> = {
  points_forts: "Point fort",
  mots_cles: "Mot-clé",
};

/** Nombre de points forts attendu par Jumia. */
export const POINTS_FORTS_ATTENDUS = 4;

/** Nombre maximum de mots-clés proposés. */
export const MOTS_CLES_MAX = 10;

/** Une proposition de contenu. */
export type PropositionContenu = {
  /** Clé stable : c'est elle qu'on refuse, et qui empêche le retour du même texte. */
  cle: string;
  kind: ContenuProposable;
  texte: string;
  origine: ProposalOrigin;
  fiabilite: ProposalReliability;
  /** Explication affichée telle quelle. */
  raison: string;
};

/**
 * Clé stable d'une proposition.
 *
 * Elle dépend du **texte** : refuser « Corps PVC rigide » empêche le même
 * texte de revenir, même régénéré.
 */
export function cleProposition(kind: ContenuProposable, texte: string): string {
  const normalise = texte
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[«»"'’.,;:!?()\[\]]/g, "");
  return `${kind}:${normalise}`;
}

function textePropre(valeur: unknown): string | null {
  if (typeof valeur !== "string") return null;
  const nettoye = valeur.trim().replace(/\s+/g, " ");
  if (nettoye.length < 3) return null;
  if (nettoye.length > 200) return null;
  return nettoye;
}

function origine(valeur: unknown): ProposalOrigin {
  switch (valeur) {
    case "photo":
      return "photo";
    case "fournisseur":
      return "fournisseur";
    case "categorie_jumia":
      return "categorie_jumia";
    case "deduction":
      return "deduction";
    default:
      return "inconnu";
  }
}

function fiabilite(valeur: unknown): ProposalReliability {
  switch (valeur) {
    case "elevee":
      return "elevee";
    case "moyenne":
      return "moyenne";
    case "faible":
      return "faible";
    default:
      return "inconnue";
  }
}

/**
 * Normalise les propositions de contenu renvoyées par le modèle.
 *
 * Règles appliquées ici — et pas seulement dans l'invite :
 * - une proposition sans texte exploitable est **retirée** ;
 * - une proposition **refusée** n'est jamais rendue (ni cette fois, ni
 *   après une régénération) ;
 * - les doublons sont éliminés ;
 * - le nombre de points forts et de mots-clés est **borné**.
 */
export function normaliserPropositionsContenu(
  raw: unknown,
  options?: { exclusions?: string[] },
): PropositionContenu[] {
  const exclusions = new Set(
    (options?.exclusions ?? []).map((cle) => cle.trim().toLowerCase()).filter(Boolean),
  );
  const lignes = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { content?: unknown[] })?.content)
      ? ((raw as { content: unknown[] }).content ?? [])
      : [];

  const vues = new Set<string>();
  const propositions: PropositionContenu[] = [];
  let pointsForts = 0;
  let motsCles = 0;

  for (const ligne of lignes) {
    const row = ligne as {
      kind?: unknown;
      text?: unknown;
      origin?: unknown;
      reliability?: unknown;
      reason?: unknown;
    };
    const kind = typeof row.kind === "string" ? row.kind.trim() : "";
    if (!(CONTENU_PROPOSABLE as readonly string[]).includes(kind)) continue;
    const texte = textePropre(row.text);
    if (!texte) continue;
    const cle = cleProposition(kind as ContenuProposable, texte);
    if (exclusions.has(cle.toLowerCase())) continue;
    if (vues.has(cle)) continue;
    if (kind === "points_forts") {
      if (pointsForts >= POINTS_FORTS_ATTENDUS) continue;
      pointsForts += 1;
    } else {
      if (motsCles >= MOTS_CLES_MAX) continue;
      motsCles += 1;
    }
    vues.add(cle);
    propositions.push({
      cle,
      kind: kind as ContenuProposable,
      texte,
      origine: origine(row.origin),
      fiabilite: fiabilite(row.reliability),
      raison:
        typeof row.reason === "string" && row.reason.trim()
          ? row.reason.trim().slice(0, 300)
          : "Proposition MIMI : relisez-la avant de l'appliquer.",
    });
  }
  return propositions;
}

/**
 * Une amélioration à apporter à la fiche.
 *
 * Elle est **établie par les règles** de l'application : ce n'est pas une
 * suggestion du modèle, c'est un manque constaté.
 */
export type Amelioration = {
  /** Champ concerné (`points_forts`, `images`, `attributs`…). */
  champ: string;
  /** Ce qu'il faut faire, en clair. */
  libelle: string;
  /** Pourquoi : la règle qui l'établit. */
  raison: string;
  /**
   * Ce que MIMI peut proposer pour cette amélioration.
   *
   * `null` quand rien ne peut être proposé automatiquement : c'est au
   * vendeur de fournir l'information (une photo, une mesure, un poids).
   */
  proposition: string | null;
};

/** Un manque constaté par les règles de l'application. */
export type ManqueFiche = {
  champ: string;
  label: string;
  raison: string;
};

/** Noms d'attributs qui portent les mots-clés, selon le catalogue Jumia. */
const NOMS_MOTS_CLES = [
  "keywords",
  "keyword",
  "meta keywords",
  "meta keyword",
  "mots-clés",
  "mots cles",
  "mots_cles",
  "motscle",
  "search keywords",
];

/**
 * Trouve l'attribut qui porte les **mots-clés** dans une catégorie.
 *
 * Le nom vient du catalogue Jumia : il n'est pas toujours en français, ni
 * toujours identique d'une catégorie à l'autre. On compare donc le nom
 * **normalisé** : minuscules, sans accent, séparateurs ramenés à un espace.
 *
 * Renvoie `null` quand la catégorie n'a pas d'attribut de mots-clés : dans
 * ce cas, les mots-clés proposés **ne sont pas ajoutés** à la fiche, ils
 * restent une proposition.
 */
export function detecterAttributMotsCles(
  attributes: { name: string; options?: { name: string }[] }[],
): { name: string; libre: boolean } | null {
  for (const attribute of attributes) {
    const nom = attribute.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, " ");
    if (!NOMS_MOTS_CLES.includes(nom)) continue;
    // Un attribut à liste fermée ne peut pas recevoir un texte libre.
    return { name: attribute.name, libre: (attribute.options ?? []).length === 0 };
  }
  return null;
}

/**
 * Traduit les manques constatés en améliorations actionnables.
 *
 * La règle est simple : une amélioration n'est proposée que si un manque est
 * réellement établi. Le reste n'est pas une suggestion, c'est du vide.
 */
export function ameliorationsDeLaFiche(input: {
  manques: ManqueFiche[];
  nbImages: number;
  pointsForts: string[];
}): Amelioration[] {
  const ameliorations: Amelioration[] = [];
  const vus = new Set<string>();

  const ajouter = (amelioration: Amelioration) => {
    if (vus.has(amelioration.champ)) return;
    vus.add(amelioration.champ);
    ameliorations.push(amelioration);
  };

  for (const manque of input.manques) {
    if (manque.champ === "short_description" || manque.champ.startsWith("points_forts")) {
      ajouter({
        champ: "points_forts",
        libelle: "Rédiger les points forts",
        raison: manque.raison,
        proposition: "MIMI peut proposer des puces factuelles à partir de ce que vous avez décrit.",
      });
      continue;
    }
    if (manque.champ === "images" || manque.champ.startsWith("images.")) {
      ajouter({
        champ: "images",
        libelle: "Corriger les images",
        raison: manque.raison,
        proposition: null,
      });
      continue;
    }
    if (manque.champ === "name") {
      ajouter({
        champ: "name",
        libelle: "Renommer le produit",
        raison: manque.raison,
        proposition:
          "MIMI peut proposer un nom descriptif à partir de la description et des informations fournisseur.",
      });
      continue;
    }
    if (manque.champ === "description") {
      ajouter({
        champ: "description",
        libelle: "Reformuler la description",
        raison: manque.raison,
        proposition: "MIMI peut proposer une description factuelle, sans information inventée.",
      });
      continue;
    }
    if (manque.champ.startsWith("variantes")) {
      ajouter({
        champ: "variantes",
        libelle: "Corriger les variantes",
        raison: manque.raison,
        proposition: null,
      });
      continue;
    }
    // Tout autre attribut manquant : MIMI ne peut pas l'inventer.
    ajouter({
      champ: manque.champ,
      libelle: `Renseigner « ${manque.label} »`,
      raison: manque.raison,
      proposition:
        manque.champ === "product_weight" || manque.champ === "main_material"
          ? null
          : "MIMI peut proposer une valeur à partir des informations fournisseur, à vérifier.",
    });
  }

  // Points forts : même quand la catégorie ne les exige pas, quatre puces
  // améliore le score de contenu — mais c'est une **recommandation**, pas
  // un manque.
  const puces = input.pointsForts.map((puce) => puce.trim()).filter(Boolean);
  if (puces.length < POINTS_FORTS_ATTENDUS && !vus.has("points_forts")) {
    ameliorations.push({
      champ: "points_forts",
      libelle: "Ajouter des points forts",
      raison: `Jumia en demande ${POINTS_FORTS_ATTENDUS} : ${puces.length} saisis.`,
      proposition: "MIMI peut proposer des puces factuelles à partir de ce que vous avez décrit.",
    });
  }

  // Images : Jumia en demande au moins une, et en recommande six.
  if (input.nbImages < 6 && !vus.has("images")) {
    ameliorations.push({
      champ: "images",
      libelle: "Ajouter des vues du produit",
      raison: `${input.nbImages} image(s) : Jumia en recommande 6, avec fond blanc et produit entier.`,
      proposition:
        "MIMI peut chercher des images libres de droits dont la correspondance est contrôlée.",
    });
  }

  return ameliorations;
}
