/**
 * Diagnostic : qu'est-ce qu'un utilisateur voit réellement ?
 *
 * Vérifie, sur la production, l'état du module « Catalogue et stocks »
 * à l'arrivée sur /dashboard (module replié par défaut ?), puis après clic.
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

const module = aside.getByRole("button", { name: "Catalogue et stocks" });
console.log("module « Catalogue et stocks » aria-expanded =", await module.getAttribute("aria-expanded"));
console.log(
  "rubrique « Produits & catalogue » visible avant clic :",
  await aside.getByRole("button", { name: "Produits & catalogue" }).isVisible().catch(() => false),
);
console.log(
  "lien « Stocks » visible avant clic :",
  await aside.getByRole("link", { name: "Stocks", exact: true }).isVisible().catch(() => false),
);

if (SHOT) {
  await page.screenshot({ path: SHOT, fullPage: false });
  console.log("📸", SHOT);
}

await module.click();
await page.waitForTimeout(400);
console.log("\n--- après clic sur le module ---");
console.log(
  "rubrique « Produits & catalogue » visible :",
  await aside.getByRole("button", { name: "Produits & catalogue" }).isVisible(),
);
console.log(
  "rubrique « Gestion du stock » visible :",
  await aside.getByRole("button", { name: "Gestion du stock" }).isVisible(),
);
console.log(
  "lien « Stocks » visible (rubrique fermée) :",
  await aside.getByRole("link", { name: "Stocks", exact: true }).isVisible().catch(() => false),
);

await aside.getByRole("button", { name: "Produits & catalogue" }).click();
await page.waitForTimeout(400);
console.log(
  "lien « Stocks » visible (rubrique ouverte) :",
  await aside.getByRole("link", { name: "Stocks", exact: true }).isVisible().catch(() => false),
);

if (SHOT) {
  await page.screenshot({ path: SHOT.replace(".png", "-ouvert.png"), fullPage: false });
  console.log("📸", SHOT.replace(".png", "-ouvert.png"));
}

// État de la barre latérale (rail / repliée).
console.log("\ndata-sidebar =", await page.locator("html").getAttribute("data-sidebar"));

await browser.close();
