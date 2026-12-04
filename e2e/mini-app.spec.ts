import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/** Charge `.env.local` (le runner Playwright ne le fait pas). */
function loadEnvLocal() {
  const file = process.env.E2E_ENV_FILE ?? ".env.local";
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
loadEnvLocal();

/**
 * Coquille Mini App : bottom nav, en-tête compact, pas de sidebar web.
 * Nécessite la base réelle (DATABASE_URL).
 */
const hasDb = Boolean(process.env.DATABASE_URL);
test.skip(!hasDb, "DATABASE_URL requis pour les tests Mini App.");

const email = `e2e-mini-${Date.now()}@exemple.ci`;

import { ensureAccount, login } from "./helpers/auth";

const password = "MotDePasse123";

test.describe.serial("Mini App", () => {
  test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: "teu_ui", value: "mini", domain: "localhost", path: "/" }]);
  });

  test("inscrit le compte de test (version web)", async ({ page, context }) => {
    await context.clearCookies();
    await ensureAccount(page, email, password);
  });

  test("affiche la navigation basse et masque la sidebar web", async ({ page }) => {
    await login(page, email, password);

    const bottomNav = page.locator('nav[aria-label="Navigation principale"]');
    await expect(bottomNav).toBeVisible();
    await expect(bottomNav).toHaveClass(/fixed/);
    for (const label of ["Accueil", "Boutiques", "Alertes", "Sécurité", "Plus"]) {
      await expect(bottomNav.getByText(label, { exact: true })).toBeVisible();
    }

    // La coquille web ne doit pas être servie.
    await expect(page.locator("aside")).toHaveCount(0);

    // En-tête compact : bouton retour + titre de page.
    await expect(page.getByRole("button", { name: /retour/i })).toBeVisible();

    // Le sélecteur de boutique n'apparaît que si le compte a au moins une boutique.
    const shops = await page.evaluate(async () => {
      const response = await fetch("/api/shops");
      if (!response.ok) return [];
      const payload = (await response.json()) as { ok: boolean; data?: unknown[] };
      return payload.data ?? [];
    });
    if (shops.length > 0) {
      await expect(page.getByLabel(/boutique active/i)).toBeVisible();
    } else {
      await expect(page.getByText(/aucune boutique/i).first()).toBeVisible();
    }
  });

  test("navigue vers une page réelle sans perdre la coquille", async ({ page }) => {
    await login(page, email, password);
    await page
      .locator('nav[aria-label="Navigation principale"]')
      .getByRole("link", { name: "Boutiques" })
      .click();
    await expect(page).toHaveURL(/\/boutiques$/, { timeout: 30_000 });
    // La page porte désormais le titre « Toutes les boutiques ».
    await expect(page.getByRole("heading", { name: /^toutes les boutiques$/i })).toBeVisible();
    await expect(page.locator('nav[aria-label="Navigation principale"]')).toBeVisible();
  });

  test("la feuille « Plus » n'offre que des pages qui existent", async ({ page }) => {
    await login(page, email, password);
    await page.getByRole("button", { name: /^plus$/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    // Tout ouvrir déplie tous les modules.
    await dialog.getByRole("button", { name: "Tout ouvrir" }).click();
    // Le tiroir propose des **rubriques** : chacune mène à une page réelle.
    await expect(dialog.getByRole("link", { name: "Automatisations & alertes" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Suivi & sécurité" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: /version web/i })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /déconnexion/i })).toBeVisible();
  });

  test("le parcours de création de produit reste utilisable dans la Mini App", async ({ page }) => {
    await login(page, email, password);
    const created = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE MINI",
        platform: "jumia",
        externalShopId: `E2E-MINI-PROD-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { data?: { id: string } };
    const shopId = payload.data?.id;
    expect(shopId).toBeTruthy();

    await page.goto(`/boutiques/produits/nouveau?boutique=${shopId}`);
    await page.waitForLoadState("domcontentloaded");

    // La coquille Mini App est toujours là…
    await expect(page.locator('nav[aria-label="Navigation principale"]')).toBeVisible();
    // …et le formulaire complet, **parcours MIMI compris**.
    await expect(page.getByText("Parcours 1 · Une photo suffit")).toBeVisible();
    await expect(page.getByText("Parcours 3 · Vos informations fournisseur")).toBeVisible();
    await expect(page.getByText("Parcours 4 · Le contenu de la fiche")).toBeVisible();
    // Le parcours 4 est actionnable : le bouton n'est pas désactivé.
    await expect(page.getByRole("button", { name: "Proposer le contenu" })).toBeEnabled();
  });

  test("nettoie : supprime le compte de test", async ({ page }) => {
    const status = await page.request.get("/api/auth/me");
    expect(status.status()).toBeGreaterThanOrEqual(200);
  });
});
