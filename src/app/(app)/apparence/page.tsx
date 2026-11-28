import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { ThemePicker } from "@/components/theme-picker";
import { isThemeName } from "@/lib/theme";

export const dynamic = "force-dynamic";

/**
 * APPARENCE — le réglage d'affichage, isolé dans sa propre page.
 *
 * Trois thèmes sont proposés : bleu nuit / turquoise (le thème par défaut),
 * clair et sombre. Le choix est enregistré **sur le compte** : il s'applique
 * à tous vos appareils et ne concerne que vous.
 */
export default async function ApparencePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const theme = isThemeName(user.theme) ? user.theme : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Apparence"
        description="Le rendu de l’interface. Ce réglage est lié à votre compte : il vous suit sur tous vos appareils et ne concerne que vous."
      />

      <Section
        title="Thème"
        description="Trois thèmes sont disponibles. Le bleu nuit / turquoise est appliqué par défaut lors de la première ouverture."
      >
        <ThemePicker theme={theme} owner={user.id} />
      </Section>

      <p className="text-xs text-muted">
        Votre thème est enregistré sur votre compte. Il s&apos;applique à vos autres appareils à
        la prochaine ouverture, et ne change jamais l&apos;apparence des autres utilisateurs.
      </p>
    </div>
  );
}
