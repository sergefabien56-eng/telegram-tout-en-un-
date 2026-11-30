import { desc, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { connectionStates, type ConnectionLabel } from "@/lib/connection-state";

/**
 * Contrôles de santé de la base.
 *
 * Les tables de l'application sont lues **par le schéma Drizzle** : une
 * colonne supprimée par une migration devient alors une erreur de
 * compilation, jamais une erreur en production. Le SQL brut est réservé aux
 * catalogues PostgreSQL (`information_schema`, `pg_stat_user_tables`), qui
 * n'appartiennent pas au schéma de l'application et ne peuvent donc pas
 * dériver.
 *
 * Régression corrigée : la page Santé lisait `shops.status` en SQL brut,
 * alors que la migration `0012_drop_shop_status` avait supprimé cette
 * colonne (elle était une source de vérité concurrente et trompeuse).
 * L'erreur n'apparaissait qu'en production : `column "status" does not
 * exist`.
 */

/** Une action du journal d'audit. */
export type HealthAudit = {
  action: string;
  result: string;
  createdAt: Date;
  entityType: string;
};

/** Volume estimé d'une table (statistique PostgreSQL, donc estimation). */
export type HealthTableCount = {
  name: string;
  n: number;
};

/** Une boutique et son état de connexion **calculé**. */
export type HealthShop = {
  id: string;
  name: string;
  lastSyncAt: Date | null;
  lastSyncStatus: string | null;
  /** État factuel : jamais un statut stocké. */
  connection: ConnectionLabel | null;
};

/** Instantané de l'état de la base, pour un périmètre de boutiques donné. */
export type HealthSnapshot = {
  /** Nombre de tables réelles du schéma public. */
  tableCount: number;
  /** Volumétrie estimée, table par table. */
  counts: HealthTableCount[];
  /** Dernières actions du journal d'audit. */
  audits: HealthAudit[];
  /** Boutiques du périmètre et leur état de connexion calculé. */
  shops: HealthShop[];
};

/**
 * Instantané de santé de la base.
 *
 * L'état de connexion des boutiques est **calculé** à partir des faits
 * (rattachement, compte vendeur, volumes reçus, dernière synchronisation),
 * comme partout ailleurs dans l'application : aucun statut n'est stocké.
 *
 * Les listes (boutiques, journal) sont **limitées au périmètre reçu** : une
 * vue d'administration ne doit jamais exposer les données d'une autre
 * boutique.
 *
 * @param shopIds Boutiques accessibles à l'utilisateur. Un périmètre vide
 *   renvoie un instantané honnête (volumétrie seule), jamais de données.
 */
export async function healthSnapshot(shopIds: string[], limit = 5): Promise<HealthSnapshot> {
  const db = getDb();

  // Catalogue PostgreSQL : le schéma de l'application ne peut pas l'exprimer.
  const tables = (await db.execute(
    sql`select count(*)::int as n from information_schema.tables
         where table_schema = 'public' and table_type = 'BASE TABLE'`,
  )) as unknown as { rows: { n: number }[] };

  // Catalogue PostgreSQL : volumétrie estimée (statistiques, pas un décompte).
  const counts = (await db.execute(
    sql`select relname as name, coalesce(n_live_tup, 0)::bigint as n
         from pg_stat_user_tables
         where schemaname = 'public'
         order by n_live_tup desc, relname
         limit 8`,
  )) as unknown as { rows: { name: string; n: string | number }[] };

  const base = {
    tableCount: Number(tables.rows[0]?.n ?? 0),
    counts: counts.rows.map((row) => ({ name: row.name, n: Number(row.n) })),
  };

  // Aucun accès : rien à afficher, et rien à divulguer.
  if (shopIds.length === 0) {
    return { ...base, audits: [], shops: [] };
  }

  // Les membres des boutiques accessibles : le journal les concerne aussi.
  const membres = await db
    .select({ userId: schema.shopMembers.userId })
    .from(schema.shopMembers)
    .where(inArray(schema.shopMembers.shopId, shopIds));
  const userIds = [...new Set(membres.map((row) => row.userId))];

  const audits = await db
    .select({
      action: schema.auditLogs.action,
      result: schema.auditLogs.result,
      createdAt: schema.auditLogs.createdAt,
      entityType: schema.auditLogs.entityType,
    })
    .from(schema.auditLogs)
    .where(
      or(
        inArray(schema.auditLogs.shopId, shopIds),
        userIds.length > 0 ? inArray(schema.auditLogs.userId, userIds) : undefined,
      ),
    )
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(limit);

  const shops = await db
    .select({
      id: schema.shops.id,
      name: schema.shops.name,
      lastSyncAt: schema.shops.lastSyncAt,
      lastSyncStatus: schema.shops.lastSyncStatus,
    })
    .from(schema.shops)
    .where(inArray(schema.shops.id, shopIds))
    .orderBy(desc(schema.shops.createdAt))
    .limit(limit);

  const states = await connectionStates(shops.map((shop) => shop.id));

  return {
    ...base,
    audits,
    shops: shops.map((shop) => ({ ...shop, connection: states.get(shop.id) ?? null })),
  };
}
