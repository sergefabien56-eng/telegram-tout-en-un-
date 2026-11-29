import { NextRequest, NextResponse } from "next/server";

/**
 * Middleware : redirections de commodité **et** en-têtes de sécurité.
 *
 * La vérification réelle de session reste côté serveur (données de base),
 * jamais dans le middleware (secret non disponible en edge).
 */

/**
 * Origines autorisées à **encadrer** l'application.
 *
 * `Content-Security-Policy: frame-ancestors` est le standard moderne : il
 * remplace `X-Frame-Options` (que les navigateurs déprécient) et permet
 * d'énoncer explicitement les origines autorisées.
 *
 * - `self` : l'application peut être encadrée par elle-même ;
 * - `https://*.e2b.app` : les aperçus de la plateforme de développement
 *   (l'aperçu affiche l'application dans une iframe) ;
 * - `https://*.arena.ai` : l'interface qui héberge ces aperçus ;
 * - `https://*.onrender.com` : le déploiement public.
 *
 * Tout autre site est refusé : la protection contre le clickjacking reste
 * en place. La liste est surchargeable par `FRAME_ANCESTORS` (espaces
 * séparés), pour un déploiement qui impose ses propres origines.
 */
const FRAME_ANCESTORS_SURCHARGE = (process.env.FRAME_ANCESTORS ?? "").trim();

const FRAME_ANCESTORS = FRAME_ANCESTORS_SURCHARGE
  ? FRAME_ANCESTORS_SURCHARGE.split(/\s+/)
  : [
      "'self'",
      "https://*.e2b.app",
      "https://*.arena.ai",
      "https://arena.ai",
      "https://*.onrender.com",
    ];

const PUBLIC_PATHS = ["/", "/login", "/register", "/forgot-password", "/reset-password"];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get("teu_session")?.value);

  if (pathname.startsWith("/dashboard") && !hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if ((pathname === "/login" || pathname === "/register") && hasSession) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  const response = NextResponse.next();

  // L'application peut être encadrée par les origines autorisées, et par
  // aucune autre. C'est ce qui permet à l'aperçu de l'afficher dans une
  // iframe, tout en refusant l'encadrement par un site tiers.
  response.headers.set(
    "Content-Security-Policy",
    `frame-ancestors ${FRAME_ANCESTORS.join(" ")}`,
  );

  if (PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/api")) {
    return response;
  }
  return response;
}

export const config = {
  // Toutes les routes **html et API** : l'en-tête d'encadrement doit
  // être posé partout. Les fichiers statiques sont exclus : ils n'ont pas
  // besoin de la politique, et le middleware ne doit pas les ralentir.
  matcher: ["/:path((?!_next/static|_next/image|favicon.ico).*)"],
};
