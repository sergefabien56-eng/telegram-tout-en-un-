import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { syncShopOrders } from "@/lib/orders-sync";
import { syncShopPayments } from "@/lib/payments-sync";
import { syncShopCatalog } from "@/lib/catalog-sync";

/**
 * Synchronisation automatique des commandes.
 *
 * **Pourquoi ce module existe.** L'API Vendor Center de Jumia n'expose aucun
 * webhook : la spec OpenAPI officielle ne mentionne `webhook` nulle part, et
 * le seul point de rappel (`/callback`) est la redirection OAuth. La seule
 * façon de voir une nouvelle commande sans action du vendeur est donc de
 * **relire** périodiquement l'API — un polling, comme le fait tout ERP.
 *
 * **Ce que fait la relecture.** Une fenêtre courte (`AUTO_SYNC_WINDOW_DAYS`)
 * suffit à capter les nouvelles commandes ; `followUpdates` ajoute la
 * relecture des commandes **plus anciennes** dont le statut a changé
 * (`updatedAfter`), sans quoi un colis qui passe « expédié » trois jours après
 * sa création resterait invisible.
 *
 * **Ce que la synchronisation automatique ne fait pas.** Elle n'imprime
 * aucune étiquette : l'impression engage le vendeur auprès du transporteur,
 * elle reste une action explicite.
 */

/** Fenêtre rejouée à chaque passage automatique (jours). */
export const AUTO_SYNC_WINDOW_DAYS = 7;

/**
 * Âge au-delà duquel les données sont jugées périmées et triggering une
 * relecture automatique. Court : l'objectif est que le vendeur voie une
 * nouvelle commande sans rien cliquer.
 */
export const AUTO_SYNC_MAX_AGE_MS = 90_000;

/** État de fraîcheur d'une boutique. */
export type AutoSyncState = {
  shopId: string;
  /** Dernière synchronisation réussie (ISO 8601) ou `null`. */
  lastSyncAt: string | null;
  /** Une synchronisation est-elle en cours ? */
  syncInProgress: boolean;
  /** Les données sont-elles périmées ? */
  stale: boolean;
};

/** Les données de la boutique sont-elles périmées ? */
export function isStale(lastSyncAt: Date | null, now: Date = new Date()): boolean {
  if (!lastSyncAt) return true;
  return now.getTime() - lastSyncAt.getTime() > AUTO_SYNC_MAX_AGE_MS;
}

/**
 * État de fraîcheur de plusieurs boutiques.
 *
 * Une boutique **non rattachée** à Jumia n'est jamais périmée : il n'y a
 * rien à relire, et la faire passer pour périmée déclencherait des appels
 * inutiles.
 */
export async function readAutoSyncStates(
  shopIds: string[],
  now: Date = new Date(),
): Promise<AutoSyncState[]> {
  const ids = shopIds.filter((id) => id.length > 0);
  if (ids.length === 0) return [];

  const rows = await getDb()
    .select({
      id: schema.shops.id,
      lastSyncAt: schema.shops.lastSyncAt,
      syncInProgress: schema.shops.syncInProgress,
      remoteShopId: schema.shops.remoteShopId,
    })
    .from(schema.shops)
    .where(inArray(schema.shops.id, ids));

  return rows.map((row) => {
    const rattachee = Boolean(row.remoteShopId);
    return {
      shopId: row.id,
      lastSyncAt: row.lastSyncAt ? new Date(row.lastSyncAt).toISOString() : null,
      syncInProgress: Boolean(row.syncInProgress),
      stale: rattachee && isStale(row.lastSyncAt ? new Date(row.lastSyncAt) : null, now),
    };
  });
}

/** État de fraîcheur d'une boutique. */
export async function readAutoSyncState(
  shopId: string,
  now: Date = new Date(),
): Promise<AutoSyncState | null> {
  const states = await readAutoSyncStates([shopId], now);
  return states[0] ?? null;
}

