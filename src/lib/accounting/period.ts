/**
 * Périodes de la gestion comptable.
 *
 * Une période est toujours exprimée en **mois civil** (`AAAA-MM`) : c'est la
 * granularité que le vendeur utilise pour ses chiffres, et elle évite les
 * bornes floues (un mois commence le 1er et finit avant le 1er du mois
 * suivant).
 */

export type AccountingPeriod = {
  /** Clé `AAAA-MM`. */
  key: string;
  /** Libellé affiché (« novembre 2026 »). */
  label: string;
  /** Début de la période (inclusif, UTC). */
  from: Date;
  /** Fin de la période (exclusive, UTC). */
  toExclusive: Date;
};

const MONTH_LABELS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** Analyse une clé `AAAA-MM`. Retourne `null` si la clé est illisible. */
export function parsePeriod(key: string | null | undefined): AccountingPeriod | null {
  if (!key) return null;
  const match = /^(\d{4})-(\d{2})$/.exec(key.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  if (year < 2000 || year > 2100) return null;
  const from = new Date(Date.UTC(year, month - 1, 1));
  const toExclusive = new Date(Date.UTC(year, month, 1));
  const label = `${MONTH_LABELS[month - 1]} ${year}`;
  return { key, label, from, toExclusive };
}

/** Clé `AAAA-MM` d'un instant. */
export function monthKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/** Liste des mois couverts par une liste de dates, du plus ancien au plus récent. */
export function monthsOf(dates: readonly Date[]): string[] {
  const keys = new Set(dates.map((date) => monthKey(date)));
  return [...keys].sort();
}

/** Libellé lisible d'une clé `AAAA-MM`. */
export function periodLabel(key: string): string {
  return parsePeriod(key)?.label ?? key;
}
