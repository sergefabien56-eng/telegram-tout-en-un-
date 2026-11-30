import { redirect } from "next/navigation";
import Link from "next/link";
import { AccountProfileForm } from "@/components/account-profile-form";
import { AccountSessions } from "@/components/account-sessions";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { listAccountSessions, readAccountOverview } from "@/lib/account";
import { listUserPrefs } from "@/lib/notifications";
import {
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_TYPE_LABELS,
  type NotificationChannel,
} from "@/lib/notification-labels";
import { getSessionUser } from "@/lib/session";
import { isThemeName, themeLabel } from "@/lib/theme";

export const dynamic = "force-dynamic";

/**
 * PARAMÈTRES — les réglages **du compte**.
 *
 * Cette page ne duplique aucun réglage : elle rassemble ceux qui existent
 * ailleurs (apparence, notifications, sécurité) avec leur état réel, et
 * accueille les deux réglages qui n'existaient pas encore — le nom affiché
 * et les sessions ouvertes.
 *
 * Elle est accessible à tout utilisateur connecté : ces réglages ne
 * dépendent d'aucun rôle.
 */
export default async function ParametresPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [compte, sessions, prefs] = await Promise.all([
    readAccountOverview(user.id),
    listAccountSessions(user.id),
    listUserPrefs(user.id),
  ]);

  if (!compte) redirect("/login");

  const theme = isThemeName(compte.theme) ? compte.theme : null;

  // Les préférences sont présentées par canal : c'est ainsi qu'on les règle.
  const parCanal = new Map<NotificationChannel, string[]>();
  for (const pref of prefs) {
    if (!pref.enabled) continue;
    const types = parCanal.get(pref.channel) ?? [];
    types.push(NOTIFICATION_TYPE_LABELS[pref.type]);
    parCanal.set(pref.channel, types);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Paramètres"
        description="Les réglages de ton compte. Ils ne concernent que toi : aucun d'eux ne change quoi que ce soit pour les autres utilisateurs."
      />

      <Section
        title="Profil"
        description="Ton nom tel qu'il apparaît dans l'application et sur tes documents."
      >
        <AccountProfileForm initialName={compte.fullName} email={compte.email} />
      </Section>

      <Section
        title="Apparence"
        description="Le rendu de l'interface : bleu nuit, clair ou sombre."
        action={
          <Link
            href="/apparence"
            className="focusable rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-night transition hover:border-primary hover:text-primary-ink"
          >
            Personnaliser
          </Link>
        }
      >
        <p className="text-sm text-night">
          Thème actuel : <span className="font-medium">{theme ? themeLabel(theme) : "Bleu nuit / turquoise (par défaut)"}</span>
        </p>
        <p className="mt-1 text-xs text-muted">
          Ton thème est enregistré sur ton compte : il te suit sur tous tes appareils.
        </p>
      </Section>

      <Section
        title="Notifications"
        description="Les canaux et les types d'alertes que tu reçois."
        action={
          <Link
            href="/notifications"
            className="focusable rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-night transition hover:border-primary hover:text-primary-ink"
          >
            Régler
          </Link>
        }
      >
        {parCanal.size === 0 ? (
          <p className="text-sm text-muted">Toutes les notifications sont désactivées.</p>
        ) : (
          <ul className="space-y-1.5 text-sm text-night">
            {[...parCanal.entries()].map(([canal, types]) => (
              <li key={canal} className="flex flex-wrap items-baseline gap-2">
                <span className="font-medium">{NOTIFICATION_CHANNEL_LABELS[canal]}</span>
                <span className="text-xs text-muted">{types.join(", ")}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Sécurité"
        description="Double authentification et codes de secours."
        action={
          <Link
            href="/securite"
            className="focusable rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-night transition hover:border-primary hover:text-primary-ink"
          >
            Ouvrir
          </Link>
        }
      >
        <p className="text-sm text-night">
          Double authentification :{" "}
          <span className="font-medium">
            {compte.twoFactorEnabled ? "activée" : "désactivée"}
          </span>
        </p>
        <p className="mt-1 text-xs text-muted">
          {compte.twoFactorEnabled
            ? "Un code est demandé à chaque connexion. Tu peux le désactiver si tu le perds."
            : "Seul le mot de passe est demandé à la connexion. Activer la double authentification sécurise ton compte."}
        </p>
      </Section>

      <Section
        title="Sessions actives"
        description="Les navigateurs qui ont encore une session ouverte sur ton compte."
      >
        <AccountSessions
          sessions={sessions.map((session) => ({
            id: session.id,
            ip: session.ip,
            userAgent: session.userAgent,
            createdAt: session.createdAt.toISOString(),
            expiresAt: session.expiresAt.toISOString(),
          }))}
          current={user.sessionId}
        />
      </Section>

      <p className="text-xs text-muted">
        Compte ouvert le {new Date(compte.createdAt).toLocaleDateString("fr-FR")} · dernière
        connexion le{" "}
        {compte.lastLoginAt ? new Date(compte.lastLoginAt).toLocaleString("fr-FR") : "—"}
      </p>
    </div>
  );
}
