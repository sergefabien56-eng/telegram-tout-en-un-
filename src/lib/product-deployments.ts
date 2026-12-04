/**
 * Déploiement d'une fiche produit sur **plusieurs boutiques** — exécution
 * côté serveur.
 *
 * Le principe : chaque boutique est traitée **seule**. Une boutique écartée
 * (permission, rattachement, référentiel), une fiche refusée pour sa
 * catégorie, un incident technique : rien de tout cela n'arrête les autres.
 * Chaque résultat est rendu séparément, et le résumé dit clairement si le
 * déploiement a été **complet** ou **partiel**.
 *
 * Le travail est partagé en deux temps :
 *
 * 1. **Vérification** (`verifierCibles`) : ce que la boutique est en mesure
 *    de recevoir — permission, rattachement, référentiel, fiche complète,
 *    images, SKU. Rien n'est envoyé : c'est ce qui alimente la
 *    **prévisualisation** par boutique.
 * 2. **Envoi** (`deployerFiche`) : la vérification est rejouée — elle est
 *    courte — puis un flux Jumia est créé **par boutique**.
 *
 * Le flux Jumia est **asynchrone** : ce qui est renvoyé ici est « la
 * demande est partie », jamais « le produit est publié ». La publication
 * n'est établie que par le suivi, qui relit le flux et le catalogue.
 */

import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getShopAccess } from "@/lib/permissions";
import { businessClientCodeForShop } from "@/lib/jumia/accounts";
import { fetchAttributeSet, type JumiaAttribute } from "@/lib/jumia/catalog-referentiel";
import { construireAttributsEnvoi, controlerFiche } from "@/lib/product-preparation";
import { controlerVariantes, detecterAttributVariation } from "@/lib/product-variants";
import { verifierImages } from "@/lib/product-images-rules";
import { buildCreateFeedPayload, submitProductCreation } from "@/lib/jumia/product-feed";
import { createPublication, findExistingSku, skuExistsInCatalog } from "@/lib/product-publications";
import {
  DEPLOIEMENT_BOUTIQUES_MAX,
  evaluerCible,
  resumerDeploiement,
  skuDeLaFiche,
  skusDeLaFiche,
  type ContenuFiche,
  type EtatDeploiement,
  type ResultatCible,
  type StatutCible,
} from "@/lib/product-deployment";

/** Personnalisation demandée pour une boutique. */
export type CibleDemandee = {
  shopId: string;
  price: number;
  stock: number;
};

/**
 * Ce qu'une boutique est en mesure de recevoir.
 *
 * C'est le résultat de la **vérification** : il alimente la
 * prévisualisation et, dans le cas d'un envoi, sert de garde-fou.
 */
export type VerificationCible = {
  shopId: string;
  nom: string;
  /** La boutique peut-elle recevoir la fiche ? */
  eligible: boolean;
  /** État de la cible à cet instant. */
  etat: EtatDeploiement;
  /** Explication, affichée telle quelle. */
  message: string;
  /** Détail : champs manquants, motifs de refus… */
  details: string[];
  /** Devise de la boutique (celle dans laquelle le prix sera envoyé). */
  currency: string;
  /** Prix retenu pour cette boutique. */
  price: number;
  /** Stock retenu pour cette boutique. */
  stock: number;
};

/** Résultat complet d'un déploiement. */
export type ResultatDeploiement = {
  /** Identifiant du brouillon enregistré : la trace du déploiement. */
  brouillonId: string;
  /** Un résultat par boutique visée, dans l'ordre demandé. */
  resultats: ResultatCible[];
  /** Résumé chiffré, pour l'affichage. */
  resume: ReturnType<typeof resumerDeploiement>;
};

/** Le prix de la fiche mère. */
function prixDeLaFiche(contenu: ContenuFiche): number {
  return contenu.price;
}

/** Le stock de la fiche mère. */
function stockDeLaFiche(contenu: ContenuFiche): number {
  return contenu.stock;
}

/**
 * Vérifie ce que chaque boutique est en mesure de recevoir.
 *
 * Rien n'est envoyé : c'est la étape qui alimente la prévisualisation. Elle
 * est rejouée au moment de l'envoi — elle est courte, et elle garantit que
 * l'aperçu présenté au vendeur correspond à ce qui sera réellement fait.
 */
export async function verifierCibles(input: {
  userId: string;
  contenu: ContenuFiche;
  cibles: CibleDemandee[];
}): Promise<VerificationCible[]> {
  const verifications: VerificationCible[] = [];
  const cacheAttributs = new Map<string, JumiaAttribute[]>();

  for (const cible of input.cibles.slice(0, DEPLOIEMENT_BOUTIQUES_MAX)) {
    verifications.push(
      await verifierUneBoutique({
        userId: input.userId,
        contenu: input.contenu,
        cible,
        cacheAttributs,
      }),
    );
  }
  return verifications;
}

