/**
 * Contrôle de production : le module « Catalogue et stocks » expose bien
 * deux rubriques dans la barre latérale, les sept vues sont retrouvées dans
 * les pages (menu déroulant compact pour « Produits & catalogue », onglets
 * internes pour « Gestion du stock »), et chaque page répond 200 pour une
 * session valide.
 *
 * Usage : node scripts/verif-catalogue-production.mjs [url]
 */
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "https://tout-en-un-business-manager.onrender.com";
const EMAIL = process.env.DEMO_EMAIL ?? "demo-captures@exemple.ci";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Captures2026!";

const VUES = [
  ["/produits", "Produits", "Produits & catalogue"],
  ["/categories", "Catégories", "Produits & catalogue"],
  ["/prix", "Prix", "Produits & catalogue"],
  ["/stocks", "Stocks", "Produits & catalogue"],
  ["/mouvements", "Mouvements de stock", "Gestion du stock"],
  ["/entrepots", "Entrepôts", "Gestion du stock"],
  ["/inventaires", "Inventaires", "Gestion du stock"],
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
for (const rubrique of ["Produits & catalogue", "Gestion du stock"]) {
  const visible = await aside.getByRole("link", { name: rubrique, exact: true }).isVisible();
  console.log(visible ? "✅" : "❌", `rubrique « ${rubrique} » visible`);
}
for (const vue of ["Produits", "Catégories", "Prix", "Stocks", "Mouvements", "Entrepôts", "Inventaires"]) {
  const nb = await aside.getByRole("link", { name: vue, exact: true }).count();
  console.log(nb === 0 ? "✅" : "❌", `vue « ${vue} » absente de la barre latérale`);
}

// Dans les pages : menu déroulant compact pour « Produits & catalogue »,
// onglets internes pour « Gestion du stock ».
for (const [chemin, , rubrique] of VUES) {
  await page.goto(`${BASE}${chemin}`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});

  if (rubrique === "Produits & catalogue") {
    const declencheur = page.getByRole("button", { name: /Produits|Catégories|Prix|Stocks/, exact: true });
    const nb = await declencheur.count();
    if (nb !== 1) {
      console.log("❌", chemin, "— menu déroulant compact absent");
      continue;
    }
    await declencheur.click();
    await page.waitForTimeout(200);
    const menu = page.getByRole("menu", { name: "Choisir une vue de Produits & catalogue" });
    const entrees = await menu.getByRole("menuitem").allInnerTexts();
    const actif = await menu
      .locator('[aria-current="page"]')
      .innerText()
      .catch(() => "");
    console.log(
      entrees.length === 4 && actif ? "✅" : "❌",
      chemin,
      `— menu déroulant : ${entrees.join(" | ")} (vue affichée : ${actif || "aucune"})`,
    );
    await page.keyboard.press("Escape");
  } else {
    const barre = page.getByRole("tablist", { name: "Onglets de Gestion du stock" });
    const nb = await barre.getByRole("tab").count();
    const actif = await barre.getByRole("tab", { selected: true }).innerText().catch(() => "");
    console.log(
      nb === 3 && actif ? "✅" : "❌",
      chemin,
      `— onglets : ${(await barre.getByRole("tab").allInnerTexts()).join(" | ")} (onglet actif : ${actif || "aucun"})`,
    );
  }
}

await browser.close();
