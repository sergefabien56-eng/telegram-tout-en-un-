import { audit } from "@/lib/audit";
import { autoSyncAllShops, listAttachedShops } from "@/lib/auto-sync";
import { fail, ok } from "@/lib/http";
import { cronAuthConfigured, isAuthorizedCronRequest } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Budget de temps de la relecture planifiée.
 *
 * Une relecture prend une vingtaine de secondes par boutique. Au-delà du
 * budget, on **arrête** et on rend compte : une requête qui expire chez
 * l'hébergeur ne dit rien de ce qui s'est passé, alors qu'un rapport
 * explicite (« délai dépassé ») est exploitable.
 */
const CRON_SYNC_BUDGET_MS = 60_000;

/**
 * POST /api/cron/sync — relecture automatique des boutiques rattachées.
 *
 * L'API Vendor Center de Jumia n'expose **aucun webhook** : la seule façon
 * de savoir qu'une commande est arrivée est de relire l'API. Cette route
 * est le point d'entrée de la relecture planifiée, appelée périodiquement
 * par une tâche cron GitHub Actions (gratuite).
 *
 * **Pourquoi c'est nécessaire en plus du rafraîchissement à l'écran.** Le
 * rafraîchissement automatique ne se produit que lorsque le vendeur consulte
 * l'application. Si l'hébergeur endort le service (offre gratuite), personne
 * ne voit rien pendant ce temps : la tâche planifiée garantit que les
 * données sont à jour **quand le vendeur arrive**, même après une longue
 * période d'inactivité.
 *
 * ## La relecture est bloquante, et son résultat est le statut HTTP
 *
 * La route **attend** la fin des relectures et rend compte de chacune :
 *
 * - **200** — toutes les boutiques ont été relues avec succès (ou étaient
 *   déjà en cours de synchronisation par un autre passage) ;
 * - **409** — au moins une relecture a **échoué** : les données ne sont pas
 *   à jour. La tâche planifiée échoue alors, ce qui rend l'échec visible ;
 * - **503** — la lecture distant n'a pas pu être faite (Jumia injoignable,
 *   jeton refusé) : rien n'a été contrôlé.
 *
 * Une réponse 200 « à l'aveugle » — un acquittement immédiat alors que les
 * relectures se faisaient en arrière-plan — avait précisément produit des
 * exécutions « réussies » sans qu'aucune donnée n'ait été relue.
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

  const shops = await listAttachedShops();
  const debut = Date.now();

  const results: {
    shop: string;
    ok: boolean;
    skipped?: boolean;
    reason?: string;
    commandes?: { ok: boolean; reason?: string };
    releves?: { ok: boolean; reason?: string };
    catalogue?: { ok: boolean; reason?: string; skipped?: boolean };
  }[] = [];

  for (const shop of shops) {
    if (Date.now() - debut > CRON_SYNC_BUDGET_MS) {
      // Budget épuisé : on rend compte plutôt que de laisser la requête
      // expirer chez l'hébergeur.
      results.push({
        shop: shop.name,
        ok: false,
        reason: `Délai dépassé (${Math.round(CRON_SYNC_BUDGET_MS / 1000)} s) : la relecture n'a pas été menée.`,
      });
      continue;
    }

    const result = await autoSyncAllShops({
      ownerUserId: shop.ownerUserId,
      shopId: shop.id,
      catalogue: true,
    });

    if (!result.started) {
      // « Synchronisation déjà en cours » n'est pas une panne : les données
      // sont en train d'être rafraîchies par un autre passage.
      results.push({
        shop: shop.name,
        ok: true,
        skipped: true,
        reason: result.reason,
      });
      continue;
    }

    const relecture = result.result;
    results.push({
      shop: shop.name,
      ok: relecture?.ok === true,
      reason: relecture?.ok === true ? undefined : relecture?.releves?.reason ?? relecture?.commandes?.reason,
      commandes: relecture?.commandes,
      releves: relecture?.releves,
      catalogue: relecture?.catalogue,
    });
  }

  const echecs = results.filter((result) => !result.ok);

  await audit({
    action: "admin.coherence_cron",
    result: echecs.length > 0 ? "failure" : "success",
    entityType: "shop",
    metadata: { type: "sync", shops: results.length, results },
  });

  const payload = {
    boutiquesLiees: shops.length,
    relances: results.filter((r) => r.ok && !r.skipped).length,
    ignorees: results.filter((r) => r.skipped).length,
    echecs: echecs.length,
    results,
    at: new Date().toISOString(),
  };

  if (echecs.length > 0) {
    // 409 : la requête est comprises et exécutée, mais son résultat métier
    // est un échec. La tâche planifiée doit alors échouer.
    return fail(
      409,
      `${echecs.length} boutique(s) n'ont pas pu être relues.`,
      echecs.map((result) => `${result.shop} : ${result.reason ?? "raison inconnue"}`),
      payload,
    );
  }

  return ok(payload);
}

/** GET — vérification de disponibilité (sans effet de bord). */
export async function GET(request: Request) {
  if (!cronAuthConfigured()) return fail(500, "Aucun jeton d'automatisation n'est configuré.");
  if (!isAuthorizedCronRequest(request)) return fail(401, "Non autorisé.");

  const shops = await listAttachedShops();
  return ok({ shops: shops.length, protected: true });
}
