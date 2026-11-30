"use client";

import { useCallback, useState } from "react";

/** Session active, telle que renvoyée par l'API. */
export type AccountSessionRow = {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
};

/**
 * Sessions actives — les navigateurs qui ont encore une session ouverte.
 *
 * Le cookie ne contient qu'un jeton opaque : ce qui est affiché ici vient
 * de la base (adresse IP, agent utilisateur, date d'ouverture). Fermer une
 * session coupe l'accès à ce navigateur, immédiatement.
 */
export function AccountSessions({
  sessions,
  current,
}: {
  sessions: AccountSessionRow[];
  current: string;
}) {
  const [rows, setRows] = useState(sessions);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const revoke = useCallback(async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      const response = await fetch(`/api/account/sessions/${id}`, { method: "DELETE" });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "Fermeture impossible.");
        return;
      }
      setRows((prev) => prev.filter((row) => row.id !== id));
    } catch {
      setError("Erreur réseau.");
    } finally {
      setBusy(null);
    }
  }, []);

  if (rows.length === 0) {
    return <p className="text-sm text-muted">Aucune session ouverte.</p>;
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
      ) : null}

      <ul className="divide-y divide-border">
        {rows.map((row) => {
          const isCurrent = row.id === current;
          return (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-night">
                  {describeAgent(row.userAgent)}
                  {isCurrent ? (
                    <span className="ml-2 rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary-700">
                      Cette session
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {row.ip ? `IP ${row.ip} · ` : ""}
                  Ouverte le {formatDate(row.createdAt)} · expire le {formatDate(row.expiresAt)}
                </p>
              </div>

              {isCurrent ? null : (
                <button
                  type="button"
                  onClick={() => revoke(row.id)}
                  disabled={busy === row.id}
                  className="focusable rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-night transition hover:border-danger hover:text-danger disabled:opacity-50"
                >
                  {busy === row.id ? "Fermeture…" : "Fermer cette session"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Décrit l'agent utilisateur en termes lisibles, sans inventer. */
function describeAgent(userAgent: string | null): string {
  if (!userAgent) return "Appareil inconnu";
  if (/Edg\//i.test(userAgent)) return "Microsoft Edge";
  if (/OPR\//i.test(userAgent)) return "Opera";
  if (/Firefox\//i.test(userAgent)) return "Firefox";
  if (/Chrome\//i.test(userAgent)) return "Chrome";
  if (/Safari\//i.test(userAgent)) return "Safari";
  if (/Telegram/i.test(userAgent)) return "Telegram";
  if (/curl|wget|node|axios/i.test(userAgent)) return "Appareil non identifiable";
  return "Appareil inconnu";
}

/** Date lisible, sans fuseau exotique. */
function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
