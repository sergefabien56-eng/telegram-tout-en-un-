/**
 * Diagnostic : ce que voit un utilisateur **déjà sur une page** du module.
 *
 * Sur /produits, le module doit être ouvert et sa rubrique dépliée : c'est
 * ce qui fait que la nouvelle structure est visible sans rien cliquer.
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
  const module = aside.getByRole("button", { name: "Catalogue et stocks" });
  console.log(`\n=== ${chemin} ===`);
  console.log("  module ouvert :", await module.getAttribute("aria-expanded"));
  for (const r of ["Produits & catalogue", "Gestion du stock"]) {
    const b = aside.getByRole("button", { name: r });
    console.log(`  rubrique « ${r} » visible :`, await b.isVisible().catch(() => false));
  }
  for (const l of ["Produits", "Stocks", "Mouvements", "Entrepôts", "Inventaires"]) {
    const lien = aside.getByRole("link", { name: l, exact: true });
    console.log(`  lien « ${l} » visible :`, await lien.isVisible().catch(() => false));
  }
  if (SHOT) {
    await page.screenshot({ path: SHOT.replace(".png", `${chemin.replace("/", "-")}.png`), fullPage: false });
    console.log("  📸", SHOT.replace(".png", `${chemin.replace("/", "-")}.png`));
  }
}

await browser.close();