/** Vérifie une seule boutique, sans jamais lever d'exception. */
async function verifierUneBoutique(input: {
  userId: string;
  contenu: ContenuFiche;
  cible: CibleDemandee;
  cacheAttributs: Map<string, JumiaAttribute[]>;
}): Promise<VerificationCible> {
  const shopId = input.cible.shopId;
  const base: VerificationCible = {
    shopId,
    nom: shopId,
    eligible: false,
    etat: "a_envoyer",
    message: "",
    details: [],
    currency: "XOF",
    price: input.cible.price,
    stock: input.cible.stock,
  };

  try {
    // 1. Permission : sans elle, la boutique est écartée.
    const access = await getShopAccess(input.userId, shopId);
    if (!access || !access.permissions.has("products:write")) {
      return {
        ...base,
        etat: "refusee",
        message: "Permission insuffisante sur cette boutique (products:write).",
      };
    }

    // 2. La boutique et son rattachement à Jumia.
    const shopRows = await getDb()
      .select({
        name: schema.shops.name,
        currency: schema.shops.currency,
        remoteShopId: schema.shops.remoteShopId,
      })
      .from(schema.shops)
      .where(eq(schema.shops.id, shopId))
      .limit(1);
    const shop = shopRows[0];
    if (!shop) {
      return { ...base, etat: "refusee", message: "Boutique introuvable." };
    }
    const nom = shop.name;

    // 3. La catégorie doit être connue du référentiel de la boutique.
    const categorieRows = await getDb()
      .select({ attributeSetSid: schema.jumiaCatalogCategories.attributeSetSid })
      .from(schema.jumiaCatalogCategories)
      .where(
        and(
          eq(schema.jumiaCatalogCategories.shopId, shopId),
          eq(schema.jumiaCatalogCategories.code, Number(input.contenu.categoryCode)),
        ),
      )
      .limit(1);
    const categorie = categorieRows[0];

    // La règle d'éligibilité est **partagée** avec l'écran : mêmes motifs,
    // même ordre.
    const eligibilite = evaluerCible({
      shopId,
      nom,
      currency: shop.currency || "XOF",
      rattachee: Boolean(shop.remoteShopId),
      autorisee: true,
      categorieConnue: Boolean(categorie),
    });
    if (!eligibilite.eligible) {
      return {
        ...base,
        nom,
        etat: "refusee",
        message: eligibilite.motif ?? "Boutique écartée.",
      };
    }
    if (!categorie?.attributeSetSid) {
      return {
        ...base,
        nom,
        etat: "refusee",
        message: "Catégorie sans ensemble d'attributs connu de Jumia.",
      };
    }

    // 4. Ensemble d'attributs : lu une fois par ensemble, réutilisé ensuite.
    let attributs = input.cacheAttributs.get(categorie.attributeSetSid);
    if (!attributs) {
      try {
        attributs = await fetchAttributeSet({ shopId }, categorie.attributeSetSid);
      } catch (error) {
        return {
          ...base,
          nom,
          etat: "echec_technique",
          message: error instanceof Error ? error.message : "Lecture des attributs impossible.",
        };
      }
      input.cacheAttributs.set(categorie.attributeSetSid, attributs);
    }

    // 5. Revalidation de la fiche **pour cette destination**.
    const fiche = {
      name: input.contenu.name,
      description: input.contenu.description,
      pointsForts: input.contenu.pointsForts,
      attributeValues: Object.fromEntries(
        input.contenu.attributes.map((row) => [row.name, row.value]),
      ),
    };
    const problemes = [
      ...controlerFiche({
        attributes: attributs,
        fiche,
        valeursVariation: input.contenu.variants.map((variante) => variante.valeur),
      }),
      ...controlerVariantes({
        attributes: attributs,
        variantes: input.contenu.variants.map((variante) => ({
          valeur: variante.valeur,
          sellerSku: variante.sellerSku,
          price: variante.price,
          stock: variante.stock,
        })),
      }),
    ];
    if (problemes.length > 0) {
      return {
        ...base,
        nom,
        etat: "refusee",
        message: `Fiche incomplète pour cette boutique : ${problemes
          .map((probleme) => `${probleme.label} — ${probleme.raison}`)
          .join(" · ")}`,
        details: problemes.map((probleme) => `${probleme.label} : ${probleme.raison}`),
      };
    }

    // 6. Images : contrôle sans requête vers une adresse choisie par le
    // vendeur (anti-SSRF). Les dimensions sont mesurées par le navigateur.
    const problemesImages = verifierImages(
      input.contenu.images.map((image) => ({
        ...image,
        largeur: null,
        hauteur: null,
        chargee: null,
      })),
    );
    if (problemesImages.length > 0) {
      return {
        ...base,
        nom,
        etat: "refusee",
        message: `Images non conformes : ${problemesImages
          .map((probleme) => probleme.raison)
          .join(" · ")}`,
        details: problemesImages.map((probleme) => probleme.raison),
      };
    }

    // 7. SKU déjà envoyés ou déjà au catalogue : Jumia les refuserait.
    for (const sku of skusDeLaFiche(input.contenu)) {
      if (await findExistingSku(shopId, sku)) {
        return {
          ...base,
          nom,
          etat: "refusee",
          message: `Le SKU « ${sku} » a déjà été envoyé pour cette boutique.`,
        };
      }
      if (await skuExistsInCatalog(shopId, sku)) {
        return {
          ...base,
          nom,
          etat: "refusee",
          message: `Le SKU « ${sku} » existe déjà dans le catalogue de cette boutique.`,
        };
      }
    }

    // 8. Personnalisation : le prix et le stock de la fiche mère sont ceux
    // réglés pour cette boutique, dans sa devise.
    const price = input.cible.price > 0 ? input.cible.price : prixDeLaFiche(input.contenu);
    const stock = input.cible.stock >= 0 ? input.cible.stock : stockDeLaFiche(input.contenu);

    return {
      ...base,
      nom,
      eligible: true,
      etat: "a_envoyer",
      message: "La boutique est prête à recevoir la fiche.",
      currency: shop.currency || "XOF",
      price,
      stock,
    };
  } catch (error) {
    return {
      ...base,
      etat: "echec_technique",
      message:
        error instanceof Error ? `Incident technique : ${error.message}` : "Incident technique.",
    };
  }
}

