import { expect, test, type Page } from "@playwright/test";
import { ensureAccount, gotoSafely, login } from "./helpers/auth";

/**
 * Restructuration du module « Catalogue & stocks ».
 *
 * La barre latérale ne montre plus sept entrées à plat : elle montre **deux
 * rubriques** — « Produits & catalogue » et « Gestion du stock » — et
 * **rien d'autre**.
 *
 * Dans la page, chaque rubrique a sa présentation :
 *
 * - « Produits & catalogue » : un **menu déroulant compact** (Produits,
 *   Catégories, Prix, Stocks). Chaque entrée mène à la **vraie** vue, avec
 *   son contenu et ses actions ;
 * - « Gestion du stock » : des **onglets internes** (Mouvements, Entrepôts,
 *   Inventaires), présentés ainsi dans la maquette.
 *
 * Ces tests vérifient :
 *
 * 1. la structure exacte de la barre latérale (deux rubriques, aucune vue à plat) ;
 * 2. le menu déroulant compact et son passage aux quatre vraies vues ;
 * 3. les onglets internes de « Gestion du stock » ;
 * 4. la **navigation au clavier** du menu (ouverture, parcours, activation,
 *    fermeture par Échap) ;
 * 5. que chaque vue affiche **son propre** contenu, pas un écran générique ;
 * 6. que les données Jumia sont distinguées des saisies locales, et qu'une
 *    donnée absente s'affiche « — » (jamais 0) ;
 * 7. le même comportement dans le tiroir de la Mini App (Telegram) ;
 * 8. la lisibilité dans les trois thèmes.
 */

