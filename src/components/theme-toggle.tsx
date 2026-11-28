"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applyTheme, currentTheme, storeTheme, THEMES, type ThemeName } from "@/lib/theme";

/**
 * Contrôle de thème de l'en-tête.
 *
 * Un interrupteur à deux positions ne suffit plus : il y a **trois**
 * thèmes. Le bouton ouvre donc une liste explicite (groupe de boutons
 * radio accessibles, fermable à Échap, focus rendu au déclencheur).
 *
 * Le choix est appliqué immédiatement et enregistré sur le compte.
 *
 * @param owner Identifiant du compte : la copie locale est rattachée à ce
 *   compte, elle ne pourra donc pas être héritée par un autre.
 */
export function ThemeToggle({ compact = false, owner = "" }: { compact?: boolean; owner?: string }) {
  const [theme, setTheme] = useState<ThemeName>("night");
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const conteneurRef = useRef<HTMLDivElement>(null);
  const declencheurRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setTheme(currentTheme());
    setReady(true);
  }, []);

  // Fermeture au clic extérieur ou à Échap, avec retour du focus.
  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (conteneurRef.current && !conteneurRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      declencheurRef.current?.focus();
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function select(next: ThemeName) {
    setTheme(next);
    applyTheme(next);
    storeTheme(next, owner);
    setOpen(false);
    declencheurRef.current?.focus();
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
  const current = THEMES.find((entry) => entry.value === theme);
  const label = `Thème : ${current?.label ?? "Bleu nuit / turquoise"}. Changer de thème`;

  return (
    <div className="relative" ref={conteneurRef}>
      <button
        ref={declencheurRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className="focusable inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-muted hover:text-ink"
      >
        {!ready ? (
          <span className="block h-4 w-4" aria-hidden="true" />
        ) : compact ? (
          icons[theme]
        ) : (
          icons[theme]
        )}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Choisir le thème de l’interface"
          className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-border bg-card p-1.5 shadow-lg"
        >
          {THEMES.map((option) => {
            const active = option.value === theme;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => select(option.value)}
                className="focusable flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-night hover:bg-surface"
              >
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border"
                  style={{ background: option.preview.background }}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: option.preview.accent }}
                  />
                </span>
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {active ? (
                  <Check className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
