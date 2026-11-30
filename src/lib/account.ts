import { getDb, schema } from "@/db";
import { and, desc, eq, gt, isNull } from "drizzle-orm";

/**
 * Réglages du **compte** — ce qui n'appartient ni à une boutique, ni à
 * l'interface, ni aux notifications.
 *
 * La lecture est faite en une seule requête : la page des paramètres est
 * rendue à chaque navigation, elle ne multiplie pas les allers-retours.
 */

/** Identité et réglages personnels du compte. */
export type AccountOverview = {
  email: string;
  fullName: string;
  /** Thème enregistré (`null` = thème par défaut). */
  theme: string | null;
  twoFactorEnabled: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
};

/** Session ouverte du compte, telle qu'affichée dans les paramètres. */
export type AccountSession = {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
};

/** Lit l'identité et les réglages personnels du compte. */
export async function readAccountOverview(userId: string): Promise<AccountOverview | null> {
  const db = getDb();
  const rows = await db
    .select({
      email: schema.users.email,
      fullName: schema.users.fullName,
      theme: schema.users.theme,
      twoFactorEnabled: schema.users.twoFactorEnabled,
      createdAt: schema.users.createdAt,
      lastLoginAt: schema.users.lastLoginAt,
    })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return row;
}

/**
 * Sessions **actives** du compte : ni révoquées, ni expirées.
 *
 * La plus récente d'abord : c'est celle qu'on ouvre le plus souvent.
 */
export async function listAccountSessions(userId: string): Promise<AccountSession[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.sessions.id,
      ip: schema.sessions.ip,
      userAgent: schema.sessions.userAgent,
      createdAt: schema.sessions.createdAt,
      expiresAt: schema.sessions.expiresAt,
    })
    .from(schema.sessions)
    .where(
      and(
        eq(schema.sessions.userId, userId),
        isNull(schema.sessions.revokedAt),
        gt(schema.sessions.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.sessions.createdAt));

  return rows;
}

/**
 * Révoque une session du compte.
 *
 * Renvoie `false` si la session n'existe pas, n'appartient pas à ce compte,
 * ou a déjà été révoquée : dans les trois cas, rien n'a changé.
 */
export async function revokeAccountSession(userId: string, sessionId: string): Promise<boolean> {
  const db = getDb();
  const result = await db
    .update(schema.sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.sessions.id, sessionId),
        eq(schema.sessions.userId, userId),
        isNull(schema.sessions.revokedAt),
      ),
    );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Met à jour le nom affiché du compte.
 *
 * Le nom affiché est le seul réglage d'identité qui **agit réellement** :
 * il apparaît dans le menu du compte, sur le web comme dans la Mini App.
 * L'adresse e-mail et le rôle ne sont pas modifiables ici — ils identifient
 * le compte et son périmètre, ils ne sont pas des préférences.
 */
export async function updateDisplayName(userId: string, fullName: string): Promise<void> {
  const db = getDb();
  await db
    .update(schema.users)
    .set({ fullName, updatedAt: new Date() })
    .where(eq(schema.users.id, userId));
}
