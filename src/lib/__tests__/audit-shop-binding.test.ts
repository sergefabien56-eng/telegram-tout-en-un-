import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RATTACHEMENT AU JOURNAL — garde-fou statique.
 *
 * Régression corrigée : l'aide `audit()` ne renseignait jamais `shop_id`.
 * La colonne existait, indexée, et trois écrans filtrent le journal dessus —
 * mais elle restait vide. Le filtrage par boutique ne pouvait donc s'appuyer
 * que sur l'auteur de l'action.
 *
 * Ce contrôle est **statique** : il vérifie, dans le code source, que toute
 * action journalisée sur une boutique est bien rattachée à elle. Un test
 * d'intégration prouve le comportement ; celui-ci empêche le code de
 * dériver à nouveau, sans avoir à exécuter quoi que ce soit.
 *
 * Périmètre : les routes sous `api/shops/[id]` et les modules de
 * synchronisation. Ce sont les actions qui concernent une boutique précise.
 * Les actions d'authentification ou d'administration globale n'ont pas de
 * boutique à rattacher : elles en sont donc exclues.
 */
const SRC = join(process.cwd(), "src");

/** Fichiers dont chaque appel `audit()` concerne une boutique identifiée. */
const SHOP_SCOPED = [
  "app/api/shops/[id]/achats/[purchaseId]/route.ts",
  "app/api/shops/[id]/achats/route.ts",
  "app/api/shops/[id]/auto-sync/route.ts",
  "app/api/shops/[id]/catalogue/referentiel/route.ts",
  "app/api/shops/[id]/commandes/export/route.ts",
  "app/api/shops/[id]/commandes/sync/route.ts",
  "app/api/shops/[id]/depenses/[expenseId]/route.ts",
  "app/api/shops/[id]/depenses/route.ts",
  "app/api/shops/[id]/disconnect/route.ts",
  "app/api/shops/[id]/etiquettes/generer/route.ts",
  "app/api/shops/[id]/finances/export/route.ts",
  "app/api/shops/[id]/jumia-link/route.ts",
  "app/api/shops/[id]/members/[userId]/route.ts",
  "app/api/shops/[id]/members/route.ts",
  "app/api/shops/[id]/paiements/sync/route.ts",
  "app/api/shops/[id]/prix-achat/route.ts",
  "app/api/shops/[id]/produits/export/route.ts",
  "app/api/shops/[id]/produits/publications/route.ts",
  "app/api/shops/[id]/produits/sync/route.ts",
  "app/api/shops/[id]/rapprochements/route.ts",
  "app/api/shops/[id]/route.ts",
  "app/api/shops/[id]/stocks/export/route.ts",
  "app/api/shops/[id]/sync/route.ts",
  "lib/catalog-sync.ts",
  "lib/full-sync.ts",
  "lib/labels-sync.ts",
  "lib/orders-sync.ts",
  "lib/payments-sync.ts",
];

/**
 * Extrait les blocs `audit({ ... })` d'un fichier.
 *
 * Le bloc est délimité par `audit({` et la ligne `});` de même indentation
 * que l'appel — les métadonnées contiennent des objets imbriqués, une simple
 * recherche de `});` ne suffirait pas.
 */
function auditBlocks(source: string): string[] {
  const lines = source.split("\n");
  const blocks: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (!/audit\(\{/.test(line)) continue;
    const indent = line.length - line.trimStart().length;
    const block: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j += 1) {
      const current = lines[j] ?? "";
      if (current.trim() === "});" && current.length - current.trimStart().length === indent) break;
      block.push(current);
    }
    blocks.push(block.join("\n"));
    i = j;
  }
  return blocks;
}

describe("journal rattaché à la boutique (contrôle statique)", () => {
  it("rattache à la boutique chaque action journalisée sur une boutique", () => {
    const manques: string[] = [];

    for (const relative of SHOP_SCOPED) {
      const path = join(SRC, relative);
      const source = readFileSync(path, "utf8");
      const blocks = auditBlocks(source);
      expect(blocks.length, `${relative} ne journalise aucune action`).toBeGreaterThan(0);

      blocks.forEach((block, index) => {
        if (!/^\s*shopId:/m.test(block)) {
          manques.push(`${relative} — appel ${index + 1}`);
        }
      });
    }

    expect(
      manques,
      `Actions journalisées sans rattachement à leur boutique :\n${manques.join("\n")}`,
    ).toEqual([]);
  });

  it("renseigne la colonne shop_id dans le helper audit()", () => {
    const source = readFileSync(join(SRC, "lib/audit.ts"), "utf8");
    // Le helper doit écrire la colonne, pas seulement l'accepter.
    expect(source).toMatch(/shopId:\s*params\.shopId\s*\?\?\s*null/);
  });
});
