import { jumiaGet, jumiaPost, type JumiaAccountScope } from "./request";
import type { ProductCreationInput } from "./catalog-referentiel";
import { ETATS_DEPLOIEMENT } from "@/lib/product-deployment";

/**
 * Création d'un produit chez Jumia — **asynchrone**.
 *
 * Jumia ne publie pas le produit pendant l'appel : elle renvoie un `feedId`,
 * traite le flux en arrière-plan (`GET /feeds/{id}`) puis contrôle le contenu
 * (QC). On distingue donc plusieurs états, jamais un « publié » au clic :
 *
 * | État        | Signification                                              |
 * |-------------|------------------------------------------------------------|
 * | `envoyee`   | Jumia a reçu la demande (feed créé)                       |
 * | `en_cours`  | le flux est en cours (PENDING / IN_PROGRESS)               |
 * | `en_attente`| la fiche existe, son contrôle qualité n'a pas tranché     |
 * | `acceptee`  | le flux est terminé sans erreur (COMPLETED, failed = 0)    |
 * | `refusee`   | le flux a échoué, ou un produit a été refusé              |
 * | `publiee`   | le produit existe au catalogue et son QC est approuvé      |
 *
 * Le vocabulaire est **partagé** avec le déploiement multiboutique : un
 * état ne veut pas dire deux choses selon l'écran où on le lit.
 */

/* -------------------------------------------------------------------------- */
/* Construction de la charge utile (pure, testable)                           */
/* -------------------------------------------------------------------------- */

export type FeedProduct = {
  name: { value: string };
  description: { value: string };
  parentSku: string;
  sellerSku: string;
  variation: string;
  brand: { code: string; name: string };
  category: { code: string; name: string };
  images: { url: string; primary: boolean }[];
  price: { currency: string; value: number };
  businessClients: { businessClientCode: string; price: { currency: string; value: number } }[];
  stock: number;
  attributes: { name: string; value: string }[];
};

export type CreateFeedPayload = { shopId: string; products: FeedProduct[] };

/**
 * Construit la charge utile de `POST /feeds/products/create`.
 *
 * Deux points où l'API réelle diffère de la documentation :
 * - `brand.code` et `category.code` sont **des chaînes** dans les réponses
 *   de l'API (`GET /catalog/brands`, `GET /catalog/products`) : on les
 *   renvoie telles quelles, sans les convertir en nombre ;
 * - pour un vendeur local, le prix est porté par le **business client**
 *   (`jumia-ci` pour la Côte d'Ivoire) : on l'envoie donc explicitement.
 *
 * **Variantes.** Une fiche avec variantes devient un **ensemble** : une
 * entrée par variante dans `products[]`, toutes rattachées au même
 * `parentSku` (celui de la première variante), avec le **même jeu d'images**
 * (« Products with the same parent SKU should pass the same set of product
 * images »). La valeur de variation est envoyée **deux fois**, au niveau du
 * produit (`variation`) et dans `attributes[]` : la documentation l'exige
 * quand l'ensemble porte un attribut de variation
 * (« Please apply the same value for both »).
 */
