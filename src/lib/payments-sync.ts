import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
const db = getDb();
import { shops } from "@/db/schema";
import { audit } from "@/lib/audit";
import { fetchAllPayoutStatements } from "@/lib/jumia/payments";
import { upsertPayoutStatements } from "@/lib/payments";
import { accountIdForShop } from "@/lib/jumia/accounts";
import { belongsToShop, statementShopSid } from "@/lib/shop-guard";
import {
  STATEMENTS_MAX_PAGES,
  STATEMENTS_PAGE_SIZE,
  statementsWindowStart,
} from "@/lib/statement-sync-policy";
import { recordCoverage, readCoverage } from "@/lib/sync-coverage";

/**
 * Résultat d'une relecture des relevés.
 *
 * **Le contrat est explicite** : un échec métier est **renvoyé**
 * (`{ ok: false, reason }`), jamais seulement levé. C'est ce qui permet à
 * l'appelant — et aux routes planifiées — de distinguer « la relecture a
 * échoué » de « la relecture a réussi ».
 */
export type PaymentsSyncResult = {
  ok: boolean;
  reason?: string;
  /** Relevés lus chez Jumia (après filtrage de périmètre). */
  fetched?: number;
  inserted?: number;
  updated?: number;
  /** Relevés écartés : ils portaient l'identifiant d'une autre boutique. */
  skipped?: number;
  /** Pages lues. */
  pages?: number;
  /** Lecture **tronquée** : la copie locale n'est alors pas complète. */
  truncated?: boolean;
  /** Période relue (bornes UTC, format `YYYY-MM-DD`). */
  window?: { from: string; to: string };
};

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Relit les relevés de versement d'une boutique rattachée.
 *
 * La lecture est **complète ou signalée** : la pagination est systématique
 * (5 pages de 100) et une lecture tronquée est annoncée comme telle, parce
 * qu'une copie partielle ne permet pas de prouver une absence.
 *
 * La période relue est alignée sur celle du contrôle de cohérence
 * (`STATEMENTS_WINDOW_DAYS`) : les deux lectures portent alors sur la même
 * fenêtre, et la comparaison est exploitable.
 */
export async function syncShopPayments(input: {
  userId: string;
  shopId: string;
  /** Borne de création (format `YYYY-MM-DD`). Par défaut : il y a 90 jours. */
  createdAfter?: string;
}): Promise<PaymentsSyncResult> {
  const [shop] = await db.select().from(shops).where(eq(shops.id, input.shopId));
  if (!shop) return { ok: false, reason: "Boutique introuvable." };
  if (shop.ownerUserId !== input.userId) {
    return {
      ok: false,
      reason: "Seul le propriétaire de la boutique peut synchroniser ses paiements.",
    };
  }

  // Verrou partagé avec les autres synchronisations de la boutique.
  const [locked] = await db
    .update(shops)
    .set({ syncInProgress: true })
    .where(and(eq(shops.id, shop.id), eq(shops.syncInProgress, false)))
    .returning({ id: shops.id });
  if (!locked) return { ok: false, reason: "Une synchronisation est déjà en cours pour cette boutique." };

  const windowStart = statementsWindowStart();
  const createdAfter = input.createdAfter ?? isoDay(windowStart);
  const window = { from: createdAfter, to: isoDay(new Date()) };

  try {
    // Compte vendeur Jumia de la boutique : il doit être lié explicitement.
    const accountId = await accountIdForShop(input.shopId);
    if (!accountId) {
      return {
        ok: false,
        reason:
          "Cette boutique n'est liée à aucun compte vendeur Jumia : rattachez-la à un compte avant de synchroniser.",
      };
    }

    const { statements, pages, truncated } = await fetchAllPayoutStatements({
      accountId,
      createdAfter,
      currency: "LOCAL",
      size: STATEMENTS_PAGE_SIZE,
      maxPages: STATEMENTS_MAX_PAGES,
    });

    // Garde-fou : un relevé portant le `shopSid` d'une autre boutique n'est
    // jamais enregistré sous celle-ci.
    const foreign = statements.filter(
      (statement) =>
        !belongsToShop(statementShopSid(statement as Record<string, unknown>), shop.remoteShopId),
    );
    const kept = statements.filter((statement) =>
      belongsToShop(statementShopSid(statement as Record<string, unknown>), shop.remoteShopId),
    );
    if (foreign.length > 0) {
      await audit({
        userId: input.userId,
        shopId: shop.id,
        entityType: "shop",
        entityId: shop.id,
        action: "shop.payments_synced",
        result: "blocked",
        metadata: { reason: "autre_boutique", ecartees: foreign.length },
      });
    }

    const result = await upsertPayoutStatements(shop.id, kept as Record<string, unknown>[]);

    await db.insert(schema.jobs).values({
      type: "payments",
      shopId: shop.id,
      status: "done",
      payload: {
        fetched: kept.length,
        inserted: result.inserted,
        updated: result.updated,
        skipped: foreign.length,
        pages,
        truncated,
        window,
      },
    });

    // --- Couverture de la copie locale ---
    //
    // La copie n'est **complète** que si la lecture n'a pas été tronquée :
    // une lecture partielle ne permet pas de prouver une absence. Dans ce
    // cas, la couverture n'est pas avancée : la preuve reste impossible
    // plutôt que fausse.
    const coverage = recordCoverage(readCoverage(shop.syncCoverage), {
      domain: "statements",
      status: truncated ? "partial" : "ok",
      windowStart,
    });
    await db
      .update(shops)
      .set({ syncCoverage: coverage })
      .where(eq(shops.id, shop.id));

    await audit({
      userId: input.userId,
      shopId: shop.id,
      entityType: "shop",
      entityId: shop.id,
      action: "shop.payments_synced",
      result: "success",
      metadata: {
        ...result,
        fetched: kept.length,
        skipped: foreign.length,
        pages,
        truncated,
        window,
      },
    });

    return {
      ok: true,
      fetched: kept.length,
      inserted: result.inserted,
      updated: result.updated,
      skipped: foreign.length,
      pages,
      truncated,
      window,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";

    // La tentative est tracée : elle n'avance **pas** la couverture, mais
    // elle signale la panne.
    try {
      const coverage = recordCoverage(readCoverage(shop.syncCoverage), {
        domain: "statements",
        status: "error",
        reason: message,
      });
      await db.update(shops).set({ syncCoverage: coverage }).where(eq(shops.id, shop.id));
    } catch {
      // La trace est un confort : elle ne doit jamais masquer l'erreur.
    }

    try {
      await db.insert(schema.jobs).values({
        type: "payments",
        shopId: shop.id,
        status: "failed",
        payload: { window },
        lastError: message.slice(0, 300),
      });
    } catch {
      // L'historique ne doit jamais masquer l'erreur d'origine.
    }

    await audit({
      userId: input.userId,
      shopId: shop.id,
      entityType: "shop",
      entityId: shop.id,
      action: "shop.payments_synced",
      result: "failure",
      metadata: { error: message.slice(0, 300), window },
    });

    return { ok: false, reason: message, window };
  } finally {
    await db.update(shops).set({ syncInProgress: false }).where(eq(shops.id, shop.id));
  }
}
