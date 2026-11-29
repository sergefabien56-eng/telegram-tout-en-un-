/** Constantes du cookie de session (R4). */
export const SESSION_COOKIE = "teu_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 jours

/**
 * Interface choisie : `mini` = coquille Telegram (bottom nav), `web` = coquille classique.
 * Posé par la Mini App ; lisible par le client pour immédiatement appliquer la bonne coquille.
 */
export const UI_COOKIE = "teu_ui";

/**
 * Thème de l'interface (`night`, `light`, `dark`).
 *
 * Le thème est une préférence **par utilisateur** : elle vit sur le compte
 * (`users.theme`). Ce cookie n'en est que la copie technique — il permet au
 * serveur de rendre la bonne palette **dès la première peinture**, sans
 * « flash » clair. Il est posé à la connexion et à chaque changement.
 */
export const THEME_COOKIE = "teu_theme";

/** Un an : la préférence suit l'utilisateur d'un appareil à l'autre. */
export const THEME_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/**
 * `SameSite` des cookies techniques.
 *
 * `Lax` par défaut : une requête initiée par un site tiers ne porte pas le
 * cookie. L'aperçu de développement affichant l'application dans une iframe,
 * sur une origine tierce, le cookie n'y serait pas envoyé ; `none` (avec
 * `Secure` imposé) rétablit l'aperçu. Jamais activé par défaut.
 */
export const COOKIE_SAME_SITE: "lax" | "none" =
  process.env.SESSION_SAME_SITE === "none" ? "none" : "lax";

export const themeCookieOptions = {
  name: THEME_COOKIE,
  httpOnly: true,
  sameSite: COOKIE_SAME_SITE,
  secure: process.env.NODE_ENV === "production" || COOKIE_SAME_SITE === "none",
  path: "/",
  maxAge: THEME_COOKIE_MAX_AGE_SECONDS,
};