/**
 * Lance une relecture automatique si les données sont périmées.
 *
 * Le lancement est **non bloquant** : l'appelant reçoit immédiatement
 * l'accusé de réception, la relecture se poursuit en arrière-plan. Le verrou
 * `shops.sync_in_progress` (posé par `syncShopOrders`) garantit qu'une seule
 * relecture tourne à la fois par boutique : deux onglets ouverts ne doublent
 * pas les appels à l'API Jumia.
 */
export async function startAutoSync(params: {
  userId: string;
  shopId: string;
  now?: Date;
}): Promise<{ started: boolean; state: AutoSyncState | null; reason?: string }> {
  const state = await readAutoSyncState(params.shopId, params.now ?? new Date());
  if (!state) return { started: false, state: null, reason: "Boutique introuvable." };
  if (state.syncInProgress) {
    return { started: false, state, reason: "Synchronisation déjà en cours." };
  }
  if (!state.stale) {
    return { started: false, state, reason: "Données à jour." };
  }

  // La relecture part en arrière-plan : l'interface ne doit pas attendre
  // l'API Jumia pour afficher la page.
  void (async () => {
    try {
      await relireBoutique(params.userId, params.shopId);
    } catch (error) {
      console.error("[auto-sync] relecture impossible", params.shopId, error);
    }
  })();

  return { started: true, state: { ...state, syncInProgress: true } };
}

/**
 * Relit **une** boutique rattachée, de façon **bloquante**.
 *
 * Utilisé par la tâche planifiée : le vendeur n'a pas besoin d'être connecté
 * pour que ses données soient à jour.
 *
 * **La relecture est bloquante, et c'est délibéré.** La tâche planifiée doit
 * pouvoir dire ce qu'elle a fait : une relecture lancée en arrière-plan et
 * un acquittement immédiat donnaient un « succès » à chaque fois, même
 * lorsque rien n'avait été relu — c'est ce qui rendait l'automatisation
 * silencieusement inerte.
 *
 * @param catalogue Relire aussi le catalogue (relecture planifiée).
 */
export async function autoSyncAllShops(params: {
  ownerUserId: string;
  shopId: string;
  now?: Date;
  catalogue?: boolean;
}): Promise<{ started: boolean; reason?: string; result?: RelectureResult }> {
  const state = await readAutoSyncState(params.shopId, params.now ?? new Date());
  if (!state) return { started: false, reason: "Boutique introuvable." };
  if (state.syncInProgress) {
    // Une synchronisation est déjà en cours : les données **sont** en cours
    // de rafraîchissement. Ce n'est pas une panne, mais ce n'est pas non
    // plus une relecture de la part de la tâche.
    return { started: false, reason: "Synchronisation déjà en cours." };
  }

  const result = await relireBoutique(params.ownerUserId, params.shopId, {
    catalogue: params.catalogue,
  });
  return { started: true, result };
}

/**
 * Résultat d'une étape de relecture.
 *
 * `skipped` : l'étape n'a pas été tentée (elle ne s'applique pas ou une
 * étape précédente a échoué).
 */
export type RelectureStep = {
  ok: boolean;
  reason?: string;
  skipped?: boolean;
};

/** Résultat complet d'une relecture de boutique. */
export type RelectureResult = {
  /** La relecture a-t-elle abouti ? */
  ok: boolean;
  commandes: RelectureStep;
  releves: RelectureStep;
  catalogue: RelectureStep;
};

