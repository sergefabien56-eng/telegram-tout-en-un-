/**
 * Capture de contrôle : le menu déroulant compact de « Produits & catalogue »
 * (ouvert et fermé), dans les trois thèmes.
 *
 * Usage : node scripts/capture-menu-catalogue.mjs [dossier]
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

const email = `menu-catalogue-${Date.now()}@exemple.ci`;
await page.request.post("/api/auth/register", {
  data: { email, password: "MotDePasse123", fullName: "Captures" },
});
await page.request.post("/api/auth/login", { data: { email, password: "MotDePasse123" } });
await page.request.post("/api/shops", {
  data: {
    name: "BOUTIQUE DEMO",
    platform: "jumia",
    externalShopId: `CAP-MENU-${Date.now()}`,
    country: "CI",
    currency: "XOF",
  },
});

for (const theme of ["night", "light", "dark"]) {
  await page.request.put("/api/preferences/theme", { data: { theme } });

  await page.goto(`${BASE}/produits`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/menu-catalogue-${theme}.png`, fullPage: false });
  console.log("📸", `menu-catalogue-${theme}`);

  if (theme === "night") {
    const bouton = page.getByRole("button", { name: "Produits" });
    await bouton.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/menu-catalogue-${theme}-ouvert.png`, fullPage: false });
    console.log("📸", `menu-catalogue-${theme}-ouvert`);
  }
}

await browser.close();
