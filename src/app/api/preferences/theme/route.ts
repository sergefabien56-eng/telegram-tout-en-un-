import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { fail, ok, requestIp, requestUserAgent } from "@/lib/http";
import { getSessionUser } from "@/lib/session";
import { isThemeName, type ThemeName } from "@/lib/theme";
import { themeCookieOptions } from "@/lib/cookies";
import { z } from "zod";

const themeSchema = z.object({
  theme: z.enum(["night", "light", "dark"]),
});

/**
 * Préférence de thème — **par utilisateur**.
 *
 * Le thème est enregistré sur le compte (`users.theme`) : le choix d'un
 * vendeur ne change rien pour les autres. Le navigateur garde une copie
 * locale pour l'affichage instantané ; cette route fait foi.
 *
 * - `GET`  : thème enregistré pour l'utilisateur connecté (`null` = aucun
 *   choix, le thème par défaut s'applique) ;
 * - `PUT`  : enregistre le thème choisi.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");

  const db = getDb();
  const rows = await db
    .select({ theme: schema.users.theme })
    .from(schema.users)
    .where(eq(schema.users.id, user.id))
    .limit(1);

  const theme = rows[0]?.theme ?? null;
  return ok({ theme: isThemeName(theme) ? theme : null });
}

/** PUT /api/preferences/theme — enregistre le thème choisi. */
export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user) return fail(401, "Non authentifié.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Corps de requête invalide (JSON attendu).");
  }

  const parsed = themeSchema.safeParse(body);
  if (!parsed.success) return fail(422, "Thème invalide.");
  const theme: ThemeName = parsed.data.theme;

  const db = getDb();
  await db.update(schema.users).set({ theme }).where(eq(schema.users.id, user.id));

  await audit({
    action: "user.theme_changed",
    result: "success",
    userId: user.id,
    entityType: "user",
    entityId: user.id,
    metadata: { theme },
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
  });

  // Copie technique pour le serveur : la bonne palette est rendue dès la
  // première peinture.
  const response = ok({ theme });
  response.cookies.set(themeCookieOptions.name, theme, themeCookieOptions);
  return response;
}