/**
 * Relecture complète d'une boutique : commandes **puis** relevés.
 *
 * **Pourquoi les relevés sont compris.** Un relevé de versement est un
 * document financier : il apparaît chez Jumia *après* la commande (le
 * versement suit la livraison). Ne relire que les commandes laissait donc
 * la copie financière définitivement en retard — le contrôle de cohérence
 * constatait alors « relevé absent de la base » et « statut de paiement
 * divergent » alors que la donnée existait bel et bien chez Jumia. C'était
 * une **fausse alerte** quotidienne pour le vendeur.
 *
 * Les relevés sont donc relus après les commandes, et **dans le même
 * passage** : c'est ce qui garantit que la copie locale et la source
 * Jumia restent alignées.
 *
 * L'ordre est imposé par le verrou commun (`shops.sync_in_progress`) :
 * les deux lectures ne peuvent pas se chevaucher.
 *
 * **Chaque étape est propagée explicitement.** `syncShopOrders` signale
 * certains échecs **en renvoyant** `{ ok: false, reason }` au lieu de lever
 * une exception ; `syncShopPayments` fait de même. Une relecture qui n'a
 * relu qu'une partie de la boutique est donc **explicitement** en échec :
 * c'est le faux vert qui a laissé des données financières périmées en
 * production.
 *
 * @param options.catalogue Relire aussi le catalogue. Réservé à la
 *   relecture **planifiée** : le rafraîchissement à l'écran n'a pas besoin
 *   de recharger le catalogue à chaque passage.
 */
export async function relireBoutique(
  ownerUserId: string,
  shopId: string,
  options?: { catalogue?: boolean },
): Promise<RelectureResult> {
  // --- Commandes ---
  //
  // `syncShopOrders` signale certains échecs **en renvoyant** `{ ok: false,
  // reason }` au lieu de lever une exception (boutique introuvable, boutique
  // non rattachée, verrou déjà pris, compte vendeur absent, période
  // invalide). Sans contrôle explicite de ce résultat, une relecture de
  // commandes **échouée** serait présentée comme réussie : c'est exactement
  // le faux vert qui a laissé des données financières périmées en production.
  let commandes: RelectureStep = { ok: false, reason: "Relecture non exécutée." };
  try {
    const resultat = await syncShopOrders({
      userId: ownerUserId,
      shopId,
      days: AUTO_SYNC_WINDOW_DAYS,
      followUpdates: true,
    });
    commandes =
      resultat.ok === true
        ? { ok: true }
        : { ok: false, reason: resultat.reason ?? "Relecture des commandes impossible." };
    if (!commandes.ok) {
      console.error("[auto-sync] relecture des commandes impossible", shopId, commandes.reason);
    }
  } catch (error) {
    commandes = {
      ok: false,
      reason: error instanceof Error ? error.message : "Erreur inconnue",
    };
    console.error("[auto-sync] relecture des commandes impossible", shopId, error);
  }

  // Les deux lectures suivantes partagent le verrou et le compte vendeur :
  // si les commandes ont échoué, les relancer n'aurait aucun sens.
  if (!commandes.ok) {
    const raison = commandes.reason ?? "Relecture des commandes impossible.";
    return {
      ok: false,
      commandes,
      releves: { ok: false, reason: raison, skipped: true },
      catalogue: { ok: false, reason: raison, skipped: true },
    };
  }

  // --- Relevés ---
  let releves: RelectureStep = { ok: false, reason: "Relecture non exécutée." };
  try {
    // La lecture des relevés est réservée au **propriétaire** de la
    // boutique. La relecture automatique peut être déclenchée par un autre
    // utilisateur (un gestionnaire, par exemple) : on relit donc au nom du
    // propriétaire réel, jamais au nom de celui qui a déclenché.
    const [shop] = await getDb()
      .select({ ownerUserId: schema.shops.ownerUserId })
      .from(schema.shops)
      .where(eq(schema.shops.id, shopId))
      .limit(1);
    if (!shop) {
      releves = { ok: false, reason: "Boutique introuvable." };
    } else {
      const resultat = await syncShopPayments({ userId: shop.ownerUserId, shopId });
      releves =
        resultat.ok === true
          ? { ok: true }
          : { ok: false, reason: resultat.reason ?? "Relecture des relevés impossible." };
      if (!releves.ok) {
        console.error("[auto-sync] relecture des relevés impossible", shopId, releves.reason);
      }
    }
  } catch (error) {
    releves = {
      ok: false,
      reason: error instanceof Error ? error.message : "Erreur inconnue",
    };
    console.error("[auto-sync] relecture des relevés impossible", shopId, error);
  }

  // --- Catalogue (relecture planifiée uniquement) ---
  let catalogue: RelectureStep = { ok: true, skipped: true };
  if (options?.catalogue) {
    try {
      const resultat = await syncShopCatalog({
        userId: ownerUserId,
        shopId,
        kind: "products",
      });
      catalogue =
        resultat.ok === true
          ? { ok: true }
          : { ok: false, reason: resultat.reason ?? "Relecture du catalogue impossible." };
      if (!catalogue.ok) {
        console.error("[auto-sync] relecture du catalogue impossible", shopId, catalogue.reason);
      }
    } catch (error) {
      catalogue = {
        ok: false,
        reason: error instanceof Error ? error.message : "Erreur inconnue",
      };
      console.error("[auto-sync] relecture du catalogue impossible", shopId, error);
    }
  }

  // Le catalogue est **accessoire** : son échec ne rend pas fausse une
  // relecture financière réussie. Il est en revanche reported.
  return {
    ok: commandes.ok && releves.ok,
    commandes,
    releves,
    catalogue,
  };
}