const VUES_PRODUITS = [
  { href: "/produits", titre: "Produits", vue: "Produits" },
  { href: "/categories", titre: "Catégories", vue: "Catégories" },
  { href: "/prix", titre: "Prix", vue: "Prix" },
  { href: "/stocks", titre: "Stocks", vue: "Stocks" },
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

/** Bouton du menu déroulant compact de « Produits & catalogue ». */
function boutonMenu(page: Page, vue: string) {
  return page.getByRole("button", { name: vue, exact: true });
}

/** Menu déroulant compact de « Produits & catalogue ». */
function menu(page: Page) {
  return page.getByRole("menu", { name: "Choisir une vue de Produits & catalogue" });
}

/** Barre d'onglets de « Gestion du stock ». */
function barreOnglets(page: Page, rubrique: string) {
  return page.getByRole("tablist", { name: `Onglets de ${rubrique}` });
}

test.describe("Catalogue & stocks — rubriques, menu déroulant et onglets", () => {
  test("la sidebar montre deux rubriques et aucune vue à plat", async ({ page }) => {
    await preparer(page, "catalogue-nav");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    const aside = page.locator("aside[aria-label='Navigation principale']");

    // Le module est repliable et contient **ses deux rubriques** : rien
    // d'autre. Les sept vues sont dans les pages, pas dans le menu.
    await ouvrirModule(page, "Catalogue & stocks");
    await expect(aside.getByRole("link", { name: "Produits & catalogue" })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Gestion du stock" })).toBeVisible();

    // Aucune des sept vues n'est une entrée de menu : elles sont dans les
    // pages.
    for (const vue of [...VUES_PRODUITS, ...VUES_STOCK]) {
      await expect(
        aside.getByRole("link", { name: vue.titre.replace(" de stock", ""), exact: true }),
      ).toHaveCount(0);
    }

    // Le module n'est pas une entrée de menu : c'est un titre repliable.
    await expect(
      aside.getByRole("link", { name: "Catalogue & stocks", exact: true }),
    ).toHaveCount(0);
    await expect(
      aside.getByRole("button", { name: "Catalogue & stocks", exact: true }),
    ).toBeVisible();
  });

  test("chaque rubrique mène à sa page et reste active", async ({ page }) => {
    await preparer(page, "catalogue-liens");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");
    const aside = page.locator("aside[aria-label='Navigation principale']");
    await ouvrirModule(page, "Catalogue & stocks");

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

  test("le menu déroulant compact mène aux quatre vraies vues", async ({ page }) => {
    await preparer(page, "catalogue-menu");

    await gotoSafely(page, "/produits");
    await page.waitForLoadState("networkidle");

    // Le menu est fermé au départ : la page n'affiche qu'un bouton compact.
    await expect(menu(page)).toHaveCount(0);
    await expect(boutonMenu(page, "Produits")).toBeVisible();
    await expect(boutonMenu(page, "Produits")).toHaveAttribute("aria-expanded", "false");

    // Ouvert : les quatre vues de la rubrique, et la vue courante marquée.
    await boutonMenu(page, "Produits").click();
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).getByRole("menuitem")).toHaveText([
      "Produits",
      "Catégories",
      "Prix",
      "Stocks",
    ]);
    await expect(menu(page).getByRole("menuitem", { name: "Produits" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Chaque entrée mène à la **vraie** vue : sa route, son titre, son
    // contenu propre.
    const signatures = new Set<string>();
    for (const vue of VUES_PRODUITS) {
      await gotoSafely(page, vue.href);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { name: vue.titre, level: 1 })).toBeVisible({
        timeout: 30_000,
      });
      // Le bouton du menu porte le nom de la vue affichée.
      await expect(boutonMenu(page, vue.vue)).toBeVisible();
      const signature = await titres(page);
      expect(signature.length, `${vue.href} doit avoir un contenu`).toBeGreaterThan(0);
      signatures.add(signature);
    }
    // Aucun écran n'est la copie d'un autre.
    expect(signatures.size).toBe(VUES_PRODUITS.length);
  });

  test("le menu déroulant se parcourt au clavier", async ({ page }) => {
    await preparer(page, "catalogue-clavier");

    await gotoSafely(page, "/produits");
    await page.waitForLoadState("networkidle");

    // Le bouton s'atteint au clavier et s'ouvre.
    const declencheur = boutonMenu(page, "Produits");
    await declencheur.focus();
    await expect(declencheur).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();

    // Le focus entre dans le menu, sur la vue affichée.
    await expect(menu(page).getByRole("menuitem", { name: "Produits" })).toBeFocused();

    // Flèche bas : l'entrée suivante est mise en avant.
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).getByRole("menuitem", { name: "Catégories" })).toBeFocused();

    // Entrée : la vraie vue s'affiche, avec son propre contenu.
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/categories$/);
    await expect(page.getByRole("heading", { name: "Catégories", level: 1 })).toBeVisible();
    await expect(boutonMenu(page, "Catégories")).toBeVisible();

    // Échap : le menu se referme et le focus revient au bouton.
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await expect(boutonMenu(page, "Catégories")).toBeFocused();
  });

  test("« Gestion du stock » garde ses onglets internes", async ({ page }) => {
    await preparer(page, "stock-onglets");

    await gotoSafely(page, "/mouvements");
    await page.waitForLoadState("networkidle");

    // Trois onglets, pas de menu déroulant.
    const barre = barreOnglets(page, "Gestion du stock");
    await expect(barre).toBeVisible();
    await expect(barre.getByRole("tab")).toHaveText([
      "Mouvements",
      "Entrepôts",
      "Inventaires",
    ]);
    await expect(barre.getByRole("tab", { name: "Mouvements" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page.getByRole("menu", { name: "Choisir une vue de Gestion du stock" }),
    ).toHaveCount(0);

    // Les onglets mènent à la bonne route.
    await barre.getByRole("tab", { name: "Entrepôts" }).click();
    await expect(page).toHaveURL(/\/entrepots$/);
    await expect(barre.getByRole("tab", { name: "Entrepôts" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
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

  test("la Mini App propose les deux rubriques, le menu et les onglets", async ({
    page,
    context,
  }) => {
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
    // Fenêtre étroite : c'est la largeur réelle de la Mini App sur Telegram.
    await page.setViewportSize({ width: 420, height: 820 });

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /^plus$/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 30_000 });

    await dialog.getByRole("button", { name: "Tout ouvrir" }).click();

    // Les deux rubriques sont proposées, comme liens.
    await expect(dialog.getByRole("link", { name: "Produits & catalogue" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Gestion du stock" })).toBeVisible();

    // Les sept vues ne sont pas des entrées de menu : elles sont dans les
    // pages.
    for (const vue of [...VUES_PRODUITS, ...VUES_STOCK]) {
      await expect(
        dialog.getByRole("link", { name: vue.titre.replace(" de stock", ""), exact: true }),
      ).toHaveCount(0);
    }

    // Dans la page : le menu déroulant compact fonctionne aussi dans le
    // tiroir Telegram.
    await dialog.getByRole("link", { name: "Produits & catalogue" }).click();
    await expect(page).toHaveURL(/\/produits$/);
    await boutonMenu(page, "Produits").click();
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).getByRole("menuitem")).toHaveText([
      "Produits",
      "Catégories",
      "Prix",
      "Stocks",
    ]);

    // Le menu ouvert ne déborde pas la fenêtre étroite de Telegram.
    const debordementMenu = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(debordementMenu, "débordement horizontal avec le menu ouvert dans la Mini App").toBeLessThanOrEqual(0);

    await menu(page).getByRole("menuitem", { name: "Stocks" }).click();
    await expect(page).toHaveURL(/\/stocks$/);
    await expect(page.getByRole("heading", { name: "Stocks", level: 1 })).toBeVisible();

    // « Gestion du stock » : les onglets internes, eux aussi.
    await gotoSafely(page, "/mouvements");
    await page.waitForLoadState("networkidle");
    const barre = barreOnglets(page, "Gestion du stock");
    await expect(barre.getByRole("tab")).toHaveText([
      "Mouvements",
      "Entrepôts",
      "Inventaires",
    ]);

    // Aucun débordement horizontal dans la fenêtre Telegram.
    const debordement = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(debordement).toBeLessThanOrEqual(0);
  });

  test("le menu et les onglets restent lisibles dans les trois thèmes", async ({ page }) => {
    await preparer(page, "catalogue-themes");

    for (const theme of ["night", "light", "dark"] as const) {
      await page.request.put("/api/preferences/theme", { data: { theme } });

      await gotoSafely(page, "/produits");
      await page.waitForLoadState("networkidle");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

      const aside = page.locator("aside[aria-label='Navigation principale']");
      await expect(aside.getByRole("link", { name: "Produits & catalogue" })).toBeVisible();
      await expect(aside.getByRole("link", { name: "Gestion du stock" })).toBeVisible();

      // Le menu déroulant est lisible, ouvert comme fermé.
      await expect(boutonMenu(page, "Produits")).toBeVisible();
      await boutonMenu(page, "Produits").click();
      await expect(menu(page)).toBeVisible();
      await expect(menu(page).getByRole("menuitem", { name: "Catégories" })).toBeVisible();
      await page.keyboard.press("Escape");

      // Les onglets de « Gestion du stock » aussi.
      await gotoSafely(page, "/mouvements");
      await page.waitForLoadState("networkidle");
      await expect(barreOnglets(page, "Gestion du stock").getByRole("tab", { name: "Stocks" })).toHaveCount(0);
      await expect(
        barreOnglets(page, "Gestion du stock").getByRole("tab", { name: "Entrepôts" }),
      ).toBeVisible();

      const debordement = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(debordement, `débordement horizontal en thème ${theme}`).toBeLessThanOrEqual(0);
    }
  });
});
