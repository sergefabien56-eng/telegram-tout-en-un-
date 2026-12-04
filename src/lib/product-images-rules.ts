/**
 * Règles images — **source unique**, partagée par le formulaire et le serveur.
 *
 * Les règles viennent de deux sources officielles, et l'application applique
 * **la plus stricte des deux** (cf. consigne : durcir au-delà de l'API).
 *
 * 1. Documentation API Vendor Center (« Product Creation ») :
 *    - `Product Image [] extension [gif] is not allowed. The available image
 *      extension list are [[JPEG, JPG, PNG]]` ;
 *    - `Product Image [] Dimensions Height X should be between 200 and 3000
 *      and Width Y should be between 200 and 3000` ;
 *    - `The [MainImage] is mandatory and cannot be empty` ;
 *    - `Image has invalid link [http://...]` ;
 *    - `Connection timeout while connecting to specified Image URL [...]`.
 *
 * 2. Guide officiel « Product images » (Vendor Hub) — exigences techniques :
 *    - résolution **minimum 500 × 500 px**, maximum **3 000 × 3 000 px** ;
 *    - **1 image minimum**, **6 images** (plus une vidéo) recommandées ;
 *    - formats JPEG (`.jpg`, `.jpeg`), TIFF (`.tif`) ou PNG (`.png`), le JPEG
 *      étant le format recommandé ;
 *    - contenu : image nette, non déformée, **sans filigrane** ;
 *    - image principale : **fond blanc pur**, produit entier dans le cadre et
 *      occupant **plus de 80 %** de l'image, sans texte ni logo.
 *
 * Arbitrages retenus :
 *
 * - **Extensions** : le guide accepte TIFF, mais l'API le refuse — on garde
 *   la liste de l'API : `JPEG, JPG, PNG`.
 * - **Dimensions** : l'API accepte à partir de 200 px, le guide impose
 *   500 × 500 px. On retient **500 px** (la contrainte stricte), et
 *   `IMAGE_DIMENSION_MIN_API` documente le plancher que l'API, elle, tolère.
 *
 * Une image est **une URL** : Jumia la récupère chez le vendeur. Il n'existe
 * donc pas de téléversement dans ce module, et l'application ne fabrique
 * aucune image.
 *
 * Les dimensions ne sont mesurables que là où l'image est réellement
 * chargée : **dans le navigateur**. Le serveur ne va pas chercher les URL
 * fournies par le vendeur — une telle requête partirait vers une adresse
 * choisie par l'utilisateur, ce qui ouvrirait la porte à une requête
 * interne (SSRF). Le serveur vérifie donc ce qui se vérifie sans requête
 * (nombre, extension, forme du lien) et laisse le contrôle des dimensions au
 * navigateur, qui mesure la vraie image.
 */

/** Extensions acceptées par l'API Jumia (la liste la plus stricte des deux). */
export const IMAGE_EXTENSIONS_AUTORISEES = ["jpg", "jpeg", "png"] as const;

/**
 * Côté minimal **local** (largeur **et** hauteur) : 500 px, exigence du guide
 * officiel images — plus stricte que le plancher de 200 px de l'API.
 */
export const IMAGE_DIMENSION_MIN = 500;

/**
 * Plancher toléré par l'**API** (200 px). Documenté ici pour tracer la
 * source, mais **non appliqué** : la règle locale est plus stricte.
 */
export const IMAGE_DIMENSION_MIN_API = 200;

/** Côté maximal accepté par Jumia (largeur **et** hauteur). */
export const IMAGE_DIMENSION_MAX = 3000;

/**
 * Résolution **recommandée** par le guide officiel : plus de 1 000 px sur
 * chaque côté. Non bloquante.
 */
export const IMAGE_DIMENSION_RECOMMANDE = 1000;

/** Jumia accepte au plus 8 images par produit. */
export const IMAGE_NOMBRE_MAX = 8;

/** Nombre d'images recommandé par Jumia (avec une vidéo YouTube). */
export const IMAGE_NOMBRE_RECOMMANDE = 6;

