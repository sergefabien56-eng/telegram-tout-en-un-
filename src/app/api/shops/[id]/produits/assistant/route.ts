import { fail, ok } from "@/lib/http";
import { getSessionUser } from "@/lib/session";
import { getShopAccess } from "@/lib/permissions";
import {
  analyzeProductPhoto,
  classifyCategories,
  proposeProductAttributes,
  proposerContenuFiche,
  ASSISTANT_UNAVAILABLE,
} from "@/lib/product-assistant";
import { ameliorationsDeLaFiche, type ManqueFiche } from "@/lib/product-content-assistant";
import { searchProductImages, verifyImageCorrespondence } from "@/lib/product-images";
import { searchLocalCategories, fetchAttributeSet } from "@/lib/jumia/catalog-referentiel";
import { controlerFiche } from "@/lib/product-preparation";
import { controlerVariantes } from "@/lib/product-variants";
import { verifierImages } from "@/lib/product-images-rules";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** Taille maximale d'une photo analysée (base64). */
const MAX_IMAGE_BASE64 = 6_000_000;

/**
 * POST /api/shops/:id/produits/assistant
 *
 * Les parcours MIMI de la création de produit :
 * - `photo` : photo → texte (uniquement ce qui est visible) ;
 * - `images` : nom → images Web **existantes**, avec source et licence ;
 * - `attributs` : informations fournisseur → propositions d'attributs ;
 * - `categories` : nom/photo → classes du référentiel **Jumia réel** ;
 * - `verifier-image` : contrôle de correspondance d'une image choisie ;
 * - `contenu` : points forts et mots-clés proposés, plus les **améliorations**
 *   établies par les règles de l'application.
 *
 * Aucune de ces actions n'écrit chez Jumia : le quota d'écriture n'est pas
 * consommé et aucun produit n'est créé.
 */
