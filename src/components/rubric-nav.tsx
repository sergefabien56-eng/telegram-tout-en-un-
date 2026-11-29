"use client";

import { usePathname } from "next/navigation";
import { RubricMenu } from "@/components/rubric-menu";
import { RubricTabs } from "@/components/rubric-tabs";
import {
  activeRubricView,
  findRubricForPath,
  getRubriqueMode,
  type NavRubric,
} from "@/navigation.config";

/**
 * Sélecteur de vues de la rubrique courante.
 *
 * Il est posé **une seule fois**, dans la coquille de l'application : tous
 * les modules en profitent, sans que chaque page ait à declaring sa
 * rubrique.
 *
 * Le mode est écrit une seule fois, dans `navigation.config.ts` :
 * - `menu` : un **menu déroulant compact** (bouton + menu court) ;
 * - `onglets` : des **onglets internes**, qui enveloppent le contenu.
 *
 * Les vues proposées sont filtrées par permission **avant** d'arriver ici
 * (côté serveur) : une vue non autorisée n'est jamais proposée. La page
 * conserve son propre contrôle d'accès — la navigation ne fait que
 * l'annoncer.
 *
 * Une rubrique qui ne regroupe qu'**une** vue visible n'affiche aucun
 * sélecteur : la page *est* la vue. Une page qui n'est pas une vue de sa
 * rubrique (sous-vie profonde, page d'accueil de module) non plus : elle
 * garde sa propre navigation interne.
 */
export function RubricNav({
  rubrics,
  children,
}: {
  /** Rubriques visibles, vues filtrées (permissions appliquées). */
  rubrics: NavRubric[];
  /** Contenu de la page. */
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // La rubrique qui porte la page : la plus spécifique l'emporte.
  const rubric = findRubricForPath(rubrics, pathname);

  // La vue affichée : une vue **réelle** de la rubrique (une vue « à venir »
  // partage l'adresse de sa rubrique et ne doit pas la prendre).
  const vue = rubric ? activeRubricView(rubric, pathname) : undefined;
  if (!rubric || !vue || rubric.views.length < 2) return <>{children}</>;

  if (getRubriqueMode(rubric.key) === "onglets") {
    return (
      <RubricTabs tabs={rubric.views} activeHref={vue.href} label={rubric.label}>
        {children}
      </RubricTabs>
    );
  }

  return (
    <>
      <RubricMenu items={rubric.views} currentHref={vue.href} label={rubric.label} />
      {children}
    </>
  );
}
