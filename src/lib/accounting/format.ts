/**
 * Formatage des dates comptables.
 *
 * Les dates d'engagement sont stockées à l'heure du début de journée en UTC :
 * les afficher à partir de `toLocaleDateString` les décalerait selon le fuseau
 * du navigateur. On formate donc la **date métier** (jour UTC), jamais
 * l'instant.
 */

const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** « 12/11/2026 » — jour UTC de la date métier. */
export function formatDay(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

/** « 12 novembre 2026 ». */
export function formatDayLong(date: Date): string {
  return `${date.getUTCDate()} ${MOIS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** « 12/11/2026 à 02:17 » — pour un instant. */
export function formatInstant(date: Date): string {
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
  return `${formatDay(date)} à ${time} UTC`;
}
