#!/usr/bin/env node
/**
 * Calcul du jeton d'automatisation (`/api/cron/*`).
 *
 * Ce script est **la référence partagée** entre le serveur (qui vérifie le
 * jeton) et les tâches GitHub Actions (qui le calculent). Les deux côtés
 * doivent produire exactement la même valeur : le test
 * `src/lib/__tests__/cron-auth.test.ts` compare les deux implémentations
 * sur plusieurs variantes d'URL pour garantir qu'elles ne divergent pas.
 *
 * ## Usage
 *
 * ```bash
 *   node scripts/cron-token.mjs            # affiche les jetons (un par ligne)
 *   node scripts/cron-token.mjs --check    # n'affiche rien, échoue si vide
 * ```
 *
 * La source du secret est `DATABASE_URL` (que la tâche de sauvegarde
 * possède déjà) ou `CRON_SECRET` s'il est présent des deux côtés.
 *
 * ## Pourquoi une forme canonique sans hôte
 *
 * La même base s'écrit différemment selon l'environnement : Neon expose un
 * hôte « pooler » et un hôte direct, la chaîne de requête varie, le port
 * est parfois implicite. Une dérivation naïve donnerait deux jetons
 * différents des deux côtés, et l'automatisation resterait inerte — ce qui
 * est précisément arrivé du 1er au 5 décembre. On accepte donc deux formes :
 *
 * - `A` — l'URL complète canonisée (hôte « pooler » normalisé) ;
 * - `B` — l'identité de la base sans l'hôte : `utilisateur:motDePasse@base`.
 *
 * La forme `B` reste fortement secrète : elle contient le mot de passe de
 * la base, qui est le vrai secret.
 */

import { createHmac } from "node:crypto";
import { pathToFileURL } from "node:url";

/** Étiquette du jeton dérivé, figée pour que les deux côtés calculent pareil. */
export const ETIQUETTE_JETON = "tout-en-un:cron";

/** L'hôte « pooler » de Neon et l'hôte direct désignent la même base. */
export function normaliserHote(hostname) {
  return hostname.toLowerCase().replace(/-pooler(?=\.|$)/g, "");
}

/**
 * Les deux formes canoniques d'une URL de base de données.
 *
 * @returns {string[]} Les formes disponibles ; vide si l'URL est inexploitable.
 */
export function formesCanoniques(databaseUrl) {
  const brute = String(databaseUrl ?? "").trim();
  if (!brute) return [];
  try {
    const url = new URL(brute);
    const scheme = url.protocol.replace(/:$/, "").toLowerCase();
    const utilisateur = url.username ? decodeURIComponent(url.username) : "";
    const motDePasse = url.password ? decodeURIComponent(url.password) : "";
    const base = decodeURIComponent(url.pathname.replace(/^\/+/, "").replace(/\/+$/, ""));
    const port = url.port === "" || url.port === "5432" ? "" : `:${url.port}`;
    const identite = `${utilisateur}:${motDePasse}@${base}`;
    const formeA = `${scheme}://${utilisateur}${motDePasse ? `:${motDePasse}` : ""}@${normaliserHote(url.hostname)}${port}/${base}`;
    return [formeA, identite].filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Les jetons dérivés d'une URL de base : une valeur par forme canonique.
 *
 * @returns {string[]}
 */
export function deriveCronTokens(databaseUrl) {
  return formesCanoniques(databaseUrl).map((forme) =>
    createHmac("sha256", forme).update(ETIQUETTE_JETON).digest("hex"),
  );
}

/**
 * Tous les jetons utilisables dans l'environnement courant.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {string[]} Le jeton dédié d'abord, puis les jetons dérivés.
 */
export function jetonsDisponibles(env = process.env) {
  const jetons = [];
  const secret = String(env.CRON_SECRET ?? "").trim();
  if (secret) jetons.push(secret);
  const databaseUrl = String(env.DATABASE_URL ?? "").trim();
  if (databaseUrl) jetons.push(...deriveCronTokens(databaseUrl));
  return jetons;
}

/**
 * Les jetons acceptés par les routes planifiées.
 *
 * Liste vide quand rien n'est configuré : l'appelant doit alors répondre
 * 500 plutôt que 401, pour ne pas laisser croire à un simple mauvais jeton.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {string[]}
 */
export function expectedCronTokens(env = process.env) {
  return jetonsDisponibles(env);
}

// --- Exécution en ligne de commande -------------------------------------
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const jetons = jetonsDisponibles();
  if (process.argv.includes("--check")) {
    if (jetons.length === 0) {
      console.error("Aucun jeton calculable : ni CRON_SECRET ni DATABASE_URL exploitables.");
      process.exit(1);
    }
    console.log(`${jetons.length} jeton(s) calculable(s).`);
  } else {
    for (const jeton of jetons) console.log(jeton);
  }
}
