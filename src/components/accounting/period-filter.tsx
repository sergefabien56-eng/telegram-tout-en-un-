"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef } from "react";

type Props = {
  /** Périodes disponibles (`AAAA-MM`), de la plus récente à la plus ancienne. */
  periods: { key: string; label: string }[];
  /** Période retenue, `null` pour « toutes ». */
  value: string | null;
};

/**
 * Filtre de période de la gestion comptable.
 *
 * L'état vit dans l'URL (`?periode=AAAA-MM`) : la période est partageable, le
 * retour navigateur fonctionne, et la page reste renderable côté serveur.
 */
export function PeriodFilter({ periods, value }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const formRef = useRef<HTMLFormElement>(null);

  function apply(next: string) {
    const params = new URLSearchParams();
    if (next) params.set("periode", next);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <form ref={formRef} method="get" className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs font-medium text-muted">
        Période
        <select
          name="periode"
          defaultValue={value ?? ""}
          onChange={(event) => apply(event.target.value)}
          className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
        >
          <option value="">Toutes les périodes</option>
          {periods.map((period) => (
            <option key={period.key} value={period.key}>
              {period.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night hover:bg-surface"
      >
        Appliquer
      </button>
    </form>
  );
}
