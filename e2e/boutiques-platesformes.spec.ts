import { expect, test } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Module « Boutiques & Plateformes ».
 *
 * Ce que le test vérifie, c'est la structure réelle du module : la section C
 * expose exactement **trois rubriques** — « Boutiques Jumia », « Ajouter un
 * produit » et « Réseaux sociaux » (bientôt) — et chaque carte de boutique
 * propose d'ajouter un produit avec la boutique présélectionnée.
 *
 * Les anciennes entrées à plat (« Toutes les boutiques », « Ajouter une
 * boutique Jumia », « Synchronisations ») ne sont plus des entrées de menu :
 * ce sont des **vues** de la rubrique « Boutiques Jumia », retrouvées dans
 * le sélecteur de vues de la page.
 *
 * La publication des produits est couverte par
 * `e2e/publication-produit-jumia.spec.ts`.
 */

test.describe.serial("Boutiques & plateformes", () => {
  test("la section C expose exactement trois rubriques", async ({ page }) => {
    const email = `boutiques-nav-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-NAV-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    // Le module est affiché en majuscules (CSS) : on cible sans casse.
    const module = page
      .locator("aside[aria-label='Navigation principale'] button[aria-expanded]")
      .filter({ hasText: /boutiques & plateformes/i })
      .first();
    await module.click();

    const menu = page.locator("aside[aria-label='Navigation principale']");

    // Trois rubriques, et rien d'autre : « Toutes les boutiques »,
    // « Ajouter une boutique Jumia » et « Synchronisations » sont des vues,
    // pas des entrées de menu.
    await expect(menu.getByRole("link", { name: "Boutiques Jumia", exact: true })).toHaveCount(
      1,
    );
    await expect(
      menu.getByRole("link", { name: "Ajouter un produit", exact: true }),
    ).toHaveCount(1);
    await expect(menu.getByText("Réseaux sociaux", { exact: true })).toHaveCount(1);

    // « Réseaux sociaux » est un emplacement « à venir » : aucun lien.
    await expect(page.getByRole("link", { name: "Réseaux sociaux" })).toHaveCount(0);

    // Aucune vue à plat dans la barre latérale.
    for (const libelle of [
      "Toutes les boutiques",
      "Ajouter une boutique Jumia",
      "Synchronisations",
    ]) {
      await expect(
        page.locator("aside[aria-label='Navigation principale']").getByText(libelle),
      ).toHaveCount(0);
    }

    // Les anciennes rubriques distinctes ne sont plus des entrées de menu.
    for (const libelle of ["Connexions Jumia", "Synchronisations", "Réglages boutiques"]) {
      await expect(
        page.locator("aside[aria-label='Navigation principale']").getByText(libelle),
      ).toHaveCount(0);
    }
  });

  test("les vues de « Boutiques Jumia » restent accessibles dans la page", async ({
    page,
  }) => {
    const email = `boutiques-vues-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-VUES-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });

    await gotoSafely(page, "/boutiques");
    await page.waitForLoadState("networkidle");

    // Le sélecteur de vues de la rubrique reprend les trois vues réelles.
    const declencheur = page
      .getByRole("button", { name: "Toutes les boutiques", exact: true })
      .first();
    await expect(declencheur).toBeVisible();
    await declencheur.click();

    const menu = page.getByRole("menu", { name: "Choisir une vue de Boutiques Jumia" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Toutes les boutiques",
      "Ajouter une boutique Jumia",
      "Synchronisations",
    ]);

    // Chaque vue mène à sa vraie page, avec son propre contenu.
    await menu.getByRole("menuitem", { name: "Synchronisations" }).click();
    await expect(page).toHaveURL(/\/boutiques\/synchronisations$/);
    await expect(page.getByRole("heading", { name: "Synchronisations", level: 1 })).toBeVisible();
  });

  test("chaque carte propose d'ajouter un produit avec la boutique présélectionnée", async ({
    page,
  }) => {
    const email = `boutiques-produit-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-PROD-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;
    expect(shopId).toBeTruthy();

    await gotoSafely(page, "/boutiques");
    await page.waitForLoadState("domcontentloaded");

    // L'action est portée par la **carte** de la boutique (pas par le menu).
    const carte = page.locator("li", { hasText: "MA BOUTIQUE" }).first();
    const action = carte.getByRole("link", { name: "Ajouter un produit" });
    await expect(action).toBeVisible();
    await action.click();

    await expect(page).toHaveURL(new RegExp(`/boutiques/produits/nouveau\\?boutique=${shopId}`));
    await expect(page.getByRole("heading", { name: "Ajouter un produit" })).toBeVisible();
    // La boutique est présélectionnée : on ne la redemande pas.
    await expect(page.locator("main").getByLabel("Boutique")).toHaveValue(shopId ?? "");
  });
});
