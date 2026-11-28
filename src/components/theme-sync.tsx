"use client";

import { useEffect } from "react";
import {
  applyTheme,
  currentTheme,
  DEFAULT_THEME,
  isThemeName,
  readTrustedTheme,
  storeTheme,
  type ThemeName,
} from "@/lib/theme";

/**
 * Aligne le thème affiché sur la **préférence du compte**.
 *
 * La source de vérité est le compte (`users.theme`) : le choix d'un vendeur
 * ne change rien pour les autres, et un changement fait sur un autre
 * appareil s'applique ici.
 *
 * - thème enregistré sur le compte → il est appliqué, et la copie locale
 *   est rattachée au compte ;
 * - aucun thème enregistré → la copie locale déjà faite sur cet appareil
 *   est reprise **seulement si elle lui appartient** (copie « libre » ou
 *   propriétaire identique), puis **migrée** vers le compte ; sinon le
 *   thème par défaut (bleu nuit / turquoise) s'applique.
 *
 * @param theme Préférence enregistrée sur le compte (`null` = aucun choix).
 * @param owner Identifiant du compte connecté : sert à savoir si la copie
 *   locale du navigateur lui appartient.
 */
export function ThemeSync({ theme, owner = "" }: { theme: ThemeName | null; owner?: string }) {
  useEffect(() => {
    if (isThemeName(theme)) {
      // Le compte fait foi.
      if (currentTheme() !== theme) applyTheme(theme);
      // La copie locale devient la copie de ce compte.
      storeTheme(theme, owner);
      return;
    }

    // Aucun thème enregistré : on ne reprend la copie locale que si elle
    // est libre ou déjà rattachée à ce compte.
    const local = readTrustedTheme(owner);
    const retenu = local ?? DEFAULT_THEME;
    if (currentTheme() !== retenu) applyTheme(retenu);
    storeTheme(retenu, owner);

    // Migration : le choix du navigateur devient la préférence du compte.
    if (local) {
      void fetch("/api/preferences/theme", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: local }),
      }).catch(() => {
        // Réseau indisponible : le thème s'applique quand même localement.
      });
    }
  }, [theme, owner]);

  return null;
}
