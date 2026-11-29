/**
 * Captures de contrôle : la navigation en **huit modules** (web desktop).
 *
 * Ces captures documentent la refonte : les huit modules, leurs rubriques,
 * le sélecteur de vues et l'accès direct aux notifications.
 *
 * Usage : node scripts/captures-navigation.mjs [dossier]
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "captures";
const DESKTOP = { width: 1440, height: 900 };

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: DESKTOP,
  locale: "fr-FR",
  baseURL: BASE,
});
const page = await context.newPage();

const email = `captures-navigation-${Date.now()}@exemple.ci`;
await page.request.post("/api/auth/register", {
  data: { email, password: "MotDePasse123", fullName: "Captures" },
});
await page.request.post("/api/auth/login", {
  data: { email, password: "MotDePasse123" },
});
await page.request.post("/api/shops", {
  data: {
    name: "BOUTIQUE DEMO",
    platform: "jumia",
    externalShopId: `CAP-NAV-${Date.now()}`,
    country: "CI",
    currency: "XOF",
  },
});

/** Attend que la page soit stable avant la capture. */
async function stabiliser() {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(500);
}

/**
 * La barre latérale : les huit modules, leurs rubriques, et les rubriques
 * « à venir » signalées par leur badge.
 */
await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.screenshot({ path: `${OUT}/nav-modules.png`, fullPage: true });
console.log("📸 nav-modules");

/**
 * Les huit modules, module par module : on ouvre le module et on cadre la
 * barre latérale, pour montrer ses rubriques.
 */
const MODULES = [
  ["ventes", "Ventes & commandes", "/commandes"],
  ["boutiques", "Boutiques & plateformes", "/boutiques"],
  ["catalogue", "Catalogue & stocks", "/produits"],
  ["finances", "Finances & comptabilité", "/finances"],
  ["rapports", "Analyses & rapports", "/rapports"],
  ["automatisation", "Automatisation & IA", "/notifications"],
  ["administration", "Administration", "/utilisateurs"],
];

for (const [nom, libelle] of MODULES) {
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await stabiliser();

  // On déplie le module pour que ses rubriques soient visibles.
  const bouton = page.getByRole("button", { name: libelle, exact: true });
  if (await bouton.count()) {
    await bouton.first().click();
    await page.waitForTimeout(300);
  }

  const barre = page.locator("nav").first();
  if (await barre.count()) {
    await barre.screenshot({ path: `${OUT}/nav-${nom}.png` });
  } else {
    await page.screenshot({ path: `${OUT}/nav-${nom}.png` });
  }
  console.log("📸", `nav-${nom}`);
}

/**
 * Le sélecteur de vues de « Produits & catalogue », ouvert : c'est le menu
 * déroulant compact, qui ne doit jamais déborder.
 */
await page.goto(`${BASE}/produits`, { waitUntil: "domcontentloaded" });
await stabiliser();
const selecteur = page.getByRole("button", { name: "Produits", exact: true });
if (await selecteur.count()) {
  await selecteur.first().click();
  await page.waitForTimeout(400);
  const debordement = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  console.log(`   débordement horizontal du menu : ${debordement}px`);
  await page.screenshot({ path: `${OUT}/nav-selecteur-vues.png` });
  console.log("📸 nav-selecteur-vues");
}

/**
 * L'accès direct aux notifications : la cloche, son panneau, et les liens
 * « Préférences » et « Tout voir ».
 */
await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await stabiliser();
const cloche = page.getByRole("button", { name: "Notifications" });
if (await cloche.count()) {
  await cloche.first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/nav-notifications-cloche.png` });
  console.log("📸 nav-notifications-cloche");
}

/**
 * L'indicateur visé par « Indicateurs financiers » : `/dashboard#indicateurs`
 * cible le KPI « Net à verser (Jumia) ».
 */
// Le panneau de notifications est refermé : la capture montre l'ancre, rien d'autre.
await page.keyboard.press("Escape");
await page.mouse.click(700, 600);
await page.waitForTimeout(300);

await page.goto(`${BASE}/dashboard#indicateurs`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.screenshot({ path: `${OUT}/nav-indicateurs-financiers.png` });
console.log("📸 nav-indicateurs-financiers");

await browser.close();