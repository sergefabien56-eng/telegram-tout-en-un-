import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Les jetons de couleur doivent rester lisibles (WCAG 2.1 AA).
 * On relit `globals.css` : si une couleur est assombrie/éclaircie par erreur,
 * le test échoue au lieu de dégrader silencieusement l'accessibilité.
 */

type Tokens = Record<string, [number, number, number]>;

function parseTriplet(value: string): [number, number, number] | null {
  const match = value.match(/-?\d+(\s+-?\d+){2}/);
  if (!match) return null;
  const parts = match[0].trim().split(/\s+/).map(Number);
  const [r, g, b] = parts as [number, number, number];
  if (parts.length !== 3 || !Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return null;
  }
  return [r, g, b];
}

/** Les trois palettes de l'interface. */
const SELECTORS = [":root", ".dark", '[data-theme="night"]'] as const;
type Selector = (typeof SELECTORS)[number];

function loadTokens(selector: Selector): Tokens {
  const css = readFileSync(
    fileURLToPath(new URL("../../app/globals.css", import.meta.url)),
    "utf8",
  );
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} introuvable`).toBeGreaterThan(-1);
  const end = css.indexOf("}", start);
  const block = css.slice(start, end);

  const tokens: Tokens = {};
  for (const line of block.split("\n")) {
    const match = line.match(/--([\w-]+):\s*([^;]+);/);
    if (!match) continue;
    const name = match[1];
    if (!name) continue;
    const triplet = parseTriplet(match[2] ?? "");
    if (triplet) tokens[name] = triplet;
  }
  return tokens;
}

function luminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number) => {
    const ratio = value / 255;
    return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(a: [number, number, number], b: [number, number, number]): number {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  const high = values[0] as number;
  const low = values[1] as number;
  return (high + 0.05) / (low + 0.05);
}

/** Mélange hex + alpha (utilisé par Tailwind : bg-success/10). */
function mix(
  foreground: [number, number, number],
  background: [number, number, number],
  alpha: number,
) {
  return foreground.map((c, i) => Math.round(c * alpha + (background[i] ?? 0) * (1 - alpha))) as [
    number,
    number,
    number,
  ];
}

const AA = 4.5;

/** Retourne un jeton ou échoue explicitement (évite les `undefined` silencieux). */
function token(tokens: Tokens, name: string): [number, number, number] {
  const value = tokens[name];
  if (!value) throw new Error(`Jeton introuvable : ${name}`);
  return value;
}

describe("contrastes des jetons (WCAG AA)", () => {
  it("charge les jetons des trois palettes", () => {
    expect(loadTokens(":root").card).toEqual([255, 255, 255]);
    expect(loadTokens(".dark").surface).toBeDefined();
    // Thème bleu nuit / turquoise : le fond principal est #0A1323.
    expect(loadTokens('[data-theme="night"]').surface).toEqual([10, 19, 35]);
  });

  it("texte courant et texte atténué sur carte et surface (clair)", () => {
    const t = loadTokens(":root");
    for (const fg of ["ink", "muted"]) {
      for (const bg of ["card", "surface"]) {
        expect(ratio(token(t, fg), token(t, bg)), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(AA);
      }
    }
  });

  it("texte courant et atténué sur carte et surface (sombre)", () => {
    const t = loadTokens(".dark");
    for (const fg of ["ink", "muted"]) {
      for (const bg of ["card", "surface"]) {
        expect(ratio(token(t, fg), token(t, bg)), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(AA);
      }
    }
  });

  it("liens et libellés primaires sur les fonds (clair et sombre)", () => {
    for (const selector of SELECTORS) {
      const t = loadTokens(selector);
      expect(
        ratio(token(t, "primary-ink"), token(t, "surface")),
        `primary-ink sur surface (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
      expect(
        ratio(token(t, "primary-ink"), token(t, "card")),
        `primary-ink sur card (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
    }
  });

  it("élément de navigation actif sur fond teinté (clair et sombre)", () => {
    // `bg-primary-50` + `text-primary-600` : le primaire pur n'atteint que
    // 4,47:1 sur ce fond en clair (AA exigé : 4,5:1).
    for (const selector of SELECTORS) {
      const t = loadTokens(selector);
      expect(
        ratio(token(t, "primary-600"), token(t, "primary-50")),
        `primary-600 sur primary-50 (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
    }
  });

  it("messages de statut sur fond teinté 10 % (clair et sombre)", () => {
    for (const selector of SELECTORS) {
      const t = loadTokens(selector);
      for (const tone of ["success", "danger"] as const) {
        const tint = mix(token(t, tone), token(t, "card"), 0.1);
        expect(
          ratio(token(t, tone), tint),
          `${tone} sur ${tone}/10% (${selector})`,
        ).toBeGreaterThanOrEqual(AA);
      }
    }
  });

  it("pastilles neutres lisibles dans les deux thèmes", () => {
    for (const selector of SELECTORS) {
      const t = loadTokens(selector);
      // .badge-neutral : texte muted sur fond surface
      expect(
        ratio(token(t, "muted"), token(t, "surface")),
        `badge-neutral (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
    }
  });

  it("texte des boutons principaux lisible sur le fond principal", () => {
    // En bleu nuit, le fond est turquoise : le texte est donc sombre
    // (`on-primary`), et non blanc.
    for (const selector of SELECTORS) {
      const t = loadTokens(selector);
      expect(
        ratio(token(t, "on-primary"), token(t, "primary")),
        `on-primary sur primary (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
      expect(
        ratio(token(t, "on-primary"), token(t, "primary-hover")),
        `on-primary sur primary-hover (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
    }
  });

  it("barre latérale lisible dans les trois palettes", () => {
    for (const selector of SELECTORS) {
      const t = loadTokens(selector);
      const paires: [string, string][] = [
        ["nav-text", "nav-surface"],
        ["nav-muted", "nav-surface"],
        ["nav-active-text", "nav-active-bg"],
        ["nav-marker", "nav-family-bg"],
        ["nav-title", "nav-family-bg"],
      ];
      for (const [fg, bg] of paires) {
        expect(ratio(token(t, fg), token(t, bg)), `${fg} sur ${bg} (${selector})`).toBeGreaterThanOrEqual(
          AA,
        );
      }
    }
  });

  it("aperçu des rubriques lisible sur le fond de la barre latérale", () => {
    // L'aperçu des rubriques d'un module replié est posé sur le fond de la
    // barre latérale (`nav-bg`), pas sur la surface d'un module.
    for (const selector of SELECTORS) {
      const t = loadTokens(selector);
      expect(
        ratio(token(t, "nav-muted"), token(t, "nav-bg")),
        `nav-muted sur nav-bg (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
      expect(
        ratio(token(t, "nav-active-text"), token(t, "nav-bg")),
        `nav-active-text sur nav-bg (${selector})`,
      ).toBeGreaterThanOrEqual(AA);
    }
  });
});
