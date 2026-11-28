"use client";

import { Logo } from "@/components/logo";
import { useState, type FormEvent } from "react";
import Link from "next/link";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        details?: string[];
        data?: { requiresTwoFactor?: boolean; challenge?: string };
      };
      if (!response.ok || !payload.ok) {
        setError(payload.details?.[0] ?? payload.error ?? "Connexion impossible.");
        return;
      }
      // 2FA activée : on conserve le défi (5 min) pour la page de vérification.
      if (payload.data?.requiresTwoFactor && payload.data.challenge) {
        window.location.href = `/two-factor?challenge=${encodeURIComponent(
          payload.data.challenge,
        )}`;
        return;
      }
      window.location.href = "/dashboard";
    } catch {
      setError("Erreur réseau. Réessayez.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md">
        <div className="card p-8">
          <div className="flex flex-col items-center gap-2">
            <Logo className="h-10 w-10" />
            <h1 className="text-xl font-semibold text-night">Connexion</h1>
            <p className="text-sm text-muted">Accédez à vos boutiques Jumia.</p>
          </div>

          <form className="mt-6 space-y-4" onSubmit={onSubmit}>
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-night">
                Adresse e-mail
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary-ink focus:ring-2 focus:ring-primary-ink/20"
                placeholder="vous@exemple.ci"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-night">
                Mot de passe
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary-ink focus:ring-2 focus:ring-primary-ink/20"
                placeholder="••••••••"
              />
            </div>

            {error ? (
              <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-on-primary transition hover:bg-primary-hover disabled:opacity-60"
            >
              {loading ? "Connexion…" : "Se connecter"}
            </button>
          </form>

          <div className="mt-6 space-y-2 text-center text-sm text-muted">
            <Link href="/forgot-password" className="block hover:text-primary-ink">
              Mot de passe oublié ?
            </Link>
            <p>
              Pas encore de compte ?{" "}
              <Link href="/register" className="font-medium text-primary-ink hover:underline">
                Créer un compte
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
