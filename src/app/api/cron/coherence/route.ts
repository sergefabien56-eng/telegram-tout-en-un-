import { isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { checkShopCoherence } from "@/lib/coherence";
import { recordCoherenceSnapshot, detectDrift, coherenceHistory } from "@/lib/coherence-history";
import { alertCoherenceIssues } from "@/lib/coherence-alerts";
import { fail, ok } from "@/lib/http";
import { cronAuthConfigured, isAuthorizedCronRequest } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/cron/coherence — contrôle de cohérence planifié (0 FCFA).
 *
 * Ce point d'entrée est appelé une fois par jour par une **tâche cron
 * GitHub Actions** (gratuite) : il refait le contrôle de cohérence de chaque
 * boutique rattachée à un compte vendeur et **enregistre l'instantané du
 * jour**. C'est ce qui rend l'historique utile : une dérive se voit dans le
 * temps, pas seulement à l'instant où quelqu'un ouvre le diagnostic.
 *
 * ## Le statut HTTP est le verdict métier
 *
 * - **200** — toutes les boutiques sont `coherent` ;
 * - **409** — au moins une boutique est en `ecart` : l'incohérence est
 *   réelle et **prouvée**. La tâche planifiée échoue alors ;
 * - **503** — au moins une boutique est `indisponible` : la lecture chez
 *   Jumia n'a pas pu être faite, donc rien n'a été contrôlé pour elle.
 *
 * Un HTTP 200 « à l'aveugle » — un acquittement alors que le contrôle
 * constatait un écart — rendait l'anomalie invisible pour la tâche
 * planifiée : le journal disait « succès » quand les données divergeaient.
 *
 * Protection : `Authorization: Bearer <jeton>`. Deux jetons sont acceptés —
 * `CRON_SECRET` s'il est configuré des deux côtés, sinon un jeton **dérivé**
 * de `DATABASE_URL` (que la tâche GitHub possède déjà) — et la comparaison
 * est à temps constant. Aucun secret n'est accepté par query string ni par
 * cookie.
 */
export async function POST(request: Request) {
  if (!cronAuthConfigured()) return fail(500, "Aucun jeton d'automatisation n'est configuré.");
  if (!isAuthorizedCronRequest(request)) return fail(401, "Non autorisé.");

  const db = getDb();

  // Boutiques rattachées à un compte vendeur : ce sont les seules dont on
  // peut prouver la cohérence avec la source.
  const shops = await db
    .select({ id: schema.shops.id, name: schema.shops.name })
    .from(schema.shops)
    .where(isNotNull(schema.shops.jumiaAccountId));

  const results: {
    shop: string;
    status: string;
    anomalies: number;
    critiques: number;
    absencesNonQualifiees: number;
    alerts: number;
    reason?: string;
  }[] = [];

  for (const shop of shops) {
    try {
      const check = await checkShopCoherence({ shopId: shop.id });
      if (check.status !== "indisponible") {
        await recordCoherenceSnapshot(shop.id, check);
      }

      // Dérive : le dernier instantané comparé aux précédents.
      const history = await coherenceHistory([shop.id], 180);
      const drift = detectDrift(history.get(shop.id) ?? []);

      // Alerte : le vendeur doit être prévenu, pas seulement able de
      // constater la dérive en ouvrant le diagnostic.
      const alerts = await alertCoherenceIssues({
        shopId: shop.id,
        shopName: shop.name,
        anomalies: check.anomalies,
        drift,
      });

      results.push({
        shop: shop.name,
        status: check.status,
        anomalies: check.anomalies.length,
        critiques: check.anomalies.filter((anomaly) => anomaly.severity === "critique").length,
        absencesNonQualifiees:
          (check.financials?.unqualified ?? 0) + (check.ordersProof?.unqualified ?? 0),
        alerts: alerts.filter((alert) => alert.delivered.length > 0).length,
      });
    } catch (error) {
      results.push({
        shop: shop.name,
        status: "indisponible",
        anomalies: 0,
        critiques: 0,
        absencesNonQualifiees: 0,
        alerts: 0,
        reason: error instanceof Error ? error.message : "Erreur inconnue",
      });
      console.error("[cron] contrôle de cohérence impossible", shop.id, error);
    }
  }

  const ecarts = results.filter((result) => result.status === "ecart");
  const indisponibles = results.filter((result) => result.status === "indisponible");

  await audit({
    action: "admin.coherence_cron",
    result: ecarts.length > 0 || indisponibles.length > 0 ? "failure" : "success",
    entityType: "shop",
    metadata: { shops: results.length, results },
  });

  const payload = {
    checked: results.length,
    ecarts: ecarts.length,
    indisponibles: indisponibles.length,
    results,
    at: new Date().toISOString(),
  };

  if (ecarts.length > 0) {
    // Un écart **prouvé** : la tâche planifiée doit échouer.
    return fail(
      409,
      `${ecarts.length} boutique(s) en écart de cohérence.`,
      ecarts.map((result) => `${result.shop} : ${result.critiques} anomalie(s) critique(s)`),
      payload,
    );
  }

  if (indisponibles.length > 0) {
    // Le contrôle n'a pas pu être fait : ce n'est pas un écart, c'est une
    // incapacité à contrôler.
    return fail(
      503,
      `${indisponibles.length} boutique(s) n'ont pas pu être contrôlées.`,
      indisponibles.map((result) => `${result.shop} : ${result.reason ?? "lecture impossible"}`),
      payload,
    );
  }

  return ok(payload);
}

/** GET — simple vérification de disponibilité (sans effet de bord). */
export async function GET(request: Request) {
  if (!cronAuthConfigured()) return fail(500, "Aucun jeton d'automatisation n'est configuré.");
  if (!isAuthorizedCronRequest(request)) return fail(401, "Non autorisé.");

  const db = getDb();
  const shops = await db
    .select({ id: schema.shops.id })
    .from(schema.shops)
    .where(isNotNull(schema.shops.jumiaAccountId));
  return ok({ shops: shops.length, protected: true });
}
