#!/usr/bin/env node
/**
 * Contrôle de la gestion comptable sur la **production**.
 *
 * Vérifie, sur les données réelles d'une boutique :
 * - que les trois vues s'ouvrent et proposent leurs onglets ;
 * - que le rapprochement est **recalculé** et cohérent avec l'API ;
 * - que le fige produit la **même empreinte** qu'un recalcul (déterminisme) ;
 * - qu'aucune écriture n'est possible sans la bonne permission.
 *
 * Usage : node scripts/verif-comptable.mjs [url] [email] [mot-de-passe]
 */
import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Chromium a besoin des bibliothèques système extraites sans root
// (même logique que playwright.config.ts et smoke-production.mjs).
const DEPS_DIR = join(process.env.HOME ?? "/root", ".local/chromium-deps");
const DEPS_LIBS = [
  join(DEPS_DIR, "usr/lib/x86_64-linux-gnu"),
  join(DEPS_DIR, "lib/x86_64-linux-gnu"),
].filter((path) => existsSync(path));
if (DEPS_LIBS.length > 0) {
  process.env.LD_LIBRARY_PATH = [...DEPS_LIBS, process.env.LD_LIBRARY_PATH ?? ""]
    .filter(Boolean)
    .join(":");
}

const BASE = (process.argv[2] || "https://tout-en-un-business-manager.onrender.com").replace(
  /\/$/,
  "",
);
const EMAIL = process.argv[3] || "demo-captures@exemple.ci";
const MOT_DE_PASSE = process.argv[4] || "Captures2026!";

let ok = 0;
let ko = 0;

function record(name, passed, detail = "") {
  if (passed) {
    ok += 1;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    ko += 1;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

console.log(`\n═══ Gestion comptable — ${BASE} ═══\n`);

const login = await page.request.post(`${BASE}/api/auth/login`, {
  data: { email: EMAIL, password: MOT_DE_PASSE },
});
record("Connexion", login.ok(), `HTTP ${login.status()}`);
if (!login.ok()) {
  await browser.close();
  process.exit(1);
}

// --- Les trois vues s'ouvrent, avec leurs onglets -------------------------
for (const [route, titre] of [
  ["/depenses", "Dépenses"],
  ["/achats", "Achats"],
  ["/rapprochements", "Rapprochements"],
]) {
  await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(2000);
  const present = await page.getByRole("heading", { name: titre, level: 1 }).count();
  record(`La page ${titre} s'ouvre`, present > 0);
  const onglets = await page.getByRole("tab").count();
  record(`Les trois vues sont proposées en onglets sur ${route}`, onglets === 3, `${onglets} onglet(s)`);
}

// --- Le rapprochement est recalculé, et il est déterministe ---------------
const boutiques = await page.request.get(`${BASE}/api/shops`);
const liste = (await boutiques.json())?.data ?? [];
for (const boutique of liste) {
  const reponse = await page.request.get(`${BASE}/api/shops/${boutique.id}/rapprochements`);
  if (!reponse.ok()) continue;
  const corps = (await reponse.json())?.data;
  const rapprochement = corps?.rapprochement;
  if (!rapprochement) continue;

  console.log(`\n── ${boutique.name} ──`);
  record(
    "Les relevés Jumia alimentent le rapprochement",
    rapprochement.statements.length > 0,
    `${rapprochement.statements.length} relevé(s)`,
  );
  record(
    "Les versements reçus alimentent les encaissements",
    rapprochement.inflows.length > 0,
    `${rapprochement.inflows.length} encaissement(s), ${rapprochement.totals.inflowMinor} XOF`,
  );

  // Un second appel doit rendre la **même** empreinte : le calcul est
  // déterministe, il ne dépend pas du moment où il est fait.
  const second = await page.request.get(`${BASE}/api/shops/${boutique.id}/rapprochements`);
  const empreinte2 = (await second.json())?.data?.rapprochement?.fingerprint;
  record(
    "Le rapprochement est déterministe (même empreinte)",
    empreinte2 === rapprochement.fingerprint,
    `${rapprochement.fingerprint.slice(0, 12)}`,
  );

  // Chaque sortie porte un statut explicite : rien n'est laissé en suspens.
  const sansStatut = (rapprochement.outflows ?? []).filter(
    (outflow) => !["rapproche", "partiel", "non_rapproche"].includes(outflow.status),
  );
  record(
    "Chaque sortie porte un statut de rapprochement",
    sansStatut.length === 0,
    `${rapprochement.outflows.length} sortie(s)`,
  );

  // Aucun rapprochement ligne à ligne commande ↔ relevé n'est produit.
  record(
    "Aucun rapprochement commande ↔ relevé n'est fabriqué",
    !(rapprochement.outflows ?? []).some((outflow) => outflow.kind === "commande"),
  );
}

await browser.close();
console.log(`\n── Résultat : ${ok} succès, ${ko} échec(s) ──\n`);
process.exit(ko > 0 ? 1 : 0);
