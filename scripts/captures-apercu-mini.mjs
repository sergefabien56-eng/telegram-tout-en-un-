/**
 * Capture de contrôle : l'aperçu des rubriques dans le tiroir Mini App,
 * module « Catalogue et stocks » replié.
 *
 * Usage : node scripts/captures-apercu-mini.mjs [dossier]
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "captures";

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: "fr-FR",
  baseURL: BASE,
});
const page = await context.newPage();

const email = `apercu-mini-${Date.now()}@exemple.ci`;
await page.request.post("/api/auth/register", {
  data: { email, password: "MotDePasse123", fullName: "Aperçu" },
});
await page.request.post("/api/auth/login", { data: { email, password: "MotDePasse123" } });
await page.request.post("/api/shops", {
  data: {
    name: "BOUTIQUE DEMO",
    platform: "jumia",
    externalShopId: `CAP-APERCU-${Date.now()}`,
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

const module = dialog.getByRole("button", { name: "Catalogue et stocks" });
await module.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/mini-catalogue-apercu.png`, fullPage: false });
console.log("📸 mini-catalogue-apercu");

await browser.close();
