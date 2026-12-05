import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * RELECTURE DES RELEVÉS — pagination et couverture de la copie locale.
 *
 * **Ce que ce test protège.** Un relevé de versement est un document
 * financier. La relecture doit :
 *
 * 1. lire **toutes** les pages (une seule page donnerait une copie
 *    partielle, donc des « relevés absents » artificiels) ;
 * 2. **attester** la complétude de la copie locale, sans quoi le contrôle
 *    de cohérence ne peut plus qualifier une absence — et finit par crier
 *    « relevé absent » pour un relevé simplement pas encore relu.
 *
 * L'API Jumia est simulée : le test ne contacte jamais la source.
 */

const hasDb = Boolean(process.env.DATABASE_URL);

const etat = vi.hoisted(() => ({
  totalOfPages: 1,
  pageVide: 0,
  /** Relevés renvoyés par page simulée. */
  parPage: 100,
  /** `shopSid` porté par les relevés simulés. */
  shopSid: "remote-pagination-test",
}));

const appels = vi.hoisted(() => [] as { path: string; params: Record<string, unknown> }[]);

vi.mock("@/lib/jumia/request", () => ({
  jumiaGet: vi.fn(async (path: string, params: Record<string, unknown> = {}) => {
    appels.push({ path, params });
    const page = Number(params.page ?? 1);
    const statements =
      etat.pageVide > 0 && page >= etat.pageVide
        ? []
        : Array.from({ length: etat.parPage }, (_, index) => ({
            statementNumber: `PS-TEST-${page}-${index}`,
            shopSid: etat.shopSid,
            createdAt: "2026-11-20 02:15:19",
            updatedAt: "2026-11-23 16:09:40",
            openingBalance: 0,
            itemRevenue: 1000,
            shipmentFee: -100,
            otherRevenueTotal: 0,
            feesTotal: -200,
            refunds: 0,
            closingBalance: 700,
            payout: { amount: 700, currency: "XOF" },
            paid: false,
            paymentReference: null,
          }));
    return new Response(
      JSON.stringify({ statements, page: { current: page, totalOfPages: etat.totalOfPages } }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }),
}));

import { syncShopPayments } from "@/lib/payments-sync";

const SHOP_ID = "33333333-3333-3333-3333-333333333333";

describe.skipIf(!hasDb)("relecture des relevés (base réelle)", () => {
  let ownerUserId = "";
  let accountId = "";

  beforeEach(async () => {
    appels.length = 0;
    etat.totalOfPages = 1;
    etat.pageVide = 0;
    etat.parPage = 100;
    etat.shopSid = "remote-pagination-test";

    const db = getDb();
    const compte = (
      await db.select({ id: schema.jumiaAccounts.id }).from(schema.jumiaAccounts).limit(1)
    )[0];
    if (!compte) throw new Error("aucun compte Jumia en base");
    accountId = compte.id;

    const proprietaire = (
      await db.select({ id: schema.users.id }).from(schema.users).limit(1)
    )[0];
    if (!proprietaire) throw new Error("aucun utilisateur en base");
    ownerUserId = proprietaire.id;

    await db
      .insert(schema.shops)
      .values({
        id: SHOP_ID,
        name: "PAGINATION-TEST",
        platform: "jumia",
        externalShopId: "PAGINATION-TEST",
        country: "CI",
        currency: "XOF",
        ownerUserId,
        remoteShopId: "remote-pagination-test",
        jumiaAccountId: accountId,
      })
      .onConflictDoNothing();
  });

  afterEach(async () => {
    const db = getDb();
    await db
      .delete(schema.payoutStatements)
      .where(eq(schema.payoutStatements.shopId, SHOP_ID));
    await db.delete(schema.jobs).where(eq(schema.jobs.shopId, SHOP_ID));
    await db.delete(schema.shops).where(eq(schema.shops.id, SHOP_ID));
  });

  it("lit toutes les pages et enregistre tous les relevés", async () => {
    etat.totalOfPages = 3;
    etat.parPage = 2;

    const resultat = await syncShopPayments({ userId: ownerUserId, shopId: SHOP_ID });

    expect(resultat.ok).toBe(true);
    expect(resultat.fetched).toBe(6);
    expect(resultat.inserted).toBe(6);
    expect(resultat.pages).toBe(3);
    expect(resultat.truncated).toBe(false);
    expect(appels.map((appel) => appel.params.page)).toEqual([1, 2, 3]);

    const enBase = await getDb()
      .select({ n: schema.payoutStatements.statementNumber })
      .from(schema.payoutStatements)
      .where(eq(schema.payoutStatements.shopId, SHOP_ID));
    expect(enBase).toHaveLength(6);
  });

  it("atteste la complétude de la copie locale après une lecture complète", async () => {
    etat.totalOfPages = 2;
    etat.parPage = 2;

    await syncShopPayments({ userId: ownerUserId, shopId: SHOP_ID });

    const [shop] = await getDb()
      .select({ couverture: schema.shops.syncCoverage })
      .from(schema.shops)
      .where(eq(schema.shops.id, SHOP_ID));

    const couverture = shop?.couverture as
      | { statements?: { complete?: { at: string; windowStart: string } } }
      | null;
    expect(couverture?.statements?.complete?.at).toBeTruthy();
    expect(couverture?.statements?.complete?.windowStart).toBeTruthy();
  });

  it("n'atteste PAS la complétude quand la lecture est tronquée", async () => {
    // 9 pages annoncées, 5 lues : la copie est **partielle**. Elle ne peut
    // donc pas servir à prouver une absence.
    etat.totalOfPages = 9;
    etat.parPage = 2;

    const resultat = await syncShopPayments({ userId: ownerUserId, shopId: SHOP_ID });

    expect(resultat.ok).toBe(true);
    expect(resultat.truncated).toBe(true);
    expect(resultat.pages).toBe(5);

    const [shop] = await getDb()
      .select({ couverture: schema.shops.syncCoverage })
      .from(schema.shops)
      .where(eq(schema.shops.id, SHOP_ID));

    const couverture = shop?.couverture as
      | { statements?: { complete?: { at: string } } }
      | null;
    expect(couverture?.statements?.complete).toBeUndefined();
  });

  it("renvoie un échec métier explicite quand le compte vendeur est absent", async () => {
    await getDb()
      .update(schema.shops)
      .set({ jumiaAccountId: null })
      .where(eq(schema.shops.id, SHOP_ID));

    const resultat = await syncShopPayments({ userId: ownerUserId, shopId: SHOP_ID });

    expect(resultat.ok).toBe(false);
    expect(resultat.reason).toContain("compte vendeur");
  });

  it("refuse la relecture quand le boutique n'appartient pas au demandeur", async () => {
    const resultat = await syncShopPayments({
      userId: "44444444-4444-4444-4444-444444444444",
      shopId: SHOP_ID,
    });

    expect(resultat.ok).toBe(false);
    expect(resultat.reason).toContain("propriétaire");
  });

  it("écarte les relevés d'une autre boutique", async () => {
    etat.totalOfPages = 1;
    etat.parPage = 2;
    // Les relevés portent l'identifiant d'une **autre** boutique : ils ne
    // doivent jamais être enregistrés sous celle-ci.
    etat.shopSid = "remote-autre-boutique";

    const resultat = await syncShopPayments({ userId: ownerUserId, shopId: SHOP_ID });

    expect(resultat.ok).toBe(true);
    expect(resultat.fetched).toBe(0);
    expect(resultat.skipped).toBe(2);

    const enBase = await getDb()
      .select({ n: schema.payoutStatements.statementNumber })
      .from(schema.payoutStatements)
      .where(eq(schema.payoutStatements.shopId, SHOP_ID));
    expect(enBase).toHaveLength(0);
  });
});
