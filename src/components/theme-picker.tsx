"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, currentTheme, storeTheme, THEMES, type ThemeName } from "@/lib/theme";

/**
 * Sélecteur d'apparence — **trois choix explicites**.
 *
 * Un simple interrupteur à deux positions ne suffit plus : le thème bleu
 * nuit / turquoise est un vrai troisième thème, pas une variante du mode
 * sombre. Le choix est donc explicite, annoncé par un groupe de boutons
 * radio accessibles, et enregistré **sur le compte** : il ne concerne que
 * l'utilisateur connecté.
 *
 * @param theme Thème enregistré sur le compte (`null` = aucun choix).
 * @param owner Identifiant du compte : la copie locale est rattachée à ce
 *   compte, elle ne pourra donc pas être héritée par un autre.
 */
export function ThemePicker({ theme, owner = "" }: { theme?: ThemeName | null; owner?: string }) {
  // `null` tant que le thème n'est pas connu : le rendu serveur et la
  // première hydratation affichent alors exactement la même chose.
  const [choice, setChoice] = useState<ThemeName | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Le thème du compte fait foi ; sinon, celui déjà appliqué.
    setChoice(theme ?? currentTheme());
    setReady(true);
  }, [theme]);

  /** Applique le thème et l'enregistre sur le compte. */
  async function select(next: ThemeName) {
    setChoice(next);
    applyTheme(next);
    storeTheme(next, owner);
    try {
      await fetch("/api/preferences/theme", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next }),
      });
    } catch {
      // Réseau indisponible : le thème s'applique quand même sur cet appareil.
    }
  }

  const icons: Record<ThemeName, React.ReactNode> = {
    night: <Monitor className="h-4 w-4" aria-hidden="true" />,
    light: <Sun className="h-4 w-4" aria-hidden="true" />,
    dark: <Moon className="h-4 w-4" aria-hidden="true" />,
  };

  return (
    <div role="radiogroup" aria-label="Thème de l’interface" className="grid gap-3 sm:grid-cols-3">
      {THEMES.map((option) => {
        const active = ready && choice === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => select(option.value)}
            className={`focusable flex flex-col gap-2 rounded-xl border px-4 py-3 text-left text-sm transition ${
              active
                ? "border-primary bg-primary-50 font-medium text-primary-700"
                : "border-border bg-card text-night hover:border-primary/40"
            }`}
          >
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="text-primary-ink">
                {icons[option.value]}
              </span>
              <span className="flex-1">{option.label}</span>
              {active ? (
                <Check className="h-4 w-4 text-primary-ink" aria-hidden="true" />
              ) : null}
            </span>

            {/* Aperçu : fond, surface et accent du thème. */}
            <span
              aria-hidden="true"
              className="flex h-14 w-full overflow-hidden rounded-lg border border-border"
              style={{ background: option.preview.background }}
            >
              <span
                className="h-full w-1/3 border-r border-black/10"
                style={{ background: option.preview.surface }}
              />
              <span className="flex flex-1 items-center justify-center">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: option.preview.accent }}
                />
              </span>
            </span>

            <span className="text-xs font-normal text-muted">{option.description}</span>
          </button>
        );
      })}
    </div>
  );
}
