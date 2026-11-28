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

export const themeCookieOptions = {
  name: THEME_COOKIE,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: THEME_COOKIE_MAX_AGE_SECONDS,
};
