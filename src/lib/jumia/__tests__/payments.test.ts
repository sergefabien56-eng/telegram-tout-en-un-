import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * PAGINATION DES RELEVÉS DE VERSEMENT.
 *
 * Un relevé de versement est un document **financier** : lire une seule page
 * donnerait une image partielle des versements, et l'application comparerait
 * ensuite une copie tronquée avec la source — d'où des « relevés absents »
 * purement artificiels.
 *
 * Ces tests ne contactent **jamais** l'API Jumia : le client HTTP est
 * simulé.
 */

const etat = vi.hoisted(() => ({
  totalOfPages: 1,
  /** Page à partir de laquelle l'API ne renvoie plus rien (0 = jamais). */
  pageVide: 0,
}));

const appels = vi.hoisted(() => [] as { path: string; params: Record<string, unknown> }[]);

vi.mock("@/lib/jumia/request", () => ({
  jumiaGet: vi.fn(async (path: string, params: Record<string, unknown> = {}) => {
    appels.push({ path, params });
    const page = Number(params.page ?? 1);
    const size = Number(params.size ?? 100);
    const statements =
      etat.pageVide > 0 && page >= etat.pageVide
        ? []
        : Array.from({ length: size }, (_, index) => ({
            statementNumber: `P${page}-${index}`,
            shopSid: "boutique-1",
          }));
    return new Response(
      JSON.stringify({ statements, page: { current: page, totalOfPages: etat.totalOfPages } }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }),
}));

import { fetchAllPayoutStatements, fetchPayoutStatements } from "@/lib/jumia/payments";

afterEach(() => {
  appels.length = 0;
  etat.totalOfPages = 1;
  etat.pageVide = 0;
});

describe("lecture des relevés de versement", () => {
  it("interroge le chemin réel de l'API", async () => {
    await fetchPayoutStatements({ size: 10, page: 1 });
    // `/payments/payout-statement` renvoie HTTP 404 sur l'API réelle.
    expect(appels[0]?.path).toBe("/payout-statement");
  });

  it("parcourt toutes les pages jusqu'à la dernière", async () => {
    etat.totalOfPages = 3;
    const { statements, pages, truncated } = await fetchAllPayoutStatements({
      size: 10,
      maxPages: 5,
    });

    expect(pages).toBe(3);
    expect(truncated).toBe(false);
    expect(statements).toHaveLength(30);
    expect(appels).toHaveLength(3);
    expect(appels.map((appel) => appel.params.page)).toEqual([1, 2, 3]);
  });

  it("signale une lecture tronquée quand la limite de pages est atteinte", async () => {
    etat.totalOfPages = 5;
    const { statements, pages, truncated } = await fetchAllPayoutStatements({
      size: 10,
      maxPages: 2,
    });

    expect(pages).toBe(2);
    expect(truncated).toBe(true);
    expect(statements).toHaveLength(20);
  });

  it("s'arrête sur une page vide", async () => {
    etat.totalOfPages = 9;
    etat.pageVide = 2;
    const { statements, pages, truncated } = await fetchAllPayoutStatements({
      size: 10,
      maxPages: 5,
    });

    expect(pages).toBe(2);
    expect(truncated).toBe(false);
    expect(statements).toHaveLength(10);
  });

  it("transmet la borne de création", async () => {
    await fetchAllPayoutStatements({
      createdAfter: "2026-09-06",
      currency: "LOCAL",
      size: 100,
      maxPages: 1,
    });

    expect(appels[0]?.params.createdAfter).toBe("2026-09-06");
    expect(appels[0]?.params.currency).toBe("LOCAL");
  });

  it("ne dépasse jamais la limite de protection du quota", async () => {
    etat.totalOfPages = 99;
    await fetchAllPayoutStatements({ size: 10, maxPages: 50 });
    // La limite de protection est ramenée à 20 pages maximum.
    expect(appels.length).toBeLessThanOrEqual(20);
  });
});
