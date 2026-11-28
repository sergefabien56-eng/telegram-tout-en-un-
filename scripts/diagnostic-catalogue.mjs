/**
 * Diagnostic : qu'est-ce qu'un utilisateur voit réellement ?
 *
 * Vérifie, sur la production, que le module « Catalogue et stocks » expose
 * **deux rubriques** (et rien d'autre) dans la barre latérale, et que les
 * sept vues sont retrouvées **en onglets** dans les pages.
 *
 * Usage : node scripts/diagnostic-catalogue.mjs [url] [capture]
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
await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});

const aside = page.locator("aside[aria-label='Navigation principale']");

// Le module n'est pas un menu déroulant : c'est un titre qui mène à sa
// première page.
console.log(
  "module « Catalogue et stocks » : lien visible =",
  await aside
    .getByRole("link", { name: "Catalogue et stocks", exact: true })
    .isVisible()
    .catch(() => false),
);
console.log(
  "module « Catalogue et stocks » : bouton déroulant =",
  (await aside.getByRole("button", { name: "Catalogue et stocks" }).count()) > 0,
);

for (const rubrique of ["Produits & catalogue", "Gestion du stock"]) {
  console.log(
    `rubrique « ${rubrique} » visible :`,
    await aside
      .getByRole("link", { name: rubrique, exact: true })
      .isVisible()
      .catch(() => false),
  );
}

// Aucune vue à plat : les sept vues sont des onglets, pas des entrées de
// menu.
for (const vue of ["Produits", "Catégories", "Prix", "Stocks", "Mouvements", "Entrepôts", "Inventaires"]) {
  const nb = await aside.getByRole("link", { name: vue, exact: true }).count();
  console.log(`lien « ${vue} » dans la barre latérale :`, nb, nb === 0 ? "✅ absent" : "❌ présent");
}

if (SHOT) {
  await page.screenshot({ path: SHOT, fullPage: false });
  console.log("📸", SHOT);
}

// Les sept vues sont retrouvées dans les pages, en onglets.
for (const [chemin, rubrique, attendu] of [
  ["/produits", "Produits & catalogue", ["Produits", "Catégories", "Prix", "Stocks"]],
  ["/mouvements", "Gestion du stock", ["Mouvements", "Entrepôts", "Inventaires"]],
]) {
  await page.goto(`${BASE}${chemin}`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
  const barre = page.getByRole("tablist", { name: `Onglets de ${rubrique}` });
  const onglets = await barre.getByRole("tab").allInnerTexts();
  const actif = await barre.getByRole("tab", { selected: true }).innerText().catch(() => "");
  console.log(`\n${chemin} — onglets de « ${rubrique} » :`, onglets.join(" | "));
  console.log("  attendu :", attendu.join(" | "), onglets.join("|") === attendu.join("|") ? "✅" : "❌");
  console.log("  onglet actif :", actif || "aucun", actif ? "✅" : "❌");
}

// État de la barre latérale (rail / repliée).
console.log("\ndata-sidebar =", await page.locator("html").getAttribute("data-sidebar"));

await browser.close();
