import type { Metadata } from "next";
import { cookies } from "next/headers";
import { SidebarScript } from "@/components/sidebar-script";
import { ThemeScript } from "@/components/theme-script";
import { THEME_COOKIE } from "@/lib/cookies";
import { getSessionUser } from "@/lib/session";
import { DEFAULT_THEME, isThemeName } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "TOUT EN UN — Business Manager",
    template: "%s · TOUT EN UN",
  },
  description:
    "Gestion commerciale multi-boutiques Jumia — commandes, produits, stocks, finances et MIMI, sur Telegram et sur le web.",
};

/**
 * Coquille racine.
 *
 * Le thème est rendu **côté serveur**, à partir de la préférence du compte
 * (`users.theme`) : la bonne palette est donc présente dès la première
 * peinture, sans « flash ». Le cookie `teu_theme` ne sert que de repli
 * (visiteur anonyme, base momentanément indisponible).
 *
 * Le script inline applique ensuite la même règle côté client, en
 * priorisant toujours la préférence du compte.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Session mémoïsée par requête : la même lecture sert au layout racine
  // (thème) et au layout applicatif (permissions).
  let accountId = "";
  let accountTheme: "night" | "light" | "dark" | null = null;
  try {
    const user = await getSessionUser();
    if (user) {
      accountId = user.id;
      accountTheme = isThemeName(user.theme) ? user.theme : null;
    }
  } catch {
    // Base indisponible : on garde le thème du cookie plutôt que de
    // renvoyer une erreur serveur.
    accountId = "";
    accountTheme = null;
  }

  const cookieTheme = (await cookies()).get(THEME_COOKIE)?.value;
  const theme = accountTheme ?? (isThemeName(cookieTheme) ? cookieTheme : DEFAULT_THEME);
  // Le thème bleu nuit est lui aussi un thème sombre : la classe `dark`
  // reste posée pour les quelques règles `dark:` du projet.
  const sombre = theme === "dark" || theme === "night";

  return (
    <html
      lang="fr"
      suppressHydrationWarning
      data-theme={theme}
      className={sombre ? "dark" : undefined}
    >
      <head>
        <ThemeScript accountTheme={accountTheme} owner={accountId} />
        <SidebarScript />
      </head>
      <body>{children}</body>
    </html>
  );
}