/**
 * Déploie une fiche sur une liste de boutiques.
 *
 * Les boutiques sont traitées **une par une** : chaque résultat est
 * enregistré, et l'échec de l'une n'interrompt pas les suivantes.
 */
export async function deployerFiche(input: {
  userId: string;
  contenu: ContenuFiche;
  cibles: CibleDemandee[];
}): Promise<ResultatDeploiement> {
  const resultats: ResultatCible[] = [];

  // Un même ensemble d'attributs (même `sid`) sert à toutes les boutiques :
  // il est lu **une seule fois** pour éviter de multiplier les appels.
  const cacheAttributs = new Map<string, JumiaAttribute[]>();

  for (const cible of input.cibles.slice(0, DEPLOIEMENT_BOUTIQUES_MAX)) {
    const resultat = await deployerVersUneBoutique({
      userId: input.userId,
      contenu: input.contenu,
      cible,
      cacheAttributs,
    });
    resultats.push(resultat);
  }

  const resume = resumerDeploiement(resultats);
  const brouillonId = await enregistrerBrouillon({
    ownerUserId: input.userId,
    contenu: input.contenu,
    resultats,
    status: resume.tout_est_parti ? "deploye" : resume.envoyees > 0 ? "partiel" : "brouillon",
  });

  return { brouillonId, resultats, resume };
}

