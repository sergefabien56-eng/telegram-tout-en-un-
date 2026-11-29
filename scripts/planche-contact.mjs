/**
 * Serveur de la **planche contact** des captures de navigation.
 *
 * Sert `docs/captures-navigation.html` avec les images, sans les en-têtes
 * restrictifs de l'application : la page utilise un script inline, que la
 * politique CSP de l'application refuserait.
 *
 * Usage : node scripts/planche-contact.mjs [port]
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const RACINE = "/home/user";
const PORT = Number(process.argv[2] ?? 8080);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  let chemin = url.pathname;

  // La racine sert la planche.
  if (chemin === "/" || chemin === "/index.html") chemin = "/docs/captures-navigation.html";

  // On ne sert rien en dehors de la racine du projet.
  const relatif = normalize(chemin).replace(/^(\.\.[/\\])+/, "");
  const fichier = join(RACINE, relatif);
  if (!fichier.startsWith(RACINE)) {
    res.writeHead(403).end("Interdit");
    return;
  }

  try {
    const contenu = await readFile(fichier);
    res.writeHead(200, {
      "Content-Type": TYPES[extname(fichier)] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(contenu);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Introuvable");
  }
}).listen(PORT, "0.0.0.0", () => {
  console.log(`planche contact sur http://localhost:${PORT}`);
});
