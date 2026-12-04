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
  /**
   * SKU vendeur de la **fiche mère**.
   *
   * Il est toujours renseigné, même quand la catégorie ne porte pas
   * d'attribut de variation : c'est lui qui identifie le produit chez
   * Jumia (`parentSku` et `sellerSku`).
   */
  sellerSku: string;
  /** Prix de la fiche mère, dans la devise de la boutique. */
  price: number;
  /** Stock de la fiche mère. */
  stock: number;
  /**
   * Variantes de la fiche.
   *
   * Vide quand la catégorie ne porte pas d'attribut de variation : la fiche
   * est alors unique. Le SKU de la fiche mère reste dans `sellerSku`.
   */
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

/**
 * Les états d'un déploiement, boutique par boutique.
 *
 * Ils sont **distincts** jusqu'au bout : « la demande est partie » n'est pas
 * « la fiche est acceptée », et un incident technique de notre côté n'est
 * jamais présenté comme un refus de Jumia.
 *
 * | État              | Signification                                                    |
 * |-------------------|------------------------------------------------------------------|
 * | `a_envoyer`       | la fiche est prête pour cette boutique, l'envoi n'a pas eu lieu  |
 * | `envoyee`         | Jumia a reçu la demande (le flux est créé)                       |
 * | `en_cours`        | Jumia traite le flux                                              |
 * | `en_attente`      | la fiche existe, son contrôle qualité n'a pas encore tranché    |
 * | `acceptee`        | le flux est terminé sans erreur, le contrôle qualité reste à passer |
 * | `publiee`         | le produit est au catalogue et son contrôle qualité est approuvé  |
 * | `refusee`         | Jumia a refusé la fiche (contrôle qualité ou flux en échec)       |
 * | `echec_technique` | l'envoi n'a pas abouti de notre côté (réseau, quota, plateforme)   |
 */
export type EtatDeploiement =
  | "a_envoyer"
  | "envoyee"
  | "en_cours"
  | "en_attente"
  | "acceptee"
  | "publiee"
  | "refusee"
  | "echec_technique"
  | "inconnue";

/** Libellé, description et ton de chaque état. */
export const ETATS_DEPLOIEMENT: Record<
  EtatDeploiement,
  { label: string; detail: string; tone: "muted" | "info" | "success" | "danger" }
> = {
  a_envoyer: {
    label: "À envoyer",
    detail: "La fiche est prête pour cette boutique, l'envoi n'a pas encore eu lieu.",
    tone: "muted",
  },
  envoyee: {
    label: "Demande envoyée",
    detail: "Jumia a reçu la demande. Le traitement commence.",
    tone: "info",
  },
  en_cours: {
    label: "En cours",
    detail: "Jumia traite la fiche. Le produit n'est pas encore en ligne.",
    tone: "info",
  },
  en_attente: {
    label: "En attente du contrôle qualité",
    detail: "La fiche existe chez Jumia, mais son contrôle qualité n'a pas encore tranché.",
    tone: "info",
  },
  acceptee: {
    label: "Acceptée",
    detail: "Jumia a accepté la fiche. Le contrôle qualité reste à passer.",
    tone: "info",
  },
  publiee: {
    label: "Publiée",
    detail: "Le produit est en ligne et son contrôle qualité est approuvé.",
    tone: "success",
  },
  refusee: {
    label: "Refusée",
    detail: "Jumia a refusé la fiche. Les motifs sont indiqués ci-dessous.",
    tone: "danger",
  },
  echec_technique: {
    label: "Échec technique",
    detail: "L'envoi n'a pas abouti de notre côté. Il peut être repris.",
    tone: "danger",
  },
  inconnue: {
    label: "État inconnu",
    detail: "État non documenté : rafraîchissez la demande.",
    tone: "muted",
  },
};

/**
 * Anciens libellés d'état, encore présents dans les enregistrements.
 *
 * Les publications créées avant le passage aux états distincts portent
 * `en_traitement` et `rejetee` : on les ramène au vocabulaire actuel plutôt
 * que de laisser une trace illisible.
 */
const ETATS_LEGACY: Record<string, EtatDeploiement> = {
  en_traitement: "en_cours",
  rejetee: "refusee",
};

/** Ramène un état stocké au vocabulaire actuel. */
export function normaliserEtat(valeur: string | null | undefined): EtatDeploiement {
  if (!valeur) return "inconnue";
  const direct = valeur as EtatDeploiement;
  if (direct in ETATS_DEPLOIEMENT) return direct;
  return ETATS_LEGACY[valeur] ?? "inconnue";
}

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
 * Les boutiques qu'il faut **reprendre**.
 *
 * Seules les boutiques dont l'envoi a échoué **de notre côté** sont
 * reprises : une boutique déjà servie ne doit pas être réessayée — le
 * serveur refuse de toute façon un SKU déjà envoyé, et le double envoi
 * créerait deux fiches concurrentes chez Jumia.
 *
 * Une boutique **refusée** par la plateforme n'est pas reprise non plus :
 * son refus porte sur la fiche elle-même (champ manquant, valeur refusée),
 * et renvoyer la même fiche produirait le même refus. La corriger et la
 * renvoyer est une **nouvelle** publication, pas une reprise.
 *
 * La boutique de référence est exclue : sa fiche vit dans l'application,
 * la reprise concerne les boutiques **additionnelles**.
 */
export function ciblesAReprendre(
  resultats: ResultatCible[],
  boutiqueDeReference?: string,
): string[] {
  return resultats
    .filter((row) => row.statut === "erreur_technique")
    .map((row) => row.shopId)
    .filter((shopId) => shopId !== boutiqueDeReference);
}

/**
 * Fusionne deux séries de résultats, boutique par boutique.
 *
 * Une boutique déjà servie **garde** son résultat : la reprise ne doit pas
 * faire disparaître une réussite au profit d'un échec plus récent. Une
 * boutique en échec est, elle, remplacée par son nouveau résultat.
 */
export function fusionnerResultats(
  precedents: ResultatCible[],
  reprise: ResultatCible[],
): ResultatCible[] {
  const parBoutique = new Map(precedents.map((row) => [row.shopId, row]));
  for (const row of reprise) parBoutique.set(row.shopId, row);
  return [...parBoutique.values()];
}

/**
 * Le SKU vendeur de la **fiche mère**.
 *
 * Il identifie le produit chez Jumia (`parentSku` et `sellerSku`). Il est
 * toujours présent : quand la catégorie ne porte pas d'attribut de
 * variation, c'est le seul SKU envoyé.
 */
export function skuDeLaFiche(contenu: ContenuFiche): string {
  return contenu.sellerSku.trim() || (contenu.variants[0]?.sellerSku ?? "").trim();
}

/**
 * Les SKU soumis, dédupliqués et normalisés.
 *
 * Le SKU de la fiche mère y figure toujours : c'est lui qui permet de
 * détecter un doublon avant l'envoi, quelle que soit la catégorie.
 */
export function skusDeLaFiche(contenu: ContenuFiche): string[] {
  const skus = new Set<string>();
  const mere = skuDeLaFiche(contenu).toLowerCase();
  if (mere) skus.add(mere);
  for (const variante of contenu.variants) {
    const sku = variante.sellerSku.trim().toLowerCase();
    if (sku) skus.add(sku);
  }
  return [...skus];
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
