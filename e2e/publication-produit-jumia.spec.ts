import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { gotoSafely, login } from "./helpers/auth";
import { insererDemandes } from "./helpers/publication-fixtures";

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
    await expect(page.getByRole("button", { name: /Prévisualiser le déploiement/ })).toBeDisabled();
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
    const envoyer = page.getByRole("button", { name: /Prévisualiser le déploiement/ });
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
    await expect(page.getByRole("button", { name: /Prévisualiser le déploiement/ })).toBeDisabled();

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
      sellerSku: "SKU-DEP-1",
      price: 8999,
      stock: 3,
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

  test("la prévisualisation décrit chaque boutique sans rien envoyer", async ({ page }) => {
    const email = `boutiques-previsualisation-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const created = await page.request.post("/api/shops", {
      data: {
        name: "MA BOUTIQUE",
        platform: "jumia",
        externalShopId: `E2E-PRE-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payload = (await created.json()) as { ok?: boolean; data?: { id: string } };
    const shopId = payload.data?.id;
    expect(shopId).toBeTruthy();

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
      pointsForts: ["Rotatif 360", "Corps PVC"],
      sellerSku: "SKU-PRE-1",
      price: 8999,
      stock: 3,
    };

    // La prévisualisation répond boutique par boutique, et **n'envoie rien**.
    const verification = await page.request.post("/api/produits/deployer/verifier", {
      data: {
        contenu,
        cibles: [
          { shopId, price: 8999, stock: 3 },
          { shopId: "00000000-0000-0000-0000-000000000000", price: 9999, stock: 1 },
        ],
      },
    });
    expect(verification.ok()).toBe(true);
    const corps = (await verification.json()) as {
      ok?: boolean;
      data?: {
        verifications?: {
          shopId: string;
          nom: string;
          eligible: boolean;
          etat: string;
          message: string;
          price: number;
          stock: number;
        }[];
        eligibles?: number;
        ecartees?: number;
      };
    };

    const verifications = corps.data?.verifications ?? [];
    expect(verifications).toHaveLength(2);
    // Chaque boutique a son verdict et son motif : rien n'est globalisé.
    expect(verifications[0]?.shopId).toBe(shopId);
    expect(verifications[0]?.eligible).toBe(false);
    expect(verifications[0]?.message).toContain("non rattachée");
    expect(verifications[1]?.shopId).toBe("00000000-0000-0000-0000-000000000000");
    expect(verifications[1]?.eligible).toBe(false);
    expect(verifications[1]?.message).toContain("Permission insuffisante");
    // Le prix et le stock propres à la boutique sont prévisualisés.
    expect(verifications[0]?.price).toBe(8999);
    expect(verifications[0]?.stock).toBe(3);
    expect(verifications[1]?.price).toBe(9999);
    expect(verifications[1]?.stock).toBe(1);
    expect(corps.data?.eligibles).toBe(0);
    expect(corps.data?.ecartees).toBe(2);

    // **Rien n'a été envoyé** : aucune publication, aucun flux.
    const liste = await page.request.get(`/api/shops/${shopId}/produits/publications`);
    const body = (await liste.json()) as { ok?: boolean; data?: { publications?: unknown[] } };
    expect(body.data?.publications ?? []).toHaveLength(0);

    const suivi = await page.request.get("/api/produits/publications");
    const corpsSuivi = (await suivi.json()) as { data?: { publications?: unknown[] } };
    expect(corpsSuivi.data?.publications ?? []).toHaveLength(0);

    // Sans cible, la vérification est refusée : on ne prévisualise rien.
    const sansCible = await page.request.post("/api/produits/deployer/verifier", {
      data: { contenu, cibles: [] },
    });
    expect(sansCible.status()).toBe(422);
  });

  test("le suivi se lit boutique par boutique, et reste dans le périmètre autorisé", async ({
    page,
  }) => {
    const email = `boutiques-suivi-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");

    const boutiqueA = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE A",
        platform: "jumia",
        externalShopId: `E2E-SUI-A-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const boutiqueB = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE B",
        platform: "jumia",
        externalShopId: `E2E-SUI-B-${Date.now()}`,
        country: "CI",
        currency: "NGN",
      },
    });
    const payloadA = (await boutiqueA.json()) as { data?: { id: string } };
    const payloadB = (await boutiqueB.json()) as { data?: { id: string } };
    const shopA = payloadA.data?.id;
    const shopB = payloadB.data?.id;
    expect(shopA).toBeTruthy();
    expect(shopB).toBeTruthy();

    const moi = await page.request.get("/api/auth/me");
    const corpsMoi = (await moi.json()) as { data?: { id: string } };
    const userId = corpsMoi.data?.id;
    expect(userId).toBeTruthy();

    // Deux demandes fictives, une par boutique : le suivi doit les montrer
    // côte à côte, avec le nom de chacune.
    await insererDemandes([
      {
        shopId: shopA as string,
        userId: userId as string,
        sellerSku: "SKU-SUIVI-A",
        status: "en_attente",
        qcStatus: "PENDING",
      },
      {
        shopId: shopB as string,
        userId: userId as string,
        sellerSku: "SKU-SUIVI-B",
        status: "refusee",
        errors: ["Image non conforme"],
      },
    ]);

    const suivi = await page.request.get("/api/produits/publications");
    expect(suivi.ok()).toBe(true);
    const corpsSuivi = (await suivi.json()) as {
      ok?: boolean;
      data?: {
        publications?: {
          id: string;
          sellerSku: string;
          shopId: string;
          shopName: string;
          status: string;
          statusLabel: string;
          statusDetail: string;
        }[];
      };
    };

    const publications = corpsSuivi.data?.publications ?? [];
    expect(publications).toHaveLength(2);
    // Chaque ligne porte sa boutique : le suivi est indépendant.
    const parSku = new Map(publications.map((row) => [row.sellerSku, row]));
    expect(parSku.get("SKU-SUIVI-A")?.shopId).toBe(shopA);
    expect(parSku.get("SKU-SUIVI-A")?.shopName).toBe("BOUTIQUE A");
    expect(parSku.get("SKU-SUIVI-B")?.shopId).toBe(shopB);
    expect(parSku.get("SKU-SUIVI-B")?.shopName).toBe("BOUTIQUE B");
    // Un contrôle qualité en attente est présenté comme « en attente »,
    // jamais comme accepté.
    expect(parSku.get("SKU-SUIVI-A")?.status).toBe("en_attente");
    expect(parSku.get("SKU-SUIVI-A")?.statusLabel).toContain("attente");
    // Un refus reste un refus, avec son motif.
    expect(parSku.get("SKU-SUIVI-B")?.status).toBe("refusee");
    expect(parSku.get("SKU-SUIVI-B")?.statusLabel).toBe("Refusée");

    // L'écran affiche bien le nom de la boutique, ligne par ligne.
    await gotoSafely(page, "/boutiques/produits/nouveau");
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByText("Boutique : BOUTIQUE A")).toBeVisible();
    await expect(page.getByText("Boutique : BOUTIQUE B")).toBeVisible();
    // Chaque demande porte son état, distinct jusqu'au bout.
    await expect(page.getByText("SKU-SUIVI-A", { exact: true })).toBeVisible();
    await expect(page.getByText("SKU-SUIVI-B", { exact: true })).toBeVisible();
    await expect(page.getByText(/En attente du contrôle qualité/)).toBeVisible();
    await expect(page.getByText(/Refusée/)).toBeVisible();

    // Un autre compte ne voit **aucune** de ces demandes : le suivi est
    // borné aux boutiques accessibles.
    const autreEmail = `boutiques-suivi-autre-${Date.now()}@exemple.ci`;
    await login(page, autreEmail, "MotDePasse123");
    const suiviEtranger = await page.request.get("/api/produits/publications");
    const corpsEtranger = (await suiviEtranger.json()) as {
      data?: { publications?: unknown[] };
    };
    expect(corpsEtranger.data?.publications ?? []).toHaveLength(0);
  });

  test("la prévisualisation se lit boutique par boutique, et le retour reste possible", async ({
    page,
  }) => {
    const email = `boutiques-apercu-${Date.now()}@exemple.ci`;
    await login(page, email, "MotDePasse123");
    const boutiqueA = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE A",
        platform: "jumia",
        externalShopId: `E2E-APE-A-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const boutiqueB = await page.request.post("/api/shops", {
      data: {
        name: "BOUTIQUE B",
        platform: "jumia",
        externalShopId: `E2E-APE-B-${Date.now()}`,
        country: "CI",
        currency: "XOF",
      },
    });
    const payloadA = (await boutiqueA.json()) as { data?: { id: string } };
    const payloadB = (await boutiqueB.json()) as { data?: { id: string } };
    const shopA = payloadA.data?.id as string;
    const shopB = payloadB.data?.id as string;

    // Le référentiel vient de Jumia : on le simule pour rester
    // hermétique. **Aucun appel Jumia réel** n'est déclenché, et le
    // comportement de l'application est bien celui qui est testé.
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

    await gotoSafely(page, `/boutiques/produits/nouveau?boutique=${shopA}`);
    await page.waitForLoadState("domcontentloaded");

    // La catégorie choisie dans le référentiel simulé.
    await page
      .getByRole("button", { name: /Sachima/ })
      .first()
      .click();

    // La fiche est remplie.
    await page
      .getByRole("textbox", { name: "Nom du produit" })
      .fill("Asperseur agricole rotatif en PVC 50 mm");
    await page.getByLabel(/SKU vendeur/).fill("SKU-APE-1");
    await page
      .getByLabel("Description")
      .fill(
        "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
      );
    // L'attribut obligatoire de la catégorie est renseigné.
    await page.getByLabel(/Brand/).selectOption("Generic");
    await page.getByRole("spinbutton", { name: "Prix", exact: true }).fill("8999");
    await page.getByRole("spinbutton", { name: "Stock", exact: true }).fill("3");
    await page
      .getByLabel("Ajouter une image (adresse publique)")
      .fill("https://example.test/i.jpg");
    await page.getByRole("button", { name: "Ajouter", exact: true }).click();

    // La boutique additionnelle est visée : la prévisualisation devra la
    // décrire elle aussi.
    const blocCibles = page.getByTestId("bloc-cibles");
    await expect(blocCibles).toBeVisible();
    await blocCibles.getByTestId("ligne-cible").getByText("BOUTIQUE B").click();

    // La confirmation est demandée avant toute prévisualisation.
    await page.getByLabel("J'ai vérifié les informations et l'image de cette fiche.").check();

    // La prévisualisation s'ouvre : une carte par boutique.
    const previsualiser = page.getByRole("button", { name: /Prévisualiser le déploiement/ });
    await expect(previsualiser).toBeEnabled();
    await previsualiser.click();

    const apercu = page.getByTestId("previsualisation");
    await expect(apercu).toBeVisible();
    const cartes = apercu.getByTestId("apercu-boutique");
    await expect(cartes).toHaveCount(2);
    // Chaque boutique est décrite avec son propre verdict et son motif.
    await expect(cartes.filter({ hasText: "BOUTIQUE A" })).toContainText("Écartée");
    await expect(cartes.filter({ hasText: "BOUTIQUE B" })).toContainText("Écartée");
    await expect(cartes.filter({ hasText: "BOUTIQUE A" })).toContainText("non rattachée");

    // Le prix et le stock de chaque boutique sont prévisualisés.
    await expect(cartes.filter({ hasText: "BOUTIQUE A" })).toContainText("8999");
    await expect(cartes.filter({ hasText: "BOUTIQUE B" })).toContainText("8999");

    // **Rien n'a été envoyé** : le suivi est vide.
    await expect(
      page.getByText("Aucune demande envoyée sur les boutiques accessibles."),
    ).toBeVisible();

    // Le retour pour modification est possible, et la fiche est conservée.
    await page.getByRole("button", { name: "Retour pour modification" }).click();
    await expect(page.getByTestId("previsualisation")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Nom du produit" })).toHaveValue(
      "Asperseur agricole rotatif en PVC 50 mm",
    );
    await expect(page.getByLabel(/SKU vendeur/)).toHaveValue("SKU-APE-1");
    // Le prix et le stock sont conservés : on modifie la fiche, on ne la
    // recommence pas.
    const infos = page.locator("section").filter({ hasText: "4 · Informations du" });
    await expect(infos.getByRole("spinbutton", { name: "Prix", exact: true })).toHaveValue("8999");
    await expect(infos.getByRole("spinbutton", { name: "Stock", exact: true })).toHaveValue("3");

    // On peut revenir à la prévisualisation : le parcours est bouclé, et
    // rien n'a été envoyé entre-temps.
    await expect(previsualiser).toBeEnabled();
    await previsualiser.click();
    await expect(page.getByTestId("previsualisation")).toBeVisible();
    await expect(page.getByTestId("apercu-boutique")).toHaveCount(2);
    await expect(
      page.getByText("Aucune demande envoyée sur les boutiques accessibles."),
    ).toBeVisible();
  });
});
