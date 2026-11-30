import { listAccountSessions } from "@/lib/account";
import { fail, ok } from "@/lib/http";
import { getSessionUser } from "@/lib/session";

/**
 * GET /api/account/sessions — sessions actives du compte.
 *
 * La session courante est signalée par `current` : c'est elle qu'on ne
 * peut pas fermer depuis cette page (la fermer, ce serait se déconnecter
 * sans le vouloir).
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");

  const sessions = await listAccountSessions(user.id);
  return ok({
    current: user.sessionId,
    sessions: sessions.map((session) => ({
      id: session.id,
      ip: session.ip,
      userAgent: session.userAgent,
      createdAt: session.createdAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
    })),
  });
}
