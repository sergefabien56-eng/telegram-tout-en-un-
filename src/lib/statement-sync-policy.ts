/**
 * Politique de synchronisation des **relevés de versement** — module **pur**
 * (sans base), importable depuis le navigateur comme depuis le serveur.
 *
 * ## Ce que l'API Jumia permet réellement
 *
 * `GET /payout-statement` accepte un filtre de **création**
 * (`createdAfter`) — c'est le seul filtre temporel qu'il honore : un
 * `createdBefore` est **ignoré** (relevé sur l'API réelle, 22/11/2026).
 *
 * La fenêtre est donc **ouverte vers l'avenir** : on lit tout ce qui a été
 * créé depuis `createdAfter`. Sans `createdAfter`, l'API renvoie elle-même
 * environ trois mois d'historique — une limite **implicite**, qui varie avec
 * la date du jour. On pose donc toujours la borne explicitement : la
 * comparaison entre la copie locale et la source distant se fait alors sur
 * **la même période**, et non sur une fenêtre qui dérive.
 */

/**
 * Fenêtre de relecture des relevés (jours).
 *
 * Alignée sur la fenêtre des commandes (`MAX_SYNC_WINDOW_DAYS`) : les deux
 * lectures couvrent ainsi la même période, ce qui rend la comparaison
 * exploitable.
 */
export const STATEMENTS_WINDOW_DAYS = 90;

/** Taille de page utilisée pour `/payout-statement`. */
export const STATEMENTS_PAGE_SIZE = 100;

/**
 * Nombre maximal de pages lues par relecture.
 *
 * 5 × 100 = 500 relevés : de quoi couvrir largement une année de versements
 * hebdomadaires, tout en restant sous le quota Jumia (200 requêtes/minute).
 */
export const STATEMENTS_MAX_PAGES = 5;

/** Borne de création d'une relecture de relevés, alignée sur le début de journée UTC. */
export function statementsWindowStart(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      STATEMENTS_WINDOW_DAYS * 86_400_000,
  );
}