export function buildCreateFeedPayload(input: {
  shopId: string;
  product: ProductCreationInput;
  businessClientCode?: string | null;
  /**
   * Nom de l'attribut de variation de la catégorie (`variation: true` dans
   * l'ensemble d'attributs réel). `null` quand la catégorie n'en porte pas.
   */
  attributVariation?: string | null;
}): CreateFeedPayload {
  const { shopId, product } = input;
  const prix = (valeur: number) => ({ currency: product.currency, value: valeur });

  // Images communes : la **première** est l'image principale (« The first
  // image will be the main image »), l'ordre du formulaire est conservé.
  const images = product.images.map((image, index) => ({
    url: image.url,
    primary: index === 0,
  }));

  const attributsCommuns = product.attributes.map((attribute) => ({
    name: attribute.name,
    value: attribute.value,
  }));

  const base = (variante: {
    parentSku: string;
    sellerSku: string;
    variation: string;
    price: { currency: string; value: number };
    stock: number;
    attributes: { name: string; value: string }[];
  }) => ({
    name: { value: product.name },
    description: { value: product.description },
    brand: { code: product.brandCode, name: product.brandName },
    category: { code: product.categoryCode, name: product.categoryName },
    images,
    businessClients: input.businessClientCode
      ? [{ businessClientCode: input.businessClientCode, price: variante.price }]
      : [],
    ...variante,
  });

  const variantes = product.variants ?? [];

  // Fiche simple : une seule variation, comme avant.
  if (variantes.length === 0) {
    const price = prix(product.price);
    return {
      shopId,
      products: [
        base({
          // Fiche simple : le SKU vendeur sert de SKU parent.
          parentSku: product.sellerSku,
          sellerSku: product.sellerSku,
          variation: "1",
          price,
          stock: product.stock,
          attributes: attributsCommuns,
        }),
      ],
    };
  }

  // Ensemble de variantes : la **première** est la fiche mère, son SKU est
  // le `parentSku` de toutes les autres.
  const parentSku = variantes[0]?.sellerSku ?? product.sellerSku;
  return {
    shopId,
    products: variantes.map((variante) =>
      base({
        parentSku,
        sellerSku: variante.sellerSku,
        // La valeur de variation est reprise au niveau du produit **et**
        // dans `attributes[]` : la documentation exige la même valeur des
        // deux côtés.
        variation: variante.valeur,
        price: prix(variante.price),
        stock: variante.stock,
        attributes: input.attributVariation
          ? [...attributsCommuns, { name: input.attributVariation, value: variante.valeur }]
          : attributsCommuns,
      }),
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* Appels Jumia                                                                */
/* -------------------------------------------------------------------------- */

/** Envoie le flux de création. Jumia répond `201` avec un `feedId`. */
export async function submitProductCreation(
  scope: JumiaAccountScope,
  payload: CreateFeedPayload,
): Promise<{ feedId: string }> {
  const response = await jumiaPost("/feeds/products/create", payload, scope);

  const text = await response.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!response.ok) {
    throw new Error(readJumiaError(body, response.status));
  }
  const feedId = (body as { feedId?: unknown } | null)?.feedId;
  if (typeof feedId !== "string" || !feedId) {
    throw new Error("Jumia n'a pas renvoyé d'identifiant de flux.");
  }
  return { feedId };
}

/** État d'un flux. */
export type FeedStatus = {
  feedSid: string;
  status: string;
  feedType: string | null;
  total: number;
  completed: number;
  failed: number;
  errorMessage: string | null;
  reportUrl: string | null;
  /** Erreurs détaillées, par produit. */
  items: {
    sellerSku: string | null;
    status: string | null;
    errorMessage: string | null;
    messages: string[];
  }[];
};

/** Lit l'état d'un flux (`GET /feeds/{id}`). */
export async function fetchFeedStatus(
  scope: JumiaAccountScope,
  feedId: string,
): Promise<FeedStatus> {
  const response = await jumiaGet(`/feeds/${encodeURIComponent(feedId)}`, undefined, scope);
  if (!response.ok) {
    throw new Error(`Jumia a refusé la lecture du flux (HTTP ${response.status}).`);
  }
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const items = Array.isArray(body?.feedItems)
    ? (body?.feedItems as Record<string, unknown>[]).map((item) => {
        const errors = item.errors as
          | {
              globalMessages?: unknown;
              businessClients?: { code?: unknown; messages?: unknown };
            }
          | undefined;
        const messages: string[] = [];
        if (Array.isArray(errors?.globalMessages)) {
          for (const message of errors.globalMessages) {
            if (typeof message === "string") messages.push(message);
          }
        }
        const clientMessages = errors?.businessClients?.messages;
        if (Array.isArray(clientMessages)) {
          for (const message of clientMessages) {
            if (typeof message === "string") messages.push(message);
          }
        }
        return {
          sellerSku: typeof item.sellerSKU === "string" ? item.sellerSKU : null,
          status: typeof item.status === "string" ? item.status : null,
          errorMessage: typeof item.errorMessage === "string" ? item.errorMessage : null,
          messages,
        };
      })
    : [];
  return {
    feedSid: typeof body?.feedSid === "string" ? body.feedSid : feedId,
    status: typeof body?.status === "string" ? body.status : "UNKNOWN",
    feedType: typeof body?.feedType === "string" ? body.feedType : null,
    total: Number(body?.total ?? 0),
    completed: Number(body?.completed ?? 0),
    failed: Number(body?.failed ?? 0),
    errorMessage: typeof body?.errorMessage === "string" ? body.errorMessage : null,
    reportUrl: typeof body?.reportUrl === "string" ? body.reportUrl : null,
    items,
  };
}

/* -------------------------------------------------------------------------- */
/* Passage à la publication                                                    */
/* -------------------------------------------------------------------------- */

/** Produit trouvé au catalogue pour un SKU vendeur. */
export type PublishedProduct = {
  id: string | null;
  /** État du contrôle qualité Jumia (« APPROVED », « REJECTED », …). */
  qcStatus: string | null;
  /** Raison de refus éventuelle. */
  rejectionReason: string | null;
  /** Le produit est-il visible et actif sur le business client. */
  active: boolean;
  visible: boolean;
};

/**
 * Cherche un produit par SKU vendeur (`GET /catalog/products?sellerSku=`).
 *
 * C'est la seule façon de savoir si le produit est **réellement publié** :
 * un flux terminé ne signifie pas que le produit est en ligne.
 */
export async function findPublishedProduct(
  scope: JumiaAccountScope,
  sellerSku: string,
): Promise<PublishedProduct | null> {
  const response = await jumiaGet("/catalog/products", { sellerSku, size: 20 }, scope);
  if (!response.ok) {
    throw new Error(`Jumia a refusé la lecture du catalogue (HTTP ${response.status}).`);
  }
  const body = (await response.json().catch(() => null)) as { products?: unknown[] } | null;
  const list = Array.isArray(body?.products) ? body.products : [];
  for (const entry of list) {
    const product = entry as {
      id?: unknown;
      variations?: {
        status?: unknown;
        visible?: unknown;
        businessClients?: {
          qc?: { status?: unknown; rejectionReason?: unknown };
          status?: unknown;
        }[];
      }[];
    };
    const variation = product.variations?.[0];
    const client = variation?.businessClients?.[0];
    const qcStatus =
      typeof client?.qc?.status === "string"
        ? client.qc.status
        : typeof variation?.status === "string"
          ? variation.status
          : null;
    const rejectionReason =
      typeof client?.qc?.rejectionReason === "string" ? client.qc.rejectionReason : null;
    return {
      id: typeof product.id === "string" ? product.id : null,
      qcStatus,
      rejectionReason,
      active: client?.status === "ACTIVE" || variation?.status === "ACTIVE",
      visible: variation?.visible !== false,
    };
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Interprétation (pure)                                                       */
/* -------------------------------------------------------------------------- */

/**
 * État d'une publication.
 *
 * Le vocabulaire est **partagé** avec le déploiement multiboutique
 * (`src/lib/product-deployment.ts`) : un état ne veut pas dire deux choses
 * selon l'écran où on le lit.
 */
export type PublicationState =
  | "envoyee"
  | "en_cours"
  | "en_attente"
  | "acceptee"
  | "publiee"
  | "refusee"
  | "echec_technique"
  | "inconnue";

/**
 * Libellé et description de chaque état.
 *
 * Le vocabulaire est **partagé** avec le déploiement multiboutique
 * (`src/lib/product-deployment.ts`) : un état ne veut pas dire deux choses
 * selon l'écran où on le lit.
 */
export const PUBLICATION_STATES: Record<
  PublicationState,
  { label: string; detail: string; tone: "muted" | "info" | "success" | "danger" }
> = {
  envoyee: ETATS_DEPLOIEMENT.envoyee,
  en_cours: ETATS_DEPLOIEMENT.en_cours,
  en_attente: ETATS_DEPLOIEMENT.en_attente,
  acceptee: ETATS_DEPLOIEMENT.acceptee,
  publiee: ETATS_DEPLOIEMENT.publiee,
  refusee: ETATS_DEPLOIEMENT.refusee,
  echec_technique: ETATS_DEPLOIEMENT.echec_technique,
  inconnue: ETATS_DEPLOIEMENT.inconnue,
};

/**
 * Traduit l'état d'un flux en état présenté à l'utilisateur.
 *
 * `published` n'est vrai que si le produit a été **retrouvé au catalogue**
 * avec un contrôle qualité approuvé : c'est la seule preuve de publication.
 */
export function mapPublicationState(input: {
  feedStatus: string | null;
  failed: number;
  errors: string[];
  published?: { qcStatus: string | null; active: boolean; visible: boolean } | null;
}): PublicationState {
  const { feedStatus, failed, errors, published } = input;
  if (published && published.qcStatus === "APPROVED" && published.active && published.visible) {
    return "publiee";
  }
  // Un contrôle qualité « PENDING » n'est pas un refus : la fiche est encore
  // en cours d'examen, et elle n'est pas davantage acceptée. C'est un état
  // distinct — « en attente » — pour ne pas laisser croire que la fiche est
  // validée alors que le contrôle qualité n'a pas tranché.
  if (published && published.qcStatus === "PENDING") return "en_attente";
  if (published && published.qcStatus === "REJECTED") return "refusee";
  if (feedStatus === "FAILED" || failed > 0 || errors.length > 0) return "refusee";
  if (feedStatus === "COMPLETED") return "acceptee";
  if (feedStatus === "IN_PROGRESS" || feedStatus === "PENDING") return "en_cours";
  return "envoyee";
}

/** Messages d'erreur lisibles à partir d'une réponse Jumia en échec. */
export function readJumiaError(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const row = body as {
      message?: unknown;
      error?: unknown;
      error_description?: unknown;
      errors?: unknown;
    };
    if (typeof row.message === "string" && row.message) return row.message.slice(0, 400);
    if (typeof row.error_description === "string" && row.error_description) {
      return row.error_description.slice(0, 400);
    }
    if (typeof row.error === "string" && row.error) return row.error.slice(0, 400);
    if (Array.isArray(row.errors)) {
      const messages = row.errors
        .map((entry) => (typeof entry === "string" ? entry : JSON.stringify(entry)))
        .slice(0, 5);
      if (messages.length > 0) return messages.join(" · ").slice(0, 500);
    }
  }
  return `Jumia a refusé la demande (HTTP ${status}).`;
}