/**
 * Toutes les boutiques rattachées à un compte vendeur Jumia.
 *
 * La relecture **planifiée** passe par toutes : la couverture de la copie
 * locale (cf. `src/lib/sync-coverage.ts`) doit être rafraîchie pour que le
 * contrôle de cohérence puisse qualifier une absence de façon juste.
 */
export async function listAttachedShops(): Promise<
  { id: string; ownerUserId: string; name: string; stale: boolean }[]
> {
  const rows = await getDb()
    .select({
      id: schema.shops.id,
      name: schema.shops.name,
      ownerUserId: schema.shops.ownerUserId,
      lastSyncAt: schema.shops.lastSyncAt,
      syncInProgress: schema.shops.syncInProgress,
      remoteShopId: schema.shops.remoteShopId,
      jumiaAccountId: schema.shops.jumiaAccountId,
    })
    .from(schema.shops);

  const now = new Date();
  return rows
    .filter((row) => Boolean(row.remoteShopId) && Boolean(row.jumiaAccountId))
    .map((row) => ({
      id: row.id,
      name: row.name,
      ownerUserId: row.ownerUserId,
      stale: isStale(row.lastSyncAt ? new Date(row.lastSyncAt) : null, now),
    }));
}

/** Boutique rattachée à un compte vendeur et dont les données sont périmées ? */
export async function listStaleAttachedShops(
  now: Date = new Date(),
): Promise<{ id: string; ownerUserId: string; name: string }[]> {
  const rows = await getDb()
    .select({
      id: schema.shops.id,
      name: schema.shops.name,
      ownerUserId: schema.shops.ownerUserId,
      lastSyncAt: schema.shops.lastSyncAt,
      syncInProgress: schema.shops.syncInProgress,
      remoteShopId: schema.shops.remoteShopId,
      jumiaAccountId: schema.shops.jumiaAccountId,
    })
    .from(schema.shops)
    .where(
      and(
        eq(schema.shops.syncInProgress, false),
        // `isNotNull` sur une colonne text : le filtre est fait en JavaScript
        // pour rester lisible, le volume de boutiques étant faible.
      ),
    );

  return rows
    .filter(
      (row) =>
        Boolean(row.remoteShopId) &&
        Boolean(row.jumiaAccountId) &&
        isStale(row.lastSyncAt ? new Date(row.lastSyncAt) : null, now),
    )
    .map((row) => ({ id: row.id, name: row.name, ownerUserId: row.ownerUserId }));
}
