"use client";

import {
  Bell,
  ChevronDown,
  ChevronLeft,
  LayoutDashboard,
  MoreHorizontal,
  ShieldCheck,
  Store,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { navIcon } from "@/components/nav-icons";
import { NavRubricPreview } from "@/components/nav-rubric-preview";
import { Modal } from "@/components/modal";
import { OrderAlertsBell } from "@/components/order-alerts-bell";
import {
  activeNavItem,
  NAV_ITEMS,
  visibleNavFamilies,
  type NavItem,
} from "@/navigation.config";
import { ThemeSync } from "@/components/theme-sync";
import type { ThemeName } from "@/lib/theme";

type MiniAppShellProps = {
  user: { fullName: string; email: string };
  shops: { id: string; name: string; role: string }[];
  /** Permissions calculées côté serveur : le « Plus » n'affiche que du réel. */
  permissions: string[];
  /** Boutique courante (cookie de sélection) : celle réellement affichée. */
  currentShopId?: string | null;
  /** Thème enregistré sur le compte (`null` = aucun choix). */
  theme?: ThemeName | null;
  /** Identifiant du compte : rattache la copie locale du thème à ce compte. */
  owner?: string;
  children: ReactNode;
};

/** Icône de rubrique résolue depuis la table partagée. */
function NavIcon({ name }: { name: string }) {
  const Icon = navIcon(name);
  return <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

/**
 * Coquille Mini App (spec 4.4) : en-tête compact, contenu identique à la
 * version web, navigation basse à 5 accès max + « Plus ».
 */
export function MiniAppShell({
  user,
  shops,
  permissions,
  currentShopId,
  theme = null,
  owner = "",
  children,
}: MiniAppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [shopId, setShopId] = useState(currentShopId ?? shops[0]?.id ?? "");

  // Bouton retour natif Telegram quand il est disponible.
  useEffect(() => {
    const app = window.Telegram?.WebApp as
      { BackButton?: { show: () => void; hide: () => void }; back?: () => void } | undefined;
    if (!app) return;
    if (pathname === "/dashboard") app.BackButton?.hide();
    else app.BackButton?.show();
    return () => app.BackButton?.hide();
  }, [pathname]);

  async function selectShop(value: string) {
    setShopId(value);
    await fetch("/api/shops/select", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shopId: value }),
    });
    router.refresh();
  }

  // Titre de la page courante : la rubrique la plus spécifique (les
  // sous-rubriques portent leur propre intitulé).
  const title =
    activeNavItem(NAV_ITEMS, pathname)?.label ??
    (pathname.startsWith("/boutiques") ? "Boutiques" : "TOUT EN UN");

  const tabs = [
    { key: "dashboard", label: "Accueil", href: "/dashboard", icon: LayoutDashboard },
    { key: "boutiques", label: "Boutiques", href: "/boutiques", icon: Store },
    { key: "alerts", label: "Alertes", href: "/alertes", icon: Bell },
    { key: "securite", label: "Sécurité", href: "/securite", icon: ShieldCheck },
  ];

  // Modules et rubriques : la liste de `navigation.config.ts`, filtrée par les
  // permissions réelles. Rien n'est déclaré ici.
  const allowed = useMemo(() => new Set(permissions), [permissions]);
  // Même regroupement que la barre latérale web : quatre familles, les
  // huit modules inchangés. Les descriptions secondaires et la signature
  // « Centre de contrôle » sont masquées ici : l'écran est étroit.
  const familles = useMemo(() => visibleNavFamilies(allowed), [allowed]);
  const modules = useMemo(
    () => familles.flatMap((entry) => entry.modules),
    [familles],
  );
  const moduleKeys = modules.map((module) => module.key);
  const [openModules, setOpenModules] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const entry of modules) {
      if (entry.items.some((item) => activeNavItem(entry.items, pathname) === item)) {
        initial[entry.key] = true;
      }
    }
    return initial;
  });

  // Rubriques dépliées : même logique que la barre latérale web. Celle qui
  // contient la page courante s'ouvre au premier affichage.
  const [openRubrics, setOpenRubrics] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    const courant = activeNavItem(NAV_ITEMS, pathname);
    for (const mod of modules) {
      for (const rubric of mod.rubrics) {
        if (courant && rubric.views.some((view) => view.key === courant.key)) {
          initial[`${mod.key}:${rubric.key}`] = true;
        }
      }
    }
    return initial;
  });

  function toggleModule(key: string) {
    setOpenModules((previous) => ({ ...previous, [key]: !previous[key] }));
  }

  function toggleRubric(key: string) {
    setOpenRubrics((previous) => ({ ...previous, [key]: !previous[key] }));
  }

  /**
   * Ouvre un module et déplie la rubrique demandée : c'est le chemin court
   * vers une vue depuis l'aperçu d'un module replié.
   */
  function ouvrirRubrique(moduleKey: string, rubricKey: string) {
    setOpenModules((previous) => ({ ...previous, [moduleKey]: true }));
    setOpenRubrics((previous) => ({ ...previous, [`${moduleKey}:${rubricKey}`]: true }));
  }

  /** Tout ouvrir / tout fermer : un seul geste pour tout le menu. */
  function toggleAll() {
    const allOpen = moduleKeys.every((key) => openModules[key]);
    if (allOpen) {
      setOpenModules({});
      setOpenRubrics({});
      return;
    }
    setOpenModules(Object.fromEntries(moduleKeys.map((key) => [key, true])));
    setOpenRubrics(
      Object.fromEntries(
        modules.flatMap((module) =>
          module.rubrics.map((rubric) => [`${module.key}:${rubric.key}`, true]),
        ),
      ),
    );
  }

  /**
   * Rendu d'une vue du menu : lien actif, lien inactif, ou mention
   * « À venir » pour une fonction pas encore développée.
   */
  function rendreVue(item: NavItem, actif: boolean) {
    if (item.soon) {
      return (
        <span
          className="flex items-center gap-2 rounded-md px-2 py-1 text-[13px] text-nav-muted"
          title={`${item.label} · bientôt`}
          aria-label={`${item.label} · bientôt`}
        >
          <NavIcon name={item.icon} />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <span className="badge badge-neutral shrink-0">À venir</span>
        </span>
      );
    }
    return (
      <Link
        href={item.href}
        onClick={() => setMoreOpen(false)}
        aria-current={actif ? "page" : undefined}
        className={`focusable flex items-center gap-2 rounded-md border-l-2 px-2 py-1 text-[13px] ${
          actif
            ? "border-l-nav-marker bg-nav-active-bg font-medium text-nav-active-text"
            : "border-l-transparent text-nav-text hover:bg-nav-surface-hover"
        }`}
      >
        <NavIcon name={item.icon} />
        <span className="min-w-0 truncate">{item.label}</span>
      </Link>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      {/* Le thème du compte fait foi. */}
      <ThemeSync theme={theme} owner={owner} />
      {/* En-tête compact */}
      <header className="sticky top-0 z-20 border-b border-border bg-card">
        <div className="flex items-center gap-2 px-3 py-2">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Retour"
            className="focusable inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-ink"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <Logo className="h-6 w-6" withName={false} />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-night">{title}</span>
          {/* Alertes de commandes : uniquement dans l'application. La Mini App
              n'envoie aucun message Telegram, e-mail ou push. */}
          <OrderAlertsBell compact />
          {shops.length > 0 ? (
            <select
              value={shopId}
              onChange={(event) => selectShop(event.target.value)}
              aria-label="Boutique active"
              className="focusable max-w-[8rem] rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-night"
            >
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-3 pb-24 pt-4">{children}</main>

      {/* Navigation basse : 4 accès + « Plus » */}
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {tabs.map((tab) => {
            const active = pathname === tab.href;
            const Icon = tab.icon;
            return (
              <li key={tab.key}>
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`focusable flex flex-col items-center gap-1 py-2.5 text-[11px] ${
                    active ? "text-primary-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {tab.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              className="focusable flex w-full flex-col items-center gap-1 py-2.5 text-[11px] text-muted hover:text-ink"
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
              Plus
            </button>
          </li>
        </ul>
      </nav>

      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Menu"
        description={`${user.fullName} · ${user.email}`}
      >
        <div className="space-y-3">
          {/* Tout ouvrir / tout fermer : utilisable au clavier (boutons natifs). */}
          <button
            type="button"
            onClick={toggleAll}
            className="focusable w-full rounded-lg border border-border px-3 py-2 text-xs font-medium text-night hover:bg-surface"
          >
            {moduleKeys.every((key) => openModules[key]) ? "Tout fermer" : "Tout ouvrir"}
          </button>

          <nav aria-label="Modules et rubriques" className="space-y-4">
            {familles.map(({ family, modules: familyModules }, index) => (
              <section key={family.key} aria-label={family.label}>
                {index > 0 ? (
                  <div aria-hidden="true" className="my-3 flex items-center gap-2">
                    <span className="h-px flex-1 bg-nav-separator" />
                    <span className="h-1 w-1 rounded-full bg-nav-separator" />
                    <span className="h-px flex-1 bg-nav-separator" />
                  </div>
                ) : null}

                {/* Titre de famille : purement visuel. */}
                <div className="mb-1.5 flex items-center gap-2 px-0.5">
                  <span
                    aria-hidden="true"
                    className="text-[10px] font-semibold tabular-nums tracking-[0.18em] text-nav-marker"
                  >
                    {family.number}
                  </span>
                  <span aria-hidden="true" className="h-px w-3 bg-nav-marker/60" />
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-nav-title">
                    {family.label}
                  </h3>
                </div>

                <div className="space-y-1.5">
                  {familyModules.map((module) => {
                    const isOpen = Boolean(openModules[module.key]);
                    return (
                      <div
                        key={module.key}
                        className="overflow-hidden rounded-lg border border-nav-family-border"
                      >
                        <button
                          type="button"
                          onClick={() => toggleModule(module.key)}
                          aria-expanded={isOpen}
                          aria-controls={`module-${module.key}`}
                          className="focusable flex w-full items-center justify-between gap-2 bg-nav-surface px-3 py-2.5 text-left text-sm font-semibold text-nav-text hover:bg-nav-surface-hover"
                        >
                          <span className="min-w-0 truncate">{module.label}</span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-nav-muted transition-transform ${
                              isOpen ? "rotate-180" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </button>

                        {isOpen ? (
                          <div
                            id={`module-${module.key}`}
                            className="space-y-1 border-t border-nav-separator bg-card p-1.5"
                          >
                            {/* Rubriques : chacune porte ses vues dans un menu déroulant. */}
                            {module.rubrics.map((rubric) => {
                              const rubricKey = `${module.key}:${rubric.key}`;
                              const rubricOpen = Boolean(openRubrics[rubricKey]);
                              const actif = activeNavItem(module.items, pathname);
                              return (
                                <div key={rubric.key}>
                                  <button
                                    type="button"
                                    onClick={() => toggleRubric(rubricKey)}
                                    aria-expanded={rubricOpen}
                                    aria-controls={`rubric-${rubric.key}`}
                                    className="focusable flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-[13px] font-medium text-nav-text hover:bg-nav-surface-hover"
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <NavIcon name={rubric.icon} />
                                      <span className="min-w-0 truncate">{rubric.label}</span>
                                    </span>
                                    <ChevronDown
                                      className={`h-3.5 w-3.5 shrink-0 text-nav-muted transition-transform ${
                                        rubricOpen ? "rotate-180" : ""
                                      }`}
                                      aria-hidden="true"
                                    />
                                  </button>

                                  {rubricOpen ? (
                                    <ul
                                      id={`rubric-${rubric.key}`}
                                      className="mt-0.5 space-y-0.5 border-l border-nav-separator pl-2"
                                    >
                                      {rubric.views.map((view) => (
                                        <li key={view.key}>{rendreVue(view, actif === view)}</li>
                                      ))}
                                    </ul>
                                  ) : null}
                                </div>
                              );
                            })}

                            {/* Vues affichées directement sous le module. */}
                            {module.entries.length > 0 ? (
                              <ul className="space-y-0.5">
                                {module.entries.map((item) => (
                                  <li key={item.key}>
                                    {rendreVue(item, activeNavItem(module.items, pathname) === item)}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        ) : module.rubrics.length > 0 ? (
                          /* Module replié : on annonce ses rubriques, sinon
                             la structure « deux rubriques » resterait
                             invisible. */
                          <NavRubricPreview
                            rubrics={module.rubrics}
                            pathname={pathname}
                            onSelect={(rubricKey) => ouvrirRubrique(module.key, rubricKey)}
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </nav>

          <a
            href="/version-web"
            className="focusable flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-sm text-night hover:bg-surface"
          >
            Ouvrir la version web
            <span className="text-muted">→</span>
          </a>

          <form action="/api/auth/logout" method="post">
            <button
              type="submit"
              className="focusable flex w-full items-center justify-between rounded-lg border border-danger px-3 py-2.5 text-sm font-medium text-danger hover:bg-danger/10"
            >
              Déconnexion
            </button>
          </form>

          <p className="pt-1 text-center text-[11px] text-muted">
            Données partagées avec la version web.
          </p>
        </div>
      </Modal>
    </div>
  );
}
