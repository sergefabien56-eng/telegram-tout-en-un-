import { expect, test } from "@playwright/test";
import { login } from "./helpers/auth";

/**
 * L'aperçu affiche l'application **dans une iframe**, sur une origine
 * tierce. Ce test verrouille les conditions qui rendent l'aperçu
 * inutilisable :
 *
 * 1. l'application doit pouvoir être **encadrée** par les origines de
 *    l'aperçu (`Content-Security-Policy: frame-ancestors`) ;
 * 2. la **session** doit pouvoir voyager dans un cadre tiers : le cookie
 *    passe en `SameSite=None; Secure` quand `SESSION_SAME_SITE=none` est
 *    posé, faute de quoi l'application renvoie vers la connexion à chaque
 *    navigation ;
 * 3. l'application doit rester **manipulable** une fois encadrée.
 */
test("L'application reste utilisable dans un cadre", async ({ page }) => {
  const email = `cadre-e2e-${Date.now()}@exemple.ci`;
  await login(page, email, "MotDePasse123");

  // Sans boutique, l'utilisateur n'a aucune permission : la barre latérale
  // ne montrerait qu'une partie des modules, et le test ne porterait pas
  // sur ce qu'il veut vérifier.
  const creation = await page.request.post("/api/shops", {
    data: {
      name: "MA BOUTIQUE",
      platform: "jumia",
      externalShopId: `E2E-CADRE-${Date.now()}`,
      country: "CI",
      currency: "XOF",
    },
  });
  expect(creation.ok(), "la boutique de test doit être créée").toBe(true);

  // 1. La politique d'encadrement est présente et nomme les origines de
  //    l'aperçu.
  const reponse = await page.request.get("/api/health");
  const csp = reponse.headers()["content-security-policy"] ?? "";
  expect(csp, "la politique d'encadrement doit être présente").toContain("frame-ancestors");
  expect(csp).toContain("https://*.e2b.app");
  expect(csp).toContain("https://*.arena.ai");

  // 2. Le cookie de session porte le SameSite annoncé par le serveur.
  //    C'est l'en-tête `Set-Cookie` qui fait foi : le comparer à l'env du
  //    lanceur de tests donnerait un faux échec dès que le serveur a été
  //    démarré avec un autre environnement (ce qui est le cas de l'aperçu).
  const reponseConnexion = await page.request.post("/api/auth/login", {
    data: { email, password: "MotDePasse123" },
  });
  const setCookie = reponseConnexion.headers()["set-cookie"] ?? "";
  // Le serveur écrit `SameSite=none`, le navigateur normalise en `None` :
  // la comparaison ignore la casse.
  const memeSite = (/SameSite=([A-Za-z]+)/i.exec(setCookie)?.[1] ?? "").toLowerCase();
  expect(memeSite, "le serveur doit annoncer un SameSite").toMatch(/^(none|lax|strict)$/);
  // Si l'environnement du lanceur impose `none`, le serveur doit suivre.
  if (process.env.SESSION_SAME_SITE === "none") {
    expect(memeSite).toBe("none");
  }

  const cookie = (await page.context().cookies()).find((c) => c.name === "teu_session");
  expect(cookie, "le cookie de session doit être posé").toBeTruthy();
  expect(cookie!.sameSite.toLowerCase()).toBe(memeSite);
  if (memeSite === "none") {
    // `SameSite=None` n'est accepté qu'avec `Secure`.
    expect(cookie!.secure).toBe(true);
  }

  // 3. L'application s'affiche et se manipule dans un cadre.
  //    Le parent est servi sur la **même origine** que l'application, par
  //    interception : la navigation interne reste donc testable sans
  //    dépendre du cookie cross-site.
  await page.route("**/_cadre-parent", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html><body style="margin:0">
        <iframe src="/dashboard" style="width:1300px;height:800px;border:0"></iframe>
      </body></html>`,
    });
  });

  await page.goto("/_cadre-parent", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);

  const cadre = page.frames().find((f) => f !== page.mainFrame());
  expect(cadre, "le cadre doit charger l'application").toBeTruthy();
  await expect(cadre!.getByRole("heading", { name: "Tableau de bord", level: 1 })).toBeVisible();

  // Le module se déplie au clic.
  const module = cadre!.getByRole("button", { name: "Ventes & commandes", exact: true }).first();
  await expect(module).toBeVisible();
  await module.click();
  await expect(module).toHaveAttribute("aria-expanded", "true");

  // La navigation vers une rubrique aboutit. La navigation est **côté
  // client** : l'URL du cadre change quand la page cible est servie, pas
  // au moment du clic — on attend donc l'URL, pas un délai fixe.
  await cadre!.getByRole("link", { name: "Commandes", exact: true }).first().click();
  await cadre!.waitForURL(/\/commandes/, { timeout: 30_000 });
  expect(cadre!.url()).toContain("/commandes");
});
