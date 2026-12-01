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

/**
 * Manifeste d'état attendu, placed à côté du SQL.
 *
 * Décrit les lignes que la reprise doit toucher, et leur état avant
 * application. S'il est présent, il est une **condition d'exécution** :
 * l'état réel est comparé au manifeste, et la reprise n'est appliquée que
 * si tout correspond. Sinon le script s'arrête sans rien modifier.
 */
const manifestePath = chemin.replace(/\.sql$/, ".attendu.json");
let attendu = null;
try {
  attendu = JSON.parse(readFileSync(manifestePath, "utf8"));
} catch {
  // Pas de manifeste : la reprise s'applique sans comparaison d'état.
}

/**
 * Compare l'état réel au manifeste.
 *
 * @returns {{ ok: boolean, écarts: string[] }}
 */
function comparer(reelles, attendu_) {
  const ecarts = [];
  const attendues = new Map((attendu_.lignes ?? []).map((l) => [l.id, l]));

  if (reelles.length !== attendu_.nombre_attendu) {
    ecarts.push(
      `nombre de lignes : ${reelles.length} trouvé(es) pour ${attendu_.nombre_attendu} attendue(s)`,
    );
  }

  for (const ligne of attendues.values()) {
    const reelle = reelles.find((r) => r.id === ligne.id);
    if (!reelle) {
      ecarts.push(`ligne absente : ${ligne.id} (${ligne.boutique}, ${ligne.created_at})`);
      continue;
    }
    if ((reelle.shop_id ?? null) !== null) {
      ecarts.push(
        `ligne déjà rattachée : ${ligne.id} (shop_id=${reelle.shop_id}) — l'état attendu est shop_id IS NULL`,
      );
    }
    if ((reelle.boutique_resolue ?? null) !== ligne.shop_id_attendu) {
      ecarts.push(
        `boutique cible inattendue pour ${ligne.id} : la jointure résout ` +
          `${reelle.boutique_resolue ?? "(aucune)"} au lieu de ${ligne.shop_id_attendu}`,
      );
    }
    if (reelle.action !== ligne.action) {
      ecarts.push(`action modifiée : ${ligne.id} (${ligne.action} -> ${reelle.action})`);
    }
    if (reelle.entity_type !== ligne.entity_type) {
      ecarts.push(
        `type d'entité modifié : ${ligne.id} (${ligne.entity_type} -> ${reelle.entity_type})`,
      );
    }
    if (reelle.entity_id !== ligne.entity_id) {
      ecarts.push(`entité modifiée : ${ligne.id} (${ligne.entity_id} -> ${reelle.entity_id})`);
    }
    if (reelle.created_at !== ligne.created_at) {
      ecarts.push(`horodatage modifié : ${ligne.id} (${ligne.created_at} -> ${reelle.created_at})`);
    }
  }

  const inattendues = reelles.filter((r) => !attendues.has(r.id));
  for (const ligne of inattendues) {
    ecarts.push(`ligne non attendue : ${ligne.id} (${ligne.action})`);
  }

  return { ok: ecarts.length === 0, ecarts };
}

