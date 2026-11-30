import { describe, expect, it } from "vitest";
import {
  summarizePurchasePrices,
  variantMargin,
  type VariantPriceRow,
} from "@/lib/accounting/prices";

/**
 * Tests de la couverture des prix d'achat.
 *
 * Règle du projet : un prix d'achat absent est **signalé**, jamais remplacé
 * par un zéro. Une marge sans prix d'achat n'est pas une marge à 100 % :
 * elle n'existe pas.
 */

function variant(overrides: Partial<VariantPriceRow> = {}): VariantPriceRow {
  return {
    id: "v-1",
    sellerSku: "KS-1",
    variationName: null,
    productName: "Sac kraft",
    currency: "XOF",
    priceMinor: 5_000,
    salePriceMinor: null,
    purchasePriceMinor: null,
    stockGlobal: 10,
    ...overrides,
  };
}

describe("couverture des prix d'achat", () => {
  it("compte les prix d'achat manquants", () => {
    const summary = summarizePurchasePrices([
      variant({ id: "a" }),
      variant({ id: "b", purchasePriceMinor: 3_000 }),
      variant({ id: "c", purchasePriceMinor: 1_500 }),
    ]);
    expect(summary.total).toBe(3);
    expect(summary.withPurchasePrice).toBe(2);
    expect(summary.missing).toBe(1);
  });

  it("ne calcule aucune marge sans prix d'achat", () => {
    const summary = summarizePurchasePrices([variant({ id: "a" }), variant({ id: "b" })]);
    expect(summary.marginAvailable).toBe(0);
    expect(summary.marginRateBp).toBeNull();
    expect(summary.averageMarginMinor).toBeNull();
  });

  it("calcule la marge quand prix de vente et prix d'achat sont présents", () => {
    const summary = summarizePurchasePrices([
      variant({ id: "a", priceMinor: 10_000, purchasePriceMinor: 6_000 }),
      variant({ id: "b", priceMinor: 10_000, purchasePriceMinor: 8_000 }),
    ]);
    // Marge pondérée : (4 000 + 2 000) / 20 000 = 30 %.
    expect(summary.marginAvailable).toBe(2);
    expect(summary.marginRateBp).toBe(3_000);
    expect(summary.averageMarginMinor).toBe(3_000);
  });

  it("privilégie le prix promo pour le prix de vente", () => {
    const summary = summarizePurchasePrices([
      variant({ id: "a", priceMinor: 10_000, salePriceMinor: 8_000, purchasePriceMinor: 6_000 }),
    ]);
    expect(summary.marginRateBp).toBe(2_500);
  });

  it("ignore une variante sans prix de vente", () => {
    const summary = summarizePurchasePrices([
      variant({ id: "a", priceMinor: null, salePriceMinor: null, purchasePriceMinor: 1_000 }),
    ]);
    expect(summary.withPurchasePrice).toBe(1);
    expect(summary.marginAvailable).toBe(0);
    expect(summary.marginRateBp).toBeNull();
  });

  it("calcule la marge unitaire d'une déclinaison", () => {
    expect(variantMargin(variant({ priceMinor: 10_000, purchasePriceMinor: 6_000 }))).toBe(4_000);
    expect(variantMargin(variant({ purchasePriceMinor: null }))).toBeNull();
    expect(variantMargin(variant({ priceMinor: null, purchasePriceMinor: 1_000 }))).toBeNull();
  });
});