/** Une image de la fiche telle que saisie par le vendeur. */
export type ImageFiche = {
  url: string;
  /** Largeur en pixels, mesurée par le navigateur ; `null` si inconnue. */
  largeur: number | null;
  /** Hauteur en pixels, mesurée par le navigateur ; `null` si inconnue. */
  hauteur: number | null;
  /**
   * L'image a-t-elle pu être chargée ?
   * `null` = pas encore vérifiée · `false` = l'adresse ne répond pas.
   */
  chargee: boolean | null;
  /** Provenance à conserver : source et licence, le cas échéant. */
  attribution?: string | null;
};

/** Un problème bloquant sur les images. */
export type ProblemeImage = {
  /** Champ concerné : `images` ou `images.<index>`. */
  champ: string;
  /** Explication courte, affichée telle quelle. */
  raison: string;
};

/**
 * Extension d'une image, déduite de son adresse.
 *
 * On regarde le dernier segment du chemin, sans la requête ni l'ancre :
 * `https://exemple/photo.jpg?v=2` → `jpg`.
 */
export function extensionImage(url: string): string | null {
  const sansParametres = url.split(/[?#]/)[0] ?? "";
  const dernier = sansParametres.split("/").pop() ?? "";
  const point = dernier.lastIndexOf(".");
  if (point <= 0 || point === dernier.length - 1) return null;
  return dernier.slice(point + 1).toLowerCase();
}

/** L'adresse est-elle un lien exploitable par Jumia ? */
export function estLienImage(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * L'hôte est-il une adresse **publique** ?
 *
 * Jumia va récupérer l'image : une adresse interne (`localhost`, réseau
 * privé, lien local) n'est de toute façon pas joignable depuis Internet, et
 * la refuser évite d'envoyer des adresses qui ne peuvent pas fonctionner.
 *
 * Le contrôle est **purement lexical** — aucun nom n'est résolu, donc
 * aucune requête n'est faite vers l'adresse fournie par le vendeur.
 */
export function estHotePublic(url: string): boolean {
  let hote: string;
  try {
    hote = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (hote === "") return false;
  // Noms réservés aux machines locales et aux réseaux internes.
  if (
    hote === "localhost" ||
    hote.endsWith(".localhost") ||
    hote.endsWith(".local") ||
    hote.endsWith(".internal") ||
    hote.endsWith(".home.arpa")
  ) {
    return false;
  }
  // IPv6 locales. `URL` conserve les crochets : `[::1]`.
  const ipv6 = hote.replace(/^\[|\]$/g, "");
  if (ipv6 === "::1" || ipv6.startsWith("fc") || ipv6.startsWith("fd") || ipv6.startsWith("fe80")) {
    return false;
  }
  // IPv4 réservées ou privées.
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hote);
  if (ipv4) {
    const octets = ipv4.slice(1, 5).map((partie) => Number(partie));
    const [a, b] = octets;
    if (a === undefined || b === undefined) return false;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
  }
  return true;
}

/**
 * Contrôle les images d'une fiche.
 *
 * `avecDimensions` est à `true` dans le navigateur, qui mesure réellement
 * l'image ; le serveur passe `false` et se limite à ce qu'il peut vérifier
 * sans requête réseau.
 */
export function verifierImages(
  images: ImageFiche[],
  options?: { avecDimensions?: boolean },
): ProblemeImage[] {
  const avecDimensions = options?.avecDimensions ?? false;
  const problemes: ProblemeImage[] = [];

  if (images.length === 0) {
    problemes.push({
      champ: "images",
      raison: "Ajoutez au moins une image : Jumia exige une image principale.",
    });
    return problemes;
  }

  if (images.length > IMAGE_NOMBRE_MAX) {
    problemes.push({
      champ: "images",
      raison: `Jumia accepte au plus ${IMAGE_NOMBRE_MAX} images (il y en a ${images.length}).`,
    });
  }

  images.forEach((image, index) => {
    const numero = index + 1;
    const url = image.url.trim();
    if (!url) return;

    if (!estLienImage(url)) {
      problemes.push({
        champ: `images.${index}`,
        raison: `L'image ${numero} n'est pas une adresse valide.`,
      });
      return;
    }

    if (!estHotePublic(url)) {
      problemes.push({
        champ: `images.${index}`,
        raison: `L'image ${numero} pointe vers une adresse interne ou locale : Jumia ne pourra pas la récupérer.`,
      });
      return;
    }

    const extension = extensionImage(url);
    if (extension === null) {
      problemes.push({
        champ: `images.${index}`,
        raison: `L'extension de l'image ${numero} est introuvable : Jumia exige un fichier JPEG, JPG ou PNG.`,
      });
    } else if (!(IMAGE_EXTENSIONS_AUTORISEES as readonly string[]).includes(extension)) {
      problemes.push({
        champ: `images.${index}`,
        raison: `L'extension « ${extension} » de l'image ${numero} est refusée par Jumia : seuls JPEG, JPG et PNG sont acceptés.`,
      });
    }

    if (image.chargee === false) {
      problemes.push({
        champ: `images.${index}`,
        raison: `L'image ${numero} n'a pas pu être chargée : Jumia ne pourra pas la récupérer à cette adresse.`,
      });
      return;
    }

    if (!avecDimensions) return;
    if (image.largeur === null || image.hauteur === null) return;
    const horsBornes =
      image.largeur < IMAGE_DIMENSION_MIN ||
      image.largeur > IMAGE_DIMENSION_MAX ||
      image.hauteur < IMAGE_DIMENSION_MIN ||
      image.hauteur > IMAGE_DIMENSION_MAX;
    if (horsBornes) {
      problemes.push({
        champ: `images.${index}`,
        raison: `L'image ${numero} fait ${image.largeur} × ${image.hauteur} px : Jumia exige au moins ${IMAGE_DIMENSION_MIN} × ${IMAGE_DIMENSION_MIN} px et au plus ${IMAGE_DIMENSION_MAX} × ${IMAGE_DIMENSION_MAX} px.`,
      });
    }
  });

  return problemes;
}

/**
 * Recommandations (non bloquantes) sur les images.
 *
 * Elles reprennent les guides images de Jumia : le fond blanc, le produit
 * entier dans le cadre et les vues multiples ne se contrôlent pas par
 * programme — ils sont Rappellés au vendeur, pas prétendus vérifiés.
 */
export function recommanderImages(images: ImageFiche[]): string[] {
  const recommandations: string[] = [];
  if (images.length > 0 && images.length < IMAGE_NOMBRE_RECOMMANDE) {
    recommandations.push(
      `Jumia recommande ${IMAGE_NOMBRE_RECOMMANDE} images (plus une vidéo) pour un meilleur score de contenu.`,
    );
  }
  if (images.length > 0) {
    recommandations.push(
      "L'image principale doit avoir un fond blanc pur, montrer le produit entier, occupant plus de 80 % du cadre, sans texte ni logo.",
    );
    recommandations.push(
      "Aucune image ne doit comporter de filigrane, de texte, de logo ni d'accessoire non inclus dans la vente.",
    );
  }
  const resolutionsFaibles = images.filter(
    (image) =>
      image.largeur !== null &&
      image.hauteur !== null &&
      (image.largeur < IMAGE_DIMENSION_RECOMMANDE || image.hauteur < IMAGE_DIMENSION_RECOMMANDE),
  );
  if (resolutionsFaibles.length > 0) {
    recommandations.push(
      `Jumia recommande plus de ${IMAGE_DIMENSION_RECOMMANDE} px sur chaque côté : ${resolutionsFaibles.length} image(s) sont en dessous.`,
    );
  }
  return recommandations;
}

/** L'image à cette position est-elle la principale ? (la première l'est) */
export function estImagePrincipale(index: number): boolean {
  return index === 0;
}

/**
 * Nom de fichier recommandé par Jumia : identifiant produit, code de
 * variante, puis extension — `sellersku124.main.jpg` pour l'image
 * principale. Conseillé, jamais bloqué : c'est le nom du fichier **hébergé**
 * chez le vendeur.
 */
export function nommerImageFichier(sellerSku: string, index: number): string {
  const suffixe = index === 0 ? "main" : `image${index}`;
  return `${sellerSku}.${suffixe}.jpg`;
}

/** Description lisible d'une image, pour l'interface. */
export function decrireImage(image: ImageFiche): string {
  if (image.chargee === false) return "Adresse injoignable";
  if (image.largeur !== null && image.hauteur !== null) {
    return `${image.largeur} × ${image.hauteur} px`;
  }
  if (image.chargee === true) return "Dimensions en cours de lecture";
  return "Non vérifiée";
}
