#!/usr/bin/env node
/**
 * Applique une reprise de données — **jamais automatiquement**.
 *
 * Les migrations du dossier `drizzle/` sont appliquées automatiquement à
 * chaque démarrage du serveur. Celles de `drizzle/data/` ne le sont jamais :
 * elles touchent des données **existantes** et exigent la validation
 * explicite du propriétaire (règle R6 du `PROJET.md`).
 *
 * Le verrou est le drapeau `--confirm` : sans lui, le script n'applique
 * rien. C'est ce qui rend la validation réellement exigible plutôt que
 * déclarative.
 *
 * Usage :
 *   node scripts/apply-data-migration.mjs drizzle/data/003_backfill.sql --confirm
 *
 * Options :
 *   --dry-run   affiche l'instruction et les lignes concernées, sans écrire
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

/** Lit la configuration de la base sans jamais l'afficher. */
function lireEnv(fichier) {
  const env = {};
  let texte = "";
  try {
    texte = readFileSync(fichier, "utf8");
  } catch {
    return env;
  }
  for (const ligne of texte.split("\n")) {
    const propre = ligne.trim();
    if (!propre.startsWith("#") && propre.includes("=")) {
      const i = propre.indexOf("=");
      env[propre.slice(0, i)] = propre
        .slice(i + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

const arguments_ = process.argv.slice(2);
const confirme = arguments_.includes("--confirm");
const dryRun = arguments_.includes("--dry-run");
const cible = arguments_.find((a) => !a.startsWith("--"));

if (!cible) {
  console.error(
    "Usage : node scripts/apply-data-migration.mjs <fichier .sql> [--confirm] [--dry-run]",
  );
  process.exit(2);
}

const racine = resolve(dirname(new URL(import.meta.url).pathname), "..");
const chemin = isAbsolute(cible) ? cible : join(racine, cible);

// Le fichier doit venir du dossier des reprises de données : ce script
// n'est pas un substitut au déployeur de migrations.
const dossierDonnees = join(racine, "drizzle", "data");
if (!chemin.startsWith(dossierDonnees)) {
  console.error(
    `Refus : « ${cible} » n'est pas dans drizzle/data/. ` +
      "Les migrations de schéma (drizzle/) sont appliquées automatiquement au démarrage.",
  );
  process.exit(2);
}

let sql;
try {
  sql = readFileSync(chemin, "utf8");
} catch {
  console.error(`Fichier introuvable : ${cible}`);
  process.exit(2);
}

const nom = basename(chemin);
const empreinte = createHash("sha256").update(sql).digest("hex");

const env = { ...process.env, ...lireEnv(join(racine, ".env.local")) };
const url = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL introuvable.");
  process.exit(2);
}

const { Pool } = await import("pg");
const pool = new Pool({ connectionString: url });

try {
  await pool.query(
    `create table if not exists drizzle_data_migrations (
       name text primary key,
       hash text not null,
       applied_at timestamptz not null default now()
     )`,
  );

  const deja = await pool.query(
    "select name, applied_at from drizzle_data_migrations where name = $1",
    [nom],
  );
  if (deja.rows.length > 0) {
    console.log(`Déjà appliquée : ${nom} (${deja.rows[0].applied_at.toISOString()}).`);
    console.log("Rien à faire.");
    process.exit(0);
  }

  const echelle = await pool.query(
    `select count(*)::int as n from audit_logs where shop_id is not null`,
  );
  console.log(`Reprise de données : ${nom}`);
  console.log(`  empreinte : ${empreinte.slice(0, 12)}`);

  if (dryRun) {
    console.log("  --dry-run : aucune écriture effectuée.");
    console.log(sql);
    process.exit(0);
  }

  if (!confirme) {
    console.error(
      "Refus : le drapeau --confirm est obligatoire.\n" +
        "  Cette reprise modifie des données existantes : elle exige la validation\n" +
        "  explicite du propriétaire avant d'être appliquée.",
    );
    process.exit(3);
  }

  await pool.query("begin");
  try {
    await pool.query(sql);
    await pool.query("insert into drizzle_data_migrations (name, hash) values ($1, $2)", [
      nom,
      empreinte,
    ]);
    await pool.query("commit");
  } catch (erreur) {
    await pool.query("rollback");
    throw erreur;
  }

  const apres = await pool.query(
    `select count(*)::int as n from audit_logs where shop_id is not null`,
  );
  console.log(
    `  appliquée. (audit_logs.shop_id non nul : ${echelle.rows[0].n} -> ${apres.rows[0].n})`,
  );
} catch (erreur) {
  console.error("Échec de la reprise :", erreur instanceof Error ? erreur.message : erreur);
  process.exitCode = 1;
} finally {
  await pool.end();
}
