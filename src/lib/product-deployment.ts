/**
 * Déploiement multiboutique — **règles pures**, partagées par l'écran
 * (client) et la route de déploiement (serveur).
 *
 * Un produit est le même produit partout : nom, description, points forts,
 * images, attributs et variantes sont **communs**. Ce qui change d'une
 * boutique à l'autre, c'est la **personnalisation** : le prix, le stock et la
 * devise (une boutique vit dans la devise de son pays).
 *
 * Le déploiement est **indépendant par boutique** :
 *
 * - une boutique sans permission, non rattachée à Jumia, ou dont la
 *   catégorie est inconnue de son référentiel est **écartée**, avec un motif
 *   explicite — elle n'empêche **aucune** autre boutique de partir ;
 * - une boutique dont la fiche est incomplète pour **sa** catégorie est
 *   **refusée**, avec le détail de ce qui manque ;
 * - un incident technique (réseau, quota, erreur de la plateforme) est
 *   signalé comme tel, sans être confondu avec un refus de fond.
 *
 * Ce module ne contient aucune donnée lue en base ni aucun appel réseau :
 * il peut être importé des deux côtés.
 */

/** Contenu de la fiche, commun à toutes les cibles. */
export type ContenuFiche = {
  name: string;
  description: string;
  pointsForts: string[];
  brandCode: string;
  brandName: string;
  categoryCode: string;
  categoryName: string;
  images: { url: string }[];
  attributes: { name: string; value: string }[];
  variants: { valeur: string; sellerSku: string; price: number; stock: number }[];
};

/** Personnalisation d'une cible : ce que le vendeur règle pour cette boutique. */
export type Personnalisation = {
  /** Prix de la fiche mère, dans la devise de la boutique. */
  price: number;
  /** Stock de la fiche mère. */
  stock: number;
  /** Devise de la boutique. */
  currency: string;
};

/** Ce qu'on sait d'une boutique au moment d'évaluer une cible. */
export type FaitsBoutique = {
  shopId: string;
  nom: string;
  /** Devise de la boutique. */
  currency: string;
  /** La boutique est-elle rattachée à une boutique Jumia ? */
  rattachee: boolean;
  /** L'utilisateur a-t-il le droit d'écrire dans cette boutique ? */
  autorisee: boolean;
  /** La catégorie choisie est-elle connue du référentiel de la boutique ? */
  categorieConnue: boolean;
};

/** Une cible de déploiement, avec son état. */
export type Cible = Personnalisation &
  FaitsBoutique & {
    /** La cible peut-elle recevoir la fiche ? */
    eligible: boolean;
    /** Pourquoi la cible est-elle écartée ? `null` quand elle est éligible. */
    motif: string | null;
  };

/**
 * Nombre maximum de boutiques visées par un déploiement.
 *
 * Chaque boutique coûte au moins un flux et une lecture d'attributs : la
 * limite des 200 requêtes/minute et 4 requêtes/seconde de la plateforme
 * impose de rester raisonnable. C'est une **garde locale**.
 */
export const DEPLOIEMENT_BOUTIQUES_MAX = 20;

/** État d'une cible après le déploiement. */
export type StatutCible = "envoyee" | "refusee" | "erreur_technique";

/** Résultat du déploiement pour **une** boutique. */
export type ResultatCible = {
  shopId: string;
  nom: string;
  statut: StatutCible;
  /** Explication, affichée telle quelle au vendeur. */
  message: string;
  /** Détail : champs manquants, messages de la plateforme… */
  details: string[];
  /** Flux Jumia, quand la fiche est partie. */
  feedId: string | null;
  /** Enregistrement de la publication, quand la fiche est partie. */
  publicationId: string | null;
};

/**
 * Une cible est-elle éligible au déploiement ?
 *
 * L'ordre des motifs n'est pas indifférent : on annonce d'abord ce que le
 * vendeur peut corriger de lui-même (permission), puis ce qui manque à la
 * boutique (rattachement, référentiel).
 */
export function evaluerCible(faits: FaitsBoutique): { eligible: boolean; motif: string | null } {
  if (!faits.autorisee) {
    return {
      eligible: false,
      motif: "Permission insuffisante sur cette boutique (products:write).",
    };
  }
  if (!faits.rattachee) {
    return {
      eligible: false,
      motif: "Boutique non rattachée à Jumia : rattachez-la avant de déployer.",
    };
  }
  if (!faits.categorieConnue) {
    return {
      eligible: false,
      motif: "Catégorie inconnue du référentiel de la boutique : rafraîchissez le référentiel.",
    };
  }
  return { eligible: true, motif: null };
}

/** Message affiché quand une cible est écartée avant même l'envoi. */
export function messageCibleEcartee(cible: Cible): string {
  return cible.motif ?? "Boutique écartée du déploiement.";
}

/**
 * Résumé d'un déploiement, à partir des résultats par boutique.
 *
 * `tout_est_parti` distingue le déploiement réussi du déploiement partiel :
 * un échec partiel doit être visible, jamais présenté comme un succès.
 */
export function resumerDeploiement(resultats: ResultatCible[]): {
  envoyees: number;
  refusees: number;
  erreurs: number;
  total: number;
  tout_est_parti: boolean;
} {
  const envoyees = resultats.filter((row) => row.statut === "envoyee").length;
  const refusees = resultats.filter((row) => row.statut === "refusee").length;
  const erreurs = resultats.filter((row) => row.statut === "erreur_technique").length;
  return {
    envoyees,
    refusees,
    erreurs,
    total: resultats.length,
    tout_est_parti: resultats.length > 0 && envoyees === resultats.length,
  };
}
