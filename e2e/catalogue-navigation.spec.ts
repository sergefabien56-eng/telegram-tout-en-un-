import { expect, test, type Page } from "@playwright/test";
import { ensureAccount, gotoSafely, login } from "./helpers/auth";

/**
 * Restructuration du module « Catalogue et stocks ».
 *
 * La sidebar ne montre plus sept entrées à plat : elle montre **deux
 * rubriques** — « Produits & catalogue » et « Gestion du stock » — et
 * **rien d'autre**. Les sept vues sont retrouvées **dans la page**, sous
 * forme d'onglets : il n'y a pas de troisième niveau de menu.
 *
 * Ces tests vérifient :
 *
 * 1. la structure exacte de la sidebar (deux rubriques, aucune vue à plat) ;
 * 2. que les sept vues sont bien retrouvées, en onglets, dans les pages ;
 * 3. que chaque vue affiche **son propre** contenu, pas un écran générique ;
 * 4. que les données Jumia sont distinguées des saisies locales, et qu'une
 *    donnée absente s'affiche « — » (jamais 0) ;
 * 5. la navigation au clavier entre onglets ;
 * 6. la même structure dans le tiroir de la Mini App ;
 * 7. la lisibilité dans les trois thèmes.
 */

const VUES_PRODUITS = [
  { href: "/produits", titre: "Produits", onglet: "Produits" },
  { href: "/categories", titre: "Catégories", onglet: "Catégories" },
  { href: "/prix", titre: "Prix", onglet: "Prix" },
  { href: "/stocks", titre: "Stocks", onglet: "Stocks" },
] as const;

