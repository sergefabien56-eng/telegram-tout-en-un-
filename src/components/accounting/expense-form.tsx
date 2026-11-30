"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { currencyLabel, EXPENSE_CATEGORIES } from "@/lib/accounting/types";

type Props = {
  shopId: string;
  /** Devise de la boutique (libellé affiché). */
  currency: string;
  /** Le vendeur a-t-il le droit d'écrire ? */
  canWrite: boolean;
};

/**
 * Saisie d'une dépense.
 *
 * Rien n'est pré-rempli : une dépense est une **donnée saisie** par le
 * vendeur, jamais une valeur déduite. Le formulaire envoie le montant en
 * unités majeures ; la conversion en unités mineures entières est faite par
 * le serveur.
 */
export function ExpenseForm({ shopId, currency, canWrite }: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  if (!canWrite) {
    return (
      <p className="text-sm text-muted">
        Votre rôle sur cette boutique permet de consulter les dépenses, mais pas d&apos;en
        enregistrer. Demandez le rôle <span className="font-medium text-night">accountant</span>{" "}
        pour saisir les dépenses et les achats.
      </p>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setState("saving");
    setMessage(null);

    const payload = {
      label: String(data.get("label") ?? ""),
      category: String(data.get("category") ?? ""),
      amount: Number(String(data.get("amount") ?? "").replace(",", ".")),
      incurredAt: String(data.get("incurredAt") ?? ""),
      supplier: String(data.get("supplier") ?? ""),
      reference: String(data.get("reference") ?? ""),
      note: String(data.get("note") ?? ""),
    };

    try {
      const response = await fetch(`/api/shops/${shopId}/depenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as {
        ok: boolean;
        error?: string;
        details?: string[];
      };
      if (!response.ok || !body.ok) {
        setState("error");
        setMessage(body.error ?? "Enregistrement impossible.");
        return;
      }
      setState("idle");
      setMessage("Dépense enregistrée.");
      form.reset();
      router.refresh();
    } catch {
      setState("error");
      setMessage("Erreur réseau.");
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Intitulé
          <input
            name="label"
            required
            maxLength={160}
            placeholder="Carburant moto de livraison"
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Catégorie
          <select
            name="category"
            required
            defaultValue={EXPENSE_CATEGORIES[0].key}
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          >
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Montant ({currencyLabel(currency)})
          <input
            name="amount"
            required
            type="number"
            min="1"
            step="1"
            inputMode="decimal"
            placeholder="5000"
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Date d&apos;engagement
          <input
            name="incurredAt"
            required
            type="date"
            defaultValue={today}
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Fournisseur (facultatif)
          <input
            name="supplier"
            maxLength={120}
            placeholder="Station Total"
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Référence du justificatif (facultatif)
          <input
            name="reference"
            maxLength={120}
            placeholder="Reçu n° 4521"
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={state === "saving"}
          className="focusable rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
        >
          {state === "saving" ? "Enregistrement…" : "Enregistrer la dépense"}
        </button>
        {message ? (
          <span className={state === "error" ? "text-sm text-danger" : "text-sm text-success"}>
            {message}
          </span>
        ) : null}
      </div>
    </form>
  );
}
