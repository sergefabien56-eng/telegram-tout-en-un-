import { z } from "zod";
import { fail, ok } from "@/lib/http";
import { getSessionUser } from "@/lib/session";
import { verifierCibles } from "@/lib/product-deployments";
import { DEPLOIEMENT_BOUTIQUES_MAX } from "@/lib/product-deployment";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/produits/deployer/verifier — **prévisualisation** du déploiement.
 *
 * Répond, pour chaque boutique visée, à la seule question qui compte avant
 * d'envoyer : « qu'est-ce que cette boutique va recevoir, et peut-elle le
 * recevoir ? »
 *
 * Rien n'est envoyé à Jumia : c'est une vérification. Elle est rejouée au
 * moment de l'envoi, de sorte que ce qui part soit exactement ce qui a été
 * prévisualisé.
 */

const schema = z.object({
  contenu: z.object({
    name: z.string().trim().min(1).max(255),
    description: z.string().trim().min(1).max(25_000),
    pointsForts: z.array(z.string().trim().max(500)).max(20).default([]),
    brandCode: z.string().trim().min(1),
    brandName: z.string().trim().min(1),
    categoryCode: z.string().trim().min(1),
    categoryName: z.string().trim().min(1),
    images: z
      .array(z.object({ url: z.string().trim().min(1) }))
      .min(1)
      .max(8),
    sellerSku: z.string().trim().min(3).max(64),
    price: z.number().positive(),
    stock: z.number().int().min(0),
    attributes: z
      .array(z.object({ name: z.string().trim().min(1), value: z.string().trim() }))
      .default([]),
    variants: z
      .array(
        z.object({
          valeur: z.string().trim().min(1),
          sellerSku: z.string().trim().min(3).max(64),
          price: z.number().positive(),
          stock: z.number().int().min(0),
        }),
      )
      .max(20)
      .default([]),
  }),
  cibles: z
    .array(
      z.object({
        shopId: z.string().trim().min(1),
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
    return fail(422, parsed.error.issues[0]?.message ?? "Vérification impossible.");
  }

  const vues = new Set<string>();
  const cibles = parsed.data.cibles.filter((cible) => {
    if (vues.has(cible.shopId)) return false;
    vues.add(cible.shopId);
    return true;
  });
  if (cibles.length === 0) {
    return fail(422, "Choisissez au moins une boutique cible.");
  }

  const verifications = await verifierCibles({
    userId: user.id,
    contenu: parsed.data.contenu,
    cibles,
  });

  return ok({
    verifications,
    eligibles: verifications.filter((row) => row.eligible).length,
    ecartees: verifications.filter((row) => !row.eligible).length,
  });
}