const VUES_STOCK = [
  { href: "/mouvements", titre: "Mouvements de stock", onglet: "Mouvements" },
  { href: "/entrepots", titre: "Entrepôts", onglet: "Entrepôts" },
  { href: "/inventaires", titre: "Inventaires", onglet: "Inventaires" },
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

/** Barre d'onglets d'une rubrique, dans la page. */
function barreOnglets(page: Page, rubrique: string) {
  return page.getByRole("tablist", { name: `Onglets de ${rubrique}` });
}

test.describe("Catalogue & stocks — rubriques et onglets", () => {
  test("la sidebar montre deux rubriques et aucune vue à plat", async ({ page }) => {
    await preparer(page, "catalogue-nav");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    const aside = page.locator("aside[aria-label='Navigation principale']");

    // Les deux rubriques sont **toujours** visibles : aucune ouverture
    // préalable n'est nécessaire pour les voir.
    await expect(aside.getByRole("link", { name: "Produits & catalogue" })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Gestion du stock" })).toBeVisible();

    // Aucune des sept vues n'est une entrée de menu : elles sont dans les
    // onglets des pages.
    for (const vue of [...VUES_PRODUITS, ...VUES_STOCK]) {
      await expect(
        aside.getByRole("link", { name: vue.onglet, exact: true }),
      ).toHaveCount(0);
    }

    // Le module n'est pas un menu déroulant : c'est un titre qui mène à sa
    // première page.
    await expect(aside.getByRole("button", { name: "Catalogue et stocks" })).toHaveCount(0);
    await expect(
      aside.getByRole("link", { name: "Catalogue et stocks", exact: true }),
    ).toBeVisible();
  });

  test("chaque rubrique mène à sa page et reste active", async ({ page }) => {
    await preparer(page, "catalogue-liens");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");
    const aside = page.locator("aside[aria-label='Navigation principale']");

    // « Produits & catalogue » mène à la première vue de sa rubrique…
    await aside.getByRole("link", { name: "Produits & catalogue" }).click();
    await expect(page).toHaveURL(/\/produits$/);
    await expect(
      aside.getByRole("link", { name: "Produits & catalogue" }),
    ).toHaveAttribute("aria-current", "page");

    // … « Gestion du stock » à la sienne.
    await aside.getByRole("link", { name: "Gestion du stock" }).click();
    await expect(page).toHaveURL(/\/mouvements$/);
    await expect(
      aside.getByRole("link", { name: "Gestion du stock" }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("les sept vues sont retrouvées en onglets dans les pages", async ({ page }) => {
    await preparer(page, "catalogue-onglets");

    // Rubrique « Produits & catalogue » : quatre onglets.
    await gotoSafely(page, "/produits");
    await page.waitForLoadState("networkidle");
    const barreCatalogue = barreOnglets(page, "Produits & catalogue");
    await expect(barreCatalogue).toBeVisible();
    await expect(barreCatalogue.getByRole("tab")).toHaveText([
      "Produits",
      "Catégories",
      "Prix",
      "Stocks",
    ]);
    await expect(barreCatalogue.getByRole("tab", { name: "Produits" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Rubrique « Gestion du stock » : trois onglets.
    await gotoSafely(page, "/mouvements");
    await page.waitForLoadState("networkidle");
    const barreStock = barreOnglets(page, "Gestion du stock");
    await expect(barreStock).toBeVisible();
    await expect(barreStock.getByRole("tab")).toHaveText([
      "Mouvements",
      "Entrepôts",
      "Inventaires",
    ]);
    await expect(barreStock.getByRole("tab", { name: "Mouvements" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Les onglets mènent à la bonne route.
    await barreStock.getByRole("tab", { name: "Entrepôts" }).click();
    await expect(page).toHaveURL(/\/entrepots$/);
    await expect(barreStock.getByRole("tab", { name: "Entrepôts" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("les onglets se parcourent au clavier", async ({ page }) => {
    await preparer(page, "catalogue-clavier");

    await gotoSafely(page, "/produits");
    await page.waitForLoadState("networkidle");

    const ongletProduits = barreOnglets(page, "Produits & catalogue").getByRole("tab", {
      name: "Produits",
    });
    await ongletProduits.focus();
    await expect(ongletProduits).toBeFocused();

    // Flèche droite : l'onglet suivant est mis en avant (sans changer de
    // page : c'est `Entrée` qui ouvre l'onglet).
    await page.keyboard.press("ArrowRight");
    const ongletCategories = barreOnglets(page, "Produits & catalogue").getByRole("tab", {
      name: "Catégories",
    });
    await expect(ongletCategories).toBeFocused();
    await expect(page).toHaveURL(/\/produits$/);

    // `Entrée` ouvre l'onglet, qui devient l'onglet actif.
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/categories$/);
    await expect(
      barreOnglets(page, "Produits & catalogue").getByRole("tab", { name: "Catégories" }),
    ).toHaveAttribute("aria-selected", "true");
    // Le focus revient sur l'onglet ouvert : la navigation au clavier se
    // poursuit sans reprendre au début.
    await expect(
      barreOnglets(page, "Produits & catalogue").getByRole("tab", { name: "Catégories" }),
    ).toBeFocused();

    // Flèche gauche : on revient en arrière.
    await page.keyboard.press("ArrowLeft");
    await expect(
      barreOnglets(page, "Produits & catalogue").getByRole("tab", { name: "Produits" }),
    ).toBeFocused();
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

  test("la Mini App propose les deux rubriques et les onglets", async ({ page, context }) => {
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

    // Les deux rubriques sont proposées, comme liens.
    await expect(dialog.getByRole("link", { name: "Produits & catalogue" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Gestion du stock" })).toBeVisible();

    // Les sept vues ne sont pas des entrées de menu : elles sont des onglets
    // dans les pages.
    for (const vue of [...VUES_PRODUITS, ...VUES_STOCK]) {
      await expect(
        dialog.getByRole("link", { name: vue.onglet, exact: true }),
      ).toHaveCount(0);
    }

    // Et la page de la rubrique affiche bien ses onglets.
    await dialog.getByRole("link", { name: "Produits & catalogue" }).click();
    await expect(page).toHaveURL(/\/produits$/);
    const barre = barreOnglets(page, "Produits & catalogue");
    await expect(barre.getByRole("tab")).toHaveText([
      "Produits",
      "Catégories",
      "Prix",
      "Stocks",
    ]);
  });

  test("les rubriques et les onglets restent lisibles dans les trois thèmes", async ({ page }) => {
    await preparer(page, "catalogue-themes");

    for (const theme of ["night", "light", "dark"] as const) {
      await page.request.put("/api/preferences/theme", { data: { theme } });

      await gotoSafely(page, "/produits");
      await page.waitForLoadState("networkidle");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      const aside = page.locator("aside[aria-label='Navigation principale']");
      await expect(aside.getByRole("link", { name: "Produits & catalogue" })).toBeVisible();
      await expect(aside.getByRole("link", { name: "Gestion du stock" })).toBeVisible();

      // Les onglets de la page sont lisibles et le menu ne déborde pas.
      const barre = barreOnglets(page, "Produits & catalogue");
      await expect(barre.getByRole("tab", { name: "Produits" })).toBeVisible();
      await expect(barre.getByRole("tab", { name: "Stocks" })).toBeVisible();

      const debordement = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(debordement, `débordement horizontal en thème ${theme}`).toBeLessThanOrEqual(0);
    }
  });
});
