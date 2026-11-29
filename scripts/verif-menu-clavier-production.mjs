/**
 * Contrôle de production : le menu déroulant compact de « Produits &
 * catalogue » se pilote **au clavier** comme en local.
 *
 * Usage : node scripts/verif-menu-clavier-production.mjs [url]
 */
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "https://tout-en-un-business-manager.onrender.com";
const EMAIL = process.env.DEMO_EMAIL ?? "demo-captures@exemple.ci";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Captures2026!";

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: BASE });
const page = await context.newPage();

const login = await page.request.post("/api/auth/login", { data: { email: EMAIL, password: PASSWORD } });
if (!login.ok()) {
  console.error("❌ connexion refusée", login.status());
  process.exit(1);
}

/** Bouton du menu déroulant : son libellé est le nom de la vue affichée. */
const declencheur = () =>
  page.getByRole("button", { name: /^(Produits|Catégories|Prix|Stocks)$/ });

const menu = () => page.getByRole("menu", { name: "Choisir une vue de Produits & catalogue" });

const focus = async (nom) =>
  page
    .locator(`[role="menuitem"]:text-is("${nom}")`)
    .evaluate((el) => el === document.activeElement);

const surDeclencheur = async () =>
  declencheur()
    .evaluate((el) => el === document.activeElement)
    .catch(() => false);

await page.goto(`${BASE}/produits`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});

await declencheur().focus();
console.log((await surDeclencheur()) ? "✅" : "❌", "le bouton reçoit le focus");

await page.keyboard.press("Enter");
await page.waitForTimeout(300);
console.log((await menu().count()) === 1 ? "✅" : "❌", "Entrée ouvre le menu");
console.log((await focus("Produits")) ? "✅" : "❌", "le focus entre sur la vue affichée");

await page.keyboard.press("ArrowDown");
await page.waitForTimeout(200);
console.log((await focus("Catégories")) ? "✅" : "❌", "flèche bas : entrée suivante");

await page.keyboard.press("Enter");
const navigation = await page
  .waitForURL(/\/categories$/, { timeout: 30_000 })
  .then(() => true)
  .catch(() => false);
console.log(navigation ? "✅" : "❌", "Entrée ouvre la vraie vue :", page.url());

await page.waitForTimeout(600);
console.log((await surDeclencheur()) ? "✅" : "❌", "le focus revient sur le bouton");

await page.keyboard.press("Enter");
await page.waitForTimeout(300);
console.log((await menu().count()) === 1 ? "✅" : "❌", "le menu se rouvre");

await page.keyboard.press("Escape");
await page.waitForTimeout(300);
console.log((await menu().count()) === 0 ? "✅" : "❌", "Échap referme le menu");
console.log((await surDeclencheur()) ? "✅" : "❌", "Échap rend le focus au bouton");

await browser.close();
