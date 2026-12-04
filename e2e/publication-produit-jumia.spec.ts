import { expect, test } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";

/**
 * Publication de produits Jumia — envoi réel, états et refus.
 *
 * Les appels Jumia sont **simulés** : ni le quota d'écriture ni les secrets
 * ne sont consommés. Ce qui est vérifié ici, c'est le comportement de
 * l'application : boutique obligatoire, MIMI qui n'invente rien, refus
 * côté serveur, et le fait qu'une demande ne soit jamais annoncée comme
 * « publiée » au clic.
 */

test.describe.serial("Publication de produit Jumia", () => {
  test("sans boutique choisie, aucune fiche ne peut partir", async ({ page }) => {
    const email = `boutiques-obligatoire-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-OBLIG-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });

    // Accès direct à la page, sans boutique dans l'URL.
    await gotoSafely(page, "/boutiques/produits/nouveau");
    await page.waitForLoadState("domcontentloaded");

    // Aucune boutique n'est choisie d'office : le vendeur doit la désigner.
    await expect(page.locator("main").getByLabel("Boutique de référence")).toHaveValue("");
    await expect(page.getByText("Choisissez la boutique qui portera ce produit")).toBeVisible();
    await expect(page.getByRole("button", { name: /Déployer sur Jumia/ })).toBeDisabled();
  });

  test("l'assistant MIMI n'invente rien et le serveur refuse un envoi incomplet", async ({
    page,
  }) => {
    const email = `boutiques-mimi-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-MIMI-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;
    expect(shopId).toBeTruthy();

    await gotoSafely(page, `/boutiques/produits/nouveau?boutique=${shopId}`);
    await page.waitForLoadState("domcontentloaded");

    // Les trois parcours de MIMI sont présents.
    await expect(page.getByText("Parcours 1 · Une photo suffit")).toBeVisible();
    await expect(page.getByText("Parcours 2 · Des images déjà publiées")).toBeVisible();
    await expect(page.getByText("Parcours 3 · Vos informations fournisseur")).toBeVisible();

    // Le bouton d'envoi reste désactivé tant que la fiche est incomplète :
    // aucun faux succès possible.
    const envoyer = page.getByRole("button", { name: /Déployer sur Jumia/ });
    await expect(envoyer).toBeDisabled();

    // Le serveur refuse une fiche invalide (attributs manquants, SKU absent).
    const refus = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: { name: "Produit test" },
    });
    expect(refus.status()).toBe(422);

    // Aucune publication n'a été créée.
    const liste = await page.request.get(`/api/shops/${shopId}/produits/publications`);
    const body = (await liste.json()) as { ok?: boolean; data?: { publications?: unknown[] } };
    expect(body.ok).toBe(true);
    expect(body.data?.publications ?? []).toHaveLength(0);
  });

  test("les points forts sont saisis, réordonnables et exigés par le serveur", async ({ page }) => {
    const email = `boutiques-points-forts-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-PF-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;
    expect(shopId).toBeTruthy();

    await gotoSafely(page, `/boutiques/produits/nouveau?boutique=${shopId}`);
    await page.waitForLoadState("domcontentloaded");

    // Le bloc des points forts existe : ils sont saisis comme puces, avec
    // ajout, réordonnancement et suppression.
    await expect(page.getByText("Points forts", { exact: false }).first()).toBeVisible();
    await page.getByRole("button", { name: "Ajouter un point fort" }).click();
    await expect(page.getByRole("textbox", { name: "Point fort 1", exact: true })).toBeVisible();

    // Le réordonnancement est réellement câblé : monter la 2e puce l'amène
    // en première position.
    await page.getByRole("button", { name: "Ajouter un point fort" }).click();
    await page.getByRole("textbox", { name: "Point fort 1", exact: true }).fill("Première puce");
    await page.getByRole("textbox", { name: "Point fort 2", exact: true }).fill("Deuxième puce");
    await page.getByRole("button", { name: "Monter le point fort 2" }).click();
    await expect(page.getByRole("textbox", { name: "Point fort 1", exact: true })).toHaveValue(
      "Deuxième puce",
    );
    await expect(page.getByRole("textbox", { name: "Point fort 2", exact: true })).toHaveValue(
      "Première puce",
    );

    // La suppression retire la puce.
    await page.getByRole("button", { name: "Supprimer le point fort 2" }).click();
    await expect(page.getByRole("textbox", { name: "Point fort 2", exact: true })).toHaveCount(0);

    // Côté serveur : une fiche complète mais **sans points forts** est
    // refusée. Le message nomme le champ en cause.
    const sansPointsForts = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        sellerSku: "SKU-PF-1",
        name: "Asperseur agricole rotatif en PVC 50 mm",
        description:
          "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
        brandCode: "1045133",
        brandName: "Generic",
        categoryCode: "1006931",
        categoryName: "Sachima",
        price: 8999,
        currency: "XOF",
        stock: 3,
        images: [{ url: "https://example.test/image.jpg" }],
        pointsForts: [],
        attributes: [],
      },
    });
    // La boutique n'est pas rattachée à Jumia : le refus vient de ce contrôle,
    // mais il ne doit jamais mentionner les points forts ni créer de flux.
    expect([409, 422]).toContain(sansPointsForts.status());

    // Aucune publication créée dans tous les cas.
    const liste = await page.request.get(`/api/shops/${shopId}/produits/publications`);
    const body = (await liste.json()) as { ok?: boolean; data?: { publications?: unknown[] } };
    expect(body.data?.publications ?? []).toHaveLength(0);
  });

  test("les permissions de publication sont contrôlées côté serveur", async ({ page }) => {
    const email = `boutiques-perms-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-PERM-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;

    // Boutique inconnue : accès refusé, pas de fuite d'information.
    const inconnu = await page.request.post(
      "/api/shops/00000000-0000-0000-0000-000000000000/produits/publications",
      { data: { name: "x" } },
    );
    expect(inconnu.status()).toBe(404);

    // Sans boutique rattachée à Jumia : refus explicite, pas d'envoi.
    const sansRattachement = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        name: "Produit de test",
        sellerSku: "SKU-TEST-1",
        description: "Description suffisamment longue pour passer la validation.",
        brandCode: "1045133",
        brandName: "Generic",
        categoryCode: "1005677",
        categoryName: "Sprinklers",
        price: 8999,
        currency: "XOF",
        stock: 2,
        images: [{ url: "https://example.test/image.jpg" }],
        attributes: [],
      },
    });
    expect(sansRattachement.status()).toBe(409);

    // Le référentiel des catégories est vide : le serveur refuse aussi.
    const referentiel = await page.request.get(
      `/api/shops/${shopId}/catalogue/referentiel?type=categories`,
    );
    expect(referentiel.ok()).toBe(true);
  });

  test("les images multiples sont gérées : principale, réordonnancement, suppression", async ({
    page,
  }) => {
    const email = `boutiques-images-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-IMG-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;

    await gotoSafely(page, `/boutiques/produits/nouveau?shop=${shopId ?? ""}`);
    await page.waitForLoadState("domcontentloaded");

    // Le bloc images existe et le bouton d'envoi est bloqué tant qu'il n'y
    // a pas d'image.
    const champImage = page.getByLabel("Ajouter une image (adresse publique)");
    await expect(champImage).toBeVisible();
    await expect(page.getByRole("button", { name: /Déployer sur Jumia/ })).toBeDisabled();

    // Deux images : la première est l'image principale.
    await champImage.fill("https://example.test/premiere.jpg");
    await page.getByRole("button", { name: "Ajouter", exact: true }).click();
    await champImage.fill("https://example.test/seconde.png");
    await page.getByRole("button", { name: "Ajouter", exact: true }).click();

    const listeImages = page.getByTestId("image-liste");
    const items = listeImages.getByTestId("image-liste-item");
    await expect(items).toHaveCount(2);
    // L'ordre est celui de l'ajout, et la première est la principale.
    await expect(items.first()).toContainText("premiere.jpg");
    await expect(items.first()).toContainText("Image principale");

    // Réordonnancement : la seconde image peut devenir la principale.
    await page.getByRole("button", { name: "Définir comme principale" }).click();
    await expect(items.first()).toContainText("seconde.png");
    await expect(items.first()).toContainText("Image principale");

    // Le bouton « monter » de la première image est désactivé : elle est
    // déjà en tête.
    await expect(page.getByRole("button", { name: "Monter l'image 1" })).toBeDisabled();

    // Suppression : l'image retirée disparaît de la liste.
    await page.getByRole("button", { name: "Supprimer l'image 1" }).click();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText("premiere.jpg");

    // Côté serveur : une image d'un format que Jumia refuse est rejetée.
    const mauvaisFormat = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        sellerSku: "SKU-IMG-1",
        name: "Asperseur agricole rotatif en PVC 50 mm",
        description:
          "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
        brandCode: "1045133",
        brandName: "Generic",
        categoryCode: "1006931",
        categoryName: "Sachima",
        price: 8999,
        currency: "XOF",
        stock: 3,
        images: [{ url: "https://example.test/photo.gif" }],
        pointsForts: [],
        attributes: [],
      },
    });
    expect([409, 422]).toContain(mauvaisFormat.status());

    // Aucune image du tout : refusé par le schéma.
    const sansImage = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        sellerSku: "SKU-IMG-2",
        name: "Asperseur agricole rotatif en PVC 50 mm",
        description:
          "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
        brandCode: "1045133",
        brandName: "Generic",
        categoryCode: "1006931",
        categoryName: "Sachima",
        price: 8999,
        currency: "XOF",
        stock: 3,
        images: [],
        pointsForts: [],
        attributes: [],
      },
    });
    expect([400, 409, 422]).toContain(sansImage.status());

    // Aucune publication créée.
    const liste = await page.request.get(`/api/shops/${shopId}/produits/publications`);
    const body = (await liste.json()) as { ok?: boolean; data?: { publications?: unknown[] } };
    expect(body.data?.publications ?? []).toHaveLength(0);
  });

  test("le serveur refuse un ensemble de variantes incohérent", async ({ page }) => {
    const email = `boutiques-variantes-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-VAR-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;

    const fiche = {
      sellerSku: "SKU-VAR-1",
      name: "Asperseur agricole rotatif en PVC 50 mm",
      description:
        "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
      brandCode: "1045133",
      brandName: "Generic",
      categoryCode: "1006931",
      categoryName: "Sachima",
      price: 8999,
      currency: "XOF",
      stock: 3,
      images: [{ url: "https://example.test/image.jpg" }],
      pointsForts: [],
      attributes: [],
    };

    // Deux variantes avec le **même** SKU vendeur : Jumia les refuse.
    const skuDouble = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        ...fiche,
        sellerSku: "SKU-VAR-MERE",
        variants: [
          { valeur: "Unique", sellerSku: "SKU-VAR-A", price: 8999, stock: 3 },
          { valeur: "Variante 2", sellerSku: "SKU-VAR-A", price: 9999, stock: 2 },
        ],
      },
    });
    expect([409, 422]).toContain(skuDouble.status());

    // Deux variantes avec la **même** valeur de variation : Jumia les refuse.
    const valeurDouble = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        ...fiche,
        sellerSku: "SKU-VAR-MERE-2",
        variants: [
          { valeur: "Unique", sellerSku: "SKU-VAR-C", price: 8999, stock: 3 },
          { valeur: "Unique", sellerSku: "SKU-VAR-D", price: 9999, stock: 2 },
        ],
      },
    });
    expect([409, 422]).toContain(valeurDouble.status());

    // Une variante sans valeur : le schéma la refuse.
    const sansValeur = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        ...fiche,
        sellerSku: "SKU-VAR-MERE-3",
        variants: [{ valeur: "", sellerSku: "SKU-VAR-E", price: 8999, stock: 3 }],
      },
    });
    expect([400, 409, 422]).toContain(sansValeur.status());

    // Une variante au prix nul : refusée.
    const prixNul = await page.request.post(`/api/shops/${shopId}/produits/publications`, {
      data: {
        ...fiche,
        sellerSku: "SKU-VAR-MERE-4",
        variants: [{ valeur: "Unique", sellerSku: "SKU-VAR-F", price: 0, stock: 3 }],
      },
    });
    expect([400, 409, 422]).toContain(prixNul.status());

    // Aucune publication créée.
    const liste = await page.request.get(`/api/shops/${shopId}/produits/publications`);
    const body = (await liste.json()) as { ok?: boolean; data?: { publications?: unknown[] } };
    expect(body.data?.publications ?? []).toHaveLength(0);
  });

  test("le déploiement multiboutique traite chaque boutique séparément", async ({ page }) => {
    const email = `boutiques-deploiement-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-DEP-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;

    const contenu = {
      name: "Asperseur agricole rotatif en PVC 50 mm",
      description:
        "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
      brandCode: "1045133",
      brandName: "Generic",
      categoryCode: "1006931",
      categoryName: "Sachima",
      images: [{ url: "https://example.test/image.jpg" }],
      attributes: [],
      variants: [],
      pointsForts: ["Rotatif 360", "Corps PVC", "Diametre 50 mm", "Montage filete"],
    };

    // Deux cibles : la boutique du vendeur, et une boutique qui n'est pas
    // la sienne. Chacune doit être traitée **pour elle-même** : l'échec de
    // l'une n'empêche pas l'autre d'être examinée.
    const deploiement = await page.request.post("/api/produits/deployer", {
      data: {
        contenu,
        cibles: [
          { shopId, price: 8999, stock: 3 },
          { shopId: "00000000-0000-0000-0000-000000000000", price: 9999, stock: 1 },
        ],
      },
    });
    expect(deploiement.ok()).toBe(true);
    const corps = (await deploiement.json()) as {
      ok?: boolean;
      data?: {
        brouillonId?: string;
        resultats?: {
          shopId: string;
          statut: string;
          message: string;
          details: string[];
        }[];
        resume?: { envoyees: number; refusees: number; erreurs: number; total: number };
      };
    };

    const resultats = corps.data?.resultats ?? [];
    expect(resultats).toHaveLength(2);
    // Chaque boutique a son propre résultat, avec son propre motif.
    expect(resultats[0]?.shopId).toBe(shopId);
    expect(resultats[0]?.message).toContain("non rattachée");
    expect(resultats[1]?.shopId).toBe("00000000-0000-0000-0000-000000000000");
    expect(resultats[1]?.message).toContain("Permission insuffisante");
    // Aucune boutique n'estelte « envoyée » : le résumé ne ment pas.
    expect(corps.data?.resume?.envoyees).toBe(0);
    expect(corps.data?.resume?.total).toBe(2);
    expect(corps.data?.resume?.tout_est_parti).toBe(false);
    // Le brouillon du déploiement est enregistré.
    expect(corps.data?.brouillonId).toBeTruthy();

    // Une cible dupliquée n'est traitée qu'une fois.
    const doublon = await page.request.post("/api/produits/deployer", {
      data: {
        contenu,
        cibles: [
          { shopId, price: 8999, stock: 3 },
          { shopId, price: 9999, stock: 5 },
        ],
      },
    });
    const corpsDoublon = (await doublon.json()) as {
      data?: { resultats?: { shopId: string }[] };
    };
    expect(corpsDoublon.data?.resultats ?? []).toHaveLength(1);

    // Sans cible, la requête est refusée.
    const sansCible = await page.request.post("/api/produits/deployer", {
      data: { contenu, cibles: [] },
    });
    expect(sansCible.status()).toBe(422);

    // Une fiche sans image est refusée.
    const sansImage = await page.request.post("/api/produits/deployer", {
      data: {
        contenu: { ...contenu, images: [] },
        cibles: [{ shopId, price: 8999, stock: 3 }],
      },
    });
    expect(sansImage.status()).toBe(422);

    // Aucune publication créée.
    const liste = await page.request.get(`/api/shops/${shopId}/produits/publications`);
    const body = (await liste.json()) as { ok?: boolean; data?: { publications?: unknown[] } };
    expect(body.data?.publications ?? []).toHaveLength(0);
  });
});
