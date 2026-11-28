/**
 * Contrôle de production : le module « Catalogue et stocks » expose bien
 * deux rubriques et sept vues, et chaque page répond 200 pour une session
 * valide.
 *
 * Usage : node scripts/verif-catalogue-production.mjs [url]
 */
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "https://tout-en-un-business-manager.onrender.com";
const EMAIL = process.env.DEMO_EMAIL ?? "demo-captures@exemple.ci";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Captures2026!";

const VUES = [
  ["/produits", "Produits"],
  ["/categories", "Catégories"],
  ["/prix", "Prix"],
  ["/stocks", "Stocks"],
  ["/mouvements", "Mouvements de stock"],
  ["/entrepots", "Entrepôts"],
  ["/inventaires", "Inventaires"],
];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: BASE });
const page = await context.newPage();

const login = await page.request.post("/api/auth/login", { data: { email: EMAIL, password: PASSWORD } });
if (!login.ok()) {
  console.error("❌ connexion refusée", login.status());
  process.exit(1);
}

for (const [chemin, titre] of VUES) {
  const reponse = await page.request.get(chemin);
  const html = await reponse.text();
  const ok = reponse.status() === 200 && html.includes(`>${titre}<`);
  console.log(ok ? "✅" : "❌", chemin, "->", reponse.status(), `« ${titre} »`, ok ? "présent" : "ABSENT");
}

// La structure de la sidebar, sur la page réellement rendue.
await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle").catch(() => {});
const aside = page.locator("aside[aria-label='Navigation principale']");
const module = aside.getByRole("button", { name: "Catalogue et stocks" });
if ((await module.getAttribute("aria-expanded")) !== "true") await module.click();
for (const rubrique of ["Produits & catalogue", "Gestion du stock"]) {
  const visible = await aside.getByRole("button", { name: rubrique }).isVisible();
  console.log(visible ? "✅" : "❌", `rubrique « ${rubrique} »`);
}

await browser.close();
