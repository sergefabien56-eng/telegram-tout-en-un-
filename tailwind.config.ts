import type { Config } from "tailwindcss";

/**
 * Design tokens TOUT EN UN — voir docs/design-system.md.
 * Les couleurs sont exprimées en RGB (espaces) afin de suivre les variables
 * CSS définies dans globals.css : le thème s'active en posant
 * `data-theme` sur <html> (« night », « light », « dark »). La classe
 * `.dark` reste utilisée par les rares règles `dark:` (darkMode: "class").
 */
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        night: "rgb(var(--night) / <alpha-value>)",
        primary: {
          DEFAULT: "rgb(var(--primary) / <alpha-value>)",
          50: "rgb(var(--primary-50) / <alpha-value>)",
          100: "rgb(var(--primary-100) / <alpha-value>)",
          500: "rgb(var(--primary) / <alpha-value>)",
          600: "rgb(var(--primary-600) / <alpha-value>)",
          700: "rgb(var(--primary-700) / <alpha-value>)",
          hover: "rgb(var(--primary-hover) / <alpha-value>)",
        },
        // La clé contient un tiret : les classes générées sont `text-primary-ink`, etc.
        "primary-ink": "rgb(var(--primary-ink) / <alpha-value>)",
        /** Texte posé sur un fond principal (boutons). */
        "on-primary": "rgb(var(--on-primary) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        border: "rgb(var(--border) / <alpha-value>)",
        success: "rgb(var(--success) / <alpha-value>)",
        warning: "rgb(var(--warning) / <alpha-value>)",
        danger: "rgb(var(--danger) / <alpha-value>)",
        ink: "rgb(var(--ink) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        // Barre latérale : surfaces, repères et états actifs, par thème.
        nav: {
          bg: "rgb(var(--nav-bg) / <alpha-value>)",
          surface: "rgb(var(--nav-surface) / <alpha-value>)",
          "surface-hover": "rgb(var(--nav-surface-hover) / <alpha-value>)",
          "active-bg": "rgb(var(--nav-active-bg) / <alpha-value>)",
          "active-text": "rgb(var(--nav-active-text) / <alpha-value>)",
          text: "rgb(var(--nav-text) / <alpha-value>)",
          muted: "rgb(var(--nav-muted) / <alpha-value>)",
          title: "rgb(var(--nav-title) / <alpha-value>)",
          marker: "rgb(var(--nav-marker) / <alpha-value>)",
          "family-bg": "rgb(var(--nav-family-bg) / <alpha-value>)",
          "family-border": "rgb(var(--nav-family-border) / <alpha-value>)",
          separator: "rgb(var(--nav-separator) / <alpha-value>)",
        },
      },
      borderRadius: {
        xl: "12px",
        "2xl": "16px",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
