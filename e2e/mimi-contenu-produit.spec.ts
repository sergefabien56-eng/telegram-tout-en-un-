import { expect, test, type Page } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Parcours 4 de MIMI : le contenu de la fiche.
 *
 * Ce qui est vérifié ici :
 * - MIMI propose des points forts et des mots-clés, **sans rien appliquer** ;
 * - une proposition se refuse, et le refus **mémorise** la proposition ;
 * - une proposition refusée ne revient pas : la régénération l'exclut ;
 * - appliquer un point fort l'ajoute aux puces **sans écraser** celles du
 *   vendeur ;
 * - les améliorations affichées sont celles des **règles** (le test injecte
 *   un manquant imposé par le serveur simulé).
 *
 * Les appels à MIMI sont **simulés** : aucun quota d'IA n'est consommé, et
 * aucun produit n'est créé chez Jumia.
 */

type Proposition = {
  cle: string;
  kind: "points_forts" | "mots_cles";
  texte: string;
  origine: string;
  fiabilite: string;
  raison: string;
};

/**
 * Simule l'API MIMI et enregistre les corps de requête : c'est ce qui
 * permet de vérifier que le refus est **transmis** à la régénération.
 */
async function simulerMimi(page: Page) {
  const corps: Record<string, unknown>[] = [];
  await page.route("**/api/shops/*/produits/assistant", async (route) => {
    const data = route.request().postDataJSON() as Record<string, unknown>;
    corps.push(data);
    if (data.action !== "contenu") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, data: {} }),
      });
      return;
    }
    const propositions: Proposition[] = [
      {
        cle: "points_forts:corps pvc rigide",
        kind: "points_forts",
        texte: "Corps PVC rigide",
        origine: "deduction",
        fiabilite: "moyenne",
        raison: "Déduit de la description du vendeur.",
      },
      {
        cle: "points_forts:rotatif 360",
        kind: "points_forts",
        texte: "Rotatif 360",
        origine: "deduction",
        fiabilite: "moyenne",
        raison: "Déduit de la description du vendeur.",
      },
      {
        cle: "mots_cles:irrigation",
        kind: "mots_cles",
        texte: "irrigation",
        origine: "categorie_jumia",
        fiabilite: "elevee",
        raison: "Catégorie Jumia choisie.",
      },
    ];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        data: {
          propositions,
          ameliorations: [
            {
              champ: "images",
              libelle: "Ajouter des vues du produit",
              raison: "1 image(s) : Jumia en recommande 6.",
              proposition: null,
            },
          ],
          manques: [],
          message: null,
        },
      }),
    });
  });
  return corps;
}

