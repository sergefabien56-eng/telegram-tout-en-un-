import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";

/**
 * Relecture automatique d'une boutique — les relevés compris.
 *
 * **Pourquoi ce test existe.** La relecture automatique ne relisait que les
 * commandes. Les relevés de versement, eux, restaient figés depuis la
 * dernière synchronisation manuelle : le contrôle de cohérence constatait
 * alors « relevé absent de la base » et « statut de paiement divergent »
 * alors que la donnée existait bel et bien chez Jumia. C'était une
 * **fausse alerte quotidienne** pour le vendeur.
 *
 * Ces tests ne contactent **jamais** l'API Jumia : ils vérifient que les
 * deux lectures sont enchaînées, dans le bon ordre, et qu'un échec de l'une
 * n'empêche pas l'autre.
 */
const lectures = vi.hoisted(() => ({
  commandes: vi.fn(),
  releves: vi.fn(),
  catalogue: vi.fn(),
}));

vi.mock("@/lib/orders-sync", () => ({
  syncShopOrders: (params: unknown) => lectures.commandes(params),
}));

vi.mock("@/lib/payments-sync", () => ({
  syncShopPayments: (params: unknown) => lectures.releves(params),
}));

vi.mock("@/lib/catalog-sync", () => ({
  syncShopCatalog: (params: unknown) => lectures.catalogue(params),
}));

import { relireBoutique } from "@/lib/auto-sync";

