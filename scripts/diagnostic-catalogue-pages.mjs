/**
 * Diagnostic : ce que voit un utilisateur **déjà sur une page** du module.
 *
 * Sur /produits comme sur /mouvements, la barre d'onglets doit être là, avec
 * l'onglet de la page courante actif : c'est ce qui fait que la nouvelle
 * structure est visible sans rien cliquer.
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

  // La barre d'onglets de la page.
  const barres = page.getByRole("tablist");
  const nbBarres = await barres.count();
  console.log("  barres d'onglets :", nbBarres, nbBarres === 1 ? "✅" : "❌");
  if (nbBarres > 0) {
    const barre = barres.first();
    console.log("  libellé :", await barre.getAttribute("aria-label"));
    console.log("  onglets :", (await barre.getByRole("tab").allInnerTexts()).join(" | "));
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
