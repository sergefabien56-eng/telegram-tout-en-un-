import { expect, test } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Publication d'une même fiche sur **plusieurs boutiques en même temps**.
 *
 * L'option existe depuis le lot 3, mais elle était **invisible** : le bloc
 * n'apparaissait qu'une fois la boutique de référence choisie, avec un libellé
 * de légende (« Déployer aussi sur (0/20) »). Pour qui ne cherchait pas
 * exactement ce mot, la fonctionnalité n'existait pas.
 *
 * Ce test verrouille ce qui doit rester vrai :
 * - le bloc est visible **dès l'arrivée** sur la page, sans boutique choisie ;
 * - les boutiques y sont listées, cochables ;
 * - « Tout sélectionner » vise toutes les boutiques d'un clic ;
 * - le récapitulatif dit où la fiche partira.
 *
 * Aucune boutique Jumia réelle n'est contactée : aucun déploiement n'est
 * déclenché ici.
 */
test.describe.serial("Publication sur plusieurs boutiques", () => {
  test("l'option multi-boutiques est visible d'emblée et se coche en un clic", async ({ page }) => {
    const email = `multi-cibles-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");

    for (const nom of ["BOUTIQUE A", "BOUTIQUE B", "BOUTIQUE C"]) {
      const created = await page.request.post("/api/shops", {
        data: {
          name: nom,
          platform: "jumia",
          externalShopId: `E2E-MULTI-${nom}-${Date.now()}`,
          country: "CI",
          currency: "XOF",
        },
      });
      expect(created.ok()).toBe(true);
    }

    // Aucune boutique de référence choisie : c'est le cas d'arrivée.
    await gotoSafely(page, "/boutiques/produits/nouveau");
    await page.waitForLoadState("domcontentloaded");

    const bloc = page.getByTestId("bloc-cibles");
    await expect(bloc).toBeVisible();
    await expect(bloc).toContainText("Envoyer la même fiche sur d'autres boutiques");

    // Les trois boutiques sont proposées, cochables, dès l'arrivée.
    const lignes = bloc.getByTestId("ligne-cible");
    await expect(lignes).toHaveCount(3);
    for (const nom of ["BOUTIQUE A", "BOUTIQUE B", "BOUTIQUE C"]) {
      await expect(lignes.getByText(nom)).toBeVisible();
    }

    // « Tout sélectionner » : les trois boutiques sont visées d'un clic.
    await bloc.getByTestId("tout-selectionner").click();
    for (const nom of ["BOUTIQUE A", "BOUTIQUE B", "BOUTIQUE C"]) {
      await expect(lignes.getByText(nom).locator("xpath=ancestor::label")).toContainText(nom);
    }
    await expect(bloc).toContainText("3 boutiques sélectionnées sur 3 disponibles");
  });

  test("la boutique de référence quitte la liste des cibles et le périmètre est annoncé", async ({
    page,
  }) => {
    const email = `multi-portee-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");

    const ids: string[] = [];
    for (const nom of ["BOUTIQUE A", "BOUTIQUE B"]) {
      const created = await page.request.post("/api/shops", {
        data: {
          name: nom,
          platform: "jumia",
          externalShopId: `E2E-PORTEE-${nom}-${Date.now()}`,
          country: "CI",
          currency: "XOF",
        },
      });
      const payload = (await created.json()) as { data?: { id: string } };
      ids.push(payload.data?.id as string);
    }
    const [shopA, shopB] = ids;

    await gotoSafely(page, "/boutiques/produits/nouveau");
    await page.waitForLoadState("domcontentloaded");

    const bloc = page.getByTestId("bloc-cibles");
    await expect(bloc).toBeVisible();

    // On choisit la boutique de référence : elle n'est plus une cible.
    const select = page.locator("select").filter({ has: page.locator('option[value=""]') }).first();
    await select.selectOption(shopA);
    await expect(bloc.getByTestId("ligne-cible")).toHaveCount(1);
    await expect(bloc.getByTestId("ligne-cible")).toContainText("BOUTIQUE B");
    await expect(bloc.getByTestId("ligne-cible")).not.toContainText("BOUTIQUE A");

    // Le récapitulatif annonce où la fiche partira.
    const portee = page.getByTestId("portee-deploiement");
    await expect(portee).toBeVisible();
    await expect(portee).toContainText("BOUTIQUE A");
    await expect(portee).toContainText("Cochez d'autres boutiques");

    // Une cible cochée : le périmètre annonce la boutique supplémentaire.
    await bloc.getByTestId("ligne-cible").getByText("BOUTIQUE B").click();
    await expect(portee).toContainText("BOUTIQUE A + 1 autre boutique");
    await expect(portee).toContainText("son propre prix et son propre stock");
  });
});