/** État actuel des lignes visées par le manifeste. */
async function etatReel(attendues) {
  const ids = attendues.map((l) => l.id);
  const { rows } = await pool.query(
    `select id::text, action, entity_type, entity_id::text, created_at, shop_id::text,
            (select s.id::text from shops s where s.id::text = audit_logs.entity_id)
              as boutique_resolue
       from audit_logs
      where id = any ($1::uuid[])
      order by created_at`,
    [ids],
  );
  return rows.map((r) => ({ ...r, created_at: r.created_at.toISOString() }));
}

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

  // ── Condition d'exécution : l'état réel doit correspondre au manifeste ──
  if (attendu) {
    const reelles = await etatReel(attendu.lignes ?? []);
    const verdict = comparer(reelles, attendu);
    console.log(
      `  manifeste : ${attendu.nombre_attendu} ligne(s) attendue(s), ` +
        `${reelles.length} trouvée(s)`,
    );
    if (!verdict.ok) {
      console.error("\nARRÊT — l'état ne correspond plus au manifeste :");
      for (const ecart of verdict.ecarts) console.error(`  - ${ecart}`);
      console.error("\nAucune modification n'a été effectuée.");
      console.error("Reprenez l'état réel, corrigez le manifeste, puis relancez la commande.");
      process.exit(4);
    }
    console.log("  état conforme : les 10 lignes attendues sont présentes et inchangées.");
  }

  if (dryRun) {
    // Aperçu réel : la reprise est exécutée dans une transaction, les
    // lignes modifiées sont listées, puis la transaction est ANNULÉE.
    // Rien n'est écrit — l'aperçu montre ce qui se passerait.
    console.log("  --dry-run : exécution dans une transaction annulée.");
    await pool.query("begin");
    try {
      await pool.query(
        `create temp table _avant as
           select id, shop_id from audit_logs where shop_id is null`,
      );
      const applique = await pool.query(sql);
      const modifiees = await pool.query(
        `select a.id, a.action, a.entity_type, a.entity_id,
                a.shop_id::text as shop_id, a.created_at, s.name as boutique
           from audit_logs a
           join _avant av on av.id = a.id
           left join shops s on s.id = a.shop_id
          where av.shop_id is null and a.shop_id is not null
          order by a.created_at`,
      );
      // Lignes de la fenêtre restées sans boutique : elles ne sont PAS
      // rattachables, leur boutique ayant disparu. Les deux règles sont
      // comptées (entité = boutique, ou métadonnées nommant la boutique),
      // sinon l'aperçu sous-estimerait les lignes non rattachables.
      const restants = await pool.query(
        `select
            count(*) filter (where a.entity_type = 'shop')::int as regle_1,
            count(*) filter (where a.entity_type <> 'shop'
                               and (a.new_value->>'shopId') is not null)::int as regle_2
           from audit_logs a
           join _avant av on av.id = a.id
          where av.shop_id is null and a.shop_id is null
            and a.created_at >= '2026-11-30 23:55:00+00'
            and a.created_at <  '2026-12-01 00:05:30+00'
            and ((a.entity_type = 'shop'
                  and not exists (select 1 from shops s where s.id::text = a.entity_id))
              or (a.entity_type <> 'shop'
                  and (a.new_value->>'shopId') is not null
                  and not exists (select 1 from shops s where s.id::text = (a.new_value->>'shopId'))))`,
      );
      console.log(`  lignes modifiées : ${modifiees.rows.length}`);
      for (const ligne of modifiees.rows) {
        console.log(
          `    ${ligne.created_at.toISOString()} | ${ligne.action.padEnd(24)} | ` +
            `boutique=${String(ligne.boutique ?? "(boutique absente)").padEnd(14)} | ` +
            `shop_id=${ligne.shop_id}`,
        );
      }
      const r1 = restants.rows[0].regle_1 ?? 0;
      const r2 = restants.rows[0].regle_2 ?? 0;
      if (r1 + r2 > 0) {
        console.log(
          `  lignes non rattachables (boutique purgée) : ${r1 + r2}` +
            `  — règle 1 (entité = boutique) : ${r1} · règle 2 (métadonnées) : ${r2}`,
        );
        console.log(
          "    elles restent sans boutique : la trace est conservée, la boutique n'existe plus.",
        );
      }
      const resultats = Array.isArray(applique) ? applique : [applique];
      const touchees = resultats.reduce((s, r) => s + (r?.rowCount ?? 0), 0);
      console.log(`  instruction touchée : ${touchees} ligne(s)`);
    } finally {
      await pool.query("rollback");
      console.log("  transaction annulée : rien n'a été écrit.");
    }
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
    // Instantané des lignes sans boutique : permet de vérifier, après
    // l'écriture, qu'aucune ligne hors manifeste n'a été touchée.
    await pool.query(
      `create temp table _avant as
         select id, shop_id from audit_logs where shop_id is null`,
    );
    await pool.query(sql);

    if (attendu) {
      // Contrôle APRÈS écriture, avant validation : les lignes modifiées
      // doivent être exactement les lignes du manifeste, et chacune doit
      // porter la boutique attendue.
      const { rows: modifiees } = await pool.query(
        `select a.id::text, a.action, a.entity_type, a.entity_id::text,
                a.created_at, a.shop_id::text as shop_id
           from audit_logs a
           join _avant av on av.id = a.id
          where av.shop_id is null and a.shop_id is not null
          order by a.created_at`,
      );
      const ecarts = [];
      const attendues = new Map((attendu.lignes ?? []).map((l) => [l.id, l]));
      if (modifiees.length !== attendu.nombre_attendu) {
        ecarts.push(
          `lignes modifiées : ${modifiees.length} pour ${attendu.nombre_attendu} attendue(s)`,
        );
      }
      for (const ligne of modifiees) {
        const prevu = attendues.get(ligne.id);
        if (!prevu) {
          ecarts.push(`ligne modifiée hors manifeste : ${ligne.id}`);
          continue;
        }
        if (ligne.shop_id !== prevu.shop_id_attendu) {
          ecarts.push(
            `boutique inattendue pour ${ligne.id} : ${ligne.shop_id} (attendu ${prevu.shop_id_attendu})`,
          );
        }
      }
      for (const prevu of attendues.values()) {
        if (!modifiees.some((l) => l.id === prevu.id)) {
          ecarts.push(`ligne attendue non modifiée : ${prevu.id}`);
        }
      }
      if (ecarts.length > 0) {
        console.error("\nARRÊT — l'écriture ne correspond pas au manifeste :");
        for (const ecart of ecarts) console.error(`  - ${ecart}`);
        console.error("\nTransaction annulée : aucune modification n'a été validée.");
        await pool.query("rollback");
        process.exit(4);
      }
      console.log(`  contrôle après écriture : ${modifiees.length} ligne(s), conforme.`);
    }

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
