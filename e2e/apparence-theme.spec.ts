import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers/auth";

/**
 * Le thème est une préférence **de compte** (`users.theme`), pas un réglage
 * du navigateur.
 *
 * Le serveur rend la bonne palette dès la première peinture (la préférence
 * SQL fait foi) ; le navigateur conserve une copie locale
 * (`teu-theme`) **rattachée à un compte** (`teu-theme-owner`).
 *
 * Ces tests vérifient donc trois choses :
 *
 * 1. le choix survit au rechargement complet ;
 * 2. la préférence du compte **prime** sur une copie locale plus ancienne
 *    (pas de « flash » du mauvais thème) ;
 * 3. une copie locale appartenant à **un autre** compte est ignorée.
 */

type ThemeName = "night" | "light" | "dark";

/** État du thème dans le document et dans le navigateur. */
async function etat(page: Page) {
  return page.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
    sombre: document.documentElement.classList.contains("dark"),
    copie: localStorage.getItem("teu-theme"),
    proprietaire: localStorage.getItem("teu-theme-owner"),
  }));
}

/** Enregistre le thème du compte par l'API. */
async function choisirTheme(page: Page, theme: ThemeName) {
  const response = await page.request.put("/api/preferences/theme", { data: { theme } });
  expect(response.ok()).toBe(true);
}

/** Identifiant du compte connecté. */
async function identifiant(page: Page): Promise<string> {
  const response = await page.request.get("/api/auth/me");
  const payload = (await response.json().catch(() => null)) as {
    data?: { id?: string };
  } | null;
  return payload?.data?.id ?? "";
}

/** Thème rendu par le serveur dans le HTML (donc avant toute peinture). */
async function themeRenduParLeServeur(page: Page, url: string): Promise<string | null> {
  const reponse = await page.request.get(url);
  const html = await reponse.text();
  const trouve = html.match(/data-theme="([^"]+)"/);
  return trouve ? trouve[1] : null;
}

test.describe("apparence — le thème est une préférence de compte", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, `theme-${Date.now()}@exemple.ci`, "MotDePasse123");
  });

  test("le choix est enregistré sur le compte et survit au rechargement", async ({ page }) => {
    await choisirTheme(page, "dark");

    await page.goto("/apparence");
    await page.reload();

    const etatApresChargement = await etat(page);
    expect(etatApresChargement.theme).toBe("dark");
    expect(etatApresChargement.sombre).toBe(true);
    // La copie locale est alignée sur le compte, et lui est rattachée.
    expect(etatApresChargement.copie).toBe("dark");
    expect(etatApresChargement.proprietaire).toBe(await identifiant(page));

    // Un second rechargement ne change rien.
    await page.reload();
    const etatApresRechargement = await etat(page);
    expect(etatApresRechargement.theme).toBe("dark");
    expect(etatApresRechargement.sombre).toBe(true);
  });

  test("la préférence du compte prime sur une copie locale plus ancienne", async ({ page }) => {
    await choisirTheme(page, "dark");
    const compte = await identifiant(page);

    // Copie locale obsolète : le navigateur garde « clair » alors que le
    // compte est en « sombre ».
    await page.goto("/apparence");
    await page.evaluate(
      ([proprietaire]) => {
        localStorage.setItem("teu-theme", "light");
        localStorage.setItem("teu-theme-owner", String(proprietaire));
      },
      [compte],
    );

    // Le serveur rend déjà le thème du compte : pas de flash possible.
    expect(await themeRenduParLeServeur(page, "/apparence")).toBe("dark");

    await page.reload();
    const etatApresChargement = await etat(page);
    expect(etatApresChargement.theme).toBe("dark");
    expect(etatApresChargement.sombre).toBe(true);
    // La copie locale est remise en accord avec le compte.
    await expect.poll(async () => (await etat(page)).copie).toBe("dark");
  });

  test("une copie locale appartenant à un autre compte est ignorée", async ({ page }) => {
    // Compte sans thème enregistré : le défaut (bleu nuit) s'applique.
    await page.goto("/apparence");
    await page.evaluate(() => {
      localStorage.setItem("teu-theme", "light");
      localStorage.setItem("teu-theme-owner", "compte-dun-autre-utilisateur");
    });

    await page.reload();
    const etatApresChargement = await etat(page);
    expect(etatApresChargement.theme).toBe("night");
    expect(etatApresChargement.sombre).toBe(true);

    // La copie est réattribuée au compte courant.
    await expect.poll(async () => (await etat(page)).copie).toBe("night");
    expect((await etat(page)).proprietaire).toBe(await identifiant(page));
  });

  test("le thème suit le compte, pas le navigateur", async ({ page }) => {
    await choisirTheme(page, "light");

    // Nouveau navigateur : aucun stockage local, mais même compte.
    await page.goto("/apparence");
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();

    const etatApresChargement = await etat(page);
    expect(etatApresChargement.theme).toBe("light");
    expect(etatApresChargement.sombre).toBe(false);
  });

  test("un choix explicite ne suit pas le thème du système", async ({ page }) => {
    // Navigateur en mode sombre : le choix explicite « clair » doit tenir.
    await page.emulateMedia({ colorScheme: "dark" });
    await choisirTheme(page, "light");

    await page.goto("/apparence");
    await page.reload();

    const etatApresChargement = await etat(page);
    expect(etatApresChargement.theme).toBe("light");
    expect(etatApresChargement.sombre).toBe(false);
  });

  test("le filtre ne rebascule pas le thème", async ({ page }) => {
    // La page des commandes n'affiche ses filtres que si le compte a une
    // boutique : on en crée une.
    const created = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE THÈME E2E",
        platform: "jumia",
        externalShopId: `THEME-E2E-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json().catch(() => null)) as { data?: { id?: string } } | null;
    expect(payload?.data?.id).toBeTruthy();

    await choisirTheme(page, "dark");
    await page.goto("/commandes");
    await page.reload();
    expect((await etat(page)).theme).toBe("dark");

    // Le formulaire de filtre est un GET natif : la page est rechargée.
    await page.getByRole("button", { name: "Filtrer" }).click();
    await page.waitForLoadState("domcontentloaded");

    const etatApresFiltre = await etat(page);
    expect(etatApresFiltre.theme).toBe("dark");
    expect(etatApresFiltre.sombre).toBe(true);
  });
});
