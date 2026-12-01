import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Garde-fou : **les reprises de données ne partent jamais en production
 * par un simple déploiement**.
 *
 * Règle R6 du projet (`PROJET.md`) : une migration qui modifie des données
 * existantes exige la validation explicite du propriétaire.
 *
 * Le mécanisme qui rend cette règle vérifiable :
 *
 * 1. le dossier `drizzle/` est appliqué **automatiquement à chaque
 *    démarrage** du serveur (`src/lib/db-migrate.ts`) ;
 * 2. Drizzle n'applique que les fichiers listés dans
 *    `drizzle/meta/_journal.json` — un fichier absent du journal n'est
 *    jamais exécuté ;
 * 3. les reprises de données vivent donc dans `drizzle/data/`, hors du
 *    journal, et ne sont appliquées que par
 *    `scripts/apply-data-migration.mjs`, sur demande explicite.
 *
 * Ce test vérifie les trois points. Il est **statique** : il ne demande
 * aucune base et tourne donc en CI.
 *
 * Prouve en 2026-11-30 : `0022_audit_shop_rattachement` (reprise de
 * l'historique d'audit) était la **seule** migration de tout l'historique à
 * contenir du DML — elle a été appliquée automatiquement au déploiement,
 * sans validation. Elle est la seule exception listée ci-dessous, pour
 * mémoire : elle est déjà appliquée, la révoquer ne serait qu'un leurre.
 */

const RACINE = fileURLToPath(new URL("../../..", import.meta.url));

/** Reprises de données déjà appliquées avant l'existence de la règle. */
const EXCEPTIONS_JOURNAL: { tag: string; raison: string }[] = [
  {
    tag: "0022_audit_shop_rattachement",
    raison:
      "déjà appliquée automatiquement avant la règle R6 (2026-11-30) ; conservée en mémoire, non révoquée",
  },
];

