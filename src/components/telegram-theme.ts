"use client";

import { useEffect } from "react";

/**
 * Thème Telegram (spec 4.4) : les `themeParams` s'accordent avec nos jetons.
 *
 * Le **thème choisi par l'utilisateur** prime désormais partout : la
 * Mini App affiche le même rendu que le web, quel que soit le thème
 * enregistré sur le compte (bleu nuit / turquoise, clair ou sombre).
 * Telegram ne fournit plus qu'un **accent** (couleur de lien ou de bouton),
 * qui s'accorde au client ; les surfaces, les textes et la classe `dark`
 * restent pilotés par le thème choisi.
 */

export type TelegramThemeParams = {
  bg_color?: string;
  secondary_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  header_bg_color?: string;
};

function toRgbTriplet(hex: string): string | null {
  const value = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return null;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

type TelegramGlobal = {
  WebApp?: { themeParams: TelegramThemeParams; colorScheme: "light" | "dark" };
};

function setVariable(name: string, value: string) {
  document.documentElement.style.setProperty(name, value);
}

export function applyTelegramTheme(params: TelegramThemeParams) {
  // Le thème du compte fait foi : on ne touche plus aux surfaces ni au
  // texte. Seul l'accent Telegram est repris, pour rester accordé au
  // client sans casser la cohérence des trois thèmes.
  const primary =
    params.link_color ?? (params.button_color ? toRgbTriplet(params.button_color) : null);
  if (primary) setVariable("--primary", primary);
}

/** Observe les changements de thème Telegram (`themeChanged`). */
export function useTelegramTheme(
  webApp: {
    themeParams: TelegramThemeParams;
    colorScheme: "light" | "dark";
    onEvent?: (event: string, cb: () => void) => void;
  } | null,
) {
  useEffect(() => {
    if (!webApp) return;
    applyTelegramTheme(webApp.themeParams ?? {});

    const handler = () => {
      const app = (window as Window & { Telegram?: TelegramGlobal }).Telegram?.WebApp;
      if (app) applyTelegramTheme(app.themeParams ?? {});
    };
    webApp.onEvent?.("themeChanged", handler);
    window.addEventListener("teu-theme-changed", handler);
    return () => window.removeEventListener("teu-theme-changed", handler);
  }, [webApp]);
}
