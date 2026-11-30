import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns, getTableName, isTable, type Table } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";

/**
 * Garde-fou **anti-dérive SQL**.
 *
 * Régression corrigée : la page Santé lisait `shops.status` en SQL brut.
 * La migration `0012_drop_shop_status` avait supprimé cette colonne, mais
 * le SQL brut n'est **pas vérifié par le compilateur** : l'erreur n'a pu
 * apparaître qu'en production (`column "status" does not exist`).
 *
 * La règle tenue par ce test :
 *
 * 1. toute table de l'application est accédée **par le schéma Drizzle** —
 *    une colonne supprimée devient alors une erreur de type, pas une panne ;
 * 2. le SQL brut ne vise que les **catalogues PostgreSQL**
 *    (`information_schema`, `pg_stat_user_tables`), qui ne dérive pas du
 *    schéma de l'application ;
 * 3. une exception nommée et justifiée reste possible (rare), et ses
 *    colonnes sont malgré tout vérifiées.
 *
 * Le test est **statique** : il ne demande aucune base et tourne donc en CI.
 */

const RACINE = fileURLToPath(new URL("../../..", import.meta.url));

/** Tables de l'application et leurs colonnes réelles (nom PostgreSQL). */
function tablesApplicatives(): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  for (const valeur of Object.values(schema)) {
    if (!isTable(valeur as Table)) continue;
    const colonnes = new Set(
      Object.values(getTableColumns(valeur as Table)).map((colonne) => colonne.name),
    );
    tables.set(getTableName(valeur as Table), colonnes);
  }
  return tables;
}

/** Fichiers applicatifs à analyser (les tests eux-mêmes sont exclus). */
function fichiersSource(): string[] {
  const fichiers: string[] = [];
  const parcourir = (dossier: string) => {
    for (const entree of readdirSync(dossier)) {
      const chemin = join(dossier, entree);
      if (statSync(chemin).isDirectory()) {
        if (entree === "__tests__" || entree === "node_modules") continue;
        parcourir(chemin);
      } else if (/\.(ts|tsx)$/.test(entree) && !entree.endsWith(".d.ts")) {
        fichiers.push(chemin);
      }
    }
  };
  parcourir(join(RACINE, "src"));
  return fichiers;
}

/**
 * Fragments SQL bruts d'un fichier.
 *
 * Les interpolations `${...}` sont remplacées par un marqueur : elles
 * désignent des colonnes du schéma, le SQL littéral restant est seul
 * analysé.
 */
function fragmentsSql(source: string): string[] {
  const fragments: string[] = [];
  const motifs = [/sql`([\s\S]*?)`/g, /sql\.raw\(\s*`([\s\S]*?)`\s*\)/g];
  for (const motif of motifs) {
    let correspondance = motif.exec(source);
    while (correspondance) {
      const corps = correspondance[1];
      if (corps) fragments.push(corps.replace(/\$\{[^}]*\}/g, " ? "));
      correspondance = motif.exec(source);
    }
  }
  return fragments;
}

/**
 * Exceptions autorisées : SQL brut visant une table de l'application.
 *
 * Chaque exception doit justifier son besoin. Le cas présent utilise
 * l'opérateur de contenance JSONB (`@>`), que le constructeur de requêtes
 * n'exprime pas directement.
 */
const EXCEPTIONS: { fichier: string; table: string; motif: string; raison: string }[] = [
  {
    fichier: "src/lib/order-items.ts",
    table: "shipment_labels",
    motif: "NOT EXISTS",
    raison:
      "l'opérateur de contenance JSONB (@>) sur order_item_ids n'est pas exprimable par le constructeur de requêtes",
  },
];

