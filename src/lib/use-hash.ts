"use client";

import { useEffect, useState } from "react";

/**
 * Ancre courante de l'URL (`#releves`, `#export-finances`…).
 *
 * Deux rubriques peuvent partager une même page (« Vue financière » et
 * « Exports financiers » partagent `/finances`). C'est l'ancre affichée qui
 * distingue alors la rubrique courante.
 *
 * L'ancre n'existe pas au rendu serveur : le hook est **côté client**. Il
 * est relu après chaque rendu — une navigation vers une ancre ne change pas
 * le chemin, donc pas la clé de rendu — et sur `hashchange` / `popstate`.
 * React compare la valeur : il n'y a donc pas de boucle.
 */
export function useHash(): string {
  const [hash, setHash] = useState("");

  useEffect(() => {
    function lire() {
      setHash(window.location.hash);
    }
    lire();
    window.addEventListener("hashchange", lire);
    window.addEventListener("popstate", lire);
    return () => {
      window.removeEventListener("hashchange", lire);
      window.removeEventListener("popstate", lire);
    };
  });

  return hash;
}
