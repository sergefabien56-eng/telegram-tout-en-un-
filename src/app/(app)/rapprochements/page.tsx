import { redirect } from "next/navigation";
import { PeriodFilter } from "@/components/accounting/period-filter";
import { SnapshotButton } from "@/components/accounting/snapshot-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi } from "@/components/ui/kpi";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { formatDay, formatInstant } from "@/lib/accounting/format";
import { parsePeriod } from "@/lib/accounting/period";
import { deliveredRevenue } from "@/lib/accounting/prices";
import { compareRevenueCoverage } from "@/lib/accounting/reconciliation";
import {
  availablePeriods,
  computeReconciliation,
  listReconciliationRuns,
} from "@/lib/accounting/reconciliation-store";
import {
  OUTFLOW_STATUS_LABELS,
  PAYOUT_STATUS_LABELS,
  type OutflowStatus,
  type PayoutStatus,
} from "@/lib/accounting/types";
import { getCurrentShop } from "@/lib/current-shop";
import { formatMoney } from "@/lib/money";
import { getShopAccess } from "@/lib/permissions";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const payoutTone: Record<PayoutStatus, "default" | "success" | "warning" | "danger"> = {
  rapproche: "success",
  partiel: "warning",
  surverse: "warning",
  verse_nul: "danger",
  non_verse: "warning",
  cloture_negative: "default",
};

const outflowTone: Record<OutflowStatus, "default" | "success" | "warning" | "danger"> = {
  rapproche: "success",
  partiel: "warning",
  non_rapproche: "danger",
};

/**
 * Vue **Rapprochements** de la gestion comptable.
 *
 * Le rapprochement est **déterministe** : mêmes données, même résultat, et
 * chaque élément indique explicitement s'il est rapproché ou non. Rien n'est
 * rapproché par convenance : les versements Jumia couvrent les sorties de
 * trésorerie selon une règle écrite (premier entrant, premier sorti), et tout
 * ce qui ne peut pas l'être est affiché comme tel.
 */
