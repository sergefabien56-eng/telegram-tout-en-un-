import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { StockOriginNote, UnavailableState } from "@/components/stock-view";
import { CatalogTabs } from "@/components/catalog-tabs";
import { catalogTabsFor } from "@/lib/catalog-tabs";
import { getSessionUser } from "@/lib/session";
import { anciennete, readStockContext } from "@/lib/stock-view";

export const dynamic = "force-dynamic";

/**
 * INVENTAIRES — « comptage physique, comparaison avec la quantité
 * enregistrée et traitement contrôlé des écarts ».
 *
 * Ce qui est réellement enregistré : la quantité relevée chez Jumia, par
 * déclinaison, et la date du relevé. Ce qui ne l'est pas : un comptage
 * physique saisi par le vendeur.
 *
 * **Aucun écart n'est corrigé automatiquement.** La comparaison est
 * affichée, pas appliquée : le catalogue n'écrit jamais une quantité sans
 * une validation prévue par le processus métier — et ce processus n'existe
 * pas encore dans l'application.
 */
export default async function InventairesPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const resultat = await readStockContext(user.id);

  if (resultat.kind === "sans-boutique") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Inventaires</h1>
        <p className="text-sm text-muted">Aucune boutique accessible.</p>
      </div>
    );
  }

  if (resultat.kind === "permission") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Inventaires</h1>
        <p className="text-sm text-danger">
          Votre rôle sur cette boutique ne permet pas de consulter les inventaires.
        </p>
      </div>
    );
  }

  const { context } = resultat;
  const { shop, rows, known, unknown, lastReadingAt, linked } = context;

  // Fil d'onglets de la rubrique « Gestion du stock ».
  const { tabs } = await catalogTabsFor("/inventaires");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventaires"
        description="Comparer un comptage physique à la quantité enregistrée. L'écart se constate ici ; il ne se corrige jamais tout seul."
      />

      <CatalogTabs tabs={tabs} activeHref="/inventaires" label="Gestion du stock">

        <Section
          title="État de l'inventaire"
          description="Ce qui est enregistré pour cette boutique, et ce qui manque pour un inventaire complet."
        >
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Boutique</dt>
              <dd className="mt-1 text-sm text-night">{shop.name}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Déclinaisons</dt>
              <dd className="mt-1 text-sm text-night">{rows.length}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Quantité enregistrée</dt>
              <dd className="mt-1 text-sm text-night">
                {known} sur {rows.length}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Dernier relevé</dt>
              <dd className="mt-1 text-sm text-night">{anciennete(lastReadingAt)}</dd>
            </div>
          </dl>
          <div className="mt-4">
            <StockOriginNote linked={linked} lastReadingAt={lastReadingAt} />
          </div>
        </Section>

        <Section
          title="Comparaison avec la quantité enregistrée"
          description="Quantité relevée chez Jumia, comptage physique, écart. Le comptage n'est pas saisi : la colonne reste vide."
        >
          {rows.length === 0 ? (
            <p className="text-sm text-muted" role="status">
              Aucune déclinaison enregistrée : rien à comparer. Lancez une synchronisation du
              catalogue.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3">SKU</th>
                    <th className="py-2 pr-3">Produit</th>
                    <th className="py-2 pr-3 text-right">Quantité enregistrée</th>
                    <th className="py-2 pr-3 text-right">Comptage physique</th>
                    <th className="py-2 pr-3 text-right">Écart</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ variant, productName }) => (
                    <tr key={variant.id} className="border-b border-border last:border-0">
                      <td className="py-2.5 pr-3 font-mono text-xs text-night">
                        {variant.sellerSku ?? "—"}
                      </td>
                      <td className="max-w-[240px] truncate py-2.5 pr-3 text-night" title={productName}>
                        {productName}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-medium text-night">
                        {variant.stockGlobal ?? "—"}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-muted">—</td>
                      <td className="py-2.5 pr-3 text-right text-muted">—</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section
          title="Traitement des écarts"
          description="La règle appliquée : un écart se constate, il ne s'applique pas tout seul."
        >
          <div className="space-y-3">
            <UnavailableState title="Aucun comptage physique n'est enregistré">
              L&apos;application ne saisit pas de comptage : les colonnes « Comptage physique » et
              « Écart » restent vides plutôt que de laisser croire à un inventaire réalisé. La
              quantité enregistrée est celle lue chez Jumia, à la date du relevé.
            </UnavailableState>
            <UnavailableState title="Aucune correction automatique n'est appliquée">
              Même si un écart était constaté, aucune quantité ne serait réécrite par l&apos;application
              : le catalogue n&apos;écrit une quantité que lorsqu&apos;elle est lue chez Jumia. Un
              ajustement issu d&apos;un comptage suppose une validation par le processus métier —
              ce traitement n&apos;existe pas encore, il n&apos;est donc pas simulé.
            </UnavailableState>
            <p className="text-sm text-muted">
              {known} déclinaison{known > 1 ? "s" : ""} avec une quantité enregistrée · {unknown}{" "}
              déclinaison{unknown > 1 ? "s" : ""} sans quantité (affichées « — », jamais 0). L&apos;écran{" "}
              <strong>Stocks</strong> affiche l&apos;état courant du stock ; l&apos;écran{" "}
              <strong>Mouvements</strong> indique quand chaque quantité a été relevée.
            </p>
          </div>
        </Section>
      </CatalogTabs>
    </div>
  );
}
