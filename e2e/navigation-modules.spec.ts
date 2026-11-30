import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Restructuration de la navigation en **huit modules**, chacun regroupé en
 * **deux ou trois rubriques**.
 *
 * Ce que ces tests vérifient :
 *
 * 1. la barre latérale expose exactement huit modules, et **chaque module ne
 *    contient que ses rubriques** — aucune vue à plat ;
 * 2. chaque rubrique mène à sa vraie page et y reste active ;
 * 3. chaque vue historique est **retrouvable** : par son nouvel emplacement
 *    (sélecteur de vues) et par **lien direct** ;
 * 4. une fonction non développée est signalée « à venir », sans lien mort ;
 * 5. le tiroir Telegram propose la même arborescence ;
 * 6. le contexte de boutique survit au changement de vue.
 */

/** Les huit modules et leurs rubriques, tels que demandés. */
const MODULES = [
  {
    module: "Tableau de bord",
    rubriques: ["Vue d'ensemble", "Activité & alertes", "Mon espace"],
  },
  {
    module: "Ventes & commandes",
    rubriques: ["Commandes", "Expéditions & retours", "Villes & localités"],
  },
  {
    module: "Boutiques & plateformes",
    rubriques: ["Boutiques Jumia", "Ajouter un produit", "Réseaux sociaux"],
  },
  {
    module: "Catalogue & stocks",
    rubriques: ["Produits & catalogue", "Gestion du stock"],
  },
  {
    module: "Finances & comptabilité",
    rubriques: ["Vue financière", "Gestion comptable", "Exports financiers"],
  },
  {
    module: "Analyses & rapports",
    rubriques: ["Rapports", "Téléchargements"],
  },
  {
    module: "Automatisation & IA",
    rubriques: ["Assistante MIMI", "Automatisations & alertes"],
  },
  {
    module: "Administration",
    rubriques: ["Utilisateurs & accès", "Suivi & sécurité", "Paramètres"],
  },
] as const;

/** Vues qui ne sont pas encore développées : signalées, jamais cliquables. */
const A_VENIR = ["Réseaux sociaux", "Gestion comptable"];

/** Prépare un compte propriétaire avec une boutique (toutes permissions). */
async function preparer(page: Page, prefixe: string) {
  const email = `${prefixe}-${Date.now()}@exemple.ci`;
  await login(page, email, "MotDePasse123");
  const creation = await page.request.post("/api/shops", {
    data: {
      name: "BOUTIQUE NAV",
      platform: "jumia",
      externalShopId: `E2E-NAV8-${Date.now()}`,
      country: "CI",
      currency: "XOF",
    },
  });
  expect(creation.ok()).toBe(true);
  return email;
}

/** Ouvre un module de la barre latérale s'il est replié. */
async function ouvrirModule(page: Page, nom: string) {
  const aside = page.locator("aside[aria-label='Navigation principale']");
  const bouton = aside.getByRole("button", { name: nom, exact: true });
  if ((await bouton.getAttribute("aria-expanded")) !== "true") await bouton.click();
  await expect(bouton).toHaveAttribute("aria-expanded", "true");
}

