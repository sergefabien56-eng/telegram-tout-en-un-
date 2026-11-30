import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  listAccountSessions,
  readAccountOverview,
  revokeAccountSession,
  updateDisplayName,
} from "@/lib/account";
import { hashPassword } from "@/lib/password";

/**
 * RÉGLAGES DU COMPTE — identité et sessions (base réelle).
 *
 * La page Paramètres repose sur deux promesses : le nom affiché est
 * **enregistré sur le compte**, et une session fermée ne l'est plus. Ce
 * test les vérifie sur la base :
 *
 * - le nom affiché est bien celui du compte, et il suit la modification ;
 * - les sessions listées sont celles du compte, jamais celles d'un autre ;
 * - révoquer une session la retire de la liste ;
 * - révoquer la session d'un autre compte échoue.
 */
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("réglages du compte (base réelle)", () => {
  const suffix = Date.now();
  let userId = "";
  let autreUserId = "";

  async function creerUtilisateur(prefixe: string) {
    const db = getDb();
    const [row] = await db
      .insert(schema.users)
      .values({
        email: `${prefixe}-${suffix}@exemple.ci`,
        passwordHash: hashPassword("MotDePasse123"),
        fullName: "Nom initial",
      })
      .returning({ id: schema.users.id });
    return row?.id ?? "";
  }

  async function creerSession(utilisateur: string, agent: string) {
    const db = getDb();
    const [row] = await db
      .insert(schema.sessions)
      .values({
        userId: utilisateur,
        tokenHash: `${agent}-${suffix}-${Math.random()}`,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        ip: "127.0.0.1",
        userAgent: agent,
      })
      .returning({ id: schema.sessions.id });
    return row?.id ?? "";
  }

  beforeAll(async () => {
    userId = await creerUtilisateur("compte-reglages");
    autreUserId = await creerUtilisateur("compte-reglages-autre");
  });

  afterAll(async () => {
    if (!userId) return;
    const db = getDb();
    // Les sessions partent avec le compte (cascade) : on ne supprime que les
    // comptes de test.
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    if (autreUserId) await db.delete(schema.users).where(eq(schema.users.id, autreUserId));
  });

  it("lit l'identité du compte et la suit après modification", async () => {
    const avant = await readAccountOverview(userId);
    expect(avant).toBeTruthy();
    expect(avant?.fullName).toBe("Nom initial");
    expect(avant?.email).toContain("@exemple.ci");
    expect(avant?.twoFactorEnabled).toBe(false);

    await updateDisplayName(userId, "Karim Traoré");

    const apres = await readAccountOverview(userId);
    expect(apres?.fullName).toBe("Karim Traoré");
  });

  it("ne liste que les sessions du compte", async () => {
    const mienne = await creerSession(userId, "Chrome");
    await creerSession(userId, "Firefox");
    const autre = await creerSession(autreUserId, "Chrome");

    const sessions = await listAccountSessions(userId);
    expect(sessions.length).toBeGreaterThanOrEqual(2);
    expect(sessions.some((session) => session.id === mienne)).toBe(true);
    // La session d'un autre compte n'apparaît jamais ici.
    expect(sessions.some((session) => session.id === autre)).toBe(false);
  });

  it("révoque une session du compte, et seulement celle-là", async () => {
    const mienne = await creerSession(userId, "Chrome");
    const autre = await creerSession(autreUserId, "Chrome");

    // Une session qui n'appartient pas au compte n'est pas révoquée.
    expect(await revokeAccountSession(userId, autre)).toBe(false);
    expect(await revokeAccountSession(userId, "00000000-0000-0000-0000-000000000000")).toBe(false);

    expect(await revokeAccountSession(userId, mienne)).toBe(true);
    expect((await listAccountSessions(userId)).some((session) => session.id === mienne)).toBe(false);

    // Révoquer deux fois ne change rien : la seconde fois, il n'y a plus rien.
    expect(await revokeAccountSession(userId, mienne)).toBe(false);
  });
});
