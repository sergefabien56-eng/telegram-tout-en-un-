import { redirect } from "next/navigation";
import { DeleteButton } from "@/components/accounting/delete-button";
import { ExpenseForm } from "@/components/accounting/expense-form";
import { PeriodFilter } from "@/components/accounting/period-filter";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { listExpenses, summarizeExpensesByCategory } from "@/lib/accounting/expenses";
import { formatDay } from "@/lib/accounting/format";
import { parsePeriod } from "@/lib/accounting/period";
import { availablePeriods } from "@/lib/accounting/reconciliation-store";
import { expenseCategoryLabel } from "@/lib/accounting/types";
import { getCurrentShop } from "@/lib/current-shop";
import { formatMoney } from "@/lib/money";
import { getShopAccess } from "@/lib/permissions";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Vue **Dépenses** de la gestion comptable.
 *
 * Les dépenses sont des **sorties de trésorerie saisies par le vendeur** :
 * Jumia ne les connaît pas. Chaque montant affiché vient d'une ligne
 * enregistrée dans la base, jamais d'une estimation.
 */
export default async function DepensesPage({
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
        <h1 className="text-2xl font-semibold text-night">Dépenses</h1>
        <p className="text-sm text-muted">Aucune boutique accessible.</p>
      </div>
    );
  }

  const access = await getShopAccess(user.id, shop.id);
  if (!access?.permissions.has("finance:read")) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Dépenses</h1>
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

  const [rows, categories, periods] = await Promise.all([
    listExpenses(shop.id, filter),
    summarizeExpensesByCategory(shop.id, filter),
    availablePeriods(shop.id),
  ]);

  const totalMinor = rows.reduce((total, row) => total + row.amountMinor, 0);
  const averageMinor = rows.length ? Math.round(totalMinor / rows.length) : 0;
  const largest = rows.reduce<(typeof rows)[number] | null>(
    (best, row) => (best === null || row.amountMinor > best.amountMinor ? row : best),
    null,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dépenses"
        description={
          <>
            Les sorties de trésorerie que vous saisissez. Jumia ne les connaît pas : chaque montant
            vient d&apos;une ligne enregistrée ici. Les versements Jumia qui les couvrent sont
            vérifiés dans l&apos;onglet{" "}
            <span className="font-medium text-night">Rapprochements</span>.
          </>
        }
      >
        <PeriodFilter periods={periods} value={period?.key ?? null} />
      </PageHeader>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Total des dépenses"
          value={rows.length === 0 ? "—" : formatMoney(totalMinor, currency)}
          hint={
            rows.length === 0
              ? "Aucune dépense sur la période : aucun total n'est calculé."
              : period
                ? `${period.label} · ${rows.length} dépense${rows.length > 1 ? "s" : ""}.`
                : `${rows.length} dépense${rows.length > 1 ? "s" : ""} sur toute la période.`
          }
        />
        <Kpi
          label="Dépenses saisies"
          value={rows.length}
          hint="Une dépense = une sortie enregistrée dans la base."
        />
        <Kpi
          label="Dépense moyenne"
          value={rows.length ? formatMoney(averageMinor, currency) : "—"}
          hint={
            rows.length
              ? "Moyenne arithmétique des dépenses de la période."
              : "Aucune dépense sur la période : aucune moyenne à calculer."
          }
        />
        <Kpi
          label="Dépense la plus élevée"
          value={largest ? formatMoney(largest.amountMinor, currency) : "—"}
          hint={
            largest ? `${largest.label} — ${formatDay(largest.incurredAt)}.` : "Aucune dépense."
          }
        />
      </section>

      <Section
        title="Ajouter une dépense"
        description="Le montant est enregistré en unités entières, avec sa devise et sa date d'engagement. La saisie est journalisée."
      >
        <ExpenseForm shopId={shop.id} currency={currency} canWrite={canWrite} />
      </Section>

      {categories.length > 0 ? (
        <Section
          title="Répartition par catégorie"
          description="Le total est réparti sur les seules dépenses de la période affichée."
        >
          <ul className="space-y-2">
            {categories.map((entry) => {
              const share = totalMinor > 0 ? Math.round((entry.totalMinor / totalMinor) * 100) : 0;
              return (
                <li key={entry.category} className="flex items-center gap-3 text-sm">
                  <span className="w-40 shrink-0 truncate text-night">
                    {expenseCategoryLabel(entry.category)}
                  </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface">
                    <span
                      className="block h-full rounded-full bg-primary-600/70"
                      style={{ width: `${share}%` }}
                    />
                  </span>
                  <span className="w-28 shrink-0 text-right tabular-nums text-night">
                    {formatMoney(entry.totalMinor, currency)}
                  </span>
                  <span className="w-12 shrink-0 text-right text-xs text-muted">{share} %</span>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      <Section
        title="Dépenses enregistrées"
        description="Du plus récent au plus ancien. La suppression est définitive et journalisée."
      >
        {rows.length === 0 ? (
          <EmptyState
            title="Aucune dépense sur cette période"
            description="Les dépenses que vous saisissez apparaîtront ici, avec leur date d'engagement. Tant qu'il n'y en a pas, aucun total n'est calculé."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Intitulé</th>
                  <th className="py-2 pr-3">Catégorie</th>
                  <th className="py-2 pr-3">Fournisseur</th>
                  <th className="py-2 pr-3">Référence</th>
                  <th className="py-2 text-right">Montant</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    <td className="whitespace-nowrap py-2.5 pr-3 text-muted">
                      {formatDay(row.incurredAt)}
                    </td>
                    <td className="py-2.5 pr-3 text-night">{row.label}</td>
                    <td className="py-2.5 pr-3 text-muted">{expenseCategoryLabel(row.category)}</td>
                    <td className="py-2.5 pr-3 text-muted">{row.supplier ?? "—"}</td>
                    <td className="py-2.5 pr-3 text-muted">{row.reference ?? "—"}</td>
                    <td className="py-2.5 text-right font-medium tabular-nums text-night">
                      {formatMoney(row.amountMinor, row.currency)}
                    </td>
                    <td className="py-2.5 text-right">
                      {canWrite ? (
                        <DeleteButton
                          url={`/api/shops/${shop.id}/depenses/${row.id}`}
                          label="Supprimer"
                          confirmText={`Supprimer définitivement la dépense « ${row.label} » ?`}
                        />
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
