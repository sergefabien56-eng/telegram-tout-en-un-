import { getDb, schema } from "@/db";
import { sha256Hex } from "@/lib/crypto";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/cookies";
import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";

/**
 * Sessions serveur (R4) — le cookie ne contient qu'un jeton opaque ;
 * seule son empreinte SHA-256 est stockée en base.
 */
export async function createSession(userId: string, ip: string | null, userAgent: string | null) {
  const db = getDb();
  const token = crypto.randomUUID() + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  await db.insert(schema.sessions).values({
    userId,
    tokenHash: sha256Hex(token),
    expiresAt,
    ip,
    userAgent,
  });

  return { token, expiresAt };
}

/** Décode le cookie de session (nécessite le contexte Next.js). */
export async function readSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

/** Résout le cookie en utilisateur authentifié, ou null. */
async function readSessionUser() {
  const token = await readSessionToken();
  if (!token) return null;

  const db = getDb();
  const rows = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      fullName: schema.users.fullName,
      isActive: schema.users.isActive,
      /** Thème enregistré sur le compte (`null` = aucun choix). */
      theme: schema.users.theme,
      sessionId: schema.sessions.id,
      expiresAt: schema.sessions.expiresAt,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(and(eq(schema.sessions.tokenHash, sha256Hex(token)), isNull(schema.sessions.revokedAt)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  if (row.expiresAt.getTime() < Date.now()) return null;
  if (!row.isActive) return null;

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    /** Préférence de thème du compte (`null` si l'utilisateur n'en a pas choisi). */
    theme: row.theme,
    sessionId: row.sessionId,
  };
}

/**
 * Session résolue **une seule fois par requête**.
 *
 * Le rendu serveur a besoin de la session à plusieurs endroits (layout
 * racine pour le thème, layout applicatif pour les permissions, page
 * elle-même) : sans cette mémoïsation, la même requête partirait trois
 * fois à chaque page.
 *
 * `cache()` de React n'agit qu'au moment du rendu serveur : hors contexte
 * React (routes API isolées), l'appel reste un simple passage-through.
 */
export const getSessionUser = cache(readSessionUser);

/** Alias explicite : même session mémoïsée, un seul lecture par requête. */
export const getSessionUserCached = getSessionUser;

/** Invalide la session courante. */
export async function revokeSession(sessionId: string) {
  const db = getDb();
  await db
    .update(schema.sessions)
    .set({ revokedAt: new Date() })
    .where(eq(schema.sessions.id, sessionId));
}

/**
 * Utilitaires cookies (pour les routes API).
 *
 * `SameSite=Lax` est la valeur par défaut : elle protège contre le CSRF
 * (une requête initiée par un site tiers ne porte pas le cookie) et convient
 * à l'usage normal.
 *
 * L'aperçu de développement affiche l'application **dans une iframe**, sur
 * une origine tierce : le cookie n'y serait alors pas envoyé, et la session
 * serait perdue à chaque navigation. `SESSION_SAME_SITE=none` (avec `Secure`
 * imposé) rétablit l'aperçu ; la valeur n'est jamais forcée par défaut.
 */
const SESSION_SAME_SITE: "lax" | "none" =
  process.env.SESSION_SAME_SITE === "none" ? "none" : "lax";

export const sessionCookieOptions = {
  name: SESSION_COOKIE,
  httpOnly: true,
  sameSite: SESSION_SAME_SITE,
  // `SameSite=None` n'est accepté par les navigateurs qu'avec `Secure`.
  secure: process.env.NODE_ENV === "production" || SESSION_SAME_SITE === "none",
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
};
