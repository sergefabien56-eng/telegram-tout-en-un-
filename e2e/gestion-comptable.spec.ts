import { expect, test, type Page } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * La rubrique **Gestion comptable** (module Finances & comptabilité).
 *
 * Elle était un emplacement réservé — annoncé « à venir », sans lien. Ces
 * tests verrouillent ce qu'elle est devenue :
 *
 * 1. une **vraie rubrique**, avec ses trois vues proposées en onglets ;
 * 2. des **saisies réelles** : une dépense, un achat, avec leurs lignes ;
 * 3. un **rapprochement honnête** : sur une boutique sans relevé Jumia, une
 *    sortie est déclarée *non rapprochée* — jamais rattachée à un versement
 *    qui n'existe pas ;
 * 4. un **périmètre strict** : une écriture hors boutique est refusée.
 */

type Boutique = { id: string; name: string };

/** Ouvre une session et crée une boutique (le compte en est propriétaire). */
async function preparer(page: Page, prefixe: string): Promise<Boutique> {
  const email = `${prefixe}-${Date.now()}@exemple.ci`;
  await login(page, email, "MotDePasse123");
  const creation = await page.request.post("/api/shops", {
    data: {
      name: "BOUTIQUE COMPTABLE",
      platform: "jumia",
      externalShopId: `E2E-COMPTA-${Date.now()}`,
      country: "CI",
      currency: "XOF",
    },
  });
  expect(creation.ok()).toBe(true);
  const body = (await creation.json()) as { data: Boutique };
  return body.data;
}

/** Ouvre le module « Finances & comptabilité » de la barre latérale. */
async function ouvrirModule(page: Page) {
  const aside = page.locator("aside[aria-label='Navigation principale']");
  const module = aside.getByRole("button", { name: "Finances & comptabilité", exact: true });
  await expect(module).toBeVisible();
  if ((await module.getAttribute("aria-expanded")) !== "true") await module.click();
  await expect(module).toHaveAttribute("aria-expanded", "true");
  return aside;
}

