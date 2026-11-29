/**
 * Diagnostic : qu'est-ce qu'un utilisateur voit réellement ?
 *
 * Vérifie, sur la production, que le module « Catalogue et stocks » expose
 * **deux rubriques** (et rien d'autre) dans la barre latérale, que
 * « Produits & catalogue » présente un **menu déroulant compact** et que
 * « Gestion du stock » garde ses **onglets internes**.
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

// Aucune vue à plat : les sept vues sont choisies dans la page.
for (const vue of ["Produits", "Catégories", "Prix", "Stocks", "Mouvements", "Entrepôts", "Inventaires"]) {
  const nb = await aside.getByRole("link", { name: vue, exact: true }).count();
  console.log(`lien « ${vue} » dans la barre latérale :`, nb, nb === 0 ? "✅ absent" : "❌ présent");
}

if (SHOT) {
  await page.screenshot({ path: SHOT, fullPage: false });
  console.log("📸", SHOT);
}

// « Produits & catalogue » : un menu déroulant compact.
await page.goto(`${BASE}/produits`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});
const declencheur = page.getByRole("button", { name: "Produits", exact: true });
console.log("\n--- « Produits & catalogue » ---");
console.log("  bouton compact visible :", await declencheur.isVisible().catch(() => false));
console.log("  menu fermé au départ :", (await page.getByRole("menu").count()) === 0);
await declencheur.click();
await page.waitForTimeout(300);
const menu = page.getByRole("menu", { name: "Choisir une vue de Produits & catalogue" });
console.log("  menu ouvert :", await menu.isVisible().catch(() => false));
console.log("  entrées :", (await menu.getByRole("menuitem").allInnerTexts()).join(" | "));
if (SHOT) {
  await page.screenshot({ path: SHOT.replace(".png", "-menu.png"), fullPage: false });
  console.log("  📸", SHOT.replace(".png", "-menu.png"));
}
await page.keyboard.press("Escape");

// « Gestion du stock » : des onglets internes.
await page.goto(`${BASE}/mouvements`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});
const barre = page.getByRole("tablist", { name: "Onglets de Gestion du stock" });
console.log("\n--- « Gestion du stock » ---");
console.log("  barre d'onglets visible :", await barre.isVisible().catch(() => false));
console.log("  onglets :", (await barre.getByRole("tab").allInnerTexts()).join(" | "));
console.log(
  "  onglet actif :",
  await barre.getByRole("tab", { selected: true }).innerText().catch(() => "aucun"),
);

// État de la barre latérale (rail / repliée).
console.log("\ndata-sidebar =", await page.locator("html").getAttribute("data-sidebar"));

await browser.close();
