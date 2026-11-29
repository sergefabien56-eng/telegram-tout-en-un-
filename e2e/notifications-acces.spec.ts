import { expect, test } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Accès direct aux notifications depuis la cloche.
 *
 * La cloche de l'en-tête ouvre un panneau : depuis ce panneau, on doit
 * pouvoir **atteindre la page** « Notifications » (historique et préférences)
 * sans passer par le menu latéral.
 */
test("La cloche donne accès direct à la page des notifications", async ({ page }) => {
  const email = `notif-e2e-${Date.now()}@exemple.ci`;
  await login(page, email, "MotDePasse123");

  await gotoSafely(page, "/dashboard");
  await page.waitForLoadState("networkidle");

  const cloche = page.getByRole("button", { name: "Notifications" });
  await expect(cloche).toBeVisible();

  // Le panneau s'ouvre et annonce son contenu, sans notification inventée.
  await cloche.click();
  await expect(page.getByText("Notifications", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Aucune notification\./)).toBeVisible();

  // « Tout voir » mène à la vraie page, pas à une page vide.
  await page.getByRole("link", { name: "Tout voir" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notifications", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Historique" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Préférences" })).toBeVisible();

  // Les préférences sont réellement là : une case par type et par canal.
  await expect(page.getByRole("checkbox", { name: "Commandes — Web" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Stocks — Telegram" })).toBeVisible();
});

test("Les préférences sont directement ancrées depuis la cloche", async ({ page }) => {
  const email = `notif-ancrage-e2e-${Date.now()}@exemple.ci`;
  await login(page, email, "MotDePasse123");

  await gotoSafely(page, "/dashboard");
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "Notifications" }).click();
  await page.getByRole("link", { name: "Préférences" }).click();

  await expect(page).toHaveURL(/\/notifications#preferences$/);
  await expect(page.getByRole("heading", { name: "Préférences" })).toBeVisible();
});
