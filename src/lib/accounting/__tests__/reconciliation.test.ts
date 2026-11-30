import { describe, expect, it } from "vitest";
import {
  compareRevenueCoverage,
  fingerprint,
  payoutStatus,
  reconcile,
  reconcileStatement,
} from "@/lib/accounting/reconciliation";
import type { OutflowForReconciliation, StatementForReconciliation } from "@/lib/accounting/types";

/**
 * Tests du moteur de rapprochement.
 *
 * Le moteur est pur : ces tests n'ont besoin ni base, ni réseau. Ils fixent
 * les règles qui doivent rester vraies — déterminisme, honesty des statuts,
 * et absence de faux rapprochements.
 */

function statement(
  overrides: Partial<StatementForReconciliation> = {},
): StatementForReconciliation {
  return {
    id: "st-1",
    statementNumber: "PS260831CI5ZDNK",
    currency: "XOF",
    openingBalanceMinor: 0,
    itemRevenueMinor: 70_586,
    shipmentFeeMinor: -5_000,
    feesTotalMinor: -23_565,
    otherRevenueMinor: 0,
    refundsMinor: 0,
    closingBalanceMinor: 47_021,
    payoutAmountMinor: 47_021,
    paid: true,
    paymentReference: "17818595780",
    date: new Date("2026-08-31T02:17:33.000Z"),
    ...overrides,
  };
}

function outflow(overrides: Partial<OutflowForReconciliation> = {}): OutflowForReconciliation {
  return {
    kind: "depense",
    id: "ex-1",
    label: "Carburant",
    detail: null,
    amountMinor: 10_000,
    currency: "XOF",
    date: new Date("2026-09-02T00:00:00.000Z"),
    ...overrides,
  };
}

describe("statut d'un versement", () => {
  it("rapproche un versement égal à la clôture", () => {
    expect(payoutStatus(47_021, 47_021, true)).toBe("rapproche");
  });

  it("signale un versement partiel", () => {
    expect(payoutStatus(47_021, 20_000, true)).toBe("partiel");
  });

  it("signale un versement supérieur à la clôture", () => {
    expect(payoutStatus(47_021, 50_000, true)).toBe("surverse");
  });

  it("signale un relevé marqué payé sans montant", () => {
    expect(payoutStatus(47_021, null, true)).toBe("verse_nul");
  });

  it("signale un relevé non versé", () => {
    expect(payoutStatus(47_021, 0, false)).toBe("non_verse");
  });

  it("distingue une clôture négative d'un relevé non versé", () => {
    // Une clôture négative est retenue par Jumia : rien n'est attendu.
    expect(payoutStatus(-1_000, 0, true)).toBe("cloture_negative");
    expect(payoutStatus(-1_000, 0, false)).toBe("cloture_negative");
    // Une clôture positive non versée reste un relevé en attente.
    expect(payoutStatus(1_000, 0, false)).toBe("non_verse");
  });
});

describe("contrôles d'un relevé", () => {
  it("recompose les sous-totaux depuis les colonnes enregistrées", () => {
    const result = reconcileStatement(statement());
    expect(result.subtotal1Minor).toBe(70_586 - 23_565);
    expect(result.subtotal2Minor).toBe(70_586 - 23_565);
    expect(result.closingGapMinor).toBe(47_021 - (0 + 70_586 - 23_565));
  });

  it("ne remplace jamais la clôture publiée par un calcul", () => {
    // La clôture de Jumia fait foi : l'écart est signalé, pas absorbé.
    const result = reconcileStatement(statement({ closingBalanceMinor: 47_020 }));
    expect(result.closingMinor).toBe(47_020);
    expect(result.closingGapMinor).toBe(-1);
  });

  it("ajoute les remboursements au sous-total 2", () => {
    const result = reconcileStatement(statement({ refundsMinor: -3_700 }));
    expect(result.subtotal2Minor).toBe(70_586 - 23_565 - 3_700);
  });
});