/** Retire les commentaires SQL : les commentaires de ligne (`--`) et de bloc. */
function sansCommentaires(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

/**
 * Instructions modifiant des données, avec la table visée.
 *
 * `UPDATE`/`DELETE`/`INSERT`/`TRUNCATE` sont détectés en début
 * d'instruction : un `UPDATE` cité dans un commentaire ou dans une chaîne
 * ne compte pas.
 */
function instructionsDeDonnees(sql: string): { verb: string; table: string }[] {
  const trouvees: { verb: string; table: string }[] = [];
  const propre = sansCommentaires(sql);
  for (const instruction of propre.split(/;|--> statement-breakpoint/)) {
    const correspondance =
      /^\s*(update|insert\s+into|delete\s+from|truncate(?:\s+table)?)\s+"?([a-z_][a-z0-9_]*)"?/i.exec(
        instruction,
      );
    if (correspondance) {
      const verb = correspondance[1];
      const table = correspondance[2];
      if (!verb || !table) continue;
      trouvees.push({
        verb: verb.replace(/\s+/g, " ").toLowerCase(),
        table: table.toLowerCase(),
      });
    }
  }
  return trouvees;
}

/** Entrées du journal Drizzle (le journal est le contrat d'exécution). */
function entreesDuJournal(): { tag: string; when: number }[] {
  const journal = JSON.parse(readFileSync(join(RACINE, "drizzle/meta/_journal.json"), "utf8")) as {
    entries: { tag: string; when: number }[];
  };
  return journal.entries ?? [];
}

/** Fichiers SQL présents dans un dossier (sans récursion). */
function fichiersSql(dossier: string): string[] {
  try {
    return readdirSync(dossier)
      .filter((nom) => nom.endsWith(".sql"))
      .map((nom) => join(dossier, nom));
  } catch {
    return [];
  }
}

describe("reprises de données : jamais en déploiement automatique", () => {
  it("le journal des migrations automatiques ne contient aucune reprise de données", () => {
    const infractions: string[] = [];

    for (const entree of entreesDuJournal()) {
      const exception = EXCEPTIONS_JOURNAL.find((e) => e.tag === entree.tag);
      const chemin = join(RACINE, "drizzle", `${entree.tag}.sql`);

      let sql = "";
      try {
        sql = readFileSync(chemin, "utf8");
      } catch {
        continue;
      }

      const instructions = instructionsDeDonnees(sql);
      if (instructions.length === 0) continue;

      if (exception) {
        continue;
      }

      for (const instruction of instructions) {
        infractions.push(
          `drizzle/${entree.tag}.sql : « ${instruction.verb} » sur la table ` +
            `« ${instruction.table} » — une reprise de données ne doit pas être livrée ` +
            `dans le dossier appliqué automatiquement ; mettez-la dans drizzle/data/ ` +
            `et faites-la valider avant exécution`,
        );
      }
    }

    expect(
      infractions,
      `Reprise de données dans une migration automatique :\n- ${infractions.join("\n- ")}`,
    ).toEqual([]);
  });

  it("les exceptions listées sont justifiées et existent", () => {
    // Garde-fou du garde-fou : une exception sans raison, ou pointant vers un
    // fichier absent, ne prouverait plus rien.
    for (const exception of EXCEPTIONS_JOURNAL) {
      expect(exception.raison.length).toBeGreaterThan(20);
      expect(() =>
        readFileSync(join(RACINE, "drizzle", `${exception.tag}.sql`), "utf8"),
      ).not.toThrow();
    }
  });

  it("les reprises de données vivent hors du journal, donc hors du déploiement", () => {
    const tags = new Set(entreesDuJournal().map((e) => e.tag));
    const intrusions: string[] = [];

    for (const fichier of fichiersSql(join(RACINE, "drizzle/data"))) {
      const nom = relative(join(RACINE, "drizzle/data"), fichier);
      const tag = nom.replace(/\.sql$/, "");
      if (tags.has(tag)) {
        intrusions.push(
          `drizzle/data/${nom} est listé dans drizzle/meta/_journal.json — ` +
            `il serait appliqué automatiquement à chaque démarrage`,
        );
      }
    }

    expect(
      intrusions,
      `Reprise de données exposée au déploiement automatique :\n- ${intrusions.join("\n- ")}`,
    ).toEqual([]);
  });

  it("le déployeur automatique ne vise que le dossier de schéma", () => {
    const source = readFileSync(join(RACINE, "src/lib/db-migrate.ts"), "utf8");

    // Le dossier appliqué au démarrage doit rester `drizzle` : un dossier
    // qui contiendrait des reprises de données ferait dérailler la règle.
    expect(source).toContain('join(process.cwd(), "drizzle")');
    expect(source).not.toContain('"drizzle/data"');
    expect(source).not.toContain("drizzle/data");
  });

  it("le script d'application manuelle exige une confirmation explicite", () => {
    const chemin = join(RACINE, "scripts/apply-data-migration.mjs");
    const existe = (() => {
      try {
        statSync(chemin);
        return true;
      } catch {
        return false;
      }
    })();
    expect(existe).toBe(true);

    const source = readFileSync(chemin, "utf8");
    // Sans `--confirm`, rien n'est écrit : c'est le verrou de la validation.
    expect(source).toContain("--confirm");
    expect(source).toContain("drizzle/data");
    // L'application manuelle refuse de se substituer au déployeur de schéma.
    expect(source).toContain("n'est pas dans drizzle/data/");
    // L'état attendu est vérifié AVANT l'écriture, et l'écriture est
    // vérifiée AVANT la validation : en cas d'écart, la transaction est
    // annulée et le script s'arrête (code 4).
    expect(source).toContain("ARRÊT — l'état ne correspond plus au manifeste");
    expect(source).toContain("ARRÊT — l'écriture ne correspond pas au manifeste");
    expect(source).toContain("process.exit(4)");
  });

  it("chaque reprise vise des identifiants précis, cohérents avec son manifeste", () => {
    const infractions: string[] = [];
    const dossier = join(RACINE, "drizzle/data");

    for (const fichier of fichiersSql(dossier)) {
      const nom = relative(dossier, fichier).replace(/\\/g, "/");
      const sql = readFileSync(fichier, "utf8");

      // Un manifeste d'état attendu accompagne chaque reprise : c'est lui
      // qui permet au script de s'arrêter si l'état a changé.
      const manifestePath = join(dossier, nom.replace(/\.sql$/, ".attendu.json"));
      let manifeste: {
        nombre_attendu: number;
        lignes: { id: string; shop_id_attendu: string }[];
      };
      try {
        manifeste = JSON.parse(readFileSync(manifestePath, "utf8"));
      } catch {
        infractions.push(`drizzle/data/${nom} : manifeste d'état attendu manquant`);
        continue;
      }

      // Les identifiants visés par le SQL et ceux du manifeste doivent être
      // exactement les mêmes : sinon le script viserait des lignes que le
      // manifeste ne contrôle pas (ou l'inverse).
      const dansSql = new Set(
        [...sql.matchAll(/'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'/gi)]
          .map((m) => m[1])
          .filter((id): id is string => typeof id === "string"),
      );
      const dansManifeste = new Set(manifeste.lignes.map((l) => l.id));

      for (const id of dansSql) {
        if (!dansManifeste.has(id)) {
          infractions.push(`drizzle/data/${nom} : identifiant hors manifeste ${id}`);
        }
      }
      for (const id of dansManifeste) {
        if (!dansSql.has(id)) {
          infractions.push(`drizzle/data/${nom} : identifiant du manifeste absent du SQL ${id}`);
        }
      }

      // Le manifeste annonce un nombre : il doit correspondre à sa liste.
      if (manifeste.nombre_attendu !== manifeste.lignes.length) {
        infractions.push(
          `drizzle/data/${nom} : nombre_attendu (${manifeste.nombre_attendu}) ` +
            `≠ nombre de lignes listées (${manifeste.lignes.length})`,
        );
      }

      // Chaque ligne visée doit nommer une boutique, et la boutique visée
      // doit exister : sans cela, la jointure ne trouverait rien et la
      // reprise ne ferait rien.
      for (const ligne of manifeste.lignes) {
        if (!/^[0-9a-f-]{36}$/i.test(ligne.shop_id_attendu)) {
          infractions.push(`drizzle/data/${nom} : boutique attendue invalide pour ${ligne.id}`);
        }
      }
    }

    expect(infractions, `Reprise de données incohérente :\n- ${infractions.join("\n- ")}`).toEqual(
      [],
    );
  });
});