describe("relecture automatique d'une boutique", () => {
  const boutiqueId = "22222222-2222-2222-2222-222222222222";
  let proprietaireId = "";

  beforeEach(async () => {
    lectures.commandes.mockReset();
    lectures.releves.mockReset();
    lectures.catalogue.mockReset();
    lectures.commandes.mockResolvedValue({ ok: true });
    lectures.releves.mockResolvedValue({ ok: true, inserted: 0, updated: 0 });
    lectures.catalogue.mockResolvedValue({ ok: true, products: 0 });

    // La boutique doit appartenir à un utilisateur réel : la clé étrangère
    // l'exige. On reprend donc un propriétaire déjà présent en base.
    const proprietaire = (
      await getDb().select({ id: schema.users.id }).from(schema.users).limit(1)
    )[0];
    if (!proprietaire) throw new Error("aucun utilisateur en base");
    proprietaireId = proprietaire.id;

    await getDb()
      .insert(schema.shops)
      .values({
        id: boutiqueId,
        name: "RELECTURE-TEST",
        platform: "jumia",
        externalShopId: "RELECTURE-TEST",
        country: "CI",
        currency: "XOF",
        ownerUserId: proprietaire.id,
        remoteShopId: "remote-relecture",
      })
      .onConflictDoNothing();
  });

  afterEach(async () => {
    await getDb().delete(schema.shops).where(eq(schema.shops.id, boutiqueId));
  });

  it("relit les commandes ET les relevés", async () => {
    await relireBoutique(proprietaireId, boutiqueId);

    expect(lectures.commandes).toHaveBeenCalledTimes(1);
    expect(lectures.releves).toHaveBeenCalledTimes(1);
  });

  it("relit les relevés après les commandes", async () => {
    const ordre: string[] = [];
    lectures.commandes.mockImplementation(async () => {
      ordre.push("commandes");
      return { ok: true };
    });
    lectures.releves.mockImplementation(async () => {
      ordre.push("releves");
      return { ok: true };
    });

    await relireBoutique(proprietaireId, boutiqueId);

    expect(ordre).toEqual(["commandes", "releves"]);
  });

  it("passe le propriétaire de la boutique aux deux lectures", async () => {
    await relireBoutique(proprietaireId, boutiqueId);

    expect(lectures.commandes.mock.calls[0]?.[0]).toMatchObject({
      userId: proprietaireId,
      shopId: boutiqueId,
    });
    expect(lectures.releves.mock.calls[0]?.[0]).toMatchObject({
      userId: proprietaireId,
      shopId: boutiqueId,
    });
  });

  it("relit les relevés au nom du propriétaire, pas de celui qui déclenche", async () => {
    // Un gestionnaire peut déclencher la relecture : la lecture des relevés
    // reste réservée au propriétaire de la boutique.
    await relireBoutique("gestionnaire-quelconque", boutiqueId);

    expect(lectures.commandes.mock.calls[0]?.[0]).toMatchObject({
      userId: "gestionnaire-quelconque",
    });
    expect(lectures.releves.mock.calls[0]?.[0]).toMatchObject({
      userId: proprietaireId,
    });
  });

  it("ne laisse pas un échec des relevés annuler la relecture des commandes", async () => {
    lectures.releves.mockRejectedValue(new Error("Jumia a refusé la lecture."));

    const resultat = await relireBoutique(proprietaireId, boutiqueId);

    // La lecture des commandes a bien eu lieu, et l'échec des relevés est
    // signalé sans faire échouer l'ensemble.
    expect(lectures.commandes).toHaveBeenCalledTimes(1);
    expect(resultat.commandes.ok).toBe(true);
    expect(resultat.releves.ok).toBe(false);
    expect(resultat.ok).toBe(false);
  });

  it("ne présente jamais comme réussie une relecture de commandes échouée", async () => {
    // `syncShopOrders` signale certains échecs en **retournant**
    // `{ ok: false, reason }` au lieu de lever une exception. Sans contrôle
    // explicite, cette relecture était présentée comme réussie : c'est le
    // faux vert qui a laissé les relevés financiers en retard.
    lectures.commandes.mockResolvedValue({
      ok: false,
      reason: "Une synchronisation est déjà en cours pour cette boutique.",
    });

    const resultat = await relireBoutique(proprietaireId, boutiqueId);

    expect(resultat.commandes.ok).toBe(false);
    expect(resultat.ok).toBe(false);
  });

  it("n'enchaîne pas les relevés quand la relecture des commandes a échoué", async () => {
    lectures.commandes.mockResolvedValue({ ok: false, reason: "Compte vendeur absent." });

    await relireBoutique(proprietaireId, boutiqueId);

    // Relire les relevés après un échec des commandes n'aurait aucun sens :
    // les deux lectures partagent le même verrou et le même compte vendeur.
    expect(lectures.releves).not.toHaveBeenCalled();
  });

  it("ne présente jamais comme réussie une relecture de commandes qui a levé", async () => {
    lectures.commandes.mockRejectedValue(new Error("Jumia a refusé la lecture."));

    const resultat = await relireBoutique(proprietaireId, boutiqueId);

    expect(resultat.commandes.ok).toBe(false);
    expect(resultat.ok).toBe(false);
  });

  it("signale la réussite quand les deux lectures aboutissent", async () => {
    const resultat = await relireBoutique(proprietaireId, boutiqueId);

    expect(resultat.commandes.ok).toBe(true);
    expect(resultat.releves.ok).toBe(true);
    expect(resultat.ok).toBe(true);
  });

  it("relit le catalogue seulement quand on le demande", async () => {
    lectures.catalogue.mockResolvedValue({ ok: true, products: 3 });

    const resultat = await relireBoutique(proprietaireId, boutiqueId, { catalogue: true });

    expect(lectures.catalogue).toHaveBeenCalledTimes(1);
    expect(resultat.catalogue.ok).toBe(true);
    // Un catalogue en échec ne rend pas fausse une relecture financière
    // réussie : il est **rapporté**, pas confondu.
    expect(resultat.ok).toBe(true);
  });

  it("n'engage pas la relecture financière quand le catalogue échoue", async () => {
    lectures.catalogue.mockResolvedValue({ ok: false, reason: "Catalogue indisponible." });

    const resultat = await relireBoutique(proprietaireId, boutiqueId, { catalogue: true });

    expect(resultat.catalogue.ok).toBe(false);
    expect(resultat.catalogue.reason).toContain("indisponible");
    expect(resultat.commandes.ok).toBe(true);
    expect(resultat.releves.ok).toBe(true);
  });
});
