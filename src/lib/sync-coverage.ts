/**
 * COUVERTURE DE LA COPIE LOCALE — jusqu'à quand la copie est-elle complète ?
 *
 * ## Le problème
 *
 * Le contrôle de cohérence compare la copie locale avec ce que Jumia renvoie
 * **à l'instant de la lecture**. Quand Jumia renvoie une donnée absente de la
 * base, deux lectures sont possibles :
 *
 * 1. la donnée **n'a jamais été enregistrée** — c'est un manque réel ;
 * 2. la donnée **n'a pas encore été relue** — la copie locale est simplement
 *    en retard.
 *
 * Sans distinction, la seconde situation est présentée comme la première :
 * c'est ce qui produisait une **fausse alerte financière** quotidienne («
 * relevé absent de la base ») alors que la donnée existait bel et bien chez
 * Jumia et que la relecture automatique ne l'avait simplement pas encore
 * ramenée.
 *
 * ## La règle
 *
 * Une absence n'est **prouvée** que si la copie locale était **complète**
 * sur la période concernée au moment où la donnée a été créée chez Jumia.
 * Concrètement, il faut que la dernière relecture **complète** ait :
 *
 * - couvert la date de création de la donnée (`windowStart` ≤ date de
 *   création) ;
 * - et ne pas être postérieure à cette date (`at` ≥ date de création).
 *
 * Dans ce cas seulement, l'absence est qualifiée d'anomalie **critique**
 * (`releve_manquant`, `commande_manquante`). Sinon, elle est **explicitement
 * non qualifiée** (`absence_non_qualifiable`) : c'est un retard, pas une
 * donnée manquante.
 *
 * ## Le module est **pur**
 *
 * Aucune base de données, aucun réseau : la logique de qualification est
 * donc testable directement, et les mêmes règles s'appliquent au contrôle
 * quotidien, au diagnostic manuel et aux tests.
 */

/** Domaines dont la copie locale est suivie séparément. */
export type CoverageDomain = "orders" | "statements" | "catalog";

/** Statut d'une tentative de relecture. */
export type CoverageAttemptStatus = "ok" | "partial" | "error";

/**
 * Trace d'un domaine.
 *
 * - `complete` : la **dernière relecture complète réussie**. La copie locale
 *   est complète sur la période `[windowStart, at]`.
 * - `lastAttempt` : la dernière tentative, même en échec. Elle sert à
 *   signaler une panne et à ne pas démarrer d'une conclusion sur une
 *   relecture qui n'a pas abouti.
 */
export type DomainCoverage = {
  complete?: {
    /** Instant de fin de la relecture complète. */
    at: string;
    /** Fenêtre de **création** couverte par cette relecture. */
    windowStart: string;
    /**
     * Fenêtre de **mise à jour** couverte, quand la relecture en a une.
     *
     * `/orders` se lit en deux requêtes : la création, puis la mise à jour.
     * Une commande qui a changé de statut depuis la dernière relecture est
     * donc elle aussi **couverte** : son absence de la copie locale est
     * prouvée, même si elle a été créée bien avant la fenêtre de création.
     */
    updateWindow?: { from: string; to: string };
  };
  lastAttempt?: {
    at: string;
    status: CoverageAttemptStatus;
    reason?: string;
  };
};

/** Couverture complète de la boutique. */
export type SyncCoverage = {
  orders?: DomainCoverage;
  statements?: DomainCoverage;
  catalog?: DomainCoverage;
};

function isoDate(value: Date): string {
  return value.toISOString();
}

function parseInstant(value: unknown): Date | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Lit une couverture depuis sa forme JSONB (colonne `shops.sync_coverage`).
 *
 * Une valeur illisible est treated comme **absente** : on ne prouve jamais
 * une absence avec une trace corrompue.
 */
