"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  /** URL de suppression. */
  url: string;
  /** Intitulé du bouton (l'action décrite). */
  label: string;
  /** Confirmation demandée avant l'action. */
  confirmText?: string;
};

/**
 * Suppression d'une donnée comptable.
 *
 * La suppression est définitive : elle est journalisée côté serveur, avec le
 * contenu supprimé. Le bouton demande confirmation et signale le résultat.
 */
export function DeleteButton({ url, label, confirmText }: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function remove() {
    if (confirmText && !window.confirm(confirmText)) return;
    setState("saving");
    setMessage(null);
    try {
      const response = await fetch(url, { method: "DELETE" });
      const body = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !body.ok) {
        setState("error");
        setMessage(body.error ?? "Suppression impossible.");
        return;
      }
      setState("idle");
      setMessage("Supprimé.");
      router.refresh();
    } catch {
      setState("error");
      setMessage("Erreur réseau.");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={remove}
        disabled={state === "saving"}
        className="focusable rounded-lg border border-border bg-card px-2 py-1 text-xs text-muted hover:border-danger/40 hover:text-danger disabled:opacity-50"
      >
        {state === "saving" ? "…" : label}
      </button>
      {message ? (
        <span className={state === "error" ? "text-xs text-danger" : "text-xs text-success"}>
          {message}
        </span>
      ) : null}
    </span>
  );
}
