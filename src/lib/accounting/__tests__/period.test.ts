import { describe, expect, it } from "vitest";
import { monthKey, monthsOf, parsePeriod, periodLabel } from "@/lib/accounting/period";

/**
 * Tests des périodes comptables.
 *
 * Une période est un mois civil : elle commence le 1er et finit avant le 1er
 * du mois suivant. Toute période illisible est refusée, jamais approximée.
 */

describe("période", () => {
  it("lit une période bien formée", () => {
    const period = parsePeriod("2026-11");
    expect(period).not.toBeNull();
    expect(period?.from.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(period?.toExclusive.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(period?.label).toBe("novembre 2026");
  });

  it("refuse une période illisible", () => {
    expect(parsePeriod("2026-13")).toBeNull();
    expect(parsePeriod("2026")).toBeNull();
    expect(parsePeriod("novembre")).toBeNull();
    expect(parsePeriod("")).toBeNull();
    expect(parsePeriod(null)).toBeNull();
  });

  it("donne la clé d'un instant", () => {
    expect(monthKey(new Date("2026-11-12T23:30:00.000Z"))).toBe("2026-11");
    expect(monthKey(new Date("2026-01-01T00:00:00.000Z"))).toBe("2026-01");
  });

  it("liste les mois couverts, du plus ancien au plus récent", () => {
    const months = monthsOf([
      new Date("2026-11-12T00:00:00.000Z"),
      new Date("2026-09-01T00:00:00.000Z"),
      new Date("2026-11-30T00:00:00.000Z"),
    ]);
    expect(months).toEqual(["2026-09", "2026-11"]);
  });

  it("libelle une période", () => {
    expect(periodLabel("2026-01")).toBe("janvier 2026");
    expect(periodLabel("pas une période")).toBe("pas une période");
  });
});
