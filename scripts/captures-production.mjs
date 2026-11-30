/**
 * Captures de la **production publiée** : preuve visuelle que le commit
 * déployé expose bien la navigation en huit modules, cliquable et
 * interactive.
 *
 * Lecture seule : on se connecte avec le compte de démonstration existant
 * et on parcourt l'application. Aucune donnée n'est créée.
 *
 * Usage : BASE_URL=https://… node scripts/captures-production.mjs [dossier]
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Chromium a besoin des bibliothèques système extraites sans root.
const DEPS_DIR = join(process.env.HOME ?? "/root", ".local", "chromium-deps");
const DEPS_LIBS = [
  join(DEPS_DIR, "usr/lib/x86_64-linux-gnu"),
  join(DEPS_DIR, "lib/x86_64-linux-gnu"),
].filter((p) => existsSync(p));
if (DEPS_LIBS.length > 0) {
  process.env.LD_LIBRARY_PATH = [...DEPS_LIBS, process.env.LD_LIBRARY_PATH ?? ""]
    .filter(Boolean)
    .join(":");
}

const BASE = (process.env.BASE_URL ?? "https://tout-en-un-business-manager.onrender.com").replace(
  /\/$/,
  "",
);
const OUT = process.argv[2] ?? "captures";
const DESKTOP = { width: 1440, height: 900 };
const DEMO = { email: "demo-captures@exemple.ci", password: "Captures2026!" };

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const context = await browser.newContext({
  viewport: DESKTOP,
  locale: "fr-FR",
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();

async function stabiliser() {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
}

/** 1. La page publique : les huit modules sont des liens. */
await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.screenshot({ path: `${OUT}/prod-1-accueil-modules.png`, fullPage: true });
console.log("📸 prod-1-accueil-modules");

/** 2. La connexion (compte de démonstration existant). */
await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.screenshot({ path: `${OUT}/prod-2-connexion.png` });
console.log("📸 prod-2-connexion");

await context.request.post(`${BASE}/api/auth/login`, { data: DEMO });

/** 3. Le tableau de bord authentifié : la barre latérale en huit modules. */
await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.screenshot({ path: `${OUT}/prod-3-tableau-de-bord.png` });
console.log("📸 prod-3-tableau-de-bord");

/** 4. Un module déplié au clic : l'interactivité est réelle, pas un rendu. */
const cible = page
  .locator('aside[aria-label="Navigation principale"] button[aria-controls^="module-"]')
  .filter({ hasText: "Ventes & commandes" })
  .first();
await cible.click();
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/prod-4-module-deplie.png` });
console.log("📸 prod-4-module-deplie");

/** 5. La rubrique atteinte par un clic dans le module. */
await page.locator('#module-B a[href="/commandes"]').first().click();
await page.waitForURL(/\/commandes(\?|$)/, { timeout: 20_000 }).catch(() => {});
await stabiliser();
await page.screenshot({ path: `${OUT}/prod-5-commandes.png` });
console.log("📸 prod-5-commandes");

/** 6. La cloche de notifications : elle s'ouvre au clic. */
await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.locator('button[aria-label="Notifications"]').first().click();
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/prod-6-notifications.png` });
console.log("📸 prod-6-notifications");

/** 7. La page Paramètres : le profil et les sessions ouvertes. */
await page.goto(`${BASE}/parametres`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.screenshot({ path: `${OUT}/prod-7-parametres.png`, fullPage: true });
console.log("📸 prod-7-parametres");

await browser.close();
console.log(`\n✅ Captures de production enregistrées dans ${OUT}/`);
