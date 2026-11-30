#!/usr/bin/env node
/**
 * Validation de la production après publication.
 *
 * Vérifie que la production sert le commit attendu, que les en-têtes
 * d'encadrement sont corrects, que les parcours principaux fonctionnent
 * (page publique -> module -> rubrique, puis parcours authentifié) et que
 * la CSP `frame-ancestors` est réellement appliquée par le navigateur.
 *
 * Usage : node scripts/smoke-production.mjs <sha-attendu> [url]
 */
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Chromium a besoin des bibliothèques système extraites sans root
// (même logique que playwright.config.ts).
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

const SHA = process.argv[2];
const BASE = (process.argv[3] || "https://tout-en-un-business-manager.onrender.com").replace(
  /\/$/,
  "",
);
const DEMO = { email: "demo-captures@exemple.ci", password: "Captures2026!" };

let ok = 0;
let ko = 0;

function record(name, passed, detail = "") {
  if (passed) {
    ok++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    ko++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function curl(path) {
  try {
    return execFileSync("curl", ["-sS", "-m", "30", "-i", `${BASE}${path}`], { encoding: "utf8" });
  } catch (e) {
    return String(e.stdout ?? "");
  }
}

console.log(`\n═══ Validation de production : ${BASE} ═══\n`);

console.log("── 1. Santé et commit publié ──");
const healthRaw = curl("/api/health");
let health = null;
try {
  health = JSON.parse(healthRaw.split("\r\n\r\n").pop());
} catch {
  /* ignore */
}
record("GET /api/health répond", health?.status === "ok", health ? `status=${health.status}` : "réponse illisible");
record(
  "La production sert le commit attendu",
  health?.commit === SHA || String(health?.commit).startsWith(SHA.slice(0, 7)),
  `en ligne=${health?.commit ?? "?"} · attendu=${SHA.slice(0, 7)}`,
);

console.log("\n── 2. En-têtes d'encadrement ──");
const pageRaw = curl("/");
const head = (raw) => raw.toLowerCase();
record("X-Frame-Options absent (page et API)", !head(pageRaw).includes("x-frame-options") && !head(healthRaw).includes("x-frame-options"), "");
record(
  "CSP frame-ancestors présente sur la page",
  /content-security-policy:[\s\S]*frame-ancestors/.test(head(pageRaw)),
  (pageRaw.match(/content-security-policy:.*/i) || ["absente"])[0].slice(0, 110),
);
record(
  "CSP frame-ancestors présente sur l'API",
  /content-security-policy:[\s\S]*frame-ancestors/.test(head(healthRaw)),
  "",
);
record("X-Content-Type-Options: nosniff", head(pageRaw).includes("x-content-type-options: nosniff"), "");

console.log("\n── 3. Parcours navigateur (Chromium réel) ──");

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const context = await browser.newContext({ ignoreHTTPSErrors: true });
const page = await context.newPage();

try {
  // --- Page publique : les huit modules doivent être cliquables ---
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const modules = await page
    .locator('section[aria-labelledby="modules"] > div > *')
    .evaluateAll((els) =>
      els.map((el) => ({
        label: el.querySelector("span.text-sm.font-semibold")?.textContent?.trim() ?? "?",
        href: el.tagName === "A" ? el.getAttribute("href") : null,
      })),
    );
  record(
    "Les 8 modules publics sont des liens (pas des blocs inertes)",
    modules.length === 8 && modules.every((m) => m.href),
    `${modules.filter((m) => m.href).length}/${modules.length} cliquables`,
  );
  console.log(`     ${modules.map((m) => `${m.label} → ${m.href ?? "—"}`).join("\n     ")}`);

  // --- Chaque module mène à une page qui répond ---
  const cibles = [...new Set(modules.map((m) => m.href).filter(Boolean))];
  const resultats = [];
  for (const href of cibles) {
    const res = await page.goto(`${BASE}${href}`, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => null);
    const texte = await page.locator("body").innerText().catch(() => "");
    const protege = /Se connecter|Créer un compte/i.test(texte.slice(0, 300));
    resultats.push({ href, statut: res?.status(), protege });
  }
  record(
    "Chaque module mène à une page qui répond",
    resultats.every((r) => r.statut !== null && r.statut < 400),
    resultats.map((r) => `${r.href}:${r.statut}`).join(" "),
  );

  // --- Clic réel sur le premier module public ---
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const premier = page.locator('section[aria-labelledby="modules"] a.card').first();
  const hrefPremier = await premier.getAttribute("href");
  await premier.click();
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  const urlClique = new URL(page.url());
  const attendu = hrefPremier ?? "";
  // Une page protégée redirige vers /login : c'est le comportement correct
  // pour un visiteur anonyme, pas une erreur de navigation.
  const redirige = urlClique.pathname === "/login" && attendu !== "/login";
  record(
    "Clic sur un module public : navigation réelle",
    urlClique.pathname === attendu || redirige,
    `${attendu} → ${urlClique.pathname}${redirige ? " (redirection protégé → /login)" : ""}`,
  );

  // ================= Parcours authentifié =================
  console.log("\n── 4. Parcours authentifié (compte de démonstration) ──");
  const login = await context.request.post(`${BASE}/api/auth/login`, {
    data: DEMO,
  });
  const loginBody = await login.json().catch(() => ({}));
  record("Connexion avec le compte de démonstration", login.ok() && loginBody?.ok === true, `HTTP ${login.status()}`);

  const cookieSession = (await context.cookies()).find((c) => c.name === "teu_session");
  record(
    "Cookie de session posé (HttpOnly, Secure)",
    !!cookieSession && cookieSession.httpOnly === true && cookieSession.secure === true,
    cookieSession ? `SameSite=${cookieSession.sameSite}` : "absent",
  );
  console.log(`     ℹ️  SameSite en production : ${cookieSession?.sameSite} — ` +
    (cookieSession?.sameSite === "lax"
      ? "défaut sécurisé (l'API n'a pas de garde CSRF : `none` est réservé à l'aperçu, cf. SESSION_SAME_SITE)."
      : ""));

  // --- Tableau de bord authentifié : les huit modules sont dans la coque ---
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  const boutons = page.locator('aside[aria-label="Navigation principale"] button[aria-controls^="module-"]');
  await boutons.first().waitFor({ timeout: 30_000 }).catch(() => {});
  const nbBoutons = await boutons.count();
  record(
    "Le tableau de bord authentifié expose les 8 modules",
    nbBoutons === 8,
    `${nbBoutons} module(s) dans la navigation`,
  );

  // --- Le menu d'un module se déplie au clic (interactivité réelle) ---
  const cible = boutons.filter({ hasText: "Ventes & commandes" }).first();
  const avant = await cible.getAttribute("aria-expanded", { timeout: 15_000 }).catch(() => null);
  await cible.click({ timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(600);
  const apres = await cible.getAttribute("aria-expanded").catch(() => null);
  const panneau = page.locator("#module-B");
  const nbLiens = await panneau.locator("a[href]").count();
  record(
    "Le module se déplie au clic (aria-expanded)",
    avant === "false" && apres === "true",
    `${avant} → ${apres}`,
  );
  record("Les rubriques du module sont cliquables", nbLiens > 0, `${nbLiens} lien(s) dans « Ventes & commandes »`);

  // --- On suit une rubrique : la page cible doit s'afficher ---
  const lienCommandes = panneau.locator('a[href="/commandes"]').first();
  const hrefCommandes = await lienCommandes.getAttribute("href", { timeout: 15_000 }).catch(() => null);
  await lienCommandes.click({ timeout: 15_000 }).catch(() => {});
  // La navigation est **côté client** : `load` ne se redéclenche pas.
  await page.waitForURL(/\/commandes(\?|$)/, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(800);
  const texteCommandes = await page.locator("body").innerText().catch(() => "");
  const urlCommandes = new URL(page.url());
  record(
    "La navigation mène à la rubrique attendue",
    hrefCommandes === "/commandes" && urlCommandes.pathname === "/commandes",
    `${urlCommandes.pathname}`,
  );
  record(
    "La page de la rubrique affiche son contenu",
    /Toutes les commandes/i.test(texteCommandes),
    /Toutes les commandes/i.test(texteCommandes) ? "titre « Toutes les commandes » trouvé" : "titre introuvable",
  );

  // --- Ancre #indicateurs ---
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const ancre = await page.locator("#indicateurs").count();
  record("Ancre #indicateurs présente sur le tableau de bord", ancre > 0, ancre ? "" : "introuvable");

  // --- La rubrique Paramètres ---
  await page.goto(`${BASE}/parametres`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1500);
  const titreParametres = await page.getByRole("heading", { name: "Paramètres", level: 1 }).count();
  record("La page Paramètres s'ouvre", titreParametres > 0, "");
  const sectionsParametres = [];
  for (const section of ["Profil", "Apparence", "Notifications", "Sécurité", "Sessions actives"]) {
    sectionsParametres.push(
      (await page.getByRole("heading", { name: section, exact: true }).count()) > 0,
    );
  }
  record(
    "Les cinq sections des paramètres sont présentes",
    sectionsParametres.every(Boolean),
    `${sectionsParametres.filter(Boolean).length}/5`,
  );
  const champNom = await page.locator("#account-full-name").count();
  record("Le nom affiché est modifiable", champNom > 0, "");

  // --- La rubrique Gestion comptable (Dépenses · Achats · Rapprochements) ---
  await page.goto(`${BASE}/depenses`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1500);
  const titreDepenses = await page.getByRole("heading", { name: "Dépenses", level: 1 }).count();
  record("La page Dépenses s'ouvre", titreDepenses > 0, "");
  const ongletsCompta = await page.getByRole("tab").count();
  record(
    "La gestion comptable propose ses trois vues en onglets",
    ongletsCompta === 3,
    `${ongletsCompta} onglet(s)`,
  );
  for (const [chemin, titre] of [
    ["/achats", "Achats"],
    ["/rapprochements", "Rapprochements"],
  ]) {
    await page.goto(`${BASE}${chemin}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForTimeout(1200);
    const present = await page.getByRole("heading", { name: titre, level: 1 }).count();
    record(`La page ${titre} s'ouvre`, present > 0, "");
  }

  // --- L'écran Santé : la base doit être réellement accessible ---
  // Régression : la page lisait `shops.status`, colonne supprimée par la
  // migration 0012. L'erreur s'affichait **sans erreur HTTP** : seul un
  // contrôle du contenu de la page pouvait la voir.
  await page.goto(`${BASE}/sante`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1500);
  const texteSante = await page.locator("body").innerText().catch(() => "");
  record(
    "La page Santé ne signale aucune base injoignable",
    !/Base inaccessible/i.test(texteSante),
    /Base inaccessible[^\n]*/i.exec(texteSante)?.[0] ?? "base accessible",
  );
  record(
    "La page Santé affiche l'état réel de la base",
    // Le libellé est affiché en majuscules (CSS) : on compare sans tenir
    // compte de la casse.
    /base de données/i.test(texteSante) && /connectée/i.test(texteSante),
    "",
  );

  // --- Notifications : la cloche ouvre le panneau, qui renvoie à la page ---
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1200);
  const cloche = page.locator('button[aria-label="Notifications"]').first();
  const nbCloche = await cloche.count();
  if (nbCloche > 0) {
    await cloche.click({ timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(800);
    const lienPage = page.locator('a[href="/notifications"]').first();
    const nbLien = await lienPage.count();
    record(
      "La cloche de notifications s'ouvre et renvoie à la page dédiée",
      nbLien > 0,
      nbLien > 0 ? "panneau ouvert, lien vers /notifications présent" : "panneau sans lien",
    );
    await lienPage.click({ timeout: 15_000 }).catch(() => {});
    await page.waitForURL(/\/notifications(\?|#|$)/, { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(600);
    const urlNotif = new URL(page.url());
    record("La page des notifications s'ouvre", urlNotif.pathname === "/notifications", urlNotif.pathname);
  } else {
    record("La cloche de notifications s'ouvre et renvoie à la page dédiée", false, "cloche introuvable");
    record("La page des notifications s'ouvre", false, "cloche introuvable");
  }

  // ================= Application réelle de la CSP =================
  console.log("\n── 5. La CSP frame-ancestors est appliquée par le navigateur ──");

  const parentHtml = (src) => `<!doctype html><html><head><meta charset="utf-8">
    <title>Parent tiers</title></head><body style="font:16px sans-serif;padding:20px">
    <h1>Parent tiers</h1>
    <iframe id="f" src="${src}" width="100%" height="500" style="border:1px solid #ccc"></iframe>
    </body></html>`;

  /**
   * Charge un parent tiers depuis une origine donnée (interceptée par
   * Playwright : aucun DNS réel n'est nécessaire) et observe ce que le
   * navigateur fait de l'iframe.
   */
  async function testerEncadrement(origineParent, libelle) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const p = await ctx.newPage();
    const refus = [];
    p.on("console", (msg) => {
      const t = msg.text();
      if (/frame-ancestors|Refused to frame/i.test(t)) refus.push(t);
    });
    const urlParent = `${origineParent}/parent-tiers.html`;
    await p.route(urlParent, (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: parentHtml(`${BASE}/dashboard`),
      }),
    );
    await p.goto(urlParent, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await p.waitForTimeout(6000);
    const urls = p.frames().map((f) => f.url());
    const charge = urls.find((u) => u.startsWith(BASE)) ?? null;
    const refuse = refus.length > 0 || urls.some((u) => u.startsWith("chrome-error://"));
    await ctx.close();
    return { charge, refuse, refus };
  }

  const autorise = await testerEncadrement(
    "https://tout-en-un-business-manager.onrender.com",
    "origine autorisée",
  );
  record(
    "Une origine autorisée peut encadrer la production",
    !!autorise.charge && !autorise.refuse,
    autorise.charge ? `iframe chargée : ${autorise.charge}` : `refusée (${autorise.refus[0]?.slice(0, 90) ?? "aucune frame"})`,
  );

  const tiers = await testerEncadrement("https://site-non-autorise.example", "origine tierce");
  record(
    "Une origine non autorisée est refusée (protection clickjacking)",
    tiers.refuse,
    tiers.refus[0]?.slice(0, 120) ?? "aucun refus enregistré",
  );
} finally {
  await browser.close();
}

console.log(`\n── Résultat : ${ok} succès, ${ko} échec(s) ──\n`);
process.exit(ko === 0 ? 0 : 1);
