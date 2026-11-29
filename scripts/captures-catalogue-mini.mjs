/**
 * Captures de contrôle : le tiroir de la Mini App Telegram, module
 * « Catalogue et stocks » déplié, avec les deux rubriques.
 *
 * Usage : node scripts/captures-catalogue-mini.mjs [dossier]
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "captures";
const MOBILE = { width: 390, height: 844 };

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: MOBILE, locale: "fr-FR", baseURL: BASE });
const page = await context.newPage();

const email = `captures-mini-catalogue-${Date.now()}@exemple.ci`;
await page.request.post("/api/auth/register", {
  data: { email, password: "MotDePasse123", fullName: "Captures" },
});
await page.request.post("/api/auth/login", { data: { email, password: "MotDePasse123" } });
await page.request.post("/api/shops", {
  data: {
    name: "BOUTIQUE DEMO",
    platform: "jumia",
    externalShopId: `CAP-MINI-${Date.now()}`,
    country: "CI",
    currency: "XOF",
  },
});
await context.addCookies([{ name: "teu_ui", value: "mini", domain: "localhost", path: "/" }]);

await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});
await page.getByRole("button", { name: /^plus$/i }).click();
const dialog = page.getByRole("dialog");
await dialog.waitFor({ state: "visible", timeout: 30_000 });
await dialog.getByRole("button", { name: "Tout ouvrir" }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/mini-catalogue-menu.png`, fullPage: false });
console.log("📸 mini-catalogue-menu");

// Les deux rubriques sont **toujours** visibles : on cadre le module
// « Catalogue et stocks ».
await dialog.getByRole("link", { name: "Produits & catalogue" }).scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/mini-catalogue-rubriques.png`, fullPage: false });
console.log("📸 mini-catalogue-rubriques");

// Le menu déroulant compact, ouvert dans la fenêtre étroite de Telegram :
// il doit tenir dans la fenêtre, sans débordement.
await dialog.getByRole("link", { name: "Produits & catalogue" }).click();
await page.waitForURL(/\/produits$/, { timeout: 30_000 }).catch(() => {});
await page.waitForLoadState("networkidle").catch(() => {});
await page.getByRole("button", { name: /^Produits$/ }).click();
await page.waitForTimeout(400);
const debordement = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
console.log(`📸 mini-catalogue-menu-ouvert (débordement : ${debordement}px)`);
await page.screenshot({ path: `${OUT}/mini-catalogue-menu-ouvert.png`, fullPage: false });

await browser.close();
