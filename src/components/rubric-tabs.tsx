"use client";

import Link from "next/link";
import { useEffect, useId, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { hrefAvecContexte } from "@/components/rubric-menu";

/**
 * Onglets d'une rubrique.
 *
 * Les vues regroupées ne sont **pas** des sous-menus : ce sont des **onglets**,
 * affichés dans la page. Chaque onglet garde sa route et son contrôle
 * d'accès d'origine : un onglet non autorisé n'est pas proposé, et la page
 * elle-même refuse l'accès côté serveur.
 *
 * Le composant est rendu **côté serveur** dans son parent (les onglets sont
 * filtrés par permission avant d'arriver ici) ; il ne fait que le rendu et
 * la navigation.
 *
 * Accessibilité : le motif « onglets » du WAI-ARIA est respecté —
 * `role="tablist"`, `role="tab"`, `aria-selected`, `role="tabpanel"` — et
 * les flèches du clavier parcourent les onglets. L'activation se fait avec
 * `Entrée` (comme un lien), car chaque onglet charge une page : on ne
 * déplace jamais la page sans que le vendeur l'ait demandé.
 */
export type RubricTabItem = {
  key: string;
  label: string;
  href: string;
  /** Fonction non développée : onglet proposé, mais jamais cliquable. */
  soon?: boolean;
};

/**
 * Le focus doit revenir sur l'onglet activé après le changement de page.
 *
 * L'indicateur est **hors du composant** : la barre d'onglets est
 * remontée à chaque navigation (une page, une barre), l'indicateur doit
 * donc survivre au changement de page.
 */
let focusApresNavigation = false;

export function RubricTabs({
  tabs,
  activeHref,
  label,
  children,
}: {
  /** Onglets visibles (permissions déjà appliquées côté serveur). */
  tabs: RubricTabItem[];
  /** Route de l'onglet courant. */
  activeHref: string;
  /** Nom de la rubrique, pour l'accessibilité. */
  label: string;
  /** Contenu de la page : il constitue le panneau de l'onglet actif. */
  children?: ReactNode;
}) {
  const baseId = useId();
  const panelId = `${baseId}-panneau`;
  const active = tabs.some((tab) => tab.href === activeHref)
    ? activeHref
    : (tabs[0]?.href ?? activeHref);

  // Après une activation au clavier, l'onglet actif reprend le focus.
  useEffect(() => {
    if (!focusApresNavigation) return;
    focusApresNavigation = false;
    const onglet = document.querySelector<HTMLAnchorElement>(
      '[role="tab"][aria-selected="true"]',
    );
    onglet?.focus();
  }, []);

  /**
   * Navigation au clavier entre onglets (motif ARIA « tabs ») : les flèches
   * gauche et droite parcourent la barre, `Début` et `Fin` vont aux
   * extrémités. L'onglet visé est **mis en avant**, pas activé : c'est
   * `Entrée` qui ouvre la page.
   */
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const list = event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
    if (list.length === 0) return;
    const current = Array.from(list).indexOf(document.activeElement as HTMLElement);
    if (current === -1) return;
    event.preventDefault();
    let next = current;
    if (event.key === "ArrowLeft") next = (current - 1 + list.length) % list.length;
    if (event.key === "ArrowRight") next = (current + 1) % list.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = list.length - 1;
    list[next]?.focus();
  }

  /** Une activation au clavier doit restituer le focus à l'onglet. */
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.detail === 0) focusApresNavigation = true;
  }

  if (tabs.length === 0) return null;

  return (
    <div className="space-y-6">
      {/*
        Les onglets sont les **enfants directs** de la liste d'onglets : le
        motif ARIA « tabs » l'exige (pas de liste intermédiaire), et c'est
        aussi ce qui permet aux lecteurs d'écran d'annoncer l'onglet actif.
      */}
      <div
        role="tablist"
        aria-label={`Onglets de ${label}`}
        onKeyDown={onKeyDown}
        className="-mb-px flex flex-wrap gap-1 border-b border-border"
      >
        {tabs.map((tab) => {
          const actif = tab.href === active;
          // Une fonction non développée est proposée, mais jamais cliquable.
          if (tab.soon) {
            return (
              <span
                key={tab.key}
                role="tab"
                aria-selected={false}
                aria-disabled="true"
                className="inline-flex cursor-not-allowed items-center gap-2 border-b-2 border-transparent px-3 py-2 text-sm text-muted"
              >
                {tab.label}
                <span className="badge badge-neutral shrink-0 text-[10px]">Bientôt</span>
              </span>
            );
          }
          return (
            <Link
              key={tab.key}
              id={`${baseId}-${tab.href.replace(/[^a-z0-9]+/gi, "-")}`}
              href={hrefAvecContexte(tab.href)}
              role="tab"
              aria-selected={actif}
              aria-current={actif ? "page" : undefined}
              tabIndex={actif ? 0 : -1}
              onClick={onClick}
              className={`focusable inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm ${
                actif
                  ? "border-primary font-medium text-primary-ink"
                  : "border-transparent text-muted hover:border-border hover:text-night"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {children ? (
        <div
          role="tabpanel"
          id={panelId}
          aria-labelledby={`${baseId}-${active.replace(/[^a-z0-9]+/gi, "-")}`}
          tabIndex={0}
          className="space-y-6 focusable"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
