import { audit } from "@/lib/audit";
import { requireFinanceAccess } from "@/lib/accounting/api";
import { parsePeriod } from "@/lib/accounting/period";
import {
  computeReconciliation,
  listReconciliationRuns,
  saveReconciliationRun,
} from "@/lib/accounting/reconciliation-store";
import { ok, requestIp, requestUserAgent } from "@/lib/http";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/shops/:id/rapprochements — rapprochement **recalculé** sur les
 * données du jour.
 *
 * Le calcul est déterministe : à données identiques, réponse identique. Le
 * paramètre `?periode=AAAA-MM` restreint la période.
 */
export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireFinanceAccess(id, "finance:read");
  if (!access.ok) return access.response;

  const period = parsePeriod(new URL(request.url).searchParams.get("periode"));
  const result = await computeReconciliation(
    id,
    access.shop.currency,
    period ? { from: period.from, toExclusive: period.toExclusive } : undefined,
  );
  const runs = await listReconciliationRuns(id, 5);

  return ok({
    rapprochement: result,
    periode: period?.key ?? null,
    figes: runs.map((run) => ({
      id: run.id,
      fingerprint: run.fingerprint,
      generatedAt: run.generatedAt,
      statementsCount: run.statementsCount,
      matchedCount: run.matchedCount,
      unmatchedCount: run.unmatchedCount,
      unmatchedAmountMinor: run.unmatchedAmountMinor,
      surplusMinor: run.surplusMinor,
    })),
  });
}

/**
 * POST /api/shops/:id/rapprochements — **fige** le rapprochement courant.
 *
 * Le fige enregistre une photographie datée et signée par l'empreinte des
 * données utilisées : on peut ensuite vérifier que la photo correspond encore
 * aux données, ou au contraire qu'elles ont bougé depuis.
 */
export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireFinanceAccess(id, "finance:write");
  if (!access.ok) return access.response;

  const period = parsePeriod(new URL(request.url).searchParams.get("periode"));
  const result = await computeReconciliation(
    id,
    access.shop.currency,
    period ? { from: period.from, toExclusive: period.toExclusive } : undefined,
  );

  const run = await saveReconciliationRun(id, access.userId, result);

  await audit({
    userId: access.userId,
    shopId: id,
    entityType: "reconciliation",
    entityId: run.id,
    action: "accounting.reconciliation_snapshotted",
    result: "success",
    ip: requestIp(request),
    userAgent: requestUserAgent(request),
    metadata: {
      shopId: id,
      fingerprint: run.fingerprint,
      statementsCount: run.statementsCount,
      matchedCount: run.matchedCount,
      unmatchedCount: run.unmatchedCount,
      unmatchedAmountMinor: run.unmatchedAmountMinor,
    },
  });

  return ok(
    {
      fige: {
        id: run.id,
        fingerprint: run.fingerprint,
        generatedAt: run.generatedAt,
        statementsCount: run.statementsCount,
        matchedCount: run.matchedCount,
        unmatchedCount: run.unmatchedCount,
        unmatchedAmountMinor: run.unmatchedAmountMinor,
        surplusMinor: run.surplusMinor,
      },
    },
    { status: 201 },
  );
}
