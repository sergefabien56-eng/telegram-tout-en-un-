import { describe, expect, it } from "vitest";
import {
  coversInstant,
  hasCompleteCoverage,
  lastAttemptFailed,
  readCoverage,
  recordCoverage,
} from "@/lib/sync-coverage";

/**
 * COUVERTURE DE LA COPIE LOCALE — la règle qui empêche les fausses alertes.
 *
 * **Le problème résolu.** Quand Jumia renvoie une donnée absente de la base,
 * deux lectures sont possibles : la donnée n'a jamais été enregistrée, ou
 * elle n'a pas encore été relue. La seconde est la plus fréquente — et c'est
 * elle qui produisait l'alerte quotidienne « relevé absent de la base » sur
 * des relevés qui existaient bel et bien chez Jumia.
 *
 * Une absence n'est donc **prouvée** que si la copie locale était complète
 * sur la période, au moment où la donnée a été créée.
 */

describe("couverture de la copie locale", () => {
  it("lit une trace valide", () => {
    const couverture = readCoverage({
      statements: {
        complete: { at: "2026-11-25T00:00:00.000Z", windowStart: "2026-09-01T00:00:00.000Z" },
        lastAttempt: { at: "2026-11-25T00:00:00.000Z", status: "ok" },
      },
    });

    expect(couverture.statements?.complete?.at).toBe("2026-11-25T00:00:00.000Z");
    expect(couverture.statements?.lastAttempt?.status).toBe("ok");
  });

  it("traite une trace illisible comme une absence de couverture", () => {
    // Une trace corrompue ne prouve **jamais** une absence.
    expect(readCoverage(null)).toEqual({});
    expect(readCoverage("n'importe quoi")).toEqual({});
    expect(readCoverage({ statements: { complete: { at: "pas une date" } } }).statements).toBeUndefined();
    expect(hasCompleteCoverage(readCoverage({ statements: "bruit" }), "statements")).toBe(false);
  });

  it("enregistre une relecture complète et couvre la fenêtre relue", () => {
    const debut = new Date("2026-09-06T00:00:00.000Z");
    const couverture = recordCoverage(undefined, {
      domain: "statements",
      status: "ok",
      at: new Date("2026-11-25T00:00:00.000Z"),
      windowStart: debut,
    });

    expect(couverture.statements?.complete?.at).toBe("2026-11-25T00:00:00.000Z");
    expect(couverture.statements?.complete?.windowStart).toBe("2026-09-06T00:00:00.000Z");
    expect(hasCompleteCoverage(couverture, "statements")).toBe(true);
  });

  it("n'avance PAS la couverture quand la lecture est tronquée", () => {
    const premiere = recordCoverage(undefined, {
      domain: "orders",
      status: "ok",
      at: new Date("2026-11-20T00:00:00.000Z"),
      windowStart: new Date("2026-11-13T00:00:00.000Z"),
    });
    const tronquee = recordCoverage(premiere, {
      domain: "orders",
      status: "partial",
      at: new Date("2026-11-25T00:00:00.000Z"),
      windowStart: new Date("2026-11-18T00:00:00.000Z"),
    });

    // La copie n'est plus complète : la dernière relecture **complète**
    // reste la référence.
    expect(tronquee.orders?.complete?.at).toBe("2026-11-20T00:00:00.000Z");
    expect(tronquee.orders?.lastAttempt?.status).toBe("partial");
  });

  it("n'avance PAS la couverture quand la relecture échoue", () => {
    const premiere = recordCoverage(undefined, {
      domain: "orders",
      status: "ok",
      at: new Date("2026-11-20T00:00:00.000Z"),
      windowStart: new Date("2026-11-13T00:00:00.000Z"),
    });
    const enEchec = recordCoverage(premiere, {
      domain: "orders",
      status: "error",
      reason: "Jumia a refusé la lecture.",
    });

    expect(enEchec.orders?.complete?.at).toBe("2026-11-20T00:00:00.000Z");
    expect(enEchec.orders?.lastAttempt?.status).toBe("error");
    expect(lastAttemptFailed(enEchec, "orders").failed).toBe(true);
    expect(lastAttemptFailed(enEchec, "orders").reason).toContain("refusé");
  });

  it("couvre un instant situé dans la fenêtre relue", () => {
    const couverture = recordCoverage(undefined, {
      domain: "statements",
      status: "ok",
      at: new Date("2026-11-25T00:00:00.000Z"),
      windowStart: new Date("2026-09-06T00:00:00.000Z"),
    });

    expect(coversInstant(couverture, "statements", new Date("2026-11-20T00:00:00.000Z"))).toBe(true);
    expect(coversInstant(couverture, "statements", new Date("2026-09-06T00:00:00.000Z"))).toBe(true);
  });

  it("ne couvre ni ce qui précède la fenêtre, ni ce qui la dépasse", () => {
    const couverture = recordCoverage(undefined, {
      domain: "statements",
      status: "ok",
      at: new Date("2026-11-25T00:00:00.000Z"),
      windowStart: new Date("2026-09-06T00:00:00.000Z"),
    });

    // Créé avant la fenêtre relue : la copie ne dit rien de cette période.
    expect(coversInstant(couverture, "statements", new Date("2026-08-01T00:00:00.000Z"))).toBe(false);
    // Créé après la dernière relecture : la copie est simplement en retard.
    expect(coversInstant(couverture, "statements", new Date("2026-11-26T00:00:00.000Z"))).toBe(false);
    // Date illisible : aucune conclusion.
    expect(coversInstant(couverture, "statements", null)).toBe(false);
  });

  it("ne couvre rien sans relecture complète", () => {
    const couverture = recordCoverage(undefined, {
      domain: "statements",
      status: "error",
      reason: "réseau indisponible",
    });

    expect(coversInstant(couverture, "statements", new Date("2026-11-20T00:00:00.000Z"))).toBe(false);
    expect(hasCompleteCoverage(couverture, "statements")).toBe(false);
  });

  it("couvre une donnée relue par la fenêtre de mise à jour", () => {
    // `/orders` se lit en deux requêtes : la création, puis la mise à jour.
    // Une commande plus ancienne que la fenêtre de création, mais modifiée
    // depuis la dernière relecture, est donc elle aussi couverte.
    const couverture = recordCoverage(undefined, {
      domain: "orders",
      status: "ok",
      at: new Date("2026-11-25T12:00:00.000Z"),
      windowStart: new Date("2026-11-18T00:00:00.000Z"),
      updateWindow: { from: new Date("2026-11-20T00:00:00.000Z"), to: new Date("2026-11-25T00:00:00.000Z") },
    });

    // Créée bien avant la fenêtre de création : la date de création ne
    // suffit pas…
    expect(
      coversInstant(couverture, "orders", new Date("2026-09-01T00:00:00.000Z")),
    ).toBe(false);
    // …mais la date de mise à jour, si elle tombe dans la fenêtre relue.
    expect(
      coversInstant(
        couverture,
        "orders",
        new Date("2026-09-01T00:00:00.000Z"),
        new Date("2026-11-22T00:00:00.000Z"),
      ),
    ).toBe(true);
  });

  it("suit chaque domaine séparément", () => {
    const couverture = recordCoverage(
      recordCoverage(undefined, {
        domain: "orders",
        status: "ok",
        at: new Date("2026-11-25T00:00:00.000Z"),
        windowStart: new Date("2026-11-18T00:00:00.000Z"),
      }),
      {
        domain: "statements",
        status: "ok",
        at: new Date("2026-11-25T00:00:01.000Z"),
        windowStart: new Date("2026-09-06T00:00:00.000Z"),
      },
    );

    expect(hasCompleteCoverage(couverture, "orders")).toBe(true);
    expect(hasCompleteCoverage(couverture, "statements")).toBe(true);
    expect(hasCompleteCoverage(couverture, "catalog")).toBe(false);
  });
});
