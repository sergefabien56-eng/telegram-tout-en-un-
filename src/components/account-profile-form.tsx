"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

/**
 * Formulaire du **nom affiché**.
 *
 * Un seul champ, parce qu'un seul champ agit : le nom apparaît dans le menu
 * du compte (web et Mini App). L'adresse e-mail et le rôle sont lus, pas
 * modifiés — ils identifient le compte et son périmètre.
 */
export function AccountProfileForm({
  initialName,
  email,
}: {
  initialName: string;
  email: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  /** Dernier nom réellement enregistré : c'est lui la référence. */
  const [saved, setSaved] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const changed = name.trim() !== saved && name.trim().length > 0;

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/account/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: name.trim() }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "Enregistrement impossible.");
        return;
      }
      setSaved(name.trim());
      setNotice("Nom enregistré.");
      // Le nom affiché vit dans la coque de l'application : on re-rend la
      // page pour que le menu du compte suive immédiatement.
      router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setSaving(false);
    }
  }, [name, router]);

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
      ) : null}
      {notice ? (
        <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{notice}</p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="account-full-name" className="block text-xs font-medium text-muted">
            Nom affiché
          </label>
          <input
            id="account-full-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            autoComplete="name"
            className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-night outline-none focus:border-primary-ink"
          />
          <p className="mt-1 text-xs text-muted">
            C&apos;est ce nom qui apparaît dans le menu du compte et sur tes documents.
          </p>
        </div>

        <div>
          <span className="block text-xs font-medium text-muted">Adresse e-mail</span>
          <p className="mt-1 rounded-lg border border-dashed border-border bg-surface px-3 py-2.5 text-sm text-muted">
            {email}
          </p>
          <p className="mt-1 text-xs text-muted">
            L&apos;adresse identifie le compte : elle ne se change pas d&apos;ici.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving || !changed}
          className="focusable rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary transition hover:bg-primary-hover disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
        {changed ? (
          <button
            type="button"
            onClick={() => {
              setName(saved);
              setNotice(null);
              setError(null);
            }}
            className="text-sm text-muted transition hover:text-night"
          >
            Annuler
          </button>
        ) : null}
      </div>
    </div>
  );
}
