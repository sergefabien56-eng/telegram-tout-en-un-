import { readFileSync, existsSync } from "node:fs";
import { Pool } from "pg";

/**
 * Demandes de publication de test pour le harnais E2E.
 *
 * Les tests tournent sur la base réelle : on y insère des demandes
 * **fictives** rattachées à une boutique de test (`@exemple.ci`). Elles
 * sont supprimées en cascade avec la boutique lors du nettoyage global de
 * la suite — aucune donnée fictive ne subsiste en production.
 *
 * Aucun appel Jumia n'est déclenché : ces lignes servent uniquement à
 * vérifier l'affichage du suivi multiboutique.
 */

function loadEnvLocal() {
  const file = process.env.E2E_ENV_FILE ?? ".env.local";
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export type DemandeTest = {
  shopId: string;
  userId: string;
  sellerSku: string;
  /** État de la demande : `envoyee`, `en_cours`, `en_attente`, `refusee`… */
  status: string;
  feedId?: string | null;
  qcStatus?: string | null;
  errors?: string[];
};

/** Insère des demandes de publication fictives dans les boutiques indiquées. */
export async function insererDemandes(demandes: DemandeTest[]): Promise<void> {
  loadEnvLocal();
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL absent : impossible de préparer les demandes de test.");
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false } });
  try {
    for (const demande of demandes) {
      await pool.query(
        `INSERT INTO product_publications (
           shop_id, user_id, seller_sku, feed_id, status, feed_status, qc_status, errors, payload
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, '{}'::jsonb)`,
        [
          demande.shopId,
          demande.userId,
          demande.sellerSku,
          demande.feedId ?? `feed-test-${demande.sellerSku}`,
          demande.status,
          demande.status === "envoyee" ? "PENDING" : "COMPLETED",
          demande.qcStatus ?? null,
          JSON.stringify(demande.errors ?? []),
        ],
      );
    }
  } finally {
    await pool.end();
  }
}
