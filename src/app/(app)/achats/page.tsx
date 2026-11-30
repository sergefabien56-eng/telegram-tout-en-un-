import { redirect } from "next/navigation";
import Link from "next/link";
import { DeleteButton } from "@/components/accounting/delete-button";
import { PeriodFilter } from "@/components/accounting/period-filter";
import { PurchaseForm } from "@/components/accounting/purchase-form";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { formatDay } from "@/lib/accounting/format";
import { parsePeriod } from "@/lib/accounting/period";
import { listPurchases } from "@/lib/accounting/purchases";
import {
  costOfSold,
  listVariantPrices,
  summarizePurchasePrices,
  variantMargin,
} from "@/lib/accounting/prices";
import { availablePeriods } from "@/lib/accounting/reconciliation-store";
import { purchaseStatusLabel } from "@/lib/accounting/types";
import { getCurrentShop } from "@/lib/current-shop";
import { formatMoney } from "@/lib/money";
import { getShopAccess } from "@/lib/permissions";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Vue **Achats** de la gestion comptable.
 *
 * Les achats sont saisis : Jumia ne fournit ni bon de commande, ni facture
 * fournisseur. Le total d'un achat se déduit de ses lignes, et le prix
 * d'achat du catalogue reste la référence de coût — tant qu'il manque, la
 * marge n'est **pas** estimée : elle est signalée comme indisponible.
 */
