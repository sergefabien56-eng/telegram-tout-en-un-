/**
 * Thèmes de l'interface — **trois choix explicites**.
 *
 * - `night` : bleu nuit / turquoise — thème **par défaut** à la première
 *   ouverture. C'est un vrai troisième thème : il ne s'agit pas d'une
 *   barre latérale sombre imposée aux deux autres modes, mais d'une
 *   palette complète (fond, surfaces, textes, accents) appliquée à toute
 *   l'application.
 * - `light` : thème clair historique.
 * - `dark`  : thème sombre historique.
 *
 * La préférence est **par utilisateur** (colonne `users.theme`) : le choix
 * d'un vendeur ne change rien pour les autres. Le navigateur conserve une
 * copie (`teu-theme`) pour l'affichage instantané — sans « flash » au
 * chargement — et sert de source de migration la première fois qu'un
 * utilisateur se connecte.
 *
 * **Ordre de priorité** (valable pour le rendu serveur comme pour le
 * script exécuté avant la première peinture) :
 *
 * 1. la préférence SQL du compte (`users.theme`) — elle fait toujours foi ;
 * 2. à défaut, la copie locale du navigateur (`teu-theme`), mais seulement
 *    si elle est « libre » ou rattachée à ce compte ;
 * 3. à défaut, le cookie `teu_theme` (miroir technique côté serveur) ;
 * 4. à défaut, le thème par défaut (bleu nuit / turquoise).
 *
 * La copie locale est **rattachée à un compte** (`teu-theme-owner`) : un
 * navigateur partagé entre deux comptes ne doit pas faire hériter du thème
 * de l'un à l'autre.
 */

/** Clé de stockage côté navigateur (copie locale de la préférence). */
export const THEME_STORAGE_KEY = "teu-theme";

/**
 * Compte auquel la copie locale appartient.
 *
 * Valeur vide = copie « libre » (héritage d'une version antérieure ou
 * navigation anonyme). Dès qu'un compte est connu, la copie lui est
 * rattachée : la préférence reste propre à chaque utilisateur.
 */
export const THEME_OWNER_KEY = "teu-theme-owner";

export type ThemeName = "night" | "light" | "dark";

/** Thème appliqué quand aucune préférence n'existe (première ouverture). */
export const DEFAULT_THEME: ThemeName = "night";

export type ThemeDefinition = {
  value: ThemeName;
  /** Intitulé du choix. */
  label: string;
  /** Phrase courte décrivant le rendu. */
  description: string;
  /** Couleurs d'aperçu (fond, surface, accent). */
  preview: { background: string; surface: string; accent: string };
};

export const THEMES: ThemeDefinition[] = [
  {
    value: "night",
    label: "Bleu nuit / turquoise",
    description: "Fond bleu nuit, accents turquoise. Thème par défaut.",
    preview: { background: "#0A1323", surface: "#172A40", accent: "#78D9E9" },
  },
  {
    value: "light",
    label: "Clair",
    description: "Fond clair, contraste maximal en plein jour.",
    preview: { background: "#F5F7FB", surface: "#FFFFFF", accent: "#1765F5" },
  },
  {
    value: "dark",
    label: "Sombre",
    description: "Fond gris très sombre, sans accent turquoise.",
    preview: { background: "#090E1C", surface: "#11192C", accent: "#6C9EFF" },
  },
];

/** Le nom de thème est-il connu ? */
export function isThemeName(value: unknown): value is ThemeName {
  return value === "night" || value === "light" || value === "dark";
}

/** Intitulé d'un thème (jamais utilisé pour un affichage libre). */
export function themeLabel(theme: ThemeName): string {
  return THEMES.find((entry) => entry.value === theme)?.label ?? theme;
}

/**
 * Applique le thème au document.
 *
 * `data-theme` porte le nom du thème (la palette est pilotée par des
 * variables CSS). La classe `dark` reste posée pour les règles `dark:` du
 * projet (le logo) : le thème bleu nuit est lui aussi un thème sombre.
 */
export function applyTheme(theme: ThemeName): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark" || theme === "night");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // stockage indisponible (mode privé) : le thème s'applique quand même
  }
}

/**
 * Thème stocké dans le navigateur.
 *
 * L'ancien choix « système » n'existe plus : il est converti en thème
 * explicite (clair ou sombre selon l'OS) pour ne pas changer l'apparence
 * de ceux qui l'utilisaient.
 */
export function readStoredTheme(): ThemeName | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeName(stored)) return stored;
    if (stored === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
  } catch {
    // stockage indisponible : pas de copie locale
  }
  return null;
}

/**
 * Compte propriétaire de la copie locale ("" = copie libre, non rattachée).
 */
export function readStoredOwner(): string {
  try {
    return localStorage.getItem(THEME_OWNER_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * Copie locale **fiable** pour le compte donné.
 *
 * Une copie locale n'est reprise que si elle est :
 *
 * - « libre » (aucun propriétaire : héritage d'une version antérieure) ;
 * - ou déjà rattachée à ce compte précis.
 *
 * Une copie rattachée à un **autre** compte est ignorée : sur un navigateur
 * partagé, le thème de l'un ne doit jamais être hérité par l'autre.
 */
export function readTrustedTheme(owner: string): ThemeName | null {
  const theme = readStoredTheme();
  if (!theme) return null;
  const storedOwner = readStoredOwner();
  if (storedOwner === "" || storedOwner === owner) return theme;
  return null;
}

/**
 * Enregistre la copie locale et son propriétaire.
 *
 * Le propriétaire est optionnel : sans lui, seule la copie « libre » est
 * mise à jour (le rattachement se fait dès qu'un compte est connu).
 */
export function storeTheme(theme: ThemeName, owner?: string): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    if (owner !== undefined) localStorage.setItem(THEME_OWNER_KEY, owner);
  } catch {
    // stockage indisponible : le thème s'applique quand même
  }
}

/** Rattache la copie locale à un compte (ou la détache avec ""). */
export function storeThemeOwner(owner: string): void {
  try {
    localStorage.setItem(THEME_OWNER_KEY, owner);
  } catch {
    // stockage indisponible : rien à faire
  }
}

/**
 * Thème actuellement appliqué au document.
 *
 * Sûr pour le rendu serveur : hors navigateur, le thème par défaut est
 * renvoyé (le `<html>` du serveur fait foi de toute façon).
 */
export function currentTheme(): ThemeName {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const value = document.documentElement.dataset.theme;
  return isThemeName(value) ? value : DEFAULT_THEME;
}
