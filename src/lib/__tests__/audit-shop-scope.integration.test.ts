import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/password";

/**
 * RATTACHEMENT DU JOURNAL À LA BOUTIQUE (base réelle).
 *
 * Régression corrigée : le journal Predisait une colonne `shop_id` indexée,
 * mais l'aide `audit()` ne la renseignait jamais. La colonne restait vide et
 * les écrans qui filtrent le journal par boutique ne pouvaient s'appuyer que
 * sur l'auteur de l'action (`user_id`). Conséquences réelles :
 *
 * - une action faite par le système (tâche de fond) n'était rattachée à
 *   aucune boutique et n'apparaissait dans aucun journal ;
 * - une action faite par un membre depuis parti disparaissait du journal de
 *   la boutique, faute d'auteur encore rattaché à elle.
 *
 * Ces tests vérifient les deux propriétés qui comptent :
 * 1. `audit()` écrit bien `shop_id` ;
 * 2. une entrée rattachée à une boutique reste visible dans le journal de
 *    cette boutique **même si son auteur n'y est plus membre** — c'est
 *    exactement ce que le filtrage par `user_id` ne sait pas faire.
 */
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("journal rattaché à la boutique (base réelle)", () => {
  const suffix = Date.now();
  let userId = "";
  let shopId = "";
  // Boutiques éphémères créées puis supprimées par les tests : leurs traces
  // survivent (shop_id NULL) et doivent être nettoyées explicitement.
  const ephemShopIds: string[] = [];

  beforeAll(async () => {
    const db = getDb();
    const [user] = await db
      .insert(schema.users)
      .values({
        email: `audit-shop-${suffix}@exemple.ci`,
        passwordHash: hashPassword("MotDePasse123"),
        fullName: "Test Journal Boutique",
      })
      .returning({ id: schema.users.id });
    userId = user?.id ?? "";

    const [shop] = await db
      .insert(schema.shops)
      .values({
        name: "Boutique Journal",
        platform: "jumia",
        externalShopId: `AUDIT-SHOP-${suffix}`,
        country: "CI",
        currency: "XOF",
        ownerUserId: userId,
      })
      .returning({ id: schema.shops.id });
    shopId = shop?.id ?? "";
  });

  afterAll(async () => {
    if (!userId) return;
    const db = getDb();
    await db.delete(schema.auditLogs).where(eq(schema.auditLogs.shopId, shopId));
    // Les traces des boutiques éphémères ne sont plus rattachées (shop_id
    // remis à NULL par la clé étrangère) : elles sont repérées par entité.
    if (ephemShopIds.length > 0) {
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.entityId, ephemShopIds));
    }
    // Les boutiques du test sont supprimées avant le compte : la clé
    // étrangère `owner_user_id` est en RESTRICT.
    await db.delete(schema.shops).where(eq(schema.shops.ownerUserId, userId));
    await db.delete(schema.users).where(eq(schema.users.id, userId));
  });

  it("écrit le shop_id dans le journal", async () => {
    await audit({
      action: "shop.updated",
      result: "success",
      userId,
      shopId,
      entityType: "shop",
      entityId: shopId,
    });

    const db = getDb();
    const rows = await db
      .select({ id: schema.auditLogs.id, shopId: schema.auditLogs.shopId })
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.shopId, shopId))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(1);

    expect(rows.length).toBe(1);
    // La colonne indexée est enfin renseignée : c'est elle qui permet de
    // filtrer le journal par boutique.
    expect(rows[0]?.shopId).toBe(shopId);
  });

  it("conserve l'entrée quand son auteur n'est plus membre de la boutique", async () => {
    // Le cas réel : l'auteur **était** membre, il ne l'est plus. Le membre est
    // d'abord réellement inscrit, puis retiré — sans lui, le test passerait
    // pour une mauvaise raison (l'auteur n'a jamais été dans la boutique).
    const db = getDb();
    await db.insert(schema.shopMembers).values({ shopId, userId, role: "accountant" });

    const membership = await db
      .select({ role: schema.shopMembers.role })
      .from(schema.shopMembers)
      .where(eq(schema.shopMembers.shopId, shopId));
    expect(membership.length).toBe(1);

    // L'auteur quitte la boutique : le filtrage par `user_id` ne ramène plus
    // rien, seul le rattachement à la boutique le permet.
    await db.delete(schema.shopMembers).where(eq(schema.shopMembers.shopId, shopId));

    await audit({
      action: "shop.orders_auto_synced",
      result: "success",
      userId,
      shopId,
      entityType: "shop",
      entityId: shopId,
    });

    const rows = await db
      .select({ id: schema.auditLogs.id })
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.shopId, shopId));

    expect(rows.length).toBeGreaterThanOrEqual(2);
  });

  it("conserve l'entrée quand la boutique a disparu", async () => {
    // La clé étrangère est en `ON DELETE SET NULL` : la trace survit à la
    // boutique. C'est le comportement voulu — un journal ne s'efface pas.
    const db = getDb();
    const inserted = await db
      .insert(schema.shops)
      .values({
        name: "Boutique Éphémère",
        platform: "jumia",
        externalShopId: `AUDIT-EPHEM-${suffix}`,
        country: "CI",
        currency: "XOF",
        ownerUserId: userId,
      })
      .returning({ id: schema.shops.id });
    const shop2 = inserted[0];

    const ephemId = shop2?.id ?? "";
    expect(ephemId).not.toBe("");
    ephemShopIds.push(ephemId);

    await audit({
      action: "shop.updated",
      result: "success",
      userId,
      shopId: ephemId,
      entityType: "shop",
      entityId: ephemId,
    });

    await db.delete(schema.shops).where(inArray(schema.shops.id, [ephemId]));

    const rows = await db
      .select({ id: schema.auditLogs.id, shopId: schema.auditLogs.shopId })
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, ephemId));

    // L'entrée est toujours là, simplement sans boutique : rien n'est perdu.
    expect(rows.length).toBe(1);
    expect(rows[0]?.shopId).toBeNull();
  });
});
