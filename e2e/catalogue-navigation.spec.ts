import { expect, test, type Page } from "@playwright/test";
import { ensureAccount, gotoSafely, login } from "./helpers/auth";

/**
 * Restructuration du module « Catalogue et stocks ».
 *
 * La sidebar ne montre plus sept entrées à plat : elle montre **deux
 * rubriques** — « Produits & catalogue » (Produits, Catégories, Prix, Stocks)
 * et « Gestion du stock » (Mouvements, Entrepôts, Inventaires) — chacune
 * ouvrant un menu déroulant de vues.
 *
 * Ces tests vérifient :
 *
 * 1. la structure exacte de la sidebar (deux rubriques, sept vues) ;
 * 2. que chaque vue affiche **son propre** contenu, pas un écran générique ;
 * 3. que les données Jumia sont distinguées des saisies locales, et qu'une
 *    donnée absente s'affiche « — » (jamais 0) ;
 * 4. la même structure dans le tiroir de la Mini App ;
 * 5. la lisibilité dans les trois thèmes.
 */

const VUES_PRODUITS = [
  { href: "/produits", titre: "Produits" },
  { href: "/categories", titre: "Catégories" },
  { href: "/prix", titre: "Prix" },
  { href: "/stocks", titre: "Stocks" },
] as const;

const VUES_STOCK = [
  { href: "/mouvements", titre: "Mouvements de stock" },
  { href: "/entrepots", titre: "Entrepôts" },
  { href: "/inventaires", titre: "Inventaires" },
] as const;

/** Prépare un compte propriétaire avec une boutique (toutes permissions). */
async function preparer(page: Page, prefixe: string) {
  const email = `${prefixe}-${Date.now()}@exemple.ci`;
  await login(page, email, "MotDePasse123");
  const creation = await page.request.post("/api/shops", {
    data: {
      name: "BOUTIQUE CATALOGUE",
      platform: "jumia",
      externalShopId: `E2E-CATALOGUE-${Date.now()}`,
      country: "CI",
      currency: "XOF",
    },
  });
  expect(creation.ok()).toBe(true);
  return email;
}

/** Ouvre un module de la sidebar s'il est replié (l'état initial dépend de la page). */
async function ouvrirModule(page: Page, nom: string) {
  const bouton = page
    .locator("aside[aria-label='Navigation principale']")
    .getByRole("button", { name: nom });
  if ((await bouton.getAttribute("aria-expanded")) !== "true") await bouton.click();
  await expect(bouton).toHaveAttribute("aria-expanded", "true");
}

/** Titres d'une page (h1 + h2) : la signature de son contenu. */
async function titres(page: Page): Promise<string> {
  return (await page.locator("h1, h2").allInnerTexts()).join(" | ");
}