/** Table et éventuel alias après `from` / `join`. */
function tablescitees(fragment: string): { table: string; alias: string | null }[] {
  const trouvees: { table: string; alias: string | null }[] = [];
  const motif =
    /\b(?:from|join|update|into)\s+([a-z_][a-z0-9_]*)(?:\s+(?:as\s+)?([a-z_][a-z0-9_]*))?/gi;
  let correspondance = motif.exec(fragment);
  while (correspondance) {
    const table = correspondance[1];
    const alias = correspondance[2];
    if (table) {
      // `EXTRACT(... FROM x)` et autres faux positifs : on exige que le mot
      // suivant ne soit pas un mot-clé SQL.
      const suite = fragment.slice(correspondance.index + correspondance[0].length).trim();
      const motSuivant = /^([a-z_]+)/i.exec(suite)?.[1]?.toLowerCase();
      const estMotCle = motSuivant
        ? ["on", "using", "where", "group", "order", "limit", "set", "values"].includes(motSuivant)
        : false;
      if (!estMotCle) {
        trouvees.push({ table: table.toLowerCase(), alias: alias ? alias.toLowerCase() : null });
      }
    }
    correspondance = motif.exec(fragment);
  }
  return trouvees;
}

/** Colonnes listées par un `select ... from <table>`. */
function colonnesSelectionnees(fragment: string, table: string): string[] {
  const colonnes: string[] = [];
  const motif = /\bselect\s+([\s\S]*?)\s+from\s+([a-z_][a-z0-9_]*)/gi;
  let correspondance = motif.exec(fragment);
  while (correspondance) {
    const liste = correspondance[1];
    const tableCitee = correspondance[2];
    if (liste && tableCitee && tableCitee.toLowerCase() === table) {
      for (const item of liste.split(",")) {
        const propre = item.trim();
        if (!propre || propre === "*" || propre.includes("(")) continue;
        // On garde le premier mot du projet : `nom as "alias"` -> `nom`,
        // `nom::int` -> `nom`.
        const identifiant = /^([a-z_][a-z0-9_]*)/i.exec(propre)?.[1];
        if (identifiant) colonnes.push(identifiant.toLowerCase());
      }
    }
    correspondance = motif.exec(fragment);
  }
  return colonnes;
}

/** Colonnes qualifiées `alias.colonne` présentes dans le fragment. */
function colonnesQualifiees(fragment: string, alias: string): string[] {
  const colonnes: string[] = [];
  const motif = new RegExp(`\\b${alias}\\.([a-z_][a-z0-9_]*)`, "gi");
  let correspondance = motif.exec(fragment);
  while (correspondance) {
    const colonne = correspondance[1];
    if (colonne) colonnes.push(colonne.toLowerCase());
    correspondance = motif.exec(fragment);
  }
  return colonnes;
}

describe("dérive SQL : le schéma fait foi", () => {
  const tables = tablesApplicatives();

  it("le schéma expose bien les tables attendues", () => {
    // Garde-fou du garde-fou : si la lecture du schéma échoue, le test
    // passerait à vide et ne prouverait plus rien.
    expect(tables.size).toBeGreaterThan(10);
    expect(tables.get("shops")?.has("status")).toBe(false);
  });

  it("aucune requête SQL brute ne vise une table de l'application", () => {
    const infractions: string[] = [];

    for (const fichier of fichiersSource()) {
      const relatif = relative(RACINE, fichier).replace(/\\/g, "/");
      const source = readFileSync(fichier, "utf8");

      for (const fragment of fragmentsSql(source)) {
        for (const { table, alias } of tablescitees(fragment)) {
          if (!tables.has(table)) continue;

          const exception = EXCEPTIONS.find(
            (e) => e.fichier === relatif && e.table === table && fragment.includes(e.motif),
          );

          if (!exception) {
            infractions.push(
              `${relatif} : SQL brut sur la table « ${table} » — ` +
                `passez par le schéma Drizzle (une colonne supprimée doit casser le build, pas la production)`,
            );
            continue;
          }

          // Exception autorisée : ses colonnes sont néanmoins vérifiées.
          const reelles = tables.get(table)!;
          const verifiees = [
            ...colonnesSelectionnees(fragment, table),
            ...(alias ? colonnesQualifiees(fragment, alias) : []),
          ];
          for (const colonne of verifiees) {
            if (!reelles.has(colonne)) {
              infractions.push(
                `${relatif} : la colonne « ${table}.${colonne} » n'existe pas dans le schéma ` +
                  `(exception : ${exception.raison})`,
              );
            }
          }
        }
      }
    }

    expect(
      infractions,
      `SQL brut sur une table de l'application :\n- ${infractions.join("\n- ")}`,
    ).toEqual([]);
  });
});