test.describe("Navigation — huit modules", () => {
  test("la barre latérale expose huit modules et leurs seules rubriques", async ({ page }) => {
    await preparer(page, "nav8-modules");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    const aside = page.locator("aside[aria-label='Navigation principale']");

    // Les huit modules sont là, distincts, et chacun contient **au plus
    // trois rubriques**.
    await page.getByRole("button", { name: "Tout ouvrir" }).click();
    for (const { module, rubriques } of MODULES) {
      await expect(aside.getByRole("button", { name: module, exact: true })).toBeVisible();
      // Le module déplié ne contient que ses rubriques : trois au plus.
      const bloc = aside.locator(`#module-${moduleKey(module)}`);
      const liens = bloc.getByRole("link");
      expect(await liens.count(), `${module} : deux ou trois rubriques`).toBeLessThanOrEqual(3);
      expect(await liens.count(), `${module} : au moins deux rubriques`).toBeGreaterThanOrEqual(2);
      for (const rubrique of rubriques) {
        const present = await bloc.getByText(rubrique, { exact: true }).count();
        expect(present, `${module} doit contenir « ${rubrique} »`).toBeGreaterThan(0);
      }
    }
  });

  test("chaque rubrique mène à sa page et y reste active", async ({ page }) => {
    await preparer(page, "nav8-liens");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");
    const aside = page.locator("aside[aria-label='Navigation principale']");

    const attendus: [string, string][] = [
      ["Ventes & commandes", "Commandes", /\/commandes$/],
      ["Ventes & commandes", "Expéditions & retours", /\/commandes\/expediees$/],
      ["Ventes & commandes", "Villes & localités", /\/commandes\/villes$/],
      ["Boutiques & plateformes", "Boutiques Jumia", /\/boutiques$/],
      ["Catalogue & stocks", "Produits & catalogue", /\/produits$/],
      ["Catalogue & stocks", "Gestion du stock", /\/mouvements$/],
      ["Finances & comptabilité", "Vue financière", /\/finances$/],
      ["Analyses & rapports", "Rapports", /\/rapports$/],
      ["Analyses & rapports", "Téléchargements", /\/telechargements$/],
      ["Automatisation & IA", "Assistante MIMI", /\/mimi$/],
      ["Automatisation & IA", "Automatisations & alertes", /\/notifications$/],
      ["Administration", "Utilisateurs & accès", /\/utilisateurs$/],
      ["Administration", "Suivi & sécurité", /\/admin$/],
      ["Administration", "Paramètres", /\/parametres$/],
    ];

    for (const [module, rubrique, url] of attendus) {
      await ouvrirModule(page, module);
      const lien = aside.getByRole("link", { name: rubrique, exact: true });
      await expect(lien, `${module} › ${rubrique}`).toBeVisible();
      await lien.click();
      await expect(page, `${rubrique} doit mener à sa page`).toHaveURL(url);
      // La rubrique reste active une fois la page atteinte.
      await ouvrirModule(page, module);
      await expect(
        aside.getByRole("link", { name: rubrique, exact: true }),
        `${rubrique} doit rester active`,
      ).toHaveAttribute("aria-current", "page");
    }
  });

  test("les fonctions non développées sont signalées « à venir », sans lien", async ({
    page,
  }) => {
    await preparer(page, "nav8-venir");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");
    const aside = page.locator("aside[aria-label='Navigation principale']");
    await page.getByRole("button", { name: "Tout ouvrir" }).click();

    for (const libelle of A_VENIR) {
      await expect(aside.getByText(libelle, { exact: true })).toBeVisible();
      await expect(aside.getByRole("link", { name: libelle, exact: true })).toHaveCount(0);
    }
    // Un emplacement réservé n'est jamais une page qui « existe déjà ».
    for (const chemin of ["/boutiques/reseaux-sociaux"]) {
      const reponse = await page.request.get(chemin);
      expect(reponse.status(), `${chemin} ne doit pas exister`).toBeGreaterThanOrEqual(400);
    }
  });

  test("chaque vue historique est retrouvable par lien direct", async ({ page }) => {
    // Une quarantaine de pages : la marge par défaut est trop courte.
    test.setTimeout(300_000);
    await preparer(page, "nav8-direct");

    // Chaque route historique répond, avec son propre titre.
    for (const [href, titre] of [
      ["/dashboard", "Tableau de bord"],
      ["/performances", "Performances"],
      ["/activites", "Activités"],
      ["/alertes", "Alertes"],
      ["/recherche", "Recherche dans mon espace"],
      ["/apparence", "Apparence"],
      ["/commandes", "Toutes les commandes"],
      ["/commandes/a-traiter", "À traiter"],
      ["/commandes/a-traiter/en-attente", "En attente"],
      ["/commandes/a-traiter/pretes-a-expedier", "Prêtes à expédier"],
      ["/commandes/a-traiter/etiquettes", "Étiquettes à imprimer"],
      ["/commandes/annulees", "Commandes annulées"],
      ["/commandes/expediees", "Expédiées"],
      ["/commandes/retours", "Retours"],
      ["/commandes/villes", "Villes & localités"],
      ["/commandes/clients", "Clients"],
      ["/commandes/exports", "Exports"],
      ["/boutiques", "Toutes les boutiques"],
      ["/boutiques/ajouter", "Ajouter une boutique Jumia"],
      ["/boutiques/synchronisations", "Synchronisations"],
      ["/produits", "Produits"],
      ["/categories", "Catégories"],
      ["/prix", "Prix"],
      ["/stocks", "Stocks"],
      ["/mouvements", "Mouvements de stock"],
      ["/entrepots", "Entrepôts"],
      ["/inventaires", "Inventaires"],
      ["/finances", "Finances"],
      ["/rapports", "Rapports"],
      ["/rentabilite", "Rentabilité"],
      ["/telechargements", "Téléchargements"],
      ["/mimi", "MIMI"],
      ["/notifications", "Notifications"],
      ["/utilisateurs", "Utilisateurs"],
      ["/roles", "Rôles"],
      ["/admin", "Administration"],
      ["/sante", "Système"],
      ["/securite", "Sécurité du compte"],
      ["/parametres", "Paramètres"],
    ] as [string, string][]) {
      const reponse = await page.request.get(href);
      expect(reponse.status(), `${href} doit répondre`).toBe(200);
      await gotoSafely(page, href);
      await page.waitForLoadState("domcontentloaded");
      await expect(
        page.getByRole("heading", { name: titre, exact: true }).first(),
        `${href} doit porter son propre titre`,
      ).toBeVisible({ timeout: 30_000 });
    }
  });

  test("le sélecteur de vues reprend les vues de la rubrique, sans écran générique", async ({
    page,
  }) => {
    await preparer(page, "nav8-selecteur");

    await gotoSafely(page, "/commandes");
    await page.waitForLoadState("networkidle");

    // Le sélecteur de la rubrique « Commandes » propose ses trois vues.
    const declencheur = page.getByRole("button", { name: "Toutes les commandes", exact: true });
    await expect(declencheur).toBeVisible();
    await declencheur.click();
    const menu = page.getByRole("menu", { name: "Choisir une vue de Commandes" });
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Toutes les commandes",
      "À traiter",
      "Clients",
    ]);
    await menu.getByRole("menuitem", { name: "Clients" }).click();
    await expect(page).toHaveURL(/\/commandes\/clients$/);
    await expect(page.getByRole("heading", { name: "Clients", level: 1 })).toBeVisible();

    // Une page profonde garde la rubrique de sa famille, pas une page
    // générique : « Étiquettes à imprimer » reste dans « Commandes ».
    await gotoSafely(page, "/commandes/a-traiter/etiquettes");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Étiquettes à imprimer", level: 1 }),
    ).toBeVisible();
  });

  test("le contexte de boutique survit au changement de vue", async ({ page }) => {
    await preparer(page, "nav8-contexte");

    await gotoSafely(page, "/commandes?boutique=ma-boutique&days=30");
    await page.waitForLoadState("networkidle");

    // Le sélecteur de vues conserve boutique et jours.
    const declencheur = page.getByRole("button", { name: "Toutes les commandes", exact: true });
    await declencheur.click();
    const menu = page.getByRole("menu", { name: "Choisir une vue de Commandes" });
    const cible = menu.getByRole("menuitem", { name: "Clients" });
    const href = await cible.getAttribute("href");
    expect(href).toContain("boutique=ma-boutique");
    expect(href).toContain("days=30");
  });

  test("le tiroir Telegram propose la même arborescence", async ({ page, context }) => {
    await preparer(page, "nav8-mini");
    await context.addCookies([{ name: "teu_ui", value: "mini", domain: "localhost", path: "/" }]);
    await page.setViewportSize({ width: 420, height: 820 });

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /^plus$/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole("button", { name: "Tout ouvrir" }).click();

    for (const { module, rubriques } of MODULES) {
      await expect(
        dialog.getByRole("button", { name: module, exact: true }),
        `le tiroir doit proposer le module ${module}`,
      ).toBeVisible({ timeout: 30_000 });
      for (const rubrique of rubriques) {
        await expect(
          dialog.getByText(rubrique, { exact: true }),
          `le tiroir doit proposer la rubrique ${rubrique}`,
        ).toBeVisible({ timeout: 30_000 });
      }
    }

    // Aucun débordement horizontal dans la fenêtre Telegram.
    const dépassement = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(dépassement).toBeLessThanOrEqual(0);
  });
});

/** Clé de module (« Ventes & commandes » → « B »). */
function moduleKey(nom: string): string {
  const index = MODULES.findIndex((entry) => entry.module === nom);
  return String.fromCharCode(65 + index);
}

/** La configuration de navigation reste la source unique des huit modules. */
test("la configuration de navigation décrit les huit modules", () => {
  const chemin = join(process.cwd(), "src", "navigation.config.ts");
  expect(existsSync(chemin)).toBe(true);
  const source = readFileSync(chemin, "utf8");
  for (const { module } of MODULES) {
    expect(source, `le module « ${module} » doit être décrit`).toContain(`"${module}"`);
  }
});
