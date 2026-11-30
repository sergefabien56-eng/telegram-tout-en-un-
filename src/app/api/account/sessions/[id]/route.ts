import { audit } from "@/lib/audit";
import { revokeAccountSession } from "@/lib/account";
import { fail, ok } from "@/lib/http";
import { getSessionUser } from "@/lib/session";

type Params = { params: Promise<{ id: string }> };

/**
 * DELETE /api/account/sessions/[id] — ferme une session du compte.
 *
 * On ne ferme jamais la session courante depuis cette page : ce serait
 * se déconnecter sans le vouloir. Pour cela, il y a « Se déconnecter ».
 */
export async function DELETE(_request: Request, { params }: Params) {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");
  const { id } = await params;

  if (id === user.sessionId) {
    return fail(400, "Cette session est la session courante : utilise « Se déconnecter ».");
  }

  const revoked = await revokeAccountSession(user.id, id);
  if (!revoked) return fail(404, "Session introuvable ou déjà fermée.");

  await audit({
    action: "account.session_revoked",
    result: "success",
    userId: user.id,
    entityType: "session",
    entityId: id,
  });

  return ok({ revoked: true });
}
