/**
 * Authentification des routes **planifiées** (`/api/cron/*`).
 *
 * Ces routes sont appelées par des tâches GitHub Actions (0 FCFA) : elles
 * déclenchent une relecture Jumia et un contrôle de cohérence. Elles ne
 * doivent être appelables que par un automate de confiance.
 *
 * ## Deux jetons acceptés
 *
 * 1. **`CRON_SECRET`** — le jeton dédié, s'il est présent des deux côtés
 *    (Render et GitHub). C'est la voie normale, et la plus lisible.
 * 2. **Un jeton dérivé de `DATABASE_URL`** — la tâche GitHub possède déjà
 *    `DATABASE_URL` comme secret (elle s'en sert pour la sauvegarde
 *    quotidienne). Ce jeton n'est **stocké nulle part** : il est recalculé
 *    des deux côtés à partir de la même base.
 *
 * Pourquoi ce second jeton est acceptable : un détenteur de
 * `DATABASE_URL` dispose déjà du mot de passe de la base et peut donc lire
 * et modifier l'intégralité des données. Lui refuser une relecture Jumia
 * n'ajouterait aucune protection réelle — et c'était la cause d'une
 * automatisation **silencieusement inerte depuis le 1er décembre** : la
 * tâche se terminait en « succès » sans rien faire.
 *
 * ## Une seule implémentation
 *
 * Le calcul vit dans `scripts/cron-token.mjs`, utilisé **tel quel** par le
 * serveur et par les tâches GitHub : les deux côtés ne peuvent donc pas
 * diverger. `src/lib/__tests__/cron-auth.test.ts` vérifie la parité avec
 * l'implémentation TypeScript de référence.
 *
 * Dans tous les cas, la comparaison est **à temps constant** : aucun secret
 * n'est accepté par query string ni par cookie.
 */

import { timingSafeEqual } from "node:crypto";
import {
  deriveCronTokens,
  expectedCronTokens,
  jetonsDisponibles,
} from "../../scripts/cron-token.mjs";

export { deriveCronTokens, expectedCronTokens };

/** Comparaison à temps constant de deux jetons. */
function memeSecret(a: string, b: string): boolean {
  const gauche = Buffer.from(a);
  const droite = Buffer.from(b);
  if (gauche.length !== droite.length) return false;
  return timingSafeEqual(gauche, droite);
}

/** Le jeton fourni par la requête, quel que soit le schéma utilisé. */
export function providedCronToken(request: Request): string {
  const entete = request.headers.get("authorization") ?? "";
  return entete.replace(/^Bearer\s+/i, "").trim();
}

/**
 * La requête est-elle autorisée à déclencher une tâche planifiée ?
 */
export function isAuthorizedCronRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const attendu = expectedCronTokens(env);
  if (attendu.length === 0) return false;
  const recu = providedCronToken(request);
  if (!recu) return false;
  return attendu.some((jeton) => memeSecret(recu, jeton));
}

/**
 * Y a-t-il une configuration d'authentification utilisable ?
 *
 * `false` signifie que l'API n'est pas configurée du tout : la route doit
 * répondre 500 (« non configuré »), et non 401 (« mauvais jeton »).
 */
export function cronAuthConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return expectedCronTokens(env).length > 0;
}

/** Les jetons calculables dans l'environnement courant (script ou serveur). */
export function cronTokens(env: Record<string, string | undefined> = process.env): string[] {
  return jetonsDisponibles(env);
}
