"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  shopId: string;
  /** Période figée (`AAAA-MM`), `null` pour toute la période. */
  periode: string | null;
  /** Le vendeur a-t-il le droit d'écrire ? */
  canWrite: boolean;
};

/**
 * Fige le rapprochement courant.
 *
 * Le fige enregistre une photographie datée du rapprochement, signée par
 * l'empreinte des données utilisées : on peut ensuite vérifier que la photo
 * correspond encore aux données, ou qu'elles ont bougé depuis.
 */
export function SnapshotButton({ shopId, periode, canWrite }: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  if (!canWrite) {
    return (
      <p className="text-sm text-muted">
        Le rapprochement est calculé en lecture seule. Le figer exige le droit d&apos;écrire en
        comptabilité.
      </p>
    );
  }

  async function freeze() {
    setState("saving");
    setMessage(null);
    const query = periode ? `?periode=${encodeURIComponent(periode)}` : "";
    try {
      const response = await fetch(`/api/shops/${shopId}/rapprochements${query}`, {
        method: "POST",
      });
      const body = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !body.ok) {
        setState("error");
        setMessage(body.error ?? "Fige impossible.");
        return;
      }
      setState("idle");
      setMessage("Rapprochement figé.");
      router.refresh();
    } catch {
      setState("error");
      setMessage("Erreur réseau.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={freeze}
        disabled={state === "saving"}
        className="focusable rounded-lg border border-primary-600 px-3 py-2 text-sm font-medium text-primary-600 hover:bg-primary-50 disabled:opacity-50"
      >
        {state === "saving" ? "Fige en cours…" : "Figer le rapprochement"}
      </button>
      {message ? (
        <span className={state === "error" ? "text-sm text-danger" : "text-sm text-success"}>
          {message}
        </span>
      ) : null}
    </div>
  );
}