export default async function RapprochementsPage({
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
        <h1 className="text-2xl font-semibold text-night">Rapprochements</h1>
        <p className="text-sm text-muted">Aucune boutique accessible.</p>
      </div>
    );
  }

  const access = await getShopAccess(user.id, shop.id);
  if (!access?.permissions.has("finance:read")) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-night">Rapprochements</h1>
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

  const [result, periods, runs, orders] = await Promise.all([
    computeReconciliation(shop.id, currency, filter),
    availablePeriods(shop.id),
    listReconciliationRuns(shop.id, 5),
    deliveredRevenue(shop.id, filter),
  ]);

  const coverage = compareRevenueCoverage(result.totals.revenueMinor, orders);
  const lastRun = runs[0] ?? null;
  const fingerprintMatches = lastRun ? lastRun.fingerprint === result.fingerprint : false;

  const unmatchedOutflows = result.outflows.filter((outflow) => outflow.status !== "rapproche");
  const gapStatements = result.statements.filter((statement) => statement.closingGapMinor !== 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rapprochements"
        description={
          <>
            Chaque versement Jumia est confronté aux sorties de trésorerie que vous avez saisies. Le
            calcul est déterministe : mêmes données, même résultat — et chaque élément dit s&apos;il
            est rapproché ou non, et pourquoi.
          </>
        }
      >
        <PeriodFilter periods={periods} value={period?.key ?? null} />
      </PageHeader>

      {lastRun ? (
        <div className="rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <p className="text-night">
            <span className="font-medium">Dernier rapprochement figé</span> le{" "}
            {formatInstant(lastRun.generatedAt)} : {lastRun.matchedCount} élément(s) rapproché(s),{" "}
            {lastRun.unmatchedCount} non rapproché(s) pour{" "}
            {formatMoney(lastRun.unmatchedAmountMinor, currency)}.
          </p>
          <p className="mt-1 text-xs text-muted">
            {fingerprintMatches
              ? "Les données n'ont pas changé depuis ce fige : le rapprochement photographié est toujours conforme."
              : "Les données ont changé depuis ce fige : le rapprochement affiché ci-dessous diffère de la photographie."}
          </p>
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Versements Jumia reçus"
          value={formatMoney(result.totals.inflowMinor, currency)}
          hint="Relevés payés, pour le montant effectivement viré."
        />
        <Kpi
          label="Sorties rapprochées"
          value={
            result.outflows.length === 0
              ? "—"
              : formatMoney(result.totals.coveredMinor, currency)
          }
          tone={result.outflows.length === 0 ? "default" : "success"}
          hint={
            result.outflows.length === 0
              ? "Aucune sortie de trésorerie saisie : rien à rapprocher."
              : `${result.outflows.filter((outflow) => outflow.status === "rapproche").length} sortie(s) couverte(s) par un versement.`
          }
        />
        <Kpi
          label="Sorties non rapprochées"
          value={
            result.outflows.length === 0
              ? "—"
              : formatMoney(result.totals.uncoveredMinor, currency)
          }
          tone={result.totals.uncoveredMinor > 0 ? "warning" : "default"}
          hint={
            result.outflows.length === 0
              ? "Aucune sortie de trésorerie saisie."
              : unmatchedOutflows.length === 0
                ? "Toutes les sorties saisies sont couvertes."
                : `${unmatchedOutflows.length} sortie(s) sans encaissement disponible à cette date.`
          }
        />
        <Kpi
          label="Solde de trésorerie"
          value={formatMoney(result.totals.balanceMinor, currency)}
          tone={result.totals.balanceMinor < 0 ? "danger" : "default"}
          hint="Versements reçus moins sorties saisies, sur la période affichée."
        />
      </section>

      <Section
        title="Relevés Jumia et versements"
        description="Les sous-totaux sont recalculés depuis les colonnes enregistrées, et l'écart avec la clôture publiée est affiché. La clôture de Jumia reste la référence comptable : l'écart est un contrôle, jamais une formule de remplacement."
      >
        {result.statements.length === 0 ? (
          <EmptyState
            title="Aucun relevé sur cette période"
            description="Les relevés Jumia alimentent les encaissements du rapprochement. Synchronisez les finances de la boutique pour les obtenir."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3">Période</th>
                    <th className="py-2 pr-3">Relevé</th>
                    <th className="py-2 pr-3 text-right">CA articles</th>
                    <th className="py-2 pr-3 text-right">Frais</th>
                    <th className="py-2 pr-3 text-right">Remboursements</th>
                    <th className="py-2 pr-3 text-right">Clôture Jumia</th>
                    <th className="py-2 pr-3 text-right">Versement</th>
                    <th className="py-2">État</th>
                  </tr>
                </thead>
                <tbody>
                  {result.statements.map((statement) => (
                    <tr
                      key={statement.statementId}
                      className="border-b border-border last:border-0"
                    >
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted">
                        {formatDay(statement.date)}
                      </td>
                      <td className="py-2.5 pr-3 text-night">
                        {statement.statementNumber}
                        {statement.paymentReference ? (
                          <span className="block text-xs text-muted">
                            Paiement {statement.paymentReference}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-night">
                        {formatMoney(statement.revenueMinor, statement.currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-danger">
                        {formatMoney(statement.feesMinor, statement.currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-muted">
                        {formatMoney(statement.refundsMinor, statement.currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-medium tabular-nums text-night">
                        {formatMoney(statement.closingMinor, statement.currency)}
                        {statement.closingGapMinor !== 0 ? (
                          <span className="block text-xs text-warning">
                            écart {formatMoney(statement.closingGapMinor, statement.currency)}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-night">
                        {statement.payoutMinor === null
                          ? "—"
                          : formatMoney(statement.payoutMinor, statement.currency)}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={
                            payoutTone[statement.payoutStatus] === "success"
                              ? "text-xs font-medium text-success"
                              : payoutTone[statement.payoutStatus] === "danger"
                                ? "text-xs font-medium text-danger"
                                : payoutTone[statement.payoutStatus] === "warning"
                                  ? "text-xs font-medium text-warning"
                                  : "text-xs text-muted"
                          }
                        >
                          {PAYOUT_STATUS_LABELS[statement.payoutStatus]}
                        </span>
                        {statement.payoutGapMinor !== 0 ? (
                          <span className="block text-xs text-muted">
                            non versé {formatMoney(statement.payoutGapMinor, statement.currency)}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-muted">
              Sous-totaux recalculés : CA articles + frais + autres produits, puis + remboursements.
              Les frais de livraison sont déjà compris dans les frais.{" "}
              {gapStatements.length === 0
                ? "Tous les relevés se recomposent exactement à partir des colonnes enregistrées."
                : `${gapStatements.length} relevé(s) sur ${result.statements.length} gardent un écart entre la clôture publiée et cette recomposition : cet écart n'est pas expliqué par les données disponibles, il est signalé tel quel.`}
            </p>
          </>
        )}
      </Section>

      <Section
        title="Rapprochement de trésorerie"
        description="Les versements Jumia sont consommés du plus ancien au plus récent (premier entrant, premier sortant). Chaque sortie indique le relevé qui la couvre."
      >
        {result.outflows.length === 0 ? (
          <EmptyState
            title="Aucune sortie de trésorerie à rapprocher"
            description="Les dépenses et les achats saisis dans les autres onglets apparaissent ici, face aux versements Jumia."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Sortie</th>
                  <th className="py-2 pr-3">Couverte par</th>
                  <th className="py-2 pr-3 text-right">Montant</th>
                  <th className="py-2 pr-3 text-right">Couvert</th>
                  <th className="py-2">État</th>
                </tr>
              </thead>
              <tbody>
                {result.outflows.map((outflow) => (
                  <tr
                    key={`${outflow.kind}-${outflow.id}`}
                    className="border-b border-border last:border-0"
                  >
                    <td className="whitespace-nowrap py-2.5 pr-3 text-muted">
                      {formatDay(outflow.date)}
                    </td>
                    <td className="py-2.5 pr-3 text-night">
                      <span className="text-xs text-muted">
                        {outflow.kind === "depense" ? "Dépense" : "Achat"}
                      </span>
                      <span className="block">{outflow.label}</span>
                      {outflow.detail ? (
                        <span className="block text-xs text-muted">{outflow.detail}</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-muted">
                      {outflow.allocations.length === 0
                        ? "Aucun encaissement disponible"
                        : outflow.allocations
                            .map(
                              (allocation) =>
                                `${allocation.statementNumber} (${formatDay(allocation.date)}, ${formatMoney(allocation.amountMinor, outflow.currency)})`,
                            )
                            .join(" · ")}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-night">
                      {formatMoney(outflow.amountMinor, outflow.currency)}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-night">
                      {formatMoney(outflow.coveredMinor, outflow.currency)}
                      {outflow.uncoveredMinor > 0 ? (
                        <span className="block text-xs text-danger">
                          {formatMoney(outflow.uncoveredMinor, outflow.currency)} non couvert(s)
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={
                          outflowTone[outflow.status] === "success"
                            ? "text-xs font-medium text-success"
                            : outflowTone[outflow.status] === "danger"
                              ? "text-xs font-medium text-danger"
                              : "text-xs font-medium text-warning"
                        }
                      >
                        {OUTFLOW_STATUS_LABELS[outflow.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {result.inflows.length > 0 ? (
          <div className="mt-6">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
              Versements disponibles
            </h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Relevé</th>
                    <th className="py-2 pr-3">Référence de paiement</th>
                    <th className="py-2 pr-3 text-right">Versement</th>
                    <th className="py-2 pr-3 text-right">Affecté</th>
                    <th className="py-2 text-right">Restant</th>
                  </tr>
                </thead>
                <tbody>
                  {result.inflows.map((inflow) => (
                    <tr key={inflow.statementId} className="border-b border-border last:border-0">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted">
                        {formatDay(inflow.date)}
                      </td>
                      <td className="py-2.5 pr-3 text-night">{inflow.statementNumber}</td>
                      <td className="py-2.5 pr-3 text-muted">{inflow.paymentReference ?? "—"}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-night">
                        {formatMoney(inflow.amountMinor, inflow.currency)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-muted">
                        {formatMoney(inflow.allocatedMinor, inflow.currency)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-night">
                        {formatMoney(inflow.remainingMinor, inflow.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Section>

      <Section
        title="Commandes : aucun rapprochement ligne à ligne"
        description="Ce que l'API Jumia permet, et ce qu'elle ne permet pas."
      >
        <p className="text-sm leading-relaxed text-muted">
          L&apos;API des relevés Jumia renvoie un{" "}
          <strong className="text-night">agrégat hebdomadaire</strong> : elle ne contient ni ligne
          de détail, ni référence de commande. La date de création d&apos;une commande n&apos;est
          pas sa date d&apos;imputation comptable. Aucun rapprochement commande ↔ relevé n&apos;est
          donc produit ici : il serait inventé. Ce qui est mesuré, c&apos;est le{" "}
          <strong className="text-night">périmètre</strong> des deux séries.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Kpi
            label="CA articles des relevés"
            value={formatMoney(coverage.jumiaRevenueMinor, currency)}
            hint="Somme du chiffre d'affaires articles des relevés affichés."
          />
          <Kpi
            label="CA des commandes livrées"
            value={formatMoney(coverage.orderRevenueMinor, currency)}
            hint={`${coverage.orderCount} commande(s) livrée(s) dans la période.`}
          />
          <Kpi
            label="Écart de périmètre"
            value={formatMoney(coverage.gapMinor, currency)}
            tone="default"
            hint={coverage.note}
          />
        </div>
      </Section>

      {result.excluded.length > 0 ? (
        <Section
          title="Éléments écartés du rapprochement"
          description="Ces éléments n'entrent pas dans le calcul : ils sont listés avec le motif, jamais silencieusement ignorés."
        >
          <ul className="space-y-2 text-sm">
            {result.excluded.map((element) => (
              <li
                key={`${element.kind}-${element.id}`}
                className="rounded-lg border border-border bg-surface/60 px-3 py-2"
              >
                <span className="font-medium text-night">{element.label}</span>
                <span className="block text-xs text-muted">{element.reason}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section
        title="Figer le rapprochement"
        description="Le fige enregistre une photographie datée du rapprochement, avec l'empreinte des données utilisées. On peut ainsi vérifier plus tard que la photographie correspond encore aux données, ou qu'elles ont bougé depuis."
      >
        <SnapshotButton shopId={shop.id} periode={period?.key ?? null} canWrite={canWrite} />

        {runs.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3">Figé le</th>
                  <th className="py-2 pr-3">Relevés</th>
                  <th className="py-2 pr-3 text-right">Rapprochés</th>
                  <th className="py-2 pr-3 text-right">Non rapprochés</th>
                  <th className="py-2 pr-3 text-right">Montant non couvert</th>
                  <th className="py-2">Empreinte</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id} className="border-b border-border last:border-0">
                    <td className="whitespace-nowrap py-2.5 pr-3 text-muted">
                      {formatInstant(run.generatedAt)}
                    </td>
                    <td className="py-2.5 pr-3 text-night">{run.statementsCount}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-success">
                      {run.matchedCount}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-warning">
                      {run.unmatchedCount}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-night">
                      {formatMoney(run.unmatchedAmountMinor, run.currency)}
                    </td>
                    <td className="py-2.5 font-mono text-xs text-muted">
                      {run.fingerprint.slice(0, 12)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Section>
    </div>
  );
}
