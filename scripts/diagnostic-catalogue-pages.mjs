/**
 * Diagnostic : ce que voit un utilisateur **déjà sur une page** du module.
 *
 * Sur /produits, le menu déroulant compact doit être là ; sur /mouvements,
 * les onglets internes. C'est ce qui fait que la nouvelle structure est
 * visible sans rien cliquer.
 *
 * Usage : node scripts/diagnostic-catalogue-pages.mjs [url] [capture]
 */
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "https://tout-en-un-business-manager.onrender.com";
const SHOT = process.argv[3];
const EMAIL = process.env.DEMO_EMAIL ?? "demo-captures@exemple.ci";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Captures2026!";

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: BASE });
const page = await context.newPage();

await page.request.post("/api/auth/login", { data: { email: EMAIL, password: PASSWORD } });

for (const chemin of ["/produits", "/mouvements"]) {
  await page.goto(`${BASE}${chemin}`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
  const aside = page.locator("aside[aria-label='Navigation principale']");

  console.log(`\n=== ${chemin} ===`);
  for (const r of ["Produits & catalogue", "Gestion du stock"]) {
    const lien = aside.getByRole("link", { name: r, exact: true });
    console.log(`  rubrique « ${r} » visible :`, await lien.isVisible().catch(() => false));
  }
  for (const l of ["Produits", "Stocks", "Mouvements", "Entrepôts", "Inventaires"]) {
    const nb = await aside.getByRole("link", { name: l, exact: true }).count();
    console.log(`  lien « ${l} » à plat :`, nb, nb === 0 ? "✅ absent" : "❌ présent");
  }

  // « Produits & catalogue » : menu déroulant compact — présent sur les
  // quatre vues de la rubrique, absent des vues « Gestion du stock ».
  const declencheur = page.getByRole("button", { name: /Produits|Catégories|Prix|Stocks/, exact: true });
  const nbDeclencheurs = await declencheur.count();
  const attendu = chemin === "/produits";
  console.log(
    "  bouton du menu déroulant :",
    nbDeclencheurs,
    nbDeclencheurs === (attendu ? 1 : 0) ? "✅" : "❌",
    attendu ? "(attendu : présent)" : "(attendu : absent, onglet interne)",
  );
  if (nbDeclencheurs === 1) {
    await declencheur.click();
    await page.waitForTimeout(250);
    const menu = page.getByRole("menu");
    console.log("  menu ouvert :", (await menu.count()) === 1 ? "✅" : "❌");
    console.log("  entrées :", (await menu.getByRole("menuitem").allInnerTexts()).join(" | "));
    await page.keyboard.press("Escape");
  }

  // « Gestion du stock » : onglets internes.
  const barre = page.getByRole("tablist", { name: "Onglets de Gestion du stock" });
  if (await barre.count()) {
    console.log("  barre d'onglets :", (await barre.getByRole("tab").allInnerTexts()).join(" | "));
    console.log(
      "  onglet actif :",
      await barre.getByRole("tab", { selected: true }).innerText().catch(() => "aucun"),
    );
  }

  if (SHOT) {
    await page.screenshot({ path: SHOT.replace(".png", `${chemin.replace("/", "-")}.png`), fullPage: false });
    console.log("  📸", SHOT.replace(".png", `${chemin.replace("/", "-")}.png`));
  }
}

await browser.close();
