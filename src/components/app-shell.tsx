"use client";

import {
  ChevronDown,
  ChevronsDownUp,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { navIcon } from "@/components/nav-icons";
import { SpaceSearch } from "@/components/space-search";
import { Logo } from "@/components/logo";
import { NotificationsBell } from "@/components/notifications-bell";
import { OrderAlertsBell } from "@/components/order-alerts-bell";
import { QuickActions } from "@/components/quick-actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { ThemeSync } from "@/components/theme-sync";
import type { ThemeName } from "@/lib/theme";
import { applySidebarState, readSidebarState, type SidebarState } from "@/lib/sidebar-state";
import {
  activeNavItem,
  NAV_ITEMS,
  visibleNavFamilies,
  type NavItem,
} from "@/navigation.config";
import { NavRubricPreview } from "@/components/nav-rubric-preview";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

export type ShellShop = { id: string; name: string; role: string };

type AppShellProps = {
  user: { fullName: string; email: string };
  shops: ShellShop[];
  permissions: string[];
  /** Boutique courante (cookie de sélection) : celle réellement affichée. */
  currentShopId?: string | null;
  /** Thème enregistré sur le compte (`null` = aucun choix). */
  theme?: ThemeName | null;
  /** Identifiant du compte : rattache la copie locale du thème à ce compte. */
  owner?: string;
  children: React.ReactNode;
};

/** Séparateur discret entre deux grandes familles : deux traits, un point. */
function FamilySeparator() {
  return (
    <div aria-hidden="true" className="my-4 flex items-center gap-2 px-2">
      <span className="h-px flex-1 bg-nav-separator" />
      <span className="h-1 w-1 rounded-full bg-nav-separator" />
      <span className="h-px flex-1 bg-nav-separator" />
    </div>
  );
}

/**
 * Barre latérale — modules regroupés par famille.
 *
 * Les huit modules et leurs sous-menus sont **inchangés** : mêmes routes,
 * mêmes permissions, un menu déroulant par module, même état actif, mêmes
 * chevrons, même « Tout ouvrir / Tout fermer ». Les familles ne sont que
 * des **titres visuels** : elles ne sont pas cliquables et n'ajoutent
 * aucun niveau de menu.
 *
 * Un module peut en outre regrouper ses vues sous des **rubriques**
 * (« Produits & catalogue », « Gestion du stock ») : la rubrique porte un
 * menu déroulant de vues, et chaque vue garde sa propre page.
 */
function Sidebar({
  permissions,
  open,
  onClose,
}: {
  permissions: Set<string>;
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();

  // Familles et modules réellement visibles (permissions comprises).
  const familles = useMemo(() => visibleNavFamilies(permissions), [permissions]);
  const modules = useMemo(
    () => familles.flatMap((entry) => entry.modules.map((module) => module.key)),
    [familles],
  );

  // La section de la page courante est dépliée au premier affichage. Les
  // sous-rubriques rattachent la page à leur rubrique parente.
  const initialSection = activeNavItem(NAV_ITEMS, pathname)?.section;
  const [expanded, setExpanded] = useState<Record<string, boolean>>(
    initialSection ? { [initialSection]: true } : {},
  );

  // Les rubriques sont dépliées indépendamment des modules : celle qui
  // contient la page courante s'ouvre au premier affichage.
  const initialRubrics = useMemo(() => {
    const courant = activeNavItem(NAV_ITEMS, pathname);
    if (!courant) return {} as Record<string, boolean>;
    const ouverts: Record<string, boolean> = {};
    for (const { modules: familyModules } of familles) {
    for (const mod of familyModules) {
      for (const rubric of mod.rubrics) {
        if (rubric.views.some((view) => view.key === courant.key)) {
          ouverts[`${mod.key}:${rubric.key}`] = true;
        }
      }
    }
    }
    return ouverts;
    // `familles` et `pathname` suffisent : le calcul ne dépend que d'eux.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familles, pathname]);
  const [expandedRubrics, setExpandedRubrics] = useState<Record<string, boolean>>(initialRubrics);

  // Au changement de page, la rubrique qui la contient s'ouvre.
  useEffect(() => {
    setExpandedRubrics((prev) => ({ ...prev, ...initialRubrics }));
  }, [initialRubrics]);

  function toggle(section: string) {
    setExpanded((prev) => ({ ...prev, [section]: !prev[section] }));
  }

  function toggleRubric(key: string) {
    setExpandedRubrics((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  /**
   * Ouvre un module et déplie la rubrique demandée : c'est le chemin court
   * vers une vue depuis l'aperçu d'un module replié.
   */
  function ouvrirRubrique(moduleKey: string, rubricKey: string) {
    setExpanded((prev) => ({ ...prev, [moduleKey]: true }));
    setExpandedRubrics((prev) => ({ ...prev, [`${moduleKey}:${rubricKey}`]: true }));
  }

  /** Ouvre ou ferme tous les modules visibles d'un coup (bouton unique). */
  function toggleAll() {
    const allOpen = modules.length > 0 && modules.every((key) => expanded[key]);
    if (allOpen) {
      setExpanded({});
      setExpandedRubrics({});
      return;
    }
    setExpanded(Object.fromEntries(modules.map((key) => [key, true])));
    setExpandedRubrics(
      Object.fromEntries(
        familles.flatMap(({ modules: familyModules }) =>
          familyModules.flatMap((module) =>
            module.rubrics.map((rubric) => [`${module.key}:${rubric.key}`, true]),
          ),
        ),
      ),
    );
  }

  const tousOuverts = modules.length > 0 && modules.every((key) => expanded[key]);

  /**
   * Rendu d'une vue du menu : lien actif, lien inactif, ou mention
   * « Bientôt » pour une fonction pas encore développée (jamais de lien
   * mort, jamais de donnée simulée).
   */
  function rendreVue(item: NavItem, active: boolean) {
    const Icon = navIcon(item.icon);
    if (item.soon) {
      return (
        <span
          className="teu-rail-center flex items-center gap-2 rounded-md border-l-2 border-transparent py-1 pl-2 pr-1.5 text-[13px] text-nav-muted"
          title={`${item.label} · bientôt`}
          aria-label={`${item.label} · bientôt`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <span className="badge badge-neutral shrink-0 text-[10px]">Bientôt</span>
        </span>
      );
    }
    return (
      <Link
        href={item.href}
        onClick={onClose}
        title={item.label}
        aria-current={active ? "page" : undefined}
        className={`teu-rail-center focusable flex items-center gap-2 rounded-md border-l-2 py-1 pl-2 pr-1.5 text-[13px] transition-colors ${
          active
            ? "border-l-nav-marker bg-nav-active-bg font-medium text-nav-active-text"
            : "border-l-transparent text-nav-text hover:bg-nav-surface-hover"
        }`}
      >
        <Icon
          className={`h-3.5 w-3.5 shrink-0 ${active ? "text-nav-marker" : "text-nav-muted"}`}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
      </Link>
    );
  }

  return (
    <>
      {/* Voile mobile */}
      <div
        className={`fixed inset-0 z-30 bg-night/40 transition-opacity lg:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden="true"
        onClick={onClose}
      />

      <aside
        className={`teu-sidebar fixed inset-y-0 left-0 z-40 flex flex-col border-r border-nav-family-border bg-nav-bg transition-transform lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Navigation principale"
      >
        <div className="flex items-center justify-between gap-2 border-b border-nav-family-border px-4 py-3">
          <Link href="/dashboard" className="focusable flex items-center gap-2" onClick={onClose}>
            <Logo className="h-8 w-8" withName={false} />
            <span className="teu-rail-hide text-sm font-semibold text-night">TOUT EN UN</span>
          </Link>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleAll}
              aria-expanded={tousOuverts}
              title="Ouvrir ou fermer tous les modules"
              className="focusable inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-nav-muted hover:text-nav-text"
            >
              <ChevronsDownUp
                className={`h-4 w-4 ${tousOuverts ? "" : "rotate-180"}`}
                aria-hidden="true"
              />
              <span className="teu-rail-hide">{tousOuverts ? "Tout fermer" : "Tout ouvrir"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le menu"
              className="focusable inline-flex h-9 w-9 items-center justify-center rounded-lg text-nav-muted hover:text-nav-text lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-1">
            {familles.map(({ family, modules: familyModules }, index) => (
              <li key={family.key}>
                {index > 0 ? <FamilySeparator /> : null}

                <div
                  className={
                    family.key === "pilotage"
                      ? "rounded-xl border border-nav-family-border bg-nav-family-bg p-2"
                      : ""
                  }
                >
                  {/* Titre de famille : purement visuel, jamais cliquable. */}
                  <div className="px-2 pb-1 pt-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="text-[10px] font-semibold tabular-nums tracking-[0.18em] text-nav-marker"
                      >
                        {family.number}
                      </span>
                      <span aria-hidden="true" className="h-px w-3 bg-nav-marker/60" />
                      <h2 className="teu-rail-hide text-[11px] font-semibold uppercase tracking-[0.16em] text-nav-title">
                        {family.label}
                      </h2>
                    </div>
                    <p className="teu-rail-hide mt-1 pl-6 text-[11px] leading-tight text-nav-muted">
                      {family.subtitle}
                    </p>
                    {family.signature ? (
                      <p className="teu-rail-hide mt-1.5 hidden pl-6 text-[10px] uppercase tracking-[0.2em] text-nav-marker lg:block">
                        {family.signature}
                      </p>
                    ) : null}
                  </div>

                  <ul className="mt-1 space-y-1">
                    {familyModules.map((module) => {
                      const isOpen = Boolean(expanded[module.key]);
                      const actif = activeNavItem(module.items, pathname);
                      const moduleActive = module.items.some((item) => actif === item);
                      return (
                        <li key={module.key}>
                          <button
                            type="button"
                            onClick={() => toggle(module.key)}
                            aria-expanded={isOpen}
                            aria-controls={`module-${module.key}`}
                            title={module.label}
                            className="focusable flex w-full items-center gap-2 rounded-lg bg-nav-surface px-2.5 py-2 text-sm font-medium text-nav-text transition-colors hover:bg-nav-surface-hover"
                          >
                            <span className="teu-rail-hide min-w-0 flex-1 truncate text-left">
                              {module.label}
                            </span>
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
                              className="mt-1 space-y-0.5 border-l border-nav-separator pl-1.5"
                            >
                              {/* Les rubriques du module : annoncées même repliées. */}
                              {/* Rubriques : chacune porte un menu déroulant de vues. */}
                              {module.rubrics.map((rubric) => {
                                const rubricKey = `${module.key}:${rubric.key}`;
                                const rubricOpen = Boolean(expandedRubrics[rubricKey]);
                                const Icon = navIcon(rubric.icon);
                                const rubricActive = rubric.views.some((view) => actif === view);
                                return (
                                  <div key={rubric.key}>
                                    <button
                                      type="button"
                                      onClick={() => toggleRubric(rubricKey)}
                                      aria-expanded={rubricOpen}
                                      aria-controls={`rubric-${rubric.key}`}
                                      title={rubric.label}
                                      className="focusable flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] font-medium text-nav-text transition-colors hover:bg-nav-surface-hover"
                                    >
                                      <Icon
                                        className="h-3.5 w-3.5 shrink-0 text-nav-muted"
                                        aria-hidden="true"
                                      />
                                      <span className="min-w-0 flex-1 truncate text-left">
                                        {rubric.label}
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
                                        className="mt-0.5 space-y-0.5 border-l border-nav-separator pl-1.5"
                                      >
                                        {rubric.views.map((view) => (
                                          <li key={view.key}>{rendreVue(view, actif === view)}</li>
                                        ))}
                                      </ul>
                                    ) : rubricActive ? (
                                      <p className="mt-0.5 border-l-2 border-l-nav-marker pl-3 text-xs text-nav-muted">
                                        {rubric.views.find((view) => view.href === pathname)?.label}
                                      </p>
                                    ) : null}
                                  </div>
                                );
                              })}

                              {/* Vues affichées directement sous le module. */}
                              {module.entries.length > 0 ? (
                                <ul className="space-y-0.5">
                                  {module.entries.map((item) => (
                                    <li key={item.key}>{rendreVue(item, actif === item)}</li>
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
                          ) : moduleActive ? (
                            <p className="mt-1 border-l-2 border-l-nav-marker pl-3 text-xs text-nav-muted">
                              {module.items.find((item) => item.href === pathname)?.label}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-nav-family-border px-4 py-3">
          <p className="teu-rail-hide text-xs text-nav-muted">Plan gratuit · 0 FCFA</p>
          <p className="teu-rail-hide mt-0.5 text-xs text-nav-muted">
            Données hébergées en Côte d&apos;Ivoire.
          </p>
        </div>
      </aside>
    </>
  );
}

export function AppShell({
  user,
  shops,
  permissions,
  currentShopId,
  theme = null,
  owner = "",
  children,
}: AppShellProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebar, setSidebar] = useState<SidebarState>("open");
  const [userMenu, setUserMenu] = useState(false);
  // La boutique affichée est celle choisie par le vendeur (cookie), sinon la
  // première accessible : sans cela, l'en-tête pouvait annoncer une boutique
  // et la page en montrer une autre.
  const [shopId, setShopId] = useState(currentShopId ?? shops[0]?.id ?? "");
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userMenuTriggerRef = useRef<HTMLButtonElement>(null);

  // Le réglage est posé avant le premier rendu par `SidebarScript` ; on ne fait
  // que reprendre la main pour le bouton.
  useEffect(() => {
    setSidebar(readSidebarState());
  }, []);

  function toggleSidebar() {
    const next: SidebarState = sidebar === "rail" ? "open" : "rail";
    applySidebarState(next);
    setSidebar(next);
  }

  // Fermeture au clic extérieur ou à Échap, avec retour du focus au déclencheur.
  useEffect(() => {
    function close(restore: boolean) {
      setUserMenu(false);
      if (restore) userMenuTriggerRef.current?.focus();
    }
    function onClick(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) close(true);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && userMenu) close(true);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [userMenu]);

  async function selectShop(value: string) {
    setShopId(value);
    await fetch("/api/shops/select", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shopId: value }),
    });
    // `refresh()` relit le cookie côté serveur et re-rend la page : le
    // rechargement complet (avant) faisait perdre la position de scroll et
    // rechargait toutes les ressources.
    router.refresh();
  }

  const permissionSet = new Set(permissions);

  return (
    <div className="min-h-screen bg-surface">
      {/* Le thème du compte fait foi : il est appliqué dès que la page est
          montée (le script inline a déjà évité le « flash »). */}
      <ThemeSync theme={theme} owner={owner} />
      <Sidebar permissions={permissionSet} open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="teu-main">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-card px-4 py-2.5">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Ouvrir le menu"
            className="focusable inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-ink lg:hidden"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          {/* Replier / déployer la barre latérale (bureau uniquement) */}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebar === "rail" ? "Déployer le menu" : "Replier le menu"}
            title={sidebar === "rail" ? "Déployer le menu" : "Replier le menu"}
            aria-pressed={sidebar === "rail"}
            className="focusable hidden h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-ink lg:inline-flex"
          >
            {sidebar === "rail" ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {/* Sélecteur de boutique */}
          <label className="flex items-center gap-2 text-sm text-muted">
            <span className="hidden sm:inline">Boutique</span>
            <select
              value={shopId}
              onChange={(event) => selectShop(event.target.value)}
              className="focusable max-w-[12rem] rounded-lg border border-border bg-surface px-2 py-1.5 text-sm text-night"
            >
              {shops.length === 0 ? <option value="">Aucune boutique</option> : null}
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </select>
          </label>

          <QuickActions />

          {/* Recherche globale : un seul champ, les mêmes résultats partout */}
          <SpaceSearch variant="compact" />

          <NotificationsBell />

          {/* Alertes de commandes Jumia : nouvelle commande, délai de
              préparation, données possiblement incomplètes. In-application
              uniquement : rien n'est envoyé en dehors de l'application. */}
          <OrderAlertsBell />

          <ThemeToggle owner={owner} />

          {/* Menu utilisateur */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              ref={userMenuTriggerRef}
              onClick={() => setUserMenu((value) => !value)}
              aria-label="Menu du compte"
              title={user.email}
              aria-expanded={userMenu}
              aria-haspopup="menu"
              className="focusable inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-night hover:bg-surface"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-100 text-xs font-semibold text-primary-ink">
                {user.fullName.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden sm:inline">{user.fullName.split(" ")[0]}</span>
            </button>

            {userMenu ? (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-56 rounded-xl border border-border bg-card p-2 shadow-lg"
              >
                <p className="px-2 py-1 text-xs text-muted">{user.email}</p>
                {/* POST puis redirection : sans cela le navigateur afficherait le
                    JSON de la réponse à la place de la page de connexion. */}
                <form
                  onSubmit={async (event) => {
                    event.preventDefault();
                    await fetch("/api/auth/logout", { method: "POST" });
                    window.location.href = "/login";
                  }}
                >
                  <button
                    type="submit"
                    role="menuitem"
                    className="focusable flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-danger hover:bg-surface"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Déconnexion
                  </button>
                </form>
              </div>
            ) : null}
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </div>
    </div>
  );
}
