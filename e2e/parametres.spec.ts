import { expect, test, type Page } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * La rubrique **Paramètres** (module Administration, famille Système).
 *
 * Elle était un emplacement réservé — annoncé « à venir », sans lien. Ces
 * tests verrouillent ce qu'elle est devenue :
 *
 * 1. une **vraie page**, atteignable depuis la barre latérale, avec ses
 *    sections ;
 * 2. le **nom affiché**, seul réglage d'identité, réellement enregistré ;
 * 3. les **sessions actives**, listées et fermables — sauf la session
 *    courante, qu'on ne ferme pas depuis cette page.
 */

/** Ouvre une session sur un compte de test. */
async function preparer(page: Page, prefixe: string) {
  const email = `${prefixe}-${Date.now()}@exemple.ci`;
  await login(page, email, "MotDePasse123");
  return email;
}

test.describe("Paramètres", () => {
  test("la rubrique est un vrai lien et mène à une page complète", async ({ page }) => {
    await preparer(page, "param-lien");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    // La rubrique n'est plus signalée « à venir » : c'est un lien.
    // Le module « Administration » est replié par défaut : ses rubriques
    // ne sont dans la page qu'une fois le module ouvert.
    const aside = page.locator("aside[aria-label='Navigation principale']");
    const module = aside.getByRole("button", { name: "Administration", exact: true });
    await expect(module).toBeVisible();
    if ((await module.getAttribute("aria-expanded")) !== "true") await module.click();
    await expect(module).toHaveAttribute("aria-expanded", "true");

    const lien = aside.getByRole("link", { name: "Paramètres", exact: true });
    await expect(lien).toHaveCount(1);
    await lien.click();
    await expect(page).toHaveURL(/\/parametres$/);

    // La page porte son titre et rassemble les réglages du compte.
    await expect(page.getByRole("heading", { name: "Paramètres", level: 1 })).toBeVisible();
    for (const section of ["Profil", "Apparence", "Notifications", "Sécurité", "Sessions actives"]) {
      await expect(
        page.getByRole("heading", { name: section, exact: true }),
        `la section « ${section} » doit exister`,
      ).toBeVisible();
    }

    // L'adresse e-mail est affichée, mais pas modifiable.
    await expect(page.locator("#account-full-name")).toBeVisible();
    await expect(page.getByText("@exemple.ci", { exact: false }).first()).toBeVisible();
  });

  test("le nom affiché s'enregistre et se répercute dans l'interface", async ({ page }) => {
    await preparer(page, "param-nom");

    await gotoSafely(page, "/parametres");
    await page.waitForLoadState("networkidle");

    const champ = page.locator("#account-full-name");
    await expect(champ).toBeVisible();
    await champ.fill("Karim Traoré");

    const enregistrer = page.getByRole("button", { name: "Enregistrer" });
    await enregistrer.click();

    await expect(page.getByText("Nom enregistré.")).toBeVisible({ timeout: 20_000 });

    // Le nomvit dans la coque : le menu du compte doit le refléter.
    const menu = page.getByRole("button", { name: "Menu du compte" });
    await expect(menu).toContainText("Karim", { timeout: 20_000 });

    // Et il survit à un rechargement : c'est bien le compte qui l'a gardé.
    await gotoSafely(page, "/parametres");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#account-full-name")).toHaveValue("Karim Traoré");
  });

  test("les sessions actives sont listées, et seule une autre session peut être fermée", async ({
    page,
  }) => {
    const email = await preparer(page, "param-sessions");

    // Une seconde connexion pour le **même compte** ouvre une seconde
    // session : la première reste ouverte, et c'est ce qu'on veut voir.
    await page.request.post("/api/auth/login", {
      data: { email, password: "MotDePasse123" },
    });

    await gotoSafely(page, "/parametres");
    await page.waitForLoadState("networkidle");

    const lignes = page.locator("section", { hasText: "Sessions actives" }).locator("li");
    expect(await lignes.count()).toBeGreaterThanOrEqual(1);

    // La session courante est signalée, et on ne peut pas la fermer ici.
    const ligneCourante = page.locator('li:has(span:text-is("Cette session"))').first();
    await expect(ligneCourante).toBeVisible();
    await expect(ligneCourante.getByRole("button")).toHaveCount(0);

    // Une autre session est fermable : elle disparaît de la liste, et le
    // nombre de sessions fermables diminue d'une unité.
    const fermer = page.getByRole("button", { name: /Fermer cette session/ });
    const avant = await fermer.count();
    expect(avant).toBeGreaterThanOrEqual(1);
    await fermer.first().click();
    await expect(fermer).toHaveCount(avant - 1, { timeout: 20_000 });
  });

  test("la session courante ne peut pas être révoquée par l'API", async ({ page }) => {
    const email = await preparer(page, "param-api");

    const sessions = await page.request.get("/api/account/sessions");
    expect(sessions.ok()).toBe(true);
    const payload = (await sessions.json()) as {
      ok: boolean;
      data?: { current: string; sessions: { id: string }[] };
    };
    expect(payload.ok).toBe(true);
    expect(payload.data?.sessions.length).toBeGreaterThanOrEqual(1);

    // La session courante est identifiée par l'API…
    const current = payload.data?.current ?? "";
    expect(current).not.toBe("");

    // …et sa révoque est refusée : ce serait se déconnecter sans le vouloir.
    const refus = await page.request.delete(`/api/account/sessions/${current}`);
    expect(refus.status()).toBe(400);

    // Une session inconnue ne se laisse pas révoquer non plus.
    const inconnu = await page.request.delete(
      "/api/account/sessions/00000000-0000-0000-0000-000000000000",
    );
    expect(inconnu.status()).toBe(404);

    // Le compte est bien celui du test.
    expect(email).toContain("@exemple.ci");
  });
});
