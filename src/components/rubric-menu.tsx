"use client";

import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

/**
 * Menu déroulant **compact** d'une rubrique.
 *
 * Le menu ne fabrique **aucun écran** : chaque entrée est un lien vers la
 * **vraie** page de la vue (mêmes routes, mêmes permissions, même contenu
 * et mêmes actions). Il ne sert qu'à choisir la vue affichée.
 *
 * Accessibilité : motif « menu button » du WAI-ARIA — `aria-haspopup`,
 * `aria-expanded`, `role="menu"`, `role="menuitem"` ; le clavier ouvre le
 * menu (`Entrée`, `Espace`, `↓`), parcourt les entrées (`↑` / `↓`), le
 * referme (`Échap`) et rend le focus au bouton.
 */
export type RubricMenuItem = {
  key: string;
  label: string;
  href: string;
  /** Fonction non développée : entrée proposée, mais jamais cliquable. */
  soon?: boolean;
};

/**
 * Paramètres de contexte conservés quand on change de vue : la **boutique**
 * sélectionnée ne doit pas être perdue au passage d'une vue à l'autre.
 */
const CONTEXTE = ["boutique", "days"];

/** Largeur du menu déroulant (`w-56`), en pixels. */
const LARGEUR_MENU = 224;

/** Ajoute à la destination le contexte de boutique de la page courante. */
export function hrefAvecContexte(href: string): string {
  if (typeof window === "undefined") return href;
  const courants = new URLSearchParams(window.location.search);
  const garde = new URLSearchParams();
  for (const nom of CONTEXTE) {
    const valeur = courants.get(nom);
    if (valeur) garde.set(nom, valeur);
  }
  if ([...garde.keys()].length === 0) return href;
  const [chemin, ancre] = href.split("#");
  const base = chemin ?? href;
  const separateur = base.includes("?") ? "&" : "?";
  return `${base}${separateur}${garde.toString()}${ancre ? `#${ancre}` : ""}`;
}

/**
 * Le focus doit revenir sur le bouton après le changement de page.
 *
 * L'indicateur est **hors du composant** : le menu est remonté à chaque
 * navigation (une page, un menu), l'indicateur doit donc survivre au
 * changement de page.
 */
let focusApresNavigation = false;

export function RubricMenu({
  items,
  currentHref,
  label,
  className,
}: {
  /** Vues autorisées de la rubrique (permissions déjà appliquées). */
  items: RubricMenuItem[];
  /** Route de la vue affichée. */
  currentHref: string;
  /** Nom de la rubrique : affiché en contexte et utilisé par l'accessibilité. */
  label: string;
  className?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [aligneADroite, setAligneADroite] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const menuId = `${baseId}-menu`;

  /**
   * La vue affichée.
   *
   * L'ancre (`/finances#releves`) n'est jamais envoyée au serveur : c'est
   * donc le navigateur qui tranche, au montage. Sans cela, « Relevés Jumia »
   * ne pourrait pas se distinguer de « Vue financière » — deux vues de la
   * même page.
   */
  const [vueAffchee, setVueAffichee] = useState(currentHref);
  useEffect(() => {
    function resoudre() {
      const ancre = window.location.hash;
      if (!ancre) {
        setVueAffichee(currentHref);
        return;
      }
      const correspondante = items.find(
        (item) => !item.soon && item.href.endsWith(ancre),
      );
      if (correspondante) setVueAffichee(correspondante.href);
    }
    resoudre();
    window.addEventListener("hashchange", resoudre);
    return () => window.removeEventListener("hashchange", resoudre);
  }, [currentHref, items]);

  // La vue affichée est une vue **réelle** : une vue « à venir » partage
  // l'adresse de la rubrique et ne doit pas prendre sa place.
  const courant =
    items.find((item) => !item.soon && item.href === vueAffchee) ??
    items.find((item) => item.href === vueAffchee);
  // C'est cette vue-là qui est marquée active : une vue « à venir » qui
  // partage son adresse ne doit jamais porter la coche.
  const hrefActif = courant?.href;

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

  /**
   * Le menu ne doit jamais dépasser la fenêtre : dans la Mini App (Telegram),
   * la colonne est étroite et un menu aligné à gauche débordait de quelques
   * pixels.
   *
   * L'alignement est décidé **à partir du bouton déclencheur**, jamais à
   * partir de la boîte du menu : mesurer le menu pour le replacer crée une
   * boucle (menu aligné à droite → il ne déborde plus → on le remet à
   * gauche → il déborde à nouveau). La position du bouton est donc
   * l'unique source de vérité, ce qui garantit un menu stable et jamais
   * débordant.
   */
  function calculerAlignement() {
    const declencheur = triggerRef.current;
    if (!declencheur) return;
    const bord = declencheur.getBoundingClientRect();
    // Largeur du menu : `w-56` (224 px).
    const largeur = LARGEUR_MENU;
    // Marge de sécurité : 8 px côté fenêtre.
    setAligneADroite(bord.left + largeur > window.innerWidth - 8);
  }

  useEffect(() => {
    if (!ouvert) return;
    calculerAlignement();
    window.addEventListener("resize", calculerAlignement);
    return () => window.removeEventListener("resize", calculerAlignement);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert]);

  /** Met le focus sur une entrée du menu. */
  function focuser(index: number) {
    const entrees = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!entrees || entrees.length === 0) return;
    const position = ((index % entrees.length) + entrees.length) % entrees.length;
    entrees[position]?.focus();
  }

  /** Ouvre le menu et place le focus sur la vue affichée. */
  function ouvrir() {
    // L'alignement est calculé **avant** l'ouverture : le menu n'apparaît
    // jamais débordant, même une seule image.
    calculerAlignement();
    setOuvert(true);
    const index = items.findIndex(
      (item) => item.href === vueAffchee && !item.soon,
    );
    requestAnimationFrame(() => focuser(index >= 0 ? index : 0));
  }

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
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const position = entrees.indexOf(document.activeElement as HTMLElement);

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
    <div className={`flex flex-wrap items-center gap-2 ${className ?? ""}`}>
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
          onMouseDown={() => calculerAlignement()}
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
              const actif = !item.soon && item.href === hrefActif;
              // Une fonction non développée est **proposée** mais jamais
              // cliquable : pas de lien mort, pas de donnée simulée.
              if (item.soon) {
                return (
                  <span
                    key={item.key}
                    role="menuitem"
                    aria-disabled="true"
                    className="flex cursor-not-allowed items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-muted"
                  >
                    {item.label}
                    <span className="badge badge-neutral shrink-0 text-[10px]">Bientôt</span>
                  </span>
                );
              }
              return (
                <Link
                  key={item.key}
                  href={hrefAvecContexte(item.href)}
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