export default async function AchatsPage({
  searchParams,
}: {
  searchParams: Promise<{ periode?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { shop } = await getCurrentShop(user.id);
  if (!shop) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Achats</h1>
        <p className="text-sm text-muted">Aucune boutique accessible.</p>
      </div>
    );
  }

  const access = await getShopAccess(user.id, shop.id);
  if (!access?.permissions.has("finance:read")) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Achats</h1>
        <p className="text-sm text-danger">
          Votre rôle sur cette boutique ne permet pas de consulter la comptabilité.
        </p>
      </div>
    );
  }

  const currency = shop.currency ?? "XOF";
  const canWrite = access.permissions.has("finance:write");
  const params = await searchParams;
  const period = parsePeriod(params.periode);
  const filter = period ? { from: period.from, toExclusive: period.toExclusive } : undefined;

  const [purchases, variants, periods] = await Promise.all([
    listPurchases(shop.id, filter),
    listVariantPrices(shop.id),
    availablePeriods(shop.id),
  ]);

  const priceSummary = summarizePurchasePrices(variants);
  const cost = await costOfSold(shop.id);

  const totalMinor = purchases
    .filter((entry) => entry.purchase.status !== "cancelled")
    .reduce((total, entry) => total + entry.totalMinor, 0);
  const lineCount = purchases.reduce((total, entry) => total + entry.lines.length, 0);
  const skus = variants
    .filter((variant) => variant.sellerSku)
    .map((variant) => ({
      sku: variant.sellerSku as string,
      label: variant.variationName
        ? `${variant.productName} — ${variant.variationName}`
        : variant.productName,
    }));

  const marginBp = priceSummary.marginRateBp;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Achats"
        description={
          <>
            Les bons de commande et factures fournisseurs que vous saisissez. Le total d&apos;un
            achat est calculé à partir de ses lignes ; il n&apos;est jamais saisi à part.
          </>
        }
      >
        <PeriodFilter periods={periods} value={period?.key ?? null} />
      </PageHeader>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Total des achats"
          value={purchases.length === 0 ? "—" : formatMoney(totalMinor, currency)}
          hint={
            purchases.length === 0
              ? "Aucun achat sur la période : aucun total n'est calculé."
              : period
                ? `${period.label} · achats annulés exclus.`
                : "Achats annulés exclus du total."
          }
        />
        <Kpi
          label="Achats saisis"
          value={purchases.length}
          hint={`${lineCount} ligne${lineCount > 1 ? "s" : ""} au total.`}
        />
        <Kpi
          label="Prix d'achat du catalogue"
          value={
            priceSummary.total === 0
              ? "—"
              : `${priceSummary.withPurchasePrice} / ${priceSummary.total}`
          }
          tone={priceSummary.missing > 0 ? "warning" : "success"}
          hint={
            priceSummary.total === 0
              ? "Aucune déclinaison dans le catalogue de cette boutique."
              : priceSummary.missing > 0
                ? `${priceSummary.missing} déclinaison${priceSummary.missing > 1 ? "s" : ""} sans prix d'achat : le coût de revient reste incomplet.`
                : "Toutes les déclinaisons ont un prix d'achat saisi."
          }
        />
        <Kpi
          label="Marge unitaire"
          value={marginBp === null ? "Indisponible" : `${(marginBp / 100).toFixed(1)} %`}
          tone={marginBp === null ? "warning" : "success"}
          hint={
            marginBp === null
              ? `Aucune marge n'est calculable : ${priceSummary.missing} déclinaison(s) sans prix d'achat.`
              : `Moyenne pondérée par le prix de vente, sur ${priceSummary.marginAvailable} déclinaison(s).`
          }
        />
      </section>

      <Section
        title="Ajouter un achat"
        description="Le total se calcule à partir des lignes. Rattacher une ligne à un SKU du catalogue permet de comparer le prix payé au prix d'achat de référence."
      >
        <PurchaseForm shopId={shop.id} currency={currency} canWrite={canWrite} skus={skus} />
      </Section>

      <Section
        title="Achats enregistrés"
        description="Dépliez une ligne pour voir le détail de ses articles."
      >
        {purchases.length === 0 ? (
          <EmptyState
            title="Aucun achat sur cette période"
            description="Les bons de commande et factures que vous saisissez apparaîtront ici. Tant qu'il n'y en a pas, aucun total n'est calculé."
          />
        ) : (
          <ul className="space-y-3">
            {purchases.map((entry) => (
              <li
                key={entry.purchase.id}
                className="rounded-lg border border-border bg-surface/60 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-night">{entry.purchase.supplierName}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatDay(entry.purchase.purchasedAt)}
                      {entry.purchase.reference ? ` · ${entry.purchase.reference}` : ""} ·{" "}
                      {purchaseStatusLabel(entry.purchase.status)} · {entry.lines.length} ligne
                      {entry.lines.length > 1 ? "s" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold tabular-nums text-night">
                      {formatMoney(entry.totalMinor, entry.purchase.currency)}
                    </span>
                    {canWrite ? (
                      <DeleteButton
                        url={`/api/shops/${shop.id}/achats/${entry.purchase.id}`}
                        label="Supprimer"
                        confirmText={`Supprimer définitivement l'achat « ${entry.purchase.supplierName} » ?`}
                      />
                    ) : null}
                  </div>
                </div>

                <details className="mt-3">
                  <summary className="focusable cursor-pointer text-xs font-medium text-primary-600">
                    Détail des lignes
                  </summary>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                          <th className="py-2 pr-3">Désignation</th>
                          <th className="py-2 pr-3">SKU</th>
                          <th className="py-2 pr-3 text-right">Quantité</th>
                          <th className="py-2 pr-3 text-right">Prix d&apos;achat</th>
                          <th className="py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {entry.lines.map((line) => (
                          <tr key={line.id} className="border-b border-border last:border-0">
                            <td className="py-2 pr-3 text-night">{line.description}</td>
                            <td className="py-2 pr-3 text-muted">{line.sellerSku ?? "—"}</td>
                            <td className="py-2 pr-3 text-right tabular-nums text-muted">
                              {line.quantity}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums text-night">
                              {formatMoney(line.unitPriceMinor, line.currency)}
                            </td>
                            <td className="py-2 text-right font-medium tabular-nums text-night">
                              {formatMoney(line.quantity * line.unitPriceMinor, line.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Coût de revient des ventes livrées"
        description="Coût d'achat des articles vendus et livrés, comparé au prix payé par les clients."
      >
        {cost.pricedLines === 0 && cost.unpricedLines === 0 ? (
          <EmptyState
            title="Aucune vente livrée"
            description="Aucun article vendu et livré n'est enregistré pour cette boutique : le coût de revient n'a donc rien à calculer. Aucun chiffre n'est affiché à la place."
          />
        ) : cost.unpricedLines > 0 ? (
          <EmptyState
            title="Coût de revient incomplet"
            description={`${cost.unpricedLines} article(s) vendu(s) et livré(s) n'ont pas de prix d'achat saisi : leur coût manque. La marge globale n'est donc pas publiée. Saisissez les prix d'achat manquants pour la calculer.`}
            action={
              <Link
                href="/prix"
                className="focusable rounded-lg border border-primary-600 px-3 py-2 text-sm font-medium text-primary-600 hover:bg-primary-50"
              >
                Saisir les prix d&apos;achat
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <Kpi
              label="Coût d'achat"
              value={formatMoney(cost.costMinor, currency)}
              hint={`${cost.pricedLines} article(s) vendu(s) et livré(s).`}
            />
            <Kpi
              label="Prix payé par les clients"
              value={formatMoney(cost.revenueMinor, currency)}
              hint="Montants payés des articles livrés."
            />
            <Kpi
              label="Marge brute"
              value={cost.marginRateBp === null ? "—" : `${(cost.marginRateBp / 100).toFixed(1)} %`}
              tone={cost.marginRateBp !== null && cost.marginRateBp < 0 ? "danger" : "success"}
              hint={
                cost.marginRateBp === null
                  ? "Chiffre d'affaires nul sur la période."
                  : `Marge = ${formatMoney(cost.revenueMinor - cost.costMinor, currency)} sur ${formatMoney(cost.revenueMinor, currency)}.`
              }
            />
          </div>
        )}
      </Section>

      <Section
        title="Prix d'achat du catalogue"
        description="Le prix d'achat est une saisie manuelle : il n'est jamais repris de Jumia. Sans lui, ni le coût de revient ni la marge ne sont calculables."
      >
        {variants.length === 0 ? (
          <EmptyState
            title="Aucune déclinaison dans le catalogue"
            description="Synchronisez le catalogue de la boutique pour disposer de ses déclinaisons et y saisir leurs prix d'achat."
          />
        ) : (
          <>
            {priceSummary.missing > 0 ? (
              <p className="mb-4 rounded-lg border border-warning/40 bg-warning/5 px-4 py-3 text-sm text-night">
                <span className="font-medium">
                  {priceSummary.missing} déclinaison{priceSummary.missing > 1 ? "s" : ""} sur{" "}
                  {priceSummary.total} n&apos;ont pas de prix d&apos;achat.
                </span>{" "}
                Tant qu&apos;ils manquent, la marge et le coût de revient restent indisponibles :
                ils ne sont ni estimés, ni remplacés par un zéro.{" "}
                <Link href="/prix" className="font-medium text-primary-600 underline">
                  Saisir les prix d&apos;achat
                </Link>
              </p>
            ) : null}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3">Produit</th>
                    <th className="py-2 pr-3">SKU</th>
                    <th className="py-2 pr-3 text-right">Prix de vente</th>
                    <th className="py-2 pr-3 text-right">Prix d&apos;achat</th>
                    <th className="py-2 text-right">Marge unitaire</th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map((variant) => {
                    const margin = variantMargin(variant);
                    const sale = variant.salePriceMinor ?? variant.priceMinor;
                    return (
                      <tr key={variant.id} className="border-b border-border last:border-0">
                        <td className="py-2.5 pr-3 text-night">
                          {variant.productName}
                          {variant.variationName ? (
                            <span className="block text-xs text-muted">
                              {variant.variationName}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 text-muted">{variant.sellerSku ?? "—"}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-night">
                          {sale === null ? "—" : formatMoney(sale, variant.currency)}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">
                          {variant.purchasePriceMinor === null ? (
                            <span className="badge badge-neutral text-[10px]">Non renseigné</span>
                          ) : (
                            <span className="text-night">
                              {formatMoney(variant.purchasePriceMinor, variant.currency)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {margin === null ? (
                            <span className="text-xs text-muted">Non calculable</span>
                          ) : (
                            <span className={margin < 0 ? "text-danger" : "text-night"}>
                              {formatMoney(margin, variant.currency)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Section>
    </div>
  );
}