test.describe("Gestion comptable", () => {
  test("la rubrique est un vrai lien et propose ses trois vues en onglets", async ({ page }) => {
    await preparer(page, "compta-lien");

    await gotoSafely(page, "/dashboard");
    await page.waitForLoadState("networkidle");

    const aside = await ouvrirModule(page);

    // La rubrique n'est plus signalée « à venir » : c'est un lien.
    const lien = aside.getByRole("link", { name: "Gestion comptable", exact: true });
    await expect(lien).toHaveCount(1);
    await lien.click();
    await expect(page).toHaveURL(/\/depenses$/);

    await expect(page.getByRole("heading", { name: "Dépenses", level: 1 })).toBeVisible();

    // Les trois vues sont proposées **dans la page**, en onglets.
    const onglets = page.getByRole("tab");
    await expect(onglets).toHaveCount(3);
    for (const libelle of ["Dépenses", "Achats", "Rapprochements"]) {
      await expect(page.getByRole("tab", { name: libelle, exact: true })).toBeVisible();
    }

    await page.getByRole("tab", { name: "Achats", exact: true }).click();
    await expect(page).toHaveURL(/\/achats$/);
    await expect(page.getByRole("heading", { name: "Achats", level: 1 })).toBeVisible();

    await page.getByRole("tab", { name: "Rapprochements", exact: true }).click();
    await expect(page).toHaveURL(/\/rapprochements$/);
    await expect(page.getByRole("heading", { name: "Rapprochements", level: 1 })).toBeVisible();
  });

  test("une dépense saisie est enregistrée et reprise dans le rapprochement", async ({ page }) => {
    const boutique = await preparer(page, "compta-depense");

    await gotoSafely(page, "/depenses");
    await expect(page.getByRole("heading", { name: "Dépenses", level: 1 })).toBeVisible();

    await page.getByLabel("Intitulé").fill("Carburant moto de livraison");
    await page.getByLabel("Montant").fill("7500");
    await page.getByLabel("Date d'engagement").fill("2026-11-12");
    await page.getByLabel("Fournisseur (facultatif)").fill("Station Total");
    await page.getByRole("button", { name: "Enregistrer la dépense" }).click();

    await expect(page.getByText("Dépense enregistrée.")).toBeVisible();
    await expect(page.getByRole("cell", { name: "Carburant moto de livraison" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "7 500 FCFA" })).toBeVisible();

    // Le rapprochement doit déclarer la sortie **non rapprochée** : cette
    // boutique n'a aucun relevé Jumia, donc aucun versement ne peut la
    // couvrir. La page ne doit jamais l'inventer.
    await gotoSafely(page, "/rapprochements");
    await expect(page.getByText("Aucun relevé sur cette période")).toBeVisible();
    await expect(page.getByRole("cell", { name: "Carburant moto de livraison" })).toBeVisible();
    await expect(page.getByText("Non rapproché", { exact: true })).toBeVisible();

    // L'API renvoie le même état, et la boutique d'origine est la seule
    // concernée.
    const reponse = await page.request.get(`/api/shops/${boutique.id}/rapprochements`);
    expect(reponse.ok()).toBe(true);
    const corps = (await reponse.json()) as {
      data: { rapprochement: { outflows: { status: string; uncoveredMinor: number }[] } };
    };
    expect(corps.data.rapprochement.outflows).toHaveLength(1);
    expect(corps.data.rapprochement.outflows[0]?.status).toBe("non_rapproche");
    expect(corps.data.rapprochement.outflows[0]?.uncoveredMinor).toBe(7500);
  });

  test("un achat totalise ses lignes", async ({ page }) => {
    const boutique = await preparer(page, "compta-achat");

    await gotoSafely(page, "/achats");
    await expect(page.getByRole("heading", { name: "Achats", level: 1 })).toBeVisible();

    await page.getByLabel("Fournisseur", { exact: true }).fill("Grossiste Abidjan");
    await page.getByLabel("Date d'achat").fill("2026-11-12");
    await page.getByLabel("Désignation").fill("Sac kraft 30x40");
    await page.getByLabel("Quantité").fill("10");
    await page
      .getByLabel(/^Prix d'achat \(FCFA\)$/)
      .first()
      .fill("350");

    await page.getByRole("button", { name: "Ajouter une ligne" }).click();
    await page.getByLabel("Désignation").nth(1).fill("Ruban adhésif");
    await page.getByLabel("Quantité").nth(1).fill("5");
    await page
      .getByLabel(/^Prix d'achat \(FCFA\)$/)
      .nth(1)
      .fill("100");

    await page.getByRole("button", { name: "Enregistrer l'achat" }).click();
    await expect(page.getByText("Achat enregistré.")).toBeVisible();

    // Le total n'est pas saisi : il se calcule (10 × 350 + 5 × 100 = 4 000).
    await expect(page.getByText("4 000 FCFA").first()).toBeVisible();

    const reponse = await page.request.get(`/api/shops/${boutique.id}/achats`);
    expect(reponse.ok()).toBe(true);
    const corps = (await reponse.json()) as {
      data: { achats: { lines: unknown[]; totalMinor: number }[] };
    };
    expect(corps.data.achats).toHaveLength(1);
    expect(corps.data.achats[0]?.lines).toHaveLength(2);
    expect(corps.data.achats[0]?.totalMinor).toBe(4000);
  });

  test("une écriture hors périmètre est refusée", async ({ page }) => {
    const boutique = await preparer(page, "compta-perimetre");

    // Un autre compte, qui n'est pas membre de la boutique.
    const email = `compta-hors-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");

    for (const [chemin, corps] of [
      [
        `/api/shops/${boutique.id}/depenses`,
        { label: "Intrusion", category: "transport", amount: 1000, incurredAt: "2026-11-12" },
      ],
      [
        `/api/shops/${boutique.id}/achats`,
        {
          supplierName: "Intrusion",
          purchasedAt: "2026-11-12",
          lines: [{ description: "X", quantity: 1, unitPrice: 100 }],
        },
      ],
    ] as const) {
      const reponse = await page.request.post(chemin, { data: corps });
      expect(reponse.status(), `${chemin} doit refuser l'écriture`).toBeGreaterThanOrEqual(400);
      const payload = (await reponse.json()) as { ok: boolean };
      expect(payload.ok).toBe(false);
    }
  });

  test("les prix d'achat manquants sont signalés, jamais estimés", async ({ page }) => {
    await preparer(page, "compta-prix");

    await gotoSafely(page, "/achats");
    await expect(page.getByRole("heading", { name: "Achats", level: 1 })).toBeVisible();

    // Une boutique sans catalogue n'a aucune marge : l'écran le dit, il
    // n'affiche pas un « 0 % ».
    await expect(
      page.getByText("Aucune déclinaison dans le catalogue", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Marge unitaire")).toBeVisible();
    await expect(page.getByText("Indisponible")).toBeVisible();
  });
});
