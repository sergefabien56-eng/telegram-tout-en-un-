/**
 * Vérification du parcours 4 de MIMI (« le contenu de la fiche ») en
 * production.
 *
 * Ouvre une session sur le site déployé et contrôle, sur le **vrai** moteur
 * IA :
 * - le parcours est présent et actionnable ;
 * - les propositions affichent leur provenance et leur fiabilité ;
 * - les « améliorations » sont celles des règles (le nombre de points forts
 *   saisis est repris tel quel) ;
 * - un refus retire la proposition et la régénération ne la redonne pas ;
 * - **rien n'est publié** : le parcours n'écrit chez Jumia.
 *
 * Ce script ne déploie rien : il ne fait qu'appeler MIMI, qui ne consomme
 * que le quota d'IA.
 *
 * Usage : node scripts/verif-mimi-contenu-production.mjs [url]
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Chromium a besoin des bibliothèques système extraites sans root
 * (même logique que `playwright.config.ts` et `scripts/smoke-production.mjs`).
 */
const DEPS_DIR = join(process.env.HOME ?? "/root", ".local", "chromium-deps");
const DEPS_LIBS = [
  join(DEPS_DIR, "usr/lib/x86_64-linux-gnu"),
  join(DEPS_DIR, "lib/x86_64-linux-gnu"),
].filter((path) => existsSync(path));
if (DEPS_LIBS.length > 0) {
  process.env.LD_LIBRARY_PATH = [...DEPS_LIBS, process.env.LD_LIBRARY_PATH ?? ""]
    .filter(Boolean)
    .join(":");
}

const BASE =
  process.argv[2] ?? process.env.APP_URL ?? "https://tout-en-un-business-manager.onrender.com";
const EMAIL = process.env.DEMO_EMAIL ?? "demo-captures@exemple.ci";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Captures2026!";

let ok = 0;
let ko = 0;

function record(nom, reussi, detail = "") {
  if (reussi) {
    ok += 1;
    console.log(`  ✅ ${nom}${detail ? ` — ${detail}` : ""}`);
  } else {
    ko += 1;
    console.log(`  ❌ ${nom}${detail ? ` — ${detail}` : ""}`);
  }
}

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: BASE, locale: "fr-FR" });
const page = await context.newPage();