/** Déploie la fiche sur **une** boutique, sans jamais lever d'exception. */
async function deployerVersUneBoutique(input: {
  userId: string;
  contenu: ContenuFiche;
  cible: CibleDemandee;
  cacheAttributs: Map<string, JumiaAttribute[]>;
}): Promise<ResultatCible> {
  const shopId = input.cible.shopId;
  const base = {
    shopId,
    nom: shopId,
    statut: "refusee" as StatutCible,
    message: "",
    details: [] as string[],
    feedId: null as string | null,
    publicationId: null as string | null,
  };

  try {
    // La vérification est rejouée : elle garantit que ce qui part est
    // exactement ce qui a été prévisualisé.
    const verification = await verifierUneBoutique({
      userId: input.userId,
      contenu: input.contenu,
      cible: input.cible,
      cacheAttributs: input.cacheAttributs,
    });
    if (!verification.eligible) {
      return {
        ...base,
        nom: verification.nom,
        statut: verification.etat === "echec_technique" ? "erreur_technique" : "refusee",
        message: verification.message,
        details: verification.details,
      };
    }

    // Client commercial et charge utile.
    const shopRows = await getDb()
      .select({ remoteShopId: schema.shops.remoteShopId })
      .from(schema.shops)
      .where(eq(schema.shops.id, shopId))
      .limit(1);
    const remoteShopId = shopRows[0]?.remoteShopId;
    if (!remoteShopId) {
      return {
        ...base,
        nom: verification.nom,
        statut: "refusee",
        message: "Boutique non rattachée à Jumia : rattachez-la avant de déployer.",
      };
    }

    const categorieRows = await getDb()
      .select({ attributeSetSid: schema.jumiaCatalogCategories.attributeSetSid })
      .from(schema.jumiaCatalogCategories)
      .where(
        and(
          eq(schema.jumiaCatalogCategories.shopId, shopId),
          eq(schema.jumiaCatalogCategories.code, Number(input.contenu.categoryCode)),
        ),
      )
      .limit(1);
    const attributeSetSid = categorieRows[0]?.attributeSetSid;
    if (!attributeSetSid) {
      return {
        ...base,
        nom: verification.nom,
        statut: "refusee",
        message: "Catégorie sans ensemble d'attributs connu de Jumia.",
      };
    }
    const attributs = input.cacheAttributs.get(attributeSetSid) ?? [];

    const businessClientCode = await businessClientCodeForShop(shopId);
    const fiche = {
      name: input.contenu.name,
      description: input.contenu.description,
      pointsForts: input.contenu.pointsForts,
      attributeValues: Object.fromEntries(
        input.contenu.attributes.map((row) => [row.name, row.value]),
      ),
    };
    const attributsEnvoi = construireAttributsEnvoi({ attributes: attributs, fiche });
    const payload = buildCreateFeedPayload({
      shopId: remoteShopId,
      product: {
        sellerSku: skuDeLaFiche(input.contenu),
        name: input.contenu.name,
        description: input.contenu.description,
        brandCode: input.contenu.brandCode,
        brandName: input.contenu.brandName,
        categoryCode: input.contenu.categoryCode,
        categoryName: input.contenu.categoryName,
        price: verification.price,
        currency: verification.currency,
        stock: verification.stock,
        images: input.contenu.images,
        pointsForts: input.contenu.pointsForts,
        variants: input.contenu.variants.map((variante) => ({
          valeur: variante.valeur,
          sellerSku: variante.sellerSku,
          price: variante.price,
          stock: variante.stock,
        })),
        attributes: attributsEnvoi,
      },
      businessClientCode,
      attributVariation: detecterAttributVariation(attributs)?.name ?? null,
    });

    // Envoi. La création est asynchrone : on enregistre « envoyée ».
    try {
      const feed = await submitProductCreation({ shopId }, payload);
      const publication = await createPublication({
        shopId,
        userId: input.userId,
        sellerSku: skuDeLaFiche(input.contenu),
        payload,
        feedId: feed.feedId,
      });
      return {
        ...base,
        nom: verification.nom,
        statut: "envoyee",
        message:
          "Demande envoyée : le produit n'est pas encore publié, le traitement et le contrôle qualité sont en cours.",
        feedId: feed.feedId,
        publicationId: publication.id,
      };
    } catch (error) {
      return {
        ...base,
        nom: verification.nom,
        statut: "erreur_technique",
        message:
          error instanceof Error ? `Envoi impossible : ${error.message}` : "Envoi impossible.",
      };
    }
  } catch (error) {
    // Aucun incident ne doit faire tomber le déploiement entier.
    return {
      ...base,
      statut: "erreur_technique",
      message:
        error instanceof Error ? `Incident technique : ${error.message}` : "Incident technique.",
    };
  }
}

/**
 * Enregistre le brouillon : la trace du déploiement.
 *
 * Le contenu est celui de la fiche ; les cibles portent leur état final.
 * Le brouillon permet de comprendre, plus tard, ce qui a été déployé, où et
 * avec quel résultat.
 */
async function enregistrerBrouillon(input: {
  ownerUserId: string;
  contenu: ContenuFiche;
  resultats: ResultatCible[];
  status: string;
}): Promise<string> {
  const inserted = await getDb()
    .insert(schema.productDrafts)
    .values({
      ownerUserId: input.ownerUserId,
      content: input.contenu as never,
      targets: input.resultats as never,
      status: input.status,
    })
    .returning({ id: schema.productDrafts.id });
  const id = inserted[0]?.id;
  if (!id) throw new Error("Enregistrement du brouillon impossible.");
  return id;
}

/** Les brouillons d'un propriétaire, les plus récents d'abord. */
export async function listBrouillons(ownerUserId: string): Promise<
  {
    id: string;
    status: string;
    name: string;
    createdAt: string;
    targets: unknown;
  }[]
> {
  const rows = await getDb()
    .select()
    .from(schema.productDrafts)
    .where(eq(schema.productDrafts.ownerUserId, ownerUserId))
    .orderBy(desc(schema.productDrafts.createdAt))
    .limit(50);
  return rows.map((row) => {
    const contenu = row.content as { name?: unknown } | null;
    return {
      id: row.id,
      status: row.status,
      name: typeof contenu?.name === "string" ? contenu.name : "",
      createdAt: row.createdAt.toISOString(),
      targets: row.targets,
    };
  });
}
