import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ROUTES PLANIFIÉES — le statut HTTP est le verdict métier.
 *
 * **Pourquoi ce test existe.** Une route qui répond « 200 » quoi qu'il
 * arrive est une route qui ne contrôle rien : la tâche planifiée journalise
 * « succès » alors que la relecture n'a rien fait, ou que la cohérence
 * constatait un écart. C'était exactement ce qui rendait l'automatisation
 * silencieusement inerte.
 *
 * Ces tests ne contactent **jamais** Jumia ni la base : le contrôle de
 * cohérence est simulé.
 */

const boutiques = vi.hoisted(() => [] as { id: string; name: string }[]);

vi.mock("@/db", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: async () => boutiques,
      }),
    }),
  }),
  schema: {
    shops: {
      id: { name: "id" },
      name: { name: "name" },
      jumiaAccountId: { name: "jumia_account_id" },
    },
  },
}));

vi.mock("@/lib/cron-auth", () => ({
  cronAuthConfigured: () => true,
  isAuthorizedCronRequest: () => true,
}));

const controle = vi.hoisted(() => ({
  resultat: {
    status: "coherent",
    anomalies: [] as { code: string; severity: string }[],
    financials: { unqualified: 0 },
    ordersProof: { unqualified: 0 },
  } as Record<string, unknown>,
}));

vi.mock("@/lib/coherence", () => ({
  checkShopCoherence: async () => controle.resultat,
}));

vi.mock("@/lib/coherence-history", () => ({
  recordCoherenceSnapshot: async () => undefined,
  coherenceHistory: async () => new Map(),
  detectDrift: () => null,
}));

vi.mock("@/lib/coherence-alerts", () => ({
  alertCoherenceIssues: async () => [],
}));

vi.mock("@/lib/audit", () => ({
  audit: async () => undefined,
}));

import { POST as coherencePOST } from "@/app/api/cron/coherence/route";

const AUTORISE = new Request("https://exemple.test/api/cron/coherence", { method: "POST" });

describe("route planifiée de cohérence", () => {
  beforeEach(() => {
    boutiques.length = 0;
    boutiques.push({ id: "b1", name: "Boutique 1" });
    controle.resultat = {
      status: "coherent",
      anomalies: [],
      financials: { unqualified: 0 },
      ordersProof: { unqualified: 0 },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("répond 200 quand toutes les boutiques sont cohérentes", async () => {
    const reponse = await coherencePOST(AUTORISE);
    expect(reponse.status).toBe(200);
    const corps = (await reponse.json()) as { ok: boolean; data: { ecarts: number } };
    expect(corps.ok).toBe(true);
    expect(corps.data.ecarts).toBe(0);
  });

  it("répond 409 quand un écart est prouvé", async () => {
    controle.resultat = {
      status: "ecart",
      anomalies: [{ code: "releve_manquant", severity: "critique" }],
      financials: { unqualified: 0 },
      ordersProof: { unqualified: 0 },
    };

    const reponse = await coherencePOST(AUTORISE);
    expect(reponse.status).toBe(409);
    const corps = (await reponse.json()) as { ok: boolean; data: { ecarts: number } };
    expect(corps.ok).toBe(false);
    expect(corps.data.ecarts).toBe(1);
  });

  it("répond 503 quand la lecture distante est impossible", async () => {
    controle.resultat = {
      status: "indisponible",
      anomalies: [],
      financials: null,
      ordersProof: null,
    };

    const reponse = await coherencePOST(AUTORISE);
    expect(reponse.status).toBe(503);
    const corps = (await reponse.json()) as { ok: boolean; data: { indisponibles: number } };
    expect(corps.ok).toBe(false);
    expect(corps.data.indisponibles).toBe(1);
  });

  it("ne confond pas une absence non qualifiée avec un écart", async () => {
    // Une absence **non qualifiable** ne prouve rien : la boutique reste
    // cohérente et la tâche planifiée ne doit pas échouer.
    controle.resultat = {
      status: "coherent",
      anomalies: [{ code: "absence_non_qualifiable", severity: "information" }],
      financials: { unqualified: 1 },
      ordersProof: { unqualified: 0 },
    };

    const reponse = await coherencePOST(AUTORISE);
    expect(reponse.status).toBe(200);
    const corps = (await reponse.json()) as {
      data: { results: { absencesNonQualifiees: number }[] };
    };
    expect(corps.data.results[0]?.absencesNonQualifiees).toBe(1);
  });
});