describe("rapprochement de trésorerie", () => {
  it("couvre une sortie par le versement le plus ancien", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [
        statement({ id: "a", statementNumber: "PS-A", payoutAmountMinor: 30_000 }),
        statement({
          id: "b",
          statementNumber: "PS-B",
          payoutAmountMinor: 50_000,
          date: new Date("2026-09-07T02:00:00.000Z"),
        }),
      ],
      outflows: [outflow({ amountMinor: 10_000 })],
    });

    expect(result.outflows[0]?.status).toBe("rapproche");
    expect(result.outflows[0]?.coveredMinor).toBe(10_000);
    expect(result.outflows[0]?.allocations).toHaveLength(1);
    expect(result.outflows[0]?.allocations[0]?.statementNumber).toBe("PS-A");
    expect(result.totals.inflowMinor).toBe(80_000);
    expect(result.totals.coveredMinor).toBe(10_000);
    expect(result.totals.surplusMinor).toBe(70_000);
  });

  it("consomme les versements dans l'ordre des dates", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [
        statement({
          id: "b",
          statementNumber: "PS-B",
          payoutAmountMinor: 50_000,
          date: new Date("2026-09-07T02:00:00.000Z"),
        }),
        statement({ id: "a", statementNumber: "PS-A", payoutAmountMinor: 30_000 }),
      ],
      outflows: [outflow({ amountMinor: 10_000 })],
    });

    // PS-A (31/08) est le plus ancien malgré l'ordre d'entrée : l'ordre des
    // dates prime, et l'ordre d'arrivée n'a aucun effet.
    expect(result.outflows[0]?.allocations[0]?.statementNumber).toBe("PS-A");
  });

  it("coupe une sortie entre deux versements", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [
        statement({ id: "a", statementNumber: "PS-A", payoutAmountMinor: 5_000 }),
        statement({
          id: "b",
          statementNumber: "PS-B",
          payoutAmountMinor: 50_000,
          date: new Date("2026-09-07T02:00:00.000Z"),
        }),
      ],
      outflows: [outflow({ amountMinor: 10_000 })],
    });

    const matched = result.outflows[0];
    expect(matched?.status).toBe("rapproche");
    expect(matched?.allocations).toHaveLength(2);
    expect(matched?.allocations[0]?.amountMinor).toBe(5_000);
    expect(matched?.allocations[1]?.amountMinor).toBe(5_000);
    expect(matched?.uncoveredMinor).toBe(0);
  });

  it("déclare une sortie non couverte quand aucun versement n'est disponible", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [statement({ payoutAmountMinor: 0, paid: false })],
      outflows: [outflow({ amountMinor: 10_000 })],
    });

    expect(result.outflows[0]?.status).toBe("non_rapproche");
    expect(result.outflows[0]?.uncoveredMinor).toBe(10_000);
    expect(result.outflows[0]?.allocations).toHaveLength(0);
    expect(result.totals.inflowMinor).toBe(0);
  });

  it("déclare une sortie partiellement couverte", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [statement({ payoutAmountMinor: 4_000 })],
      outflows: [outflow({ amountMinor: 10_000 })],
    });

    expect(result.outflows[0]?.status).toBe("partiel");
    expect(result.outflows[0]?.coveredMinor).toBe(4_000);
    expect(result.outflows[0]?.uncoveredMinor).toBe(6_000);
  });

  it("n'utilise pas les versements d'une autre devise", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [statement({ currency: "EUR", payoutAmountMinor: 10_000 })],
      outflows: [outflow({ amountMinor: 10_000 })],
    });

    expect(result.totals.inflowMinor).toBe(0);
    expect(result.outflows[0]?.status).toBe("non_rapproche");
    expect(result.excluded).toHaveLength(1);
    expect(result.excluded[0]?.reason).toContain("Devise");
  });

  it("n'utilise pas les sorties d'une autre devise", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [statement({ payoutAmountMinor: 10_000 })],
      outflows: [outflow({ currency: "EUR", amountMinor: 10_000 })],
    });

    expect(result.totals.outflowMinor).toBe(0);
    expect(result.excluded).toHaveLength(1);
    expect(result.excluded[0]?.kind).toBe("depense");
  });

  it("calcule le solde de trésorerie à partir des versements reçus", () => {
    const result = reconcile({
      currency: "XOF",
      statements: [statement({ payoutAmountMinor: 47_021 })],
      outflows: [outflow({ amountMinor: 7_000 }), outflow({ id: "ex-2", amountMinor: 3_000 })],
    });

    expect(result.totals.balanceMinor).toBe(47_021 - 10_000);
  });
});

describe("déterminisme", () => {
  const input = {
    currency: "XOF",
    statements: [
      statement({ id: "b", statementNumber: "PS-B", date: new Date("2026-09-07T02:00:00.000Z") }),
      statement({ id: "a", statementNumber: "PS-A" }),
    ],
    outflows: [
      outflow({ id: "ex-2", label: "Emballage", date: new Date("2026-09-09T00:00:00.000Z") }),
      outflow({ id: "ex-1" }),
    ],
  };

  it("donne le même résultat à entrées égales", () => {
    expect(fingerprint(input)).toBe(fingerprint({ ...input }));
    expect(reconcile(input).fingerprint).toBe(reconcile(input).fingerprint);
  });

  it("ne dépend pas de l'ordre des tableaux d'entrée", () => {
    const melange = {
      currency: input.currency,
      statements: [...input.statements].reverse(),
      outflows: [...input.outflows].reverse(),
    };
    expect(fingerprint(melange)).toBe(fingerprint(input));
    expect(reconcile(melange).fingerprint).toBe(reconcile(input).fingerprint);
  });

  it("change dès qu'une donnée change", () => {
    const modifie = {
      ...input,
      outflows: [{ ...input.outflows[0]!, amountMinor: 10_001 }, input.outflows[1]!],
    };
    expect(fingerprint(modifie)).not.toBe(fingerprint(input));
  });

  it("range les sorties par date, puis par identifiant", () => {
    const result = reconcile(input);
    const dates = result.outflows.map((outflow) => outflow.date.getTime());
    expect([...dates].sort((a, b) => a - b)).toEqual(dates);
  });
});

describe("contrôle de périmètre", () => {
  it("ne présente l'écart que comme un écart de périmètre", () => {
    const coverage = compareRevenueCoverage(536_272, { revenueMinor: 578_139, orderCount: 130 });
    expect(coverage.gapMinor).toBe(41_867);
    expect(coverage.note).toContain("n'est pas une créance");
  });
});