export async function POST(request: Request, { params }: Params) {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");
  const { id } = await params;

  const access = await getShopAccess(user.id, id);
  if (!access) return fail(404, "Boutique introuvable ou accès refusé.");
  if (!access.permissions.has("products:write")) {
    return fail(403, "Permission insuffisante (products:write).");
  }
  // MIMI consomme du quota d'IA : c'est une permission **distincte** de
  // l'écriture produit, et elle est contrôlée ici.
  if (!access.permissions.has("mimi:use")) {
    return fail(403, "Permission insuffisante (mimi:use).");
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail(400, "Corps JSON attendu.");
  }

  const action = typeof body.action === "string" ? body.action : "";

  /* ---------------------------------------------------------------------- */
  /* Parcours 1 — photo → texte                                             */
  /* ---------------------------------------------------------------------- */
  if (action === "photo") {
    const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
    const mimeType = typeof body.mimeType === "string" ? body.mimeType : "image/jpeg";
    const nameHint = typeof body.name === "string" ? body.name : undefined;
    if (!imageBase64) return fail(422, "Photo absente.");
    if (imageBase64.length > MAX_IMAGE_BASE64) {
      return fail(413, "Photo trop volumineuse : utilisez une image plus légère.");
    }
    const resultat = await analyzeProductPhoto({ imageBase64, mimeType, nameHint });
    if (!resultat.analyzed) {
      return fail(503, resultat.message ?? ASSISTANT_UNAVAILABLE);
    }
    return ok(resultat);
  }

  /* ---------------------------------------------------------------------- */
  /* Parcours 2 — nom → images Web existantes                              */
  /* ---------------------------------------------------------------------- */
  if (action === "images") {
    const query = typeof body.query === "string" ? body.query : "";
    const resultat = await searchProductImages({ query });
    return ok(resultat);
  }

  /* ---------------------------------------------------------------------- */
  /* Vérification de correspondance d'une image choisie                     */
  /* ---------------------------------------------------------------------- */
  if (action === "verifier-image") {
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl : "";
    const productName = typeof body.name === "string" ? body.name : "";
    const productDescription = typeof body.description === "string" ? body.description : null;
    if (!imageUrl) return fail(422, "Adresse d'image absente.");
    const resultat = await verifyImageCorrespondence({
      imageUrl,
      productName,
      productDescription,
    });
    return ok(resultat);
  }

  /* ---------------------------------------------------------------------- */
  /* Parcours 3a — informations fournisseur → attributs proposés            */
  /* ---------------------------------------------------------------------- */
  if (action === "attributs") {
    const name = typeof body.name === "string" ? body.name : "";
    const description = typeof body.description === "string" ? body.description : null;
    const supplierInfo = typeof body.supplierInfo === "string" ? body.supplierInfo : null;
    const photoSummary = typeof body.photoSummary === "string" ? body.photoSummary : null;
    const resultat = await proposeProductAttributes({
      name,
      description,
      supplierInfo,
      photoSummary,
    });
    return ok(resultat);
  }

  /* ---------------------------------------------------------------------- */
  /* Parcours 3b — nom/photo → catégories du référentiel Jumia réel         */
  /* ---------------------------------------------------------------------- */
  if (action === "categories") {
    const name = typeof body.name === "string" ? body.name : "";
    const description = typeof body.description === "string" ? body.description : null;
    const photoSummary = typeof body.photoSummary === "string" ? body.photoSummary : null;
    const query = typeof body.query === "string" ? body.query : name;

    // Les candidats viennent de la **copie locale du référentiel Jumia**,
    // lui-même rempli par l'API Vendor Center.
    const candidats = await searchLocalCategories(id, query, 25);
    if (candidats.length === 0) {
      return ok({
        chosen: [],
        candidates: [],
        message:
          "Aucune catégorie du référentiel Jumia ne correspond à cette recherche. " +
          "Rechargez le référentiel ou reformulez la recherche.",
      });
    }
    const classement = await classifyCategories({
      candidates: candidats.map((row) => ({
        code: row.code,
        name: row.name,
        completePath: row.completePath,
      })),
      name,
      description,
      photoSummary,
    });
    return ok({
      chosen: classement.chosen,
      candidates: candidats.map((row) => ({
        code: row.code,
        name: row.name,
        completePath: row.completePath,
        attributeSetSid: row.attributeSetSid,
        attributeSetName: row.attributeSetName,
      })),
      message: classement.message,
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Parcours 4 — contenu de fiche : points forts, mots-clés, améliorations  */
  /* ---------------------------------------------------------------------- */
  if (action === "contenu") {
    const name = typeof body.name === "string" ? body.name : "";
    const description = typeof body.description === "string" ? body.description : null;
    const supplierInfo = typeof body.supplierInfo === "string" ? body.supplierInfo : null;
    const photoSummary = typeof body.photoSummary === "string" ? body.photoSummary : null;
    const categoryCode = typeof body.categoryCode === "string" ? body.categoryCode : "";
    const categoryName = typeof body.categoryName === "string" ? body.categoryName : null;
    const pointsForts = Array.isArray(body.pointsForts)
      ? body.pointsForts.filter((entry): entry is string => typeof entry === "string")
      : [];
    const images = Array.isArray(body.images)
      ? body.images
          .map((entry) =>
            entry &&
            typeof entry === "object" &&
            typeof (entry as { url?: unknown }).url === "string"
              ? (entry as { url: string }).url.trim()
              : "",
          )
          .filter(Boolean)
      : [];
    const attributeValues = Array.isArray(body.attributes)
      ? (body.attributes as { name?: unknown; value?: unknown }[])
          .map((row) => ({
            name: typeof row.name === "string" ? row.name.trim() : "",
            value: typeof row.value === "string" ? row.value : "",
          }))
          .filter((row) => row.name !== "")
      : [];
    const variantes = Array.isArray(body.variantes)
      ? (
          body.variantes as {
            valeur?: unknown;
            sellerSku?: unknown;
            price?: unknown;
            stock?: unknown;
          }[]
        ).map((row) => ({
          valeur: typeof row.valeur === "string" ? row.valeur : "",
          sellerSku: typeof row.sellerSku === "string" ? row.sellerSku : "",
          price: typeof row.price === "number" && Number.isFinite(row.price) ? row.price : 0,
          stock: typeof row.stock === "number" && Number.isInteger(row.stock) ? row.stock : 0,
        }))
      : [];
    /** Propositions déjà refusées : elles ne reviendront pas. */
    const exclusions = Array.isArray(body.exclusions)
      ? body.exclusions.filter((entry): entry is string => typeof entry === "string")
      : [];
    const variante = typeof body.variante === "number" ? body.variante : 0;

    // 1. **Améliorations** : établies par les règles réelles, jamais par le
    // modèle. L'ensemble d'attributs est celui de la catégorie, dans cette
    // boutique.
    const manques: ManqueFiche[] = [];
    let attributs: Awaited<ReturnType<typeof fetchAttributeSet>> = [];
    if (categoryCode) {
      const categorieRows = await getDb()
        .select({ attributeSetSid: schema.jumiaCatalogCategories.attributeSetSid })
        .from(schema.jumiaCatalogCategories)
        .where(
          and(
            eq(schema.jumiaCatalogCategories.shopId, id),
            eq(schema.jumiaCatalogCategories.code, Number(categoryCode)),
          ),
        )
        .limit(1);
      const attributeSetSid = categorieRows[0]?.attributeSetSid;
      if (attributeSetSid) {
        try {
          attributs = await fetchAttributeSet({ shopId: id }, attributeSetSid);
        } catch {
          // Sans ensemble d'attributs, on ne peut pas établir les manques
          // d'attributs : les autres restent exacts.
          attributs = [];
        }
      }
    }
    // Les variantes ne sont contrôlées que si le vendeur s'y est mis : une
    // ligne non renseignée ne doit pas produire un faux manque.
    const variantesRemplies = variantes.filter(
      (row) => row.valeur.trim() !== "" || row.sellerSku.trim() !== "",
    );
    if (attributs.length > 0) {
      manques.push(
        ...controlerFiche({
          attributes: attributs,
          fiche: {
            name,
            description: description ?? "",
            pointsForts,
            attributeValues: Object.fromEntries(
              attributeValues.map((row) => [row.name, row.value]),
            ),
          },
          valeursVariation: variantesRemplies.map((row) => row.valeur),
        }),
      );
    }
    manques.push(
      ...verifierImages(
        images.map((url) => ({ url, largeur: null, hauteur: null, chargee: null })),
      ).map((row) => ({ champ: row.champ, label: "Images", raison: row.raison })),
    );
    if (variantesRemplies.length > 0) {
      manques.push(...controlerVariantes({ attributes: attributs, variantes: variantesRemplies }));
    }

    const ameliorations = ameliorationsDeLaFiche({
      manques: manques.map((row) => ({
        champ: row.champ,
        label: row.label,
        raison: row.raison,
      })),
      nbImages: images.length,
      pointsForts,
    });

    // 2. **Contenu** : proposé par MIMI, refusable et régénérable.
    const contenu = await proposerContenuFiche({
      name,
      description,
      supplierInfo,
      photoSummary,
      categoryName,
      attributes: attributeValues,
      pointsForts,
      exclusions,
      variante,
    });

    return ok({
      propositions: contenu.propositions,
      ameliorations,
      manques: manques.map((row) => ({
        champ: row.champ,
        label: row.label,
        raison: row.raison,
      })),
      message: contenu.message,
    });
  }

  return fail(422, "Action inconnue.");
}