test.describe("Catalogue & stocks — rubriques", () => {
  test("la sidebar montre deux rubriques et sept vues", async ({ page }) => {
    await preparer(page, "catalogue-nav");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    const aside = page.locator("aside[aria-label='Navigation principale']");

    // Le module s'ouvre : ses deux rubriques sont visibles.
    await ouvrirModule(page, "Catalogue et stocks");
    await expect(aside.getByRole("button", { name: "Produits & catalogue" })).toBeVisible();
    await expect(aside.getByRole("button", { name: "Gestion du stock" })).toBeVisible();

    // Les sept vues ne sont pas listées à plat : elles sont dans les rubriques.
    await expect(aside.getByRole("link", { name: "Produits", exact: true })).toHaveCount(0);
    await expect(aside.getByRole("link", { name: "Mouvements", exact: true })).toHaveCount(0);

    // Rubrique « Produits & catalogue » : les quatre vues.
    await ouvrirModule(page, "Produits & catalogue");
    for (const vue of VUES_PRODUITS) {
      await expect(aside.getByRole("link", { name: vue.titre, exact: true })).toBeVisible();
    }
    // Les vues de l'autre rubrique restent masquées tant qu'elle est fermée.
    await expect(aside.getByRole("link", { name: "Entrepôts", exact: true })).toHaveCount(0);

    // Rubrique « Gestion du stock » : les trois vues.
    await ouvrirModule(page, "Gestion du stock");
    for (const vue of VUES_STOCK) {
      await expect(
        aside.getByRole("link", { name: vue.titre.replace(" de stock", ""), exact: true }),
      ).toBeVisible();
    }
  });

  test("les deux rubriques sont annoncées même quand le module est replié", async ({ page }) => {
    await preparer(page, "catalogue-apercu");

    // Sur une page hors du module (le tableau de bord), le module est
    // replié : les deux rubriques doivent tout de même être annoncées,
    // sinon la nouvelle structure est invisible.
    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    const aside = page.locator("aside[aria-label='Navigation principale']");
    const module = aside.getByRole("button", { name: "Catalogue et stocks" });
    expect(await module.getAttribute("aria-expanded")).toBe("false");

    // L'aperçu annonce les deux rubriques.
    const apercu = aside.locator("ul").filter({ hasText: "Produits & catalogue" }).first();
    await expect(apercu.getByText("Produits & catalogue", { exact: true })).toBeVisible();
    await expect(apercu.getByText("Gestion du stock", { exact: true })).toBeVisible();

    // Un clic sur l'aperçu ouvre le module et déplie la rubrique : le chemin
    // vers une vue reste unique.
    await apercu.getByRole("button", { name: "Gestion du stock" }).click();
    await expect(module).toHaveAttribute("aria-expanded", "true");
    await expect(
      aside.getByRole("link", { name: "Mouvements", exact: true }),
    ).toBeVisible();
    await expect(aside.getByRole("link", { name: "Entrepôts", exact: true })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Inventaires", exact: true })).toBeVisible();
  });

  test("chaque vue de « Produits & catalogue » affiche son propre contenu", async ({ page }) => {
    await preparer(page, "catalogue-vues");

    const signatures = new Set<string>();
    for (const vue of VUES_PRODUITS) {
      await gotoSafely(page, vue.href);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { name: vue.titre, level: 1 })).toBeVisible({
        timeout: 30_000,
      });
      const signature = await titres(page);
      expect(signature.length, `${vue.href} doit avoir un contenu`).toBeGreaterThan(0);
      signatures.add(signature);
    }

    // Aucun écran n'est la copie d'un autre.
    expect(signatures.size).toBe(VUES_PRODUITS.length);
  });

  test("chaque vue de « Gestion du stock » affiche son propre contenu", async ({ page }) => {
    await preparer(page, "stock-vues");

    const signatures = new Set<string>();
    for (const vue of VUES_STOCK) {
      await gotoSafely(page, vue.href);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { name: vue.titre, level: 1 })).toBeVisible({
        timeout: 30_000,
      });
      const signature = await titres(page);
      expect(signature.length, `${vue.href} doit avoir un contenu`).toBeGreaterThan(0);
      signatures.add(signature);
    }

    expect(signatures.size).toBe(VUES_STOCK.length);
  });

  test("les prix distinguent la donnée Jumia de la saisie locale", async ({ page }) => {
    await preparer(page, "catalogue-prix");

    await gotoSafely(page, "/prix");
    await page.waitForLoadState("networkidle");

    await expect(page.getByRole("heading", { name: "Prix", level: 1 })).toBeVisible();
    // La page annonce les deux origines : prix lus chez Jumia, prix d'achat
    // saisi à la main.
    await expect(page.getByText(/viennent de\s+Jumia/i)).toBeVisible();
    await expect(page.getByText(/à la main/i).first()).toBeVisible();
    // Sans synchronisation, aucune valeur n'est inventée.
    await expect(page.getByText(/Aucune déclinaison enregistrée/)).toBeVisible();

    // Quand des déclinaisons existent, l'en-tête distingue les colonnes.
    const table = page.locator("table");
    if (await table.count()) {
      await expect(page.getByRole("columnheader", { name: /Prix \(Jumia\)/ })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: /Prix d.achat \(saisie\)/ })).toBeVisible();
    }
  });

  test("les stocks n'affichent jamais de zéro pour une donnée absente", async ({ page }) => {
    await preparer(page, "catalogue-stocks");

    await gotoSafely(page, "/stocks");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { name: "Stocks", level: 1 })).toBeVisible();
    await expect(page.getByText(/Aucune déclinaison enregistrée/)).toBeVisible();

    // Les vues de stock affichent l'état réel : rien n'est inventé.
    await gotoSafely(page, "/mouvements");
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(/L'historique des variations n'est pas conservé/)).toBeVisible();

    await gotoSafely(page, "/entrepots");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByText(/Aucun emplacement Jumia Express n'est lisible/),
    ).toBeVisible();

    await gotoSafely(page, "/inventaires");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByText(/Aucune correction automatique n'est appliquée/),
    ).toBeVisible();
  });

  test("la Mini App propose les deux rubriques et les sept vues", async ({ page, context }) => {
    const email = `catalogue-mini-${Date.now()}@exemple.ci`;
    await ensureAccount(page, email, "MotDePasse123");
    const creation = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE CATALOGUE",
        platform: "jumia",
        externalShopId: `E2E-MINI-CATALOGUE-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    expect(creation.ok()).toBe(true);
    await login(page, email, "MotDePasse123");
    await context.addCookies([{ name: "teu_ui", value: "mini", domain: "localhost", path: "/" }]);

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /^plus$/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 30_000 });

    await dialog.getByRole("button", { name: "Tout ouvrir" }).click();

    // Les deux rubriques sont proposées.
    await expect(dialog.getByRole("button", { name: "Produits & catalogue" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Gestion du stock" })).toBeVisible();

    // Les sept vues sont accessibles.
    for (const vue of [...VUES_PRODUITS, ...VUES_STOCK]) {
      await expect(
        dialog.getByRole("link", { name: vue.titre.replace(" de stock", ""), exact: true }),
      ).toBeVisible({ timeout: 30_000 });
    }
  });

  test("les rubriques restent lisibles dans les trois thèmes", async ({ page }) => {
    await preparer(page, "catalogue-themes");

    for (const theme of ["night", "light", "dark"] as const) {
      await page.request.put("/api/preferences/theme", { data: { theme } });

      await gotoSafely(page, "/produits");
      await page.waitForLoadState("networkidle");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      const aside = page.locator("aside[aria-label='Navigation principale']");
      await ouvrirModule(page, "Catalogue et stocks");
      await ouvrirModule(page, "Produits & catalogue");

      // Les deux rubriques sont lisibles et le menu ne déborde pas.
      await expect(aside.getByRole("button", { name: "Produits & catalogue" })).toBeVisible();
      await expect(aside.getByRole("button", { name: "Gestion du stock" })).toBeVisible();
      await expect(aside.getByRole("link", { name: "Prix", exact: true })).toBeVisible();

      const debordement = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(debordement, `débordement horizontal en thème ${theme}`).toBeLessThanOrEqual(0);
    }
  });
});
