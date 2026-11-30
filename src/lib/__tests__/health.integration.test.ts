import { desc } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { healthSnapshot } from "@/lib/health";

/**
 * Contrôles de santé sur la **base réelle** (ignorés en CI, sans base).
 *
 * Régression corrigée : la page Santé lisait `shops.status` en SQL brut,
 * alors que la migration `0012_drop_shop_status` avait supprimé la
 * colonne. L'erreur (`column "status" does not exist`) n'apparaissait
 * qu'en production.
 *
 * Ces tests exécutent les requêtes réelles de l'écran Santé : si une
 * colonne disparaît du schéma sans que le code soit mis à jour, ils
 * échouent au lieu de casser la production.
 */
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("santé de la base (base réelle)", () => {
  it("lit l'état de santé sans erreur sur le schéma réel", async () => {
    const db = getDb();
    const boutique = await db
      .select({ id: schema.shops.id })
      .from(schema.shops)
      .orderBy(desc(schema.shops.createdAt))
      .limit(1);

    // Aucune exception : c'est exactement ce qui échouait en production.
    const instantane = await healthSnapshot(boutique.map((row) => row.id));

    expect(instantane.tableCount).toBeGreaterThan(0);
    expect(Array.isArray(instantane.counts)).toBe(true);
    expect(Array.isArray(instantane.audits)).toBe(true);
    expect(Array.isArray(instantane.shops)).toBe(true);
    expect(instantane.shops.length).toBeLessThanOrEqual(boutique.length);
  });

  it("n'expose rien pour un périmètre vide", async () => {
    const instantane = await healthSnapshot([]);

    expect(instantane.shops).toHaveLength(0);
    expect(instantane.audits).toHaveLength(0);
    // La volumétrie de la base reste visible : c'est un état technique.
    expect(instantane.tableCount).toBeGreaterThan(0);
  });

  it("calcule l'état de connexion au lieu de lire un statut stocké", async () => {
    const db = getDb();
    const boutique = await db
      .select({ id: schema.shops.id })
      .from(schema.shops)
      .orderBy(desc(schema.shops.createdAt))
      .limit(1);

    const instantane = await healthSnapshot(boutique.map((row) => row.id));

    for (const shop of instantane.shops) {
      // L'état est **calculé** : il porte une étiquette et un détail.
      expect(shop.connection).not.toBeNull();
      expect(shop.connection?.label).toBeTruthy();
      expect(shop.connection?.detail).toBeTruthy();
    }
  });

  it("ne divulgue ni boutique ni audit hors périmètre", async () => {
    const db = getDb();
    const boutique = await db
      .select({ id: schema.shops.id })
      .from(schema.shops)
      .orderBy(desc(schema.shops.createdAt))
      .limit(1);

    const cible = boutique[0];
    if (!cible) return;

    const instantane = await healthSnapshot([cible.id]);

    // Aucune boutique hors du périmètre demandé.
    expect(instantane.shops.every((shop) => shop.id === cible.id)).toBe(true);
    expect(instantane.shops.length).toBeLessThanOrEqual(1);
  });
});
