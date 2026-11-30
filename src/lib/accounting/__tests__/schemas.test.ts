import { describe, expect, it } from "vitest";
import {
  businessDateToInstant,
  expenseSchema,
  purchaseLineSchema,
  purchaseSchema,
} from "@/lib/accounting/schemas";

/**
 * Tests de validation des saisies comptables.
 *
 * Une saisie refusée vaut mieux qu'un montant faux : la validation est le
 * dernier rempart avant l'écriture en base.
 */

describe("dépense", () => {
  const valide = {
    label: "Carburant moto",
    category: "transport",
    amount: 5000,
    incurredAt: "2026-11-12",
    supplier: "Station Total",
    reference: "Reçu 4521",
    note: "",
  };

  it("accepte une dépense complète", () => {
    const parsed = expenseSchema.safeParse(valide);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.label).toBe("Carburant moto");
      expect(parsed.data.note).toBe(null);
    }
  });

  it("refuse un montant nul ou négatif", () => {
    expect(expenseSchema.safeParse({ ...valide, amount: 0 }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...valide, amount: -100 }).success).toBe(false);
  });

  it("refuse une date illisible", () => {
    expect(expenseSchema.safeParse({ ...valide, incurredAt: "12/11/2026" }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...valide, incurredAt: "2026-02-31" }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...valide, incurredAt: "2026-13-01" }).success).toBe(false);
  });

  it("refuse une catégorie inconnue", () => {
    expect(expenseSchema.safeParse({ ...valide, category: "banane" }).success).toBe(false);
  });

  it("refuse un intitulé vide", () => {
    expect(expenseSchema.safeParse({ ...valide, label: "   " }).success).toBe(false);
  });

  it("convertit une date métier en début de journée UTC", () => {
    const instant = businessDateToInstant("2026-11-12");
    expect(instant.toISOString()).toBe("2026-11-12T00:00:00.000Z");
  });
});

describe("achat", () => {
  const ligne = { description: "Sac kraft", quantity: 10, unitPrice: 350, sellerSku: "KS-12" };

  it("accepte un achat avec ses lignes", () => {
    const parsed = purchaseSchema.safeParse({
      supplierName: "Grossiste Abidjan",
      purchasedAt: "2026-11-12",
      reference: "BC n° 12",
      status: "received",
      note: "",
      lines: [ligne],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.lines).toHaveLength(1);
  });

  it("refuse un achat sans ligne", () => {
    const parsed = purchaseSchema.safeParse({
      supplierName: "Grossiste Abidjan",
      purchasedAt: "2026-11-12",
      lines: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("refuse un fournisseur vide", () => {
    const parsed = purchaseSchema.safeParse({
      supplierName: "  ",
      purchasedAt: "2026-11-12",
      lines: [ligne],
    });
    expect(parsed.success).toBe(false);
  });

  it("refuse un statut inconnu", () => {
    const parsed = purchaseSchema.safeParse({
      supplierName: "Grossiste",
      purchasedAt: "2026-11-12",
      status: "volé",
      lines: [ligne],
    });
    expect(parsed.success).toBe(false);
  });

  it("refuse une quantité nulle, négative ou fractionnaire", () => {
    expect(purchaseLineSchema.safeParse({ ...ligne, quantity: 0 }).success).toBe(false);
    expect(purchaseLineSchema.safeParse({ ...ligne, quantity: -2 }).success).toBe(false);
    expect(purchaseLineSchema.safeParse({ ...ligne, quantity: 1.5 }).success).toBe(false);
  });

  it("accepte un prix d'achat nul mais refuse un prix négatif", () => {
    expect(purchaseLineSchema.safeParse({ ...ligne, unitPrice: 0 }).success).toBe(true);
    expect(purchaseLineSchema.safeParse({ ...ligne, unitPrice: -1 }).success).toBe(false);
  });
});
