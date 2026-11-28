/**
 * Captures de contrôle : les sept vues de « Catalogue & stocks » dans les
 * trois thèmes (night, light, dark), web desktop.
 *
 * Usage : node scripts/captures-catalogue.mjs [dossier]
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "captures";
const DESKTOP = { width: 1440, height: 900 };

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: DESKTOP, locale: "fr-FR", baseURL: BASE });
const page = await context.newPage();

const email = `captures-catalogue-${Date.now()}@exemple.ci`;
await page.request.post("/api/auth/register", {
  data: { email, password: "MotDePasse123", fullName: "Captures" },
});
await page.request.post("/api/auth/login", { data: { email, password: "MotDePasse123" } });
await page.request.post("/api/shops", {
  data: {
    name: "BOUTIQUE DEMO",
    platform: "jumia",
    externalShopId: `CAP-CATALOGUE-${Date.now()}`,
    country: "CI",
    currency: "XOF",
  },
});

const VUES = [
  ["produits", "/produits"],
  ["categories", "/categories"],
  ["prix", "/prix"],
  ["stocks", "/stocks"],
  ["mouvements", "/mouvements"],
  ["entrepots", "/entrepots"],
  ["inventaires", "/inventaires"],
];

for (const theme of ["night", "light", "dark"]) {
  await page.request.put("/api/preferences/theme", { data: { theme } });
  for (const [nom, chemin] of VUES) {
    await page.goto(`${BASE}${chemin}`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/catalogue-${theme}-${nom}.png`, fullPage: true });
    console.log("📸", `catalogue-${theme}-${nom}`);
  }
}

await browser.close();
