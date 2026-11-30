"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { currencyLabel, PURCHASE_STATUSES } from "@/lib/accounting/types";

type Line = {
  description: string;
  quantity: string;
  unitPrice: string;
  sellerSku: string;
};

type Props = {
  shopId: string;
  currency: string;
  canWrite: boolean;
  /** SKU du catalogue, proposés pour rattacher une ligne à une déclinaison. */
  skus: { sku: string; label: string }[];
};

const EMPTY_LINE: Line = { description: "", quantity: "1", unitPrice: "", sellerSku: "" };

/**
 * Saisie d'un achat (bon de commande ou facture fournisseur).
 *
 * Le total n'est jamais saisi : il se calcule à partir des lignes. C'est la
 * ligne qui fait foi — une valeur totale à côté finirait par diverger.
 */
export function PurchaseForm({ shopId, currency, canWrite, skus }: Props) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>([{ ...EMPTY_LINE }]);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  if (!canWrite) {
    return (
      <p className="text-sm text-muted">
        Votre rôle sur cette boutique permet de consulter les achats, mais pas d&apos;en
        enregistrer. Demandez le rôle <span className="font-medium text-night">accountant</span>{" "}
        pour saisir les dépenses et les achats.
      </p>
    );
  }

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...patch } : line)),
    );
  }

  function addLine() {
    setLines((current) => [...current, { ...EMPTY_LINE }]);
  }

  function removeLine(index: number) {
    setLines((current) =>
      current.length === 1 ? current : current.filter((_, position) => position !== index),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setState("saving");
    setMessage(null);

    const payload = {
      supplierName: String(data.get("supplierName") ?? ""),
      purchasedAt: String(data.get("purchasedAt") ?? ""),
      reference: String(data.get("reference") ?? ""),
      status: String(data.get("status") ?? "received"),
      note: String(data.get("note") ?? ""),
      lines: lines.map((line) => ({
        description: line.description,
        quantity: Number(line.quantity.replace(",", ".")),
        unitPrice: Number(line.unitPrice.replace(",", ".")),
        sellerSku: line.sellerSku || null,
      })),
    };

    try {
      const response = await fetch(`/api/shops/${shopId}/achats`, {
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
      setMessage("Achat enregistré.");
      form.reset();
      setLines([{ ...EMPTY_LINE }]);
      router.refresh();
    } catch {
      setState("error");
      setMessage("Erreur réseau.");
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const total = lines.reduce(
    (sum, line) =>
      sum +
      (Number(line.quantity.replace(",", ".")) || 0) *
        (Number(line.unitPrice.replace(",", ".")) || 0),
    0,
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Fournisseur
          <input
            name="supplierName"
            required
            maxLength={160}
            placeholder="Grossiste Abidjan"
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Date d&apos;achat
          <input
            name="purchasedAt"
            required
            type="date"
            defaultValue={today}
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Référence (facultatif)
          <input
            name="reference"
            maxLength={120}
            placeholder="Bon de commande n° 12"
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Statut
          <select
            name="status"
            defaultValue="received"
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          >
            {PURCHASE_STATUSES.map((status) => (
              <option key={status.key} value={status.key}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-muted">Lignes de l&apos;achat</legend>
        {lines.map((line, index) => (
          <div
            key={index}
            className="grid gap-2 rounded-lg border border-border bg-surface/60 p-3 sm:grid-cols-12"
          >
            <label className="flex flex-col gap-1 text-xs font-medium text-muted sm:col-span-5">
              Désignation
              <input
                value={line.description}
                onChange={(event) => updateLine(index, { description: event.target.value })}
                required
                maxLength={200}
                placeholder="Sac kraft 30×40"
                className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted sm:col-span-2">
              Quantité
              <input
                value={line.quantity}
                onChange={(event) => updateLine(index, { quantity: event.target.value })}
                required
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted sm:col-span-2">
              Prix d&apos;achat ({currencyLabel(currency)})
              <input
                value={line.unitPrice}
                onChange={(event) => updateLine(index, { unitPrice: event.target.value })}
                required
                type="number"
                min="0"
                step="1"
                inputMode="decimal"
                placeholder="350"
                className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted sm:col-span-2">
              SKU catalogue (facultatif)
              <input
                value={line.sellerSku}
                onChange={(event) => updateLine(index, { sellerSku: event.target.value })}
                list="sku-catalogue"
                maxLength={120}
                placeholder="KS-12-BLK"
                className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
              />
            </label>
            <div className="flex items-end sm:col-span-1">
              <button
                type="button"
                onClick={() => removeLine(index)}
                disabled={lines.length === 1}
                className="focusable w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted hover:bg-surface disabled:opacity-40"
                aria-label={`Retirer la ligne ${index + 1}`}
              >
                Retirer
              </button>
            </div>
          </div>
        ))}

        {skus.length > 0 ? (
          <datalist id="sku-catalogue">
            {skus.map((entry) => (
              <option key={entry.sku} value={entry.sku}>
                {entry.label}
              </option>
            ))}
          </datalist>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={addLine}
            className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night hover:bg-surface"
          >
            Ajouter une ligne
          </button>
          <span className="text-sm text-muted">
            Total calculé : <span className="font-medium text-night">{total}</span>{" "}
            {currencyLabel(currency)}
          </span>
        </div>
      </fieldset>

      <label className="flex flex-col gap-1 text-xs font-medium text-muted">
        Note (facultatif)
        <textarea
          name="note"
          rows={2}
          maxLength={1000}
          className="focusable rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={state === "saving"}
          className="focusable rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
        >
          {state === "saving" ? "Enregistrement…" : "Enregistrer l'achat"}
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
