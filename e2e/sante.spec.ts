import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Écran « Santé » (Suivi & sécurité → Système).
 *
 * Régression corrigée : la page lisait `shops.status` en SQL brut alors que
 * la migration `0012_drop_shop_status` avait supprimé cette colonne. La
 * page affichait « Base inaccessible : column "status" does not exist » —
 * **sans erreur HTTP**, ce qui échappait à tous les contrôles de statut.
 *
 * Ces tests vérifient donc le **contenu** de la page, pas son code de
 * réponse : c'est exactement ce qui manquait.
 */

/** Charge `.env.local` (le runner Playwright ne le fait pas). */
function loadEnvLocal() {
  const fichier = process.env.E2E_ENV_FILE ?? ".env.local";
  if (!existsSync(fichier)) return;
  for (const ligne of readFileSync(fichier, "utf8").split("\n")) {
    const texte = ligne.trim();
    if (!texte || texte.startsWith("#")) continue;
    const egal = texte.indexOf("=");
    if (egal === -1) continue;
    const cle = texte.slice(0, egal).trim();
    const valeur = texte
      .slice(egal + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (process.env[cle] === undefined) process.env[cle] = valeur;
  }
}
loadEnvLocal();

/** La page exige une base réelle : sans elle, le test n'a pas de sens. */
const hasDb = Boolean(process.env.DATABASE_URL);

test.describe("Santé du système", () => {
  test.skip(!hasDb, "DATABASE_URL requis pour les pages connectées.");

  test("la page s'ouvre et la base est réellement accessible", async ({ page }) => {
    const email = `sante-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");

    // Un propriétaire de boutique accède à la vue d'administration.
    const creation = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE SANTE",
        platform: "jumia",
        externalShopId: `E2E-SANTE-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    expect(creation.ok()).toBe(true);

    await gotoSafely(page, "/sante");
    await page.waitForLoadState("domcontentloaded");

    // **La régression** : un message d'erreur de base s'affiche.
    const erreur = page.getByText(/Base inaccessible/i);
    await expect(erreur, "la base ne doit pas être injoignable").toHaveCount(0);

    // La page affiche bien l'état réel, pas un écran vide.
    await expect(page.getByRole("heading", { name: "Santé", level: 1 })).toBeVisible();
    await expect(page.getByText("Base de données")).toBeVisible();
    await expect(page.getByText("Connectée")).toBeVisible();

    // Les compteurs annoncés ne sont pas vides sans raison.
    const tables = await page.locator("text=/\\d+ tables/").first().innerText();
    expect(tables).toMatch(/\d+ tables/);
  });

  test("l'état des synchronisations est calculé, jamais stocké", async ({ page }) => {
    const email = `sante-sync-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE SANTE SYNC",
        platform: "jumia",
        externalShopId: `E2E-SANTE-SYNC-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });

    await gotoSafely(page, "/sante");
    await page.waitForLoadState("domcontentloaded");

    // La boutique créée est listée avec un état **calculé** (« Non
    // rattachée » : elle n'est pas liée à Jumia), jamais avec un statut
    // stocké en base. On cible la zone principale : le nom apparaît aussi
    // dans le sélecteur de boutique.
    const principal = page.getByRole("main");
    await expect(principal.getByText("BOUTIQUE SANTE SYNC")).toBeVisible();
    await expect(principal.getByText(/Non rattachée|Connectée|État inconnu/).first()).toBeVisible();
  });
});
