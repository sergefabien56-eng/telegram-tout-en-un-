import { audit } from "@/lib/audit";
import { updateDisplayName } from "@/lib/account";
import { fail, ok, requestIp, requestUserAgent } from "@/lib/http";
import { getSessionUser } from "@/lib/session";
import { formatZodErrors, fullNameSchema } from "@/lib/validation";
import { z } from "zod";

const profileSchema = z.object({
  fullName: fullNameSchema,
});

/**
 * PUT /api/account/profile — enregistre le nom affiché du compte.
 *
 * Le nom affiché est le seul champ modifiable : c'est le seul réglage
 * d'identité qui **change quelque chose** (menu du compte, web et Mini App).
 * L'adresse e-mail identifie le compte, le rôle donne son périmètre : ni
 * l'un ni l'autre n'est une préférence.
 */
export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Corps de requête invalide (JSON attendu).");
  }

  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) return fail(422, "Formulaire invalide.", formatZodErrors(parsed.error));

  const fullName = parsed.data.fullName.trim();
  await updateDisplayName(user.id, fullName);

  await audit({
    action: "account.profile_updated",
    result: "success",
    userId: user.id,
    entityType: "user",
    entityId: user.id,
    metadata: { fullName },
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
  });

  return ok({ fullName });
}
