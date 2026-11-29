/**
 * Contrôle de production : le tiroir de la Mini App (Telegram) propose les
 * deux mêmes rubriques, sans aucune vue à plat.
 *
 * Usage : node scripts/verif-mini-catalogue-production.mjs [url]
 */
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "https://tout-en-un-business-manager.onrender.com";
const EMAIL = process.env.DEMO_EMAIL ?? "demo-captures@exemple.ci";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Captures2026!";

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 420, height: 820 },
  baseURL: BASE,
});
const page = await context.newPage();

const login = await page.request.post("/api/auth/login", { data: { email: EMAIL, password: PASSWORD } });
if (!login.ok()) {
  console.error("❌ connexion refusée", login.status());
  process.exit(1);
}
await context.addCookies([{ name: "teu_ui", value: "mini", domain: "tout-en-un-business-manager.onrender.com", path: "/" }]);

await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});

const declencheur = page.getByRole("button", { name: /^plus$/i });
await declencheur.click();
const tiroir = page.getByRole("dialog");
await tiroir.waitFor({ state: "visible", timeout: 30_000 });

const tout = tiroir.getByRole("button", { name: "Tout ouvrir" });
if (await tout.count()) await tout.click();

for (const rubrique of ["Produits & catalogue", "Gestion du stock"]) {
  const visible = await tiroir.getByRole("link", { name: rubrique, exact: true }).isVisible();
  console.log(visible ? "✅" : "❌", `rubrique « ${rubrique} » visible dans le tiroir`);
}
for (const vue of ["Produits", "Catégories", "Prix", "Stocks", "Mouvements", "Entrepôts", "Inventaires"]) {
  const nb = await tiroir.getByRole("link", { name: vue, exact: true }).count();
  console.log(nb === 0 ? "✅" : "❌", `vue « ${vue} » absente du tiroir`);
}

// Le menu déroulant fonctionne aussi dans la fenêtre Telegram.
await tiroir.getByRole("link", { name: "Produits & catalogue", exact: true }).click();
await page.waitForURL(/\/produits$/, { timeout: 30_000 }).catch(() => {});
await page.waitForLoadState("networkidle").catch(() => {});
const bouton = page.getByRole("button", { name: /^Produits$/ });
console.log((await bouton.count()) === 1 ? "✅" : "❌", "menu déroulant compact dans la Mini App");
await bouton.click();
await page.waitForTimeout(300);
const menu = page.getByRole("menu", { name: "Choisir une vue de Produits & catalogue" });
const entrees = await menu.getByRole("menuitem").allInnerTexts();
console.log(
  entrees.length === 4 ? "✅" : "❌",
  `entrées du menu : ${entrees.join(" | ")}`,
);
const debordement = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
console.log(debordement <= 0 ? "✅" : "❌", `pas de débordement horizontal (${debordement}px)`);

await browser.close();