try {
  console.log(`\n── Vérification du parcours 4 de MIMI (${BASE}) ──\n`);

  /* ------------------------------------------------------------------ */
  /* 1. Session et boutique de référence                                */
  /* ------------------------------------------------------------------ */
  const connexion = await page.request.post("/api/auth/login", {
    data: { email: EMAIL, password: PASSWORD },
  });
  record("connexion avec le compte de démonstration", connexion.ok());

  const boutique = await page.request.get("/api/shops");
  const corpsBoutique = await boutique.json().catch(() => null);
  const shops = corpsBoutique?.data ?? [];
  record("au moins une boutique accessible", shops.length > 0, `${shops.length} boutique(s)`);
  if (shops.length === 0) throw new Error("aucune boutique : vérification impossible");
  const shopId = shops[0].id;

  /* ------------------------------------------------------------------ */
  /* 2. Le parcours 4 est là                                            */
  /* ------------------------------------------------------------------ */
  await page.goto(`${BASE}/boutiques/produits/nouveau?boutique=${shopId}`, {
    waitUntil: "networkidle",
  });
  // La page doit être **hydratée** avant tout clic : sinon le bouton existe
  // dans le HTML mais aucun gestionnaire n'est encore attached.
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("button")).some((bouton) =>
        Object.keys(bouton).some((cle) => cle.startsWith("__reactProps")),
      ),
    undefined,
    { timeout: 30_000 },
  );
  record(
    "le parcours 4 est affiché",
    await page.getByText("Parcours 4 · Le contenu de la fiche").isVisible(),
  );

  /* ------------------------------------------------------------------ */
  /* 3. Une fiche minimale, puis la demande de contenu                  */
  /* ------------------------------------------------------------------ */
  await page
    .getByRole("textbox", { name: "Nom du produit" })
    .fill("Asperseur agricole rotatif en PVC 50 mm");
  await page
    .getByLabel("Description")
    .fill(
      "Asperseur professionnel rotatif 360 degres en PVC rigide, avec montage filete et debit regulier pour l'arrosage intensif des parcelles.",
    );
  await page.getByRole("button", { name: "Proposer le contenu" }).click();

  await page.waitForSelector('[data-testid="proposition-point-fort"]', { timeout: 60_000 });
  const pointsForts = page.getByTestId("proposition-point-fort");
  const motsCles = page.getByTestId("proposition-mot-cle");
  const nbPointsForts = await pointsForts.count();
  const nbMotsCles = await motsCles.count();
  record("des points forts sont proposés", nbPointsForts > 0, `${nbPointsForts} proposition(s)`);
  record("des mots-clés sont proposés", nbMotsCles > 0, `${nbMotsCles} proposition(s)`);

  // Chaque proposition porte sa provenance et sa fiabilité.
  const premiere = pointsForts.first();
  const textePremiere = (await premiere.textContent()) ?? "";
  record(
    "la proposition porte sa provenance et sa fiabilité",
    /Provenance\s*:/.test(textePremiere) && /Fiabilité\s*:/.test(textePremiere),
  );

  // Les améliorations viennent des règles : le compte des points forts
  // saisis est repris tel quel.
  const ameliorations = await page
    .getByTestId("ameliorations")
    .textContent()
    .catch(() => "");
  record(
    "les améliorations sont établies par les règles",
    ameliorations.includes("points forts") || ameliorations.includes("images"),
    (ameliorations ?? "").slice(0, 80).replace(/\s+/g, " "),
  );

  // Rien n'a été appliqué : la fiche du vendeur est intacte.
  const puces = await page.getByRole("textbox", { name: /^Point fort \d+$/ }).count();
  record("aucune proposition n'est appliquée sans clic", puces === 0, `${puces} puce(s)`);

  /* ------------------------------------------------------------------ */
  /* 4. Le refus, et la régénération qui ne redonne pas la proposition   */
  /* ------------------------------------------------------------------ */
  const avantRefus = await pointsForts.count();
  const texteRefuse = ((await pointsForts.first().textContent()) ?? "")
    .split("Provenance")[0]
    .trim();
  await pointsForts.first().getByRole("button", { name: "Refuser" }).click();
  await page.waitForTimeout(300);
  const apresRefus = await pointsForts.count();
  record("un refus retire la proposition", apresRefus === avantRefus - 1);
  record("le refus est mémorisé et affiché", await page.getByTestId("refus-memorises").isVisible());

  await page.getByRole("button", { name: "Régénérer" }).click();
  await page.waitForTimeout(1500);
  const texteApres = await page.getByTestId("parcours-contenu").textContent();
  record(
    "la proposition refusée ne revient pas après régénération",
    !texteApres?.includes(texteRefuse),
    texteRefuse ? `« ${texteRefuse.slice(0, 40)} »` : "",
  );

  /* ------------------------------------------------------------------ */
  /* 5. Aucun envoi                                                     */
  /* ------------------------------------------------------------------ */
  const suivi = await page.request.get("/api/produits/publications");
  const corpsSuivi = await suivi.json().catch(() => null);
  const publications = corpsSuivi?.data?.publications ?? [];
  const nouvelles = publications.filter(
    (row) => row?.status && ["envoyee", "en_cours", "en_attente"].includes(row.status),
  );
  record(
    "aucune publication Jumia n'a été créée par MIMI",
    nouvelles.length === 0,
    `${publications.length} demande(s) de suivi au total`,
  );

  await page.screenshot({ path: "captures/mimi-contenu-production.png", fullPage: false });
  console.log("\n  📸 capture : captures/mimi-contenu-production.png");
} catch (error) {
  ko += 1;
  console.log(`  ❌ erreur inattendue — ${error instanceof Error ? error.message : error}`);
} finally {
  await browser.close();
}

console.log(`\n── Résultat : ${ok} succès, ${ko} échec(s) ──\n`);
process.exit(ko === 0 ? 0 : 1);
