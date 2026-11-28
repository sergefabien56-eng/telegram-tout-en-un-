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
 * MOUVEMENTS — « pourquoi et quand une quantité a changé ».
 *
 * Ce qui est réellement enregistré : la **dernière** quantité lue chez
 * Jumia, et la date de cette lecture. L'historique des variations n'est pas
 * conservé : un mouvement passé n'est donc pas reconstituable, et l'écran le
 * dit au lieu de l'inventer.
 *
 * Cet écran ne modifie **aucune** quantité.
 */
export default async function MouvementsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const resultat = await readStockContext(user.id);

  if (resultat.kind === "sans-boutique") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Mouvements de stock</h1>
        <p className="text-sm text-muted">Aucune boutique accessible.</p>
      </div>
    );
  }

  if (resultat.kind === "permission") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Mouvements de stock</h1>
        <p className="text-sm text-danger">
          Votre rôle sur cette boutique ne permet pas de consulter les mouvements de stock.
        </p>
      </div>
    );
  }

  const { context } = resultat;
  const { shop, rows, known, unknown, lastReadingAt, linked } = context;

  // Fil d'onglets de la rubrique « Gestion du stock ».
  const { tabs } = await catalogTabsFor("/mouvements");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mouvements de stock"
        description="Quand une quantité a été relevée, et par qui. Un mouvement, c'est une variation de stock et sa cause : ici, seule la dernière lecture est conservée."
      />

      <CatalogTabs tabs={tabs} activeHref="/mouvements" label="Gestion du stock">

        <Section
          title="Source des relevés"
          description="Les quantités affichées viennent de Jumia. Ce qu'elles ne viennent pas est écrit noir sur blanc."
        >
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Boutique</dt>
              <dd className="mt-1 text-sm text-night">{shop.name}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Rattachement</dt>
              <dd className="mt-1 text-sm text-night">
                {linked ? (shop.remoteShopName ?? "Jumia") : "Non rattachée à Jumia"}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Dernier relevé</dt>
              <dd className="mt-1 text-sm text-night">{anciennete(lastReadingAt)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Dernière synchronisation</dt>
              <dd className="mt-1 text-sm text-night">{anciennete(shop.lastSyncAt)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-muted">
            Les quantités ci-dessous sont celles lues chez Jumia. Rien n&apos;est saisi à la main
            dans cet écran, et rien n&apos;y est modifié.
          </p>
        </Section>

        <Section
          title="Derniers relevés par déclinaison"
          description="La quantité relevée et le moment du relevé. C'est la seule trace de variation conservée."
        >
          {rows.length === 0 ? (
            <p className="text-sm text-muted" role="status">
              Aucune déclinaison enregistrée. Lancez une synchronisation du catalogue : les
              mouvements apparaissent après la première lecture chez Jumia.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                      <th className="py-2 pr-3">SKU</th>
                      <th className="py-2 pr-3">Produit</th>
                      <th className="py-2 pr-3 text-right">Quantité relevée</th>
                      <th className="py-2 pr-3">Relevé le</th>
                      <th className="py-2 pr-3">Ancienneté</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ variant, productName }) => (
                      <tr key={variant.id} className="border-b border-border last:border-0">
                        <td className="py-2.5 pr-3 font-mono text-xs text-night">
                          {variant.sellerSku ?? "—"}
                        </td>
                        <td className="max-w-[260px] truncate py-2.5 pr-3 text-night" title={productName}>
                          {productName}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-medium text-night">
                          {variant.stockGlobal ?? "—"}
                        </td>
                        <td className="py-2.5 pr-3 text-muted">
                          {variant.stockUpdatedAt
                            ? new Date(variant.stockUpdatedAt).toLocaleString("fr-FR")
                            : "Jamais relevé"}
                        </td>
                        <td className="py-2.5 pr-3 text-muted">{anciennete(variant.stockUpdatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4">
                <StockOriginNote linked={linked} lastReadingAt={lastReadingAt} />
              </div>
            </>
          )}
        </Section>

        <Section
          title="Ce que cet écran ne montre pas"
          description="Les limites sont écrites : une donnée absente reste absente."
        >
          <div className="space-y-3">
            <UnavailableState title="L'historique des variations n'est pas conservé">
              Seule la dernière quantité lue est enregistrée, avec sa date de relevé. L&apos;écart
              entre deux lectures successives n&apos;est pas conservé : l&apos;application ne peut donc
              pas dire « cette quantité a été augmentée de 5 unités le 12 mars ». Aucun historique
              n&apos;est reconstitué ici.
            </UnavailableState>
            <UnavailableState title="La cause d'un mouvement n'est pas enregistrée">
              Une variation peut venir d&apos;une vente, d&apos;une annulation, d&apos;un retour ou d&apos;une
              correction du vendeur : l&apos;API ne distingue pas ces origines, et l&apos;application ne
              les invente pas. Seul le relevé et sa date sont affichés.
            </UnavailableState>
            <p className="text-sm text-muted">
              {known} déclinaison{known > 1 ? "s" : ""} avec une quantité relevée · {unknown}{" "}
              déclinaison{unknown > 1 ? "s" : ""} sans relevé (affichées « — »). Aucun écart n&apos;est
              corrigé automatiquement : un stock ne change que par une lecture de Jumia.
            </p>
          </div>
        </Section>
      </CatalogTabs>
    </div>
  );
}
