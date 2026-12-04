import { z } from "zod";
import { fail, ok, requestIp, requestUserAgent } from "@/lib/http";
import { getSessionUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { deployerFiche } from "@/lib/product-deployments";
import { DEPLOIEMENT_BOUTIQUES_MAX } from "@/lib/product-deployment";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/produits/deployer — déploie **une** fiche produit sur
 * **plusieurs** boutiques.
 *
 * Le contenu est commun à toutes les cibles ; le prix et le stock sont
 * réglés boutique par boutique, dans la devise de la boutique.
 *
 * Chaque boutique est traitée **seule** : une boutique écartée (permission,
 * rattachement, référentiel), une fiche refusée pour sa catégorie ou un
 * incident technique n'empêche **aucune** autre boutique de partir. La
 * réponse dit donc, pour chaque boutique, ce qu'il lui est arrivé — et le
 * résumé indique si le déploiement a été complet ou partiel.
 *
 * La création reste **asynchrone** : « envoyée » veut dire « la demande est
 * partie », jamais « le produit est publié ».
 */

const schema = z.object({
  contenu: z.object({
    name: z.string().trim().min(1, "Le nom du produit est obligatoire.").max(255),
    description: z.string().trim().min(1, "La description est obligatoire.").max(25_000),
    pointsForts: z.array(z.string().trim().max(500)).max(20).default([]),
    brandCode: z.string().trim().min(1, "La marque est obligatoire."),
    brandName: z.string().trim().min(1, "La marque est obligatoire."),
    categoryCode: z.string().trim().min(1, "La catégorie est obligatoire."),
    categoryName: z.string().trim().min(1, "La catégorie est obligatoire."),
    images: z
      .array(z.object({ url: z.string().trim().min(1) }))
      .min(1, "Au moins une image est obligatoire.")
      .max(8, "Jumia accepte au plus 8 images."),
    sellerSku: z
      .string()
      .trim()
      .min(3, "Le SKU vendeur est obligatoire.")
      .max(64, "Le SKU vendeur est trop long."),
    price: z.number().positive("Le prix doit être supérieur à zéro."),
    stock: z.number().int().min(0),
    attributes: z
      .array(z.object({ name: z.string().trim().min(1), value: z.string().trim() }))
      .default([]),
    variants: z
      .array(
        z.object({
          valeur: z.string().trim().min(1, "La valeur de variation est obligatoire."),
          sellerSku: z.string().trim().min(3).max(64),
          price: z.number().positive("Le prix doit être supérieur à zéro."),
          stock: z.number().int().min(0),
        }),
      )
      .max(20)
      .default([]),
  }),
  cibles: z
    .array(
      z.object({
        shopId: z.string().trim().min(1, "Boutique cible inconnue."),
        price: z.number().nonnegative(),
        stock: z.number().int().min(0),
      }),
    )
    .min(1, "Choisissez au moins une boutique cible.")
    .max(
      DEPLOIEMENT_BOUTIQUES_MAX,
      `Un déploiement porte sur au plus ${DEPLOIEMENT_BOUTIQUES_MAX} boutiques.`,
    ),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Corps de requête invalide (JSON attendu).");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail(422, parsed.error.issues[0]?.message ?? "Déploiement invalide.");
  }

  // Une boutique ne peut pas être visée deux fois : la seconde occurrence
  // est ignorée, pas treated comme une autre cible.
  const vues = new Set<string>();
  const cibles = parsed.data.cibles.filter((cible) => {
    if (vues.has(cible.shopId)) return false;
    vues.add(cible.shopId);
    return true;
  });

  if (cibles.length === 0) {
    return fail(422, "Choisissez au moins une boutique cible.");
  }

  const resultat = await deployerFiche({
    userId: user.id,
    contenu: parsed.data.contenu,
    cibles,
  });

  await audit({
    action: "product.deployment_requested",
    result: resultat.resume.tout_est_parti
      ? "success"
      : resultat.resume.envoyees > 0
        ? "partial"
        : "failure",
    userId: user.id,
    entityType: "product_draft",
    entityId: resultat.brouillonId,
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: {
      boutiques: resultat.resultats.length,
      envoyees: resultat.resume.envoyees,
      refusees: resultat.resume.refusees,
      erreurs: resultat.resume.erreurs,
    },
  });

  return ok({
    brouillonId: resultat.brouillonId,
    resultats: resultat.resultats,
    resume: resultat.resume,
  });
}
