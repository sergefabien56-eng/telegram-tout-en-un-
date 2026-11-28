import type { NavRubric } from "@/navigation.config";

/**
 * Aperçu des rubriques d'un module, affiché quand le module est replié.
 *
 * Sans cet aperçu, un module replié ne montre **rien** : la nouvelle
 * structure « deux rubriques » resterait invisible tant que le module n'est
 * pas ouvert — et c'est précisément ce qui rend la navigation inexplicable.
 *
 * L'aperçu ne duplique **aucun lien** vers une vue : cliquer sur une
 * rubrique ouvre le module et déplie cette rubrique. Le chemin vers un
 * écran reste donc unique.
 */
export function NavRubricPreview({
  rubrics,
  pathname,
  onSelect,
}: {
  rubrics: NavRubric[];
  /** Page courante : la rubrique qui la contient est mise en avant. */
  pathname: string;
  /** Ouvre le module et déplie la rubrique choisie. */
  onSelect: (rubricKey: string) => void;
}) {
  if (rubrics.length === 0) return null;

  return (
    <ul className="teu-rail-hide mt-0.5 space-y-0.5 border-l border-nav-separator pl-1.5">
      {rubrics.map((rubric) => {
        const active = rubric.views.some((view) => view.href === pathname);
        return (
          <li key={rubric.key}>
            <button
              type="button"
              onClick={() => onSelect(rubric.key)}
              title={rubric.label}
              className={`focusable block w-full truncate rounded px-1 py-0.5 text-left text-xs leading-tight transition-colors hover:bg-nav-surface-hover ${
                active ? "font-medium text-nav-active-text" : "text-nav-muted"
              }`}
            >
              {rubric.label}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
