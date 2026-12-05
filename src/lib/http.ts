import { NextResponse } from "next/server";

/** Réponse JSON standard (messages en français, jamais de secret). */
export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

/**
 * Échec HTTP.
 *
 * `data` permet de rendre compte du résultat métier quand l'échec n'est pas
 * une simple erreur technique (une relecture planifiée qui n'a pas abouti
 * doit **dire** ce qui a échoué, pas seulement « échec »).
 */
export function fail(status: number, message: string, details?: string[], data?: unknown) {
  return NextResponse.json(
    { ok: false, error: message, details, ...(data !== undefined ? { data } : {}) },
    { status },
  );
}

/** Extrait l'adresse IP depuis les en-têtes de la requête. */
export function requestIp(request: Request): string {
  const headers = request.headers;
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() ?? "inconnu";
}

export function requestUserAgent(request: Request): string | null {
  return request.headers.get("user-agent");
}
