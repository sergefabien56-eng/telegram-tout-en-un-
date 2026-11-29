"use client";

import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

/**
 * Menu déroulant **compact** d'une rubrique du module « Catalogue & stocks ».
 *
 * Le menu ne fabrique **aucun écran** : chaque entrée est un lien vers la
 * **vraie** page de la vue (mêmes routes, mêmes permissions, même contenu
 * et mêmes actions). Il ne sert qu'à choisir la vue affichée.
 *
 * Il est rendu dans la page de « Produits & catalogue » ; « Gestion du
 * stock » garde ses **onglets internes**.
 *
 * Accessibilité : motif « menu button » du WAI-ARIA — `aria-haspopup`,
 * `aria-expanded`, `role="menu"`, `role="menuitem"` ; le clavier ouvre le
 * menu (`Entrée`, `Espace`, `↓`), parcourt les entrées (`↑` / `↓`), le
 * referme (`Échap`) et rend le focus au bouton.
 */
export type CatalogMenuItem = {
  href: string;
  label: string;
};

/**
 * Le focus doit revenir sur le bouton après le changement de page.
 *
 * L'indicateur est **hors du composant** : le menu est remonté à chaque
 * navigation (une page, un menu), l'indicateur doit donc survivre au
 * changement de page.
 */
let focusApresNavigation = false;

export function CatalogMenu({
  items,
  currentHref,
  label,
}: {
  /** Vues autorisées de la rubrique (permissions déjà appliquées). */
  items: CatalogMenuItem[];
  /** Route de la vue affichée. */
  currentHref: string;
  /** Nom de la rubrique : affiché en contexte et utilisé par l'accessibilité. */
  label: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [aligneADroite, setAligneADroite] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const menuId = `${baseId}-menu`;
  const courant = items.find((item) => item.href === currentHref);

  // Après une activation au clavier, le bouton reprend le focus : la
  // navigation au clavier se poursuit sans reprendre au début.
  useEffect(() => {
    if (!focusApresNavigation) return;
    focusApresNavigation = false;
    triggerRef.current?.focus();
  }, []);

  // Un clic hors du menu le referme.
  useEffect(() => {
    if (!ouvert) return;
    function onPointerDown(event: MouseEvent) {
      const cible = event.target as Node;
      if (menuRef.current?.contains(cible)) return;
      if (triggerRef.current?.contains(cible)) return;
      setOuvert(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [ouvert]);

  /** Met le focus sur une entrée du menu. */
  function focuser(index: number) {
    const entrees = menuRef.current?.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]');
    if (!entrees || entrees.length === 0) return;
    const position = ((index % entrees.length) + entrees.length) % entrees.length;
    entrees[position]?.focus();
  }

  /** Ouvre le menu et place le focus sur la vue affichée. */
  function ouvrir() {
    setOuvert(true);
    const index = items.findIndex((item) => item.href === currentHref);
    requestAnimationFrame(() => focuser(index >= 0 ? index : 0));
  }

  /**
   * Le menu ne doit jamais dépasser la fenêtre : dans la Mini App (Telegram),
   * la colonne est étroite et un menu aligné à gauche débordait de quelques
   * pixels. Le menu est donc recalé sur la droite du bouton dès qu'il ne
   * tient pas dans la fenêtre.
   */
  useEffect(() => {
    if (!ouvert) {
      setAligneADroite(false);
      return;
    }
    function caler() {
      const menu = menuRef.current;
      if (!menu) return;
      const bord = menu.getBoundingClientRect();
      setAligneADroite(bord.right > window.innerWidth - 8);
    }
    caler();
    window.addEventListener("resize", caler);
    return () => window.removeEventListener("resize", caler);
  }, [ouvert]);

  function fermer(rendreFocus: boolean) {
    setOuvert(false);
    // Le focus revient **après** la fermeture : tant que le menu est monté,
    // l'entrée focale peut être retirée du document, et le navigateur
    // renverrait alors le focus ailleurs.
    if (rendreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }

  /** Navigation au clavier dans le menu ouvert. */
  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const entrees = Array.from(
      menuRef.current?.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]') ?? [],
    );
    const position = entrees.indexOf(document.activeElement as HTMLAnchorElement);

    if (event.key === "Escape") {
      event.preventDefault();
      fermer(true);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focuser(position + 1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      focuser(position - 1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      focuser(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      focuser(entrees.length - 1);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
        {label}
      </span>

      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={ouvert}
          aria-controls={ouvert ? menuId : undefined}
          onClick={() => (ouvert ? fermer(false) : ouvrir())}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              ouvrir();
            }
          }}
          className="focusable inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm font-medium text-night transition-colors hover:bg-surface"
        >
          {courant?.label ?? label}
          <ChevronDown
            className={`h-4 w-4 text-muted transition-transform ${ouvert ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>

        {ouvert ? (
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={`Choisir une vue de ${label}`}
            onKeyDown={onMenuKeyDown}
            className={`absolute z-30 mt-1 w-56 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-card p-1 shadow-lg ${
              aligneADroite ? "right-0" : "left-0"
            }`}
          >
            {items.map((item) => {
              const actif = item.href === currentHref;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  role="menuitem"
                  aria-current={actif ? "page" : undefined}
                  onClick={(event) => {
                    // Une activation au clavier doit restituer le focus au
                    // bouton, une fois la page chargée.
                    if (event.detail === 0) focusApresNavigation = true;
                  }}
                  className={`focusable flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                    actif
                      ? "bg-primary/10 font-medium text-primary-ink"
                      : "text-night hover:bg-surface"
                  }`}
                >
                  {item.label}
                  {actif ? (
                    <Check className="h-4 w-4 text-primary-ink" aria-hidden="true" />
                  ) : null}
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
