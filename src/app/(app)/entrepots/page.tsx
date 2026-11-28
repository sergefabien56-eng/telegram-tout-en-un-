import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { StockOriginNote, UnavailableState } from "@/components/stock-view";
import { CatalogTabs } from "@/components/catalog-tabs";
import { catalogTabsFor } from "@/lib/catalog-tabs";
import { getSessionUser } from "@/lib/session";
import { readStockContext } from "@/lib/stock-view";

export const dynamic = "force-dynamic";

/**
 * ENTREPÔTS — « où se trouve le stock ».
 *
 * Ce qui est réellement lisible : la boutique du vendeur (c'est là que le
 * stock est déclaré) et les quantités déclarées. Ce qui ne l'est pas : les
 * emplacements de stock de la plateforme — l'API Vendor Center n'expose ni les
 * entrepôts ni le stock Jumia Express. L'écran le dit plutôt que d'inventer
 * une liste d'emplacements.
 */
export default async function EntrepotsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const resultat = await readStockContext(user.id);

  if (resultat.kind === "sans-boutique") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Entrepôts</h1>
        <p className="text-sm text-muted">Aucune boutique accessible.</p>
      </div>
    );
  }

  if (resultat.kind === "permission") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Entrepôts</h1>
        <p className="text-sm text-danger">
          Votre rôle sur cette boutique ne permet pas de consulter les emplacements de stock.
        </p>
      </div>
    );
  }

  const { context } = resultat;
  const { shop, rows, known, unknown, total, lastReadingAt, linked } = context;

  // Fil d'onglets de la rubrique « Gestion du stock ».
  const { tabs } = await catalogTabsFor("/entrepots");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Entrepôts"
        description="Où se trouve le stock : l'emplacement du vendeur d'abord, les emplacements de la plateforme ensuite — s'ils sont lisibles."
      />

      <CatalogTabs tabs={tabs} activeHref="/entrepots" label="Gestion du stock">

        <Section
          title="Emplacement du vendeur"
          description="Le stock est déclaré sur la boutique : c'est l'emplacement que l'application connaît."
        >
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Boutique</dt>
              <dd className="mt-1 text-sm text-night">{shop.name}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Pays</dt>
              <dd className="mt-1 text-sm text-night">{shop.country ?? "Non renseigné"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Boutique Jumia</dt>
              <dd className="mt-1 text-sm text-night">
                {linked ? (shop.remoteShopName ?? "Rattachée") : "Non rattachée"}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Quantité déclarée</dt>
              <dd className="mt-1 text-sm text-night">
                {total === null ? "—" : total.toLocaleString("fr-FR")}
              </dd>
            </div>
          </dl>
          <div className="mt-4">
            <StockOriginNote linked={linked} lastReadingAt={lastReadingAt} />
          </div>
        </Section>

        <Section
          title="Quantités déclarées par déclinaison"
          description="Le stock que le vendeur a déclaré sur cet emplacement."
        >
          {rows.length === 0 ? (
            <p className="text-sm text-muted" role="status">
              Aucune déclinaison enregistrée : aucun stock déclaré à afficher. Lancez une
              synchronisation du catalogue.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3">SKU</th>
                    <th className="py-2 pr-3">Produit</th>
                    <th className="py-2 pr-3">Emplacement</th>
                    <th className="py-2 pr-3 text-right">Quantité déclarée</th>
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
                      <td className="py-2.5 pr-3 text-muted">{shop.name}</td>
                      <td className="py-2.5 pr-3 text-right font-medium text-night">
                        {variant.stockGlobal ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section
          title="Emplacements de la plateforme (Jumia Express)"
          description="Ce que l'application peut dire — et ce qu'elle ne peut pas."
        >
          <UnavailableState title="Aucun emplacement Jumia Express n'est lisible">
            L&apos;API Vendor Center utilisée par l&apos;application expose le stock d&apos;une boutique
            sous forme d&apos;un <strong>stock global</strong>, sans ventilation par entrepôt. Les
            emplacements de la plateforme (Jumia Express et assimilés) ne sont donc pas
            consultables : aucune liste n&apos;est affichée ici, et aucune quantité n&apos;est attribuée
            à un emplacement qui n&apos;a pas été lu.
          </UnavailableState>
          <p className="mt-4 text-sm text-muted">
            {known} déclinaison{known > 1 ? "s" : ""} avec une quantité déclarée · {unknown}{" "}
            déclinaison{unknown > 1 ? "s" : ""} sans quantité (affichées « — »). L&apos;écran{" "}
            <strong>Stocks</strong> affiche les mêmes quantités : c&apos;est l&apos;état courant du
            stock, ici on parle de l&apos;emplacement.
          </p>
        </Section>
      </CatalogTabs>
    </div>
  );
}
