import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ROUTE PLANIFIÉE DE RELECTURE — la route attend le résultat.
 *
 * **Pourquoi ce test existe.** La routerespondait « 200 » avant même que
 * les relectures fussent terminées : la tâche planifiée journalisait
 * « succès » alors que rien n'avait été relu, ou que la relecture avait
 * échoué. Le statut HTTP doit maintenant **refléter** le résultat métier.
 */

const etat = vi.hoisted(() => ({
  boutiques: [] as { id: string; ownerUserId: string; name: string }[],
  resultat: {
    started: true,
    result: {
      ok: true,
      commandes: { ok: true },
      releves: { ok: true },
      catalogue: { ok: true, skipped: true },
    },
  } as Record<string, unknown>,
}));

vi.mock("@/lib/auto-sync", () => ({
  listAttachedShops: async () => etat.boutiques,
  autoSyncAllShops: async () => etat.resultat,
}));

vi.mock("@/lib/cron-auth", () => ({
  cronAuthConfigured: () => true,
  isAuthorizedCronRequest: () => true,
}));

vi.mock("@/lib/audit", () => ({
  audit: async () => undefined,
}));

import { POST as syncPOST } from "@/app/api/cron/sync/route";

const AUTORISE = new Request("https://exemple.test/api/cron/sync", { method: "POST" });

describe("route planifiée de relecture", () => {
  beforeEach(() => {
    etat.boutiques = [{ id: "b1", ownerUserId: "u1", name: "Boutique 1" }];
    etat.resultat = {
      started: true,
      result: {
        ok: true,
        commandes: { ok: true },
        releves: { ok: true },
        catalogue: { ok: true, skipped: true },
      },
    };
  });

  it("répond 200 quand toutes les relectures aboutissent", async () => {
    const reponse = await syncPOST(AUTORISE);
    expect(reponse.status).toBe(200);
    const corps = (await reponse.json()) as { ok: boolean; data: { relances: number } };
    expect(corps.ok).toBe(true);
    expect(corps.data.relances).toBe(1);
  });

  it("répond 409 quand une relecture a échoué", async () => {
    etat.resultat = {
      started: true,
      result: {
        ok: false,
        commandes: { ok: true },
        releves: { ok: false, reason: "Jumia a refusé la lecture." },
        catalogue: { ok: true, skipped: true },
      },
    };

    const reponse = await syncPOST(AUTORISE);
    expect(reponse.status).toBe(409);
    const corps = (await reponse.json()) as {
      ok: boolean;
      error: string;
      details: string[];
      data: { echecs: number };
    };
    expect(corps.ok).toBe(false);
    expect(corps.error).toContain("1 boutique");
    expect(corps.details[0]).toContain("refusé");
    expect(corps.data.echecs).toBe(1);
  });

  it("ne compte pas comme un échec une synchronisation déjà en cours", async () => {
    etat.resultat = { started: false, reason: "Synchronisation déjà en cours." };

    const reponse = await syncPOST(AUTORISE);
    expect(reponse.status).toBe(200);
    const corps = (await reponse.json()) as { data: { ignorees: number; echecs: number } };
    expect(corps.data.ignorees).toBe(1);
    expect(corps.data.echecs).toBe(0);
  });
});
