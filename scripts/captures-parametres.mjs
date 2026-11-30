/**
 * Captures de la page **Paramètres** (`/parametres`).
 *
 * Le compte est créé pour la Needs, puis supprimé par le harnais de
 * nettoyage : aucune donnée ne reste en base.
 *
 * Usage : node scripts/captures-parametres.mjs [dossier]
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

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "captures";
const DESKTOP = { width: 1440, height: 900 };

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const context = await browser.newContext({
  viewport: DESKTOP,
  locale: "fr-FR",
  baseURL: BASE,
});
const page = await context.newPage();

const email = `captures-parametres-${Date.now()}@exemple.ci`;
await page.request.post("/api/auth/register", {
  data: { email, password: "MotDePasse123", fullName: "Karim Traoré" },
});
await page.request.post("/api/auth/login", {
  data: { email, password: "MotDePasse123" },
});

async function stabiliser() {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(600);
}

/** 1. La page entière : les cinq sections. */
await page.goto(`${BASE}/parametres`, { waitUntil: "domcontentloaded" });
await stabiliser();
await page.screenshot({ path: `${OUT}/nav-parametres-page.png`, fullPage: true });
console.log("📸 nav-parametres-page");

/** 2. Le profil : le nom affiché est modifiable, l'e-mail ne l'est pas. */
await page.locator("section", { hasText: "Profil" }).first().screenshot({
  path: `${OUT}/nav-parametres-profil.png`,
});
console.log("📸 nav-parametres-profil");

/** 3. Les sessions actives : la courante est signalée, les autres sont fermables. */
await page.locator("section", { hasText: "Sessions actives" }).first().screenshot({
  path: `${OUT}/nav-parametres-sessions.png`,
});
console.log("📸 nav-parametres-sessions");

/** 4. La rubrique dans la barre latérale : un vrai lien, plus « à venir ». */
await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
await stabiliser();
const aside = page.locator("aside[aria-label='Navigation principale']");
const module = aside.getByRole("button", { name: "Administration", exact: true });
if ((await module.getAttribute("aria-expanded")) !== "true") await module.click();
await page.waitForTimeout(600);
await aside.screenshot({ path: `${OUT}/nav-parametres-rubrique.png` });
console.log("📸 nav-parametres-rubrique");

await browser.close();
console.log(`\n✅ Captures enregistrées dans ${OUT}/`);