export function readCoverage(raw: unknown): SyncCoverage {
  if (!raw || typeof raw !== "object") return {};
  const source = raw as Record<string, unknown>;
  const result: SyncCoverage = {};

  for (const domain of ["orders", "statements", "catalog"] as const) {
    const entry = source[domain];
    if (!entry || typeof entry !== "object") continue;
    const domainEntry = entry as Record<string, unknown>;

    const completeRaw = domainEntry.complete;
    const completeAt = parseInstant(
      completeRaw && typeof completeRaw === "object"
        ? (completeRaw as Record<string, unknown>).at
        : undefined,
    );
    const completeStart = parseInstant(
      completeRaw && typeof completeRaw === "object"
        ? (completeRaw as Record<string, unknown>).windowStart
        : undefined,
    );
    const attemptRaw = domainEntry.lastAttempt;
    const attemptAt = parseInstant(
      attemptRaw && typeof attemptRaw === "object"
        ? (attemptRaw as Record<string, unknown>).at
        : undefined,
    );
    const attemptStatus = (() => {
      if (!attemptRaw || typeof attemptRaw !== "object") return null;
      const value = (attemptRaw as Record<string, unknown>).status;
      return value === "ok" || value === "partial" || value === "error" ? value : null;
    })();

    const domainResult: DomainCoverage = {};
    if (completeAt && completeStart) {
      const updateRaw =
        completeRaw && typeof completeRaw === "object"
          ? (completeRaw as Record<string, unknown>).updateWindow
          : undefined;
      const updateFrom = parseInstant(
        updateRaw && typeof updateRaw === "object"
          ? (updateRaw as Record<string, unknown>).from
          : undefined,
      );
      const updateTo = parseInstant(
        updateRaw && typeof updateRaw === "object"
          ? (updateRaw as Record<string, unknown>).to
          : undefined,
      );
      domainResult.complete = {
        at: completeAt.toISOString(),
        windowStart: completeStart.toISOString(),
        ...(updateFrom && updateTo
          ? { updateWindow: { from: updateFrom.toISOString(), to: updateTo.toISOString() } }
          : {}),
      };
    }
    if (attemptAt && attemptStatus) {
      const reasonRaw =
        attemptRaw && typeof attemptRaw === "object"
          ? (attemptRaw as Record<string, unknown>).reason
          : undefined;
      domainResult.lastAttempt = {
        at: attemptAt.toISOString(),
        status: attemptStatus,
        ...(typeof reasonRaw === "string" && reasonRaw ? { reason: reasonRaw } : {}),
      };
    }
    if (domainResult.complete || domainResult.lastAttempt) result[domain] = domainResult;
  }

  return result;
}

/** La dernière relecture complète a-t-elle abouti ? */
export function hasCompleteCoverage(
  coverage: SyncCoverage | undefined,
  domain: CoverageDomain,
): boolean {
  return Boolean(coverage?.[domain]?.complete);
}

/**
 * La copie locale **couvre-elle** cet instant ?
 *
 * Vrai si la dernière relecture complète a couvert la date : la relecture
 * portait sur une fenêtre qui contient cette date, et elle s'est terminée
 * après elle. C'est la condition pour qu'une absence soit **prouvée**.
 */
export function coversInstant(
  coverage: SyncCoverage | undefined,
  domain: CoverageDomain,
  instant: Date | null,
  updatedAt?: Date | null,
): boolean {
  const complete = coverage?.[domain]?.complete;
  if (!complete) return false;
  const at = parseInstant(complete.at);
  const windowStart = parseInstant(complete.windowStart);
  if (!at || !windowStart) return false;
  if (instant && !Number.isNaN(instant.getTime())) {
    if (instant.getTime() >= windowStart.getTime() && instant.getTime() <= at.getTime()) {
      return true;
    }
  }
  // La donnée a pu être relue par la fenêtre de **mise à jour** : elle est
  // alors elle aussi couverte, même si elle est plus ancienne.
  if (updatedAt && !Number.isNaN(updatedAt.getTime()) && complete.updateWindow) {
    const from = parseInstant(complete.updateWindow.from);
    const to = parseInstant(complete.updateWindow.to);
    if (from && to && updatedAt.getTime() >= from.getTime() && updatedAt.getTime() <= to.getTime()) {
      return true;
    }
  }
  return false;
}

/**
 * La dernière tentative a-t-elle échoué ?
 *
 * Une panne de relecture est signalée, mais elle **ne prouve** rien : elle
 * signifie au contraire que la copie locale est peut-être en retard.
 */
export function lastAttemptFailed(
  coverage: SyncCoverage | undefined,
  domain: CoverageDomain,
): { failed: boolean; reason?: string } {
  const attempt = coverage?.[domain]?.lastAttempt;
  if (!attempt) return { failed: false };
  if (attempt.status === "ok") return { failed: false };
  return { failed: true, reason: attempt.reason };
}

/**
 * Trace une tentative de relecture et met à jour la couverture.
 *
 * @param status « ok » = relecture complète ; « partial » = lecture
 *   tronquée (la copie n'est **pas** complète) ; « error » = échec.
 */
export function recordCoverage(
  current: SyncCoverage | undefined,
  params: {
    domain: CoverageDomain;
    status: CoverageAttemptStatus;
    /** Instant de la tentative. */
    at?: Date;
    /** Début de la fenêtre relue (obligatoire si la relecture est complète). */
    windowStart?: Date | null;
    /** Fenêtre de mise à jour relue, quand il y en a une. */
    updateWindow?: { from: Date; to: Date } | null;
    reason?: string;
  },
): SyncCoverage {
  const next: SyncCoverage = { ...(current ?? {}) };
  const domain: DomainCoverage = { ...(next[params.domain] ?? {}) };
  const at = isoDate(params.at ?? new Date());

  if (params.status === "ok" && params.windowStart) {
    domain.complete = {
      at,
      windowStart: isoDate(params.windowStart),
      ...(params.updateWindow
        ? {
            updateWindow: {
              from: isoDate(params.updateWindow.from),
              to: isoDate(params.updateWindow.to),
            },
          }
        : {}),
    };
  }
  domain.lastAttempt = {
    at,
    status: params.status,
    ...(params.reason ? { reason: params.reason.slice(0, 300) } : {}),
  };
  next[params.domain] = domain;
  return next;
}
