import type { ReactNode } from "react";

/**
 * Bloc « donnée non disponible ».
 *
 * Quand une information réelle n'est pas lisible, on l'annonce : jamais de
 * zéro fictif, jamais de ligne inventée. Le bloc dit **ce qui manque** et
 * **pourquoi**, pour que le vendeur sache s'il doit agir ou attendre une
 * synchronisation.
 */
export function UnavailableState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-sm font-medium text-night">{title}</p>
      <div className="mt-1 text-sm text-muted">{children}</div>
    </div>
  );
}

/**
 * Rappel de la règle de lecture des quantités.
 *
 * La quantité affichée vient de Jumia ; le prix d'achat, lui, est saisi à la
 * main. Ce rappel rend la distinction visible partout où les deux se
 * croisent.
 */
export function StockOriginNote({
  linked,
  lastReadingAt,
}: {
  /** La boutique est rattachée à Jumia. */
  linked: boolean;
  /** Dernière lecture de stock connue. */
  lastReadingAt: Date | null;
}) {
  return (
    <p className="text-xs text-muted">
      {linked
        ? "Quantités lues chez Jumia"
        : "Boutique non rattachée à Jumia : aucune quantité ne peut être lue"}
      {lastReadingAt
        ? ` · dernier relevé ${new Date(lastReadingAt).toLocaleString("fr-FR")}`
        : " · aucun relevé à ce jour"}
      . Une quantité non relevée s&apos;affiche « — » : elle n&apos;est jamais remplacée par 0.
    </p>
  );
}
