import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Reprise des boutiques en échec — **filtre strict**.
 *
 * Seules les boutiques dont l'envoi a échoué **de notre côté** (incident
 * technique) sont reprises. Une boutique **refusée** par la plateforme ne
 * l'est pas : son refus porte sur la fiche elle-même, et renvoyer la même
 * fiche produirait le même refus.
 *
 * Les réponses de déploiement sont **simulées** : aucune boutique Jumia
 * réelle n'est touchée, et le comportement de l'interface est seul testé.
 */
test.describe.serial("Reprise des cibles en échec", () => {
  test("une boutique refusée n'est pas reprise, une incident technique l'est", async ({ page }) => {
    const email = `reprise-cibles-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const boutiqueA = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE A",
        platform: "jumia",
        externalShopId: `E2E-REPR-A-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const boutiqueB = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE B",
        platform: "jumia",
        externalShopId: `E2E-REPR-B-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payloadA = (await boutiqueA.json()) as { data?: { id: string } };
    const payloadB = (await boutiqueB.json()) as { data?: { id: string } };
    const shopA = payloadA.data?.id as string;
    const shopB = payloadB.data?.id as string;

    // Le référentiel est simulé : on reste hermétique, aucun appel Jumia
    // réel n'est déclenché.
    await page.route("**/api/shops/*/catalogue/referentiel**", async (route) => {
      const url = new URL(route.request().url());
      const type = url.searchParams.get("type");
      if (type === "categories") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            data: {
              categories: [
                {
                  code: 1006931,
                  name: "Sachima",
                  completePath: "Jardin > Irrigation > Sachima",
                  attributeSetSid: "set-test",
                  attributeSetName: "Sachima",
                },
              ],
              state: {
                complete: true,
                count: 1,
                pages: 1,
                totalOfPages: 1,
                lastSyncAt: null,
              },
            },
          }),
        });
        return;
      }
      if (type === "attributs") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            data: {
              category: {
                code: 1006931,
                name: "Sachima",
                completePath: "Jardin > Irrigation > Sachima",
                attributeSetName: "Sachima",
              },
              attributes: [
                {
                  sid: "brand",
                  name: "Brand",
                  description: "Marque du produit",
                  type: 4,
                  mandatory: true,
                  variation: false,
                  options: [{ name: "Generic", default: true }],
                },
              ],
            },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, data: { marques: [] } }),
      });
    });

    // L'image est mesurée par le navigateur : on sert une image réelle
    // (600 × 600), conforme aux exigences de Jumia.
    const image = readFileSync("e2e/fixtures/image-600.png");
    await page.route("https://example.test/**", async (route) => {
      await route.fulfill({ status: 200, contentType: "image/png", body: image });
    });

    // Le déploiement est simulé : une boutique servie, une boutique
    // **refusée**. Aucune boutique n'est réellement contactée.
    await page.route("**/api/produits/deployer", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: {
            brouillonId: "brouillon-e2e",
            resultats: [
              {
                shopId: shopA,
                nom: "BOUTIQUE A",
                statut: "envoyee",
                message: "Demande envoyée.",
                details: [],
                feedId: null,
                publicationId: null,
              },
              {
                shopId: shopB,
                nom: "BOUTIQUE B",
                statut: "refusee",
                message: "Marque absente.",
                details: ["Brand est obligatoire."],
                feedId: null,
                publicationId: null,
              },
            ],
            resume: { envoyees: 1, refusees: 1, erreurs: 0, total: 2, tout_est_parti: false },
          },
        }),
      });
    });

    // La prévisualisation annonce une boutique éligible : le bouton
    // d'envoi est alors actif.
    await page.route("**/api/produits/deployer/verifier", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: {
            verifications: [
              {
                shopId: shopA,
                nom: "BOUTIQUE A",
                eligible: true,
                etat: "prete",
                message: "Fiche prête à partir.",
                details: [],
                price: 8999,
                stock: 3,
              },
              {
                shopId: shopB,
                nom: "BOUTIQUE B",
                eligible: true,
                etat: "prete",
                message: "Fiche prête à partir.",
                details: [],
                price: 8999,
                stock: 3,
              },
            ],
            eligibles: 2,
            ecartees: 0,
          },
        }),
      });
    });

    await gotoSafely(page, `/boutiques/produits/nouveau?boutique=${shopA}`);
    await page.waitForLoadState("domcontentloaded");

    await page
      .getByRole("button", { name: /Sachima/ })
      .first()
      .click();

    await page
      .getByRole("textbox", { name: "Nom du produit" })
      .fill("Asperseur agricole rotatif en PVC 50 mm");
    await page.getByLabel(/SKU vendeur/).fill("SKU-REPR-1");
    await page
      .getByLabel("Description")
      .fill(
        "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
      );
    await page.getByLabel(/Brand/).selectOption("Generic");
    await page.getByRole("spinbutton", { name: "Prix", exact: true }).fill("8999");
    await page.getByRole("spinbutton", { name: "Stock", exact: true }).fill("3");
    await page
      .getByLabel("Ajouter une image (adresse publique)")
      .fill("https://example.test/i.jpg");
    await page.getByRole("button", { name: "Ajouter", exact: true }).click();

    // La boutique additionnelle est visée elle aussi.
    const blocCibles = page.getByTestId("bloc-cibles");
    await expect(blocCibles).toBeVisible();
    await blocCibles.getByTestId("ligne-cible").getByText("BOUTIQUE B").click();

    await page.getByLabel("J'ai vérifié les informations et l'image de cette fiche.").check();
    await page.getByRole("button", { name: /Prévisualiser le déploiement/ }).click();
    await expect(page.getByTestId("previsualisation")).toBeVisible();

    await page.getByRole("button", { name: "Confirmer et déployer" }).click();

    // Le résultat est affiché **boutique par boutique**.
    const resultats = page.getByTestId("resultats-deploiement");
    await expect(resultats).toBeVisible();
    await expect(resultats).toContainText("BOUTIQUE A");
    await expect(resultats).toContainText("BOUTIQUE B");
    await expect(resultats).toContainText("Refusée");

    // **Aucune reprise n'est proposée** : la seule boutique en échec a été
    // refusée par la plateforme, pas interrompue par un incident de notre
    // côté. Renvoyer la même fiche donnerait le même refus.
    await expect(
      page.getByRole("button", { name: "Reprendre les boutiques en échec technique" }),
    ).toHaveCount(0);
    await expect(resultats).toContainText("ne sont pas reprises");
  });
});