test.describe.serial("Parcours 4 de MIMI — le contenu de la fiche", () => {
  test("les propositions se refusent, se régénèrent et s'appliquent sans écraser", async ({
    page,
  }) => {
    const email = `mimi-contenu-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-MIMI-CONTE-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;
    expect(shopId).toBeTruthy();

    const corps = await simulerMimi(page);

    await gotoSafely(page, `/boutiques/produits/nouveau?boutique=${shopId}`);
    await page.waitForLoadState("domcontentloaded");

    // Le parcours 4 est présent.
    await expect(page.getByText("Parcours 4 · Le contenu de la fiche")).toBeVisible();

    // Un point fort déjà saisi par le vendeur : MIMI ne doit pas l'écraser.
    await page.getByRole("button", { name: "Ajouter un point fort" }).click();
    await page
      .getByRole("textbox", { name: "Point fort 1", exact: true })
      .fill("Mon premier point");

    // Rien n'est proposé avant la demande.
    await expect(page.getByTestId("proposition-point-fort")).toHaveCount(0);

    await page.getByRole("button", { name: "Proposer le contenu" }).click();

    // Les propositions apparaissent, avec leur provenance et leur fiabilité.
    const pointsForts = page.getByTestId("proposition-point-fort");
    await expect(pointsForts).toHaveCount(2);
    await expect(pointsForts.first()).toContainText("Corps PVC rigide");
    await expect(pointsForts.first()).toContainText("Déduction MIMI");
    await expect(page.getByTestId("proposition-mot-cle")).toHaveCount(1);

    // Les améliorations affichées sont celles du serveur.
    await expect(page.getByTestId("ameliorations")).toContainText("Jumia en recommande 6");

    // **Rien n'a été appliqué** : la puce du vendeur est intacte.
    await expect(page.getByRole("textbox", { name: "Point fort 1", exact: true })).toHaveValue(
      "Mon premier point",
    );
    await expect(page.getByRole("textbox", { name: "Point fort 2", exact: true })).toHaveCount(0);

    // Appliquer une proposition **ajoute** une puce, sans écraser l'autre.
    await page.getByRole("button", { name: "Appliquer ce point fort" }).first().click();
    await expect(page.getByRole("textbox", { name: "Point fort 1", exact: true })).toHaveValue(
      "Mon premier point",
    );
    await expect(page.getByRole("textbox", { name: "Point fort 2", exact: true })).toHaveValue(
      "Corps PVC rigide",
    );

    // Le mot-clé ne va nulle part : cette catégorie ne demande pas
    // d'attribut de mots-clés. L'application le dit, elle n'invente pas.
    await page.getByRole("button", { name: "Appliquer ce mot-clé" }).click();
    await expect(page.getByText(/ne demande pas de mots-clés/)).toBeVisible();

    // Un refus retire la proposition et se mémorise.
    await page.getByRole("button", { name: "Refuser" }).first().click();
    await expect(page.getByTestId("proposition-point-fort")).toHaveCount(1);
    await expect(page.getByTestId("refus-memorises")).toContainText("1 proposition(s) refusée(s)");

    // La régénération **transmet** le refus : la proposition refusée ne
    // reviendra pas.
    await page.getByRole("button", { name: "Régénérer" }).click();
    await expect(corps.length).toBeGreaterThanOrEqual(2);
    const derniere = corps[corps.length - 1] as { exclusions?: string[]; variante?: number };
    expect(derniere.exclusions ?? []).toContain("points_forts:corps pvc rigide");
    expect(derniere.variante).toBeGreaterThan(0);

    // Aucune publication n'a été créée : MIMI n'écrit chez Jumia.
    const liste = await page.request.get(`/api/shops/${shopId}/produits/publications`);
    const body = (await liste.json()) as { ok?: boolean; data?: { publications?: unknown[] } };
    expect(body.ok).toBe(true);
    expect(body.data?.publications ?? []).toHaveLength(0);
  });

  test("les mots-clés ne sont appliqués que là où la catégorie les attend", async ({ page }) => {
    const email = `mimi-mots-cles-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-MIMI-KW-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { data?: { id: string } };
    const shopId = payload.data?.id;

    // Le référentiel est simulé : une catégorie qui porte un attribut
    // « Keywords », en texte libre.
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
                {
                  sid: "keywords",
                  name: "Keywords",
                  description: "Mots-clés",
                  type: 20,
                  mandatory: false,
                  variation: false,
                  options: [],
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

    await simulerMimi(page);

    await gotoSafely(page, `/boutiques/produits/nouveau?boutique=${shopId}`);
    await page.waitForLoadState("domcontentloaded");

    await page
      .getByRole("button", { name: /Sachima/ })
      .first()
      .click();

    await page.getByRole("button", { name: "Proposer le contenu" }).click();
    await expect(page.getByTestId("proposition-mot-cle")).toHaveCount(1);

    // Le mot-clé est écrit dans l'attribut « Keywords » de la catégorie.
    await page.getByRole("button", { name: "Appliquer ce mot-clé" }).click();
    await expect(page.getByLabel(/Keywords/)).toHaveValue("irrigation");
  });
});
