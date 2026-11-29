# Design System — TOUT EN UN

- **Version** : 0.1 (Phase 0 — cadrage)
- **Date** : 22/11/2026
- **Statut** : À valider
- **Maquettes** : `docs/mockups/` (login, dashboard, commandes, mini app, schéma BDD)

---

## 1. Identité visuelle

| Token | Valeur | Usage |
|---|---|---|
| `night` (bleu nuit) | `#101C39` | Sidebar, titres forts, footer |
| `primary` (bleu) | `#1765F5` | Actions principales, liens, focus |
| `white` | `#FFFFFF` | Fonds clairs, cartes |
| `surface` (gris clair) | `#F5F7FB` | Fonds de page, zones secondaires |
| `border` | `#E3E8F2` | Séparateurs, contours |
| `success` (vert) | `#16A34A` | Statuts positifs, validations |
| `warning` (orange) | `#F59E0B` | Alertes, stocks faibles |
| `danger` (rouge) | `#DC2626` | Erreurs, ruptures, annulations |
| `text` | `#0F172A` | Texte principal |
| `muted` | `#64748B` | Texte secondaire |

### 1.1 Logo (identité officielle)

Le logo « Tout en Un » est **vectoriel** : il n'existe pas de bitmap dans le code applicatif. Le pictogramme est partagé entre l'icône applicative (`src/app/icon.svg`) et le composant React (`src/components/brand-mark.tsx`), tous deux alimentés par la même source de vérité, `src/lib/brand-logo.json`, produite par `scripts/generate-brand-assets.mjs`.

| Élément | Couleur | Valeur |
|---|---|---|
| Pavé (fond arrondi, rayon 91,67 / 1024 ≈ 8,95 %) | bleu nuit | `#0d1a38` |
| Carrés clairs (4) | blanc bleuté | `#ecf2f9` |
| Carré central + bras diagonaux | turquoise | `#22bdc4` |

- **Usage** : `<Logo />` (pictogramme 36 px + signature) ou `<Logo className="h-8 w-8" withName={false} />` quand le libellé est déjà présent à côté (barre latérale, en-tête compact de la Mini App).
- **Fidélité** : le rendu généré a été comparé au fichier officiel à **0,69/255 d'écart absolu moyen par canal** (0,27 %). Le contrôle est reproductible : `node scripts/verify-brand-assets.mjs` (comparaison visuelle dans `docs/captures/29-logo-source-et-rendu.png`).
- **Thème sombre** : le pavé bleu nuit se confond avec les fonds sombres (`#11192C`). Un liseré `white/25` de 1 px, inscrit dans le pavé, le détache du fond sans altérer l'œuvre : `dark:ring-1 dark:ring-inset`.
- **Accessibilité** : le pictogramme est décoratif (`aria-hidden`) quand la signature est visible ; quand il est seul, il porte le nom accessible « Tout en Un » afin que le lien qui l'héberge reste toujours nommable (mode « rail » de la barre latérale).

### 1.2 Contraste (WCAG AA)

| Couple | Ratio | Conclusion |
|---|---|---|
| `#0F172A` sur `#FFFFFF` | > 12:1 | AAA |
| `#FFFFFF` sur `#1765F5` | ≈ 5,2:1 | AA (texte ≥ 14 px gras / 18 px) |
| `#FFFFFF` sur `#101C39` | > 13:1 | AAA |
| `#FFFFFF` sur `#16A34A` | ≈ 3,4:1 | AA grands textes seulement (badges) |
| `#64748B` sur `#FFFFFF` | ≈ 4,8:1 | AA |

> Les boutons « succès » utilisent un texte blanc sur vert **un peu plus foncé** (`#15803D`) si le ratio l'exige. À vérifier en implémentation.

---

## 2. Typographie

- **Police** : **Inter** (fallback : `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`).
- **Échelle** : 12 / 14 / 16 / 18 / 20 / 24 / 30 / 36 px.
- **Graisses** : 400 (texte), 500 (labels), 600 (titres), 700 (titres forts).
- **Hauteur de ligne** : 1,5 (texte), 1,2 (titres).
- **Interlignage et césures** adaptés au français (espaces insécables avant `:` `;` `!` `?`).

---

## 3. Composants (base)

| Composant | Variantes | Notes |
|---|---|---|
| `Button` | `primary` `secondary` `ghost` `danger` `link` | États : hover/active/focus/disabled/loading |
| `Card` | `default` `interactive` | Ombre douce, radius 12 |
| `Badge` | `success` `warning` `danger` `info` `neutral` | Statuts, jamais de fausse donnée |
| `Input` / `Select` / `Textarea` | — | Label visible, message d'erreur, `aria-describedby` |
| `Table` | tri, pagination, vide | Tri côté serveur, pagination bornée |
| `Modal` / `Drawer` | — | Focus piégé, `Esc` pour fermer |
| `Toast` | `success` `error` `info` | Auto-dismiss, `role="status"` |
| `EmptyState` | — | Message + action, **jamais de fausse donnée** |
| `Skeleton` | — | Chargement (pas de spinner partout) |
| `Tabs` / `Breadcrumb` / `Pagination` | — | Navigation clavier |
| `Chart` | barres, courbes | Libellés + unités + période + source |

### 3.1 États de données (règle R1)

| État | Affichage |
|---|---|
| Valeur inconnue | `—` (jamais `0`) |
| Chargement | Skeleton |
| Erreur | Message + action « Réessayer » |
| Aucune donnée | « Aucune donnée sur la période » |
| Fonctionnalité future | « Bientôt disponible » |
| Donnée estimée | Badge « Estimé » + source |
| Donnée officielle | Badge « Officiel » / « Document interne — non officiel » |

---

## 4. Navigation

### 4.1 Fichier unique : `navigation.config.ts`

```ts
export type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: string;        // nom Lucide
  section: "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H";
  permission?: string; // ex. "orders:read"
};

export const NAV_SECTIONS: { key: string; label: string }[] = [
  { key: "A", label: "Tableau de bord" },
  { key: "B", label: "Ventes et commandes" },
  { key: "C", label: "Boutiques et plateformes" },
  { key: "D", label: "Catalogue et stocks" },
  { key: "E", label: "Finances et comptabilité" },
  { key: "F", label: "Analyses et rapports" },
  { key: "G", label: "Automatisation et IA" },
  { key: "H", label: "Administration" },
];

export const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", label: "Tableau de bord", href: "/", icon: "LayoutDashboard", section: "A" },
  { key: "orders", label: "Commandes", href: "/commandes", icon: "ShoppingCart", section: "B", permission: "orders:read" },
  { key: "shops", label: "Boutiques", href: "/boutiques", icon: "Store", section: "C", permission: "shops:read" },
  { key: "products", label: "Produits", href: "/produits", icon: "Package", section: "D", permission: "products:read" },
  { key: "inventory", label: "Stocks", href: "/stocks", icon: "Boxes", section: "D", permission: "inventory:read" },
  { key: "finance", label: "Finances", href: "/finances", icon: "Wallet", section: "E", permission: "finance:read" },
  { key: "reports", label: "Rapports", href: "/rapports", icon: "BarChart3", section: "F", permission: "reports:read" },
  { key: "mimi", label: "MIMI", href: "/mimi", icon: "Sparkles", section: "G", permission: "mimi:use" },
  { key: "admin", label: "Administration", href: "/admin", icon: "Settings", section: "H", permission: "admin:read" },
];
```

Le **même** fichier alimente le menu latéral (desktop), le menu compact (mobile) et la Mini App.

#### 4.1.1 Rubriques de navigation (module → rubrique → vues)

Un module peut regrouper ses vues sous des **rubriques**. Dans le menu, une rubrique est une
**entrée unique** (un lien) : elle mène à la page d'accueil de la rubrique et reste active sur
toutes ses pages. Les vues qu'elle regroupe ne sont **pas** des entrées de menu : elles sont
retrouvées **à l'intérieur de la page**. Il n'existe jamais de troisième niveau de menu
déroulant.

Le module **« Catalogue et stocks »** (section D) est structuré en deux rubriques :

| Rubrique | Présentation dans la page | Vues | Routes | Permission |
|---|---|---|---|---|
| **Produits & catalogue** | **menu déroulant compact** | Produits, Catégories, Prix, Stocks | `/produits`, `/categories`, `/prix`, `/stocks` | `products:read` pour les trois premières, `inventory:read` pour Stocks |
| **Gestion du stock** | **onglets internes** | Mouvements, Entrepôts, Inventaires | `/mouvements`, `/entrepots`, `/inventaires` | `inventory:read` |

Le mode de présentation de chaque rubrique est écrit **une seule fois**, dans
`navigation.config.ts` (`CATALOG_RUBRIQUE_MODES`) : les pages le lisent, elles ne le
redéfinissent pas.

**Menu déroulant compact** (« Produits & catalogue ») :

- un bouton compact porte le nom de la vue affichée ; il ouvre un menu court (les quatre
  vues de la rubrique) ;
- chaque entrée est un **lien vers la vraie page** : le menu ne fabrique aucun écran, il
  mène à la vue réelle, avec son contenu et ses actions ;
- la vue affichée est cochée et marquée `aria-current="page"` ;
- motif ARIA « menu button » : `aria-haspopup="menu"`, `aria-expanded`, `role="menu"`,
  `role="menuitem"` ;
- au clavier : `Entrée` / `Espace` / `↓` ouvrent le menu, `↑` / `↓` parcourent les entrées,
  `Début` / `Fin` vont aux extrémités, `Entrée` ouvre la vue, `Échap` referme le menu et
  rend le focus au bouton ; après un changement de page, le focus revient sur le bouton ;
- le menu **ne déborde jamais** la fenêtre : sa largeur est plafonnée à
  `calc(100vw - 2rem)` et il se recale sur la droite du bouton dès qu'il ne tient pas
  dans l'écran — indispensable dans la fenêtre étroite de la Mini App (390–420 px).

**Onglets internes** (« Gestion du stock ») :

- motif ARIA « tabs » : `role="tablist"`, `role="tab"`, `aria-selected`, `role="tabpanel"` ;
- l'onglet courant porte `aria-selected="true"` et `aria-current="page"` ;
- au clavier, les flèches ← → parcourent les onglets, `Début` / `Fin` vont aux extrémités,
  `Entrée` ouvre l'onglet — le focus lui revient après le changement de page.

Règles communes :

- une rubrique dont aucune vue n'est autorisée est **masquée** ;
- une rubrique reste visible dès qu'**une seule** de ses vues est autorisée : sinon une vue
  deviendrait introuvable ;
- un module dont toutes les vues sont regroupées sous des rubriques n'est **pas** un menu
  déroulant : c'est un **titre**, et ses rubriques sont **toujours visibles** — la structure ne
  dépend d'aucune ouverture préalable ;
- les vues non autorisées ne sont **jamais** proposées : le filtrage se fait côté serveur ;
- la structure est **identique** dans la barre latérale web et dans le tiroir de la Mini App.

Les sept vues restent **distinctes** et ne partagent aucun contenu générique :

| Vue | Ce qu'elle montre | Ce qu'elle ne montre pas |
|---|---|---|
| Produits | catalogue enregistré, ajout d'un produit **depuis Boutiques & plateformes** | — |
| Catégories | arborescence des catégories lues chez Jumia | — |
| Prix | prix de vente et promotion **lus chez Jumia**, prix d'achat **saisi à la main**, marge | un prix d'achat repris de la plateforme |
| Stocks | quantité déclarée, stock faible, dernière synchronisation | un « 0 » pour une quantité jamais relevée |
| Mouvements | dernier relevé par déclinaison et sa date | l'historique des variations, la cause d'un mouvement |
| Entrepôts | emplacement du vendeur, quantités déclarées | les emplacements Jumia Express (non lisibles) |
| Inventaires | quantité enregistrée comparée au comptage physique | un écart jamais appliqué automatiquement |

**Règle de lecture des quantités** : une donnée absente s'affiche `—`, jamais `0`. Les
quantités viennent de Jumia ; seule la saisie manuelle est locale. Un écart d'inventaire n'est
jamais corrigé automatiquement.

### 4.2 Menu latéral (Web desktop)

- Largeur 18 rem (mode « rail » : 4,5 rem, icônes seules), fond `nav-bg`, textes `nav-text`,
  actif surligné `nav-active-bg` / `nav-active-text`.
- **Quatre familles** visuelles (`01` Pilotage · `02` Commerce · `03` Finances & analyses ·
  `04` Système), séparées par un filet discret. Elles ne sont **pas** cliquables et n'ajoutent
  aucun niveau de menu : les huit modules (A–H) restent intacts, filtrés par permission, avec
  leurs sous-rubriques, leurs chevrons et « Tout ouvrir / Tout fermer ».
- En bas : sélecteur de boutique + profil.

### 4.3 Barre supérieure

1. Logo **TOUT EN UN**.
2. **Sélecteur de boutique** (ou « Toutes les boutiques ») — filtre **toutes** les pages côté serveur.
3. **Recherche globale**.
4. **Notifications** (cloche + compteur non lu).
5. **Actions rapides** : « Ajouter une boutique » (action réelle) ; « Nouvelle commande » porte le badge
   « Bientôt disponible » tant que le module Commandes n'est pas branché (règle R1).
6. **Profil** (rôle, déconnexion).

### 4.4 Mini App (Telegram) — implémentée

- **En-tête compact** : bouton retour, logo, titre de la page, sélecteur de boutique.
- **Contenu identique** à la version web (mêmes pages `(app)`, même base).
- **Navigation basse** : 4 accès (Accueil, Boutiques, Alertes, Sécurité) + « Plus ».
- **Feuille « Plus »** : Santé, version web, déconnexion — uniquement des pages qui existent.
- **Thème Telegram** : `themeParams` (fond, surface, texte, indice, lien/bouton) fusionnés dans nos
  jetons CSS ; le schéma clair/sombre de Telegram pilote la classe `.dark`. Les changements de thème
  en cours de session sont suivis (`themeChanged`).
- **Bouton retour natif** : `BackButton` affiché hors Accueil.
- Bascule web ↔ mini : `/version-web` pose `teu_ui=web` ; l'échange `initData` pose `teu_ui=mini`.

### 4.5 Trois thèmes (implémenté)

- **Trois palettes complètes**, pilotées par des variables CSS dans `globals.css` :
  `:root` (clair), `.dark` (sombre) et `[data-theme="night"]` (bleu nuit / turquoise, **défaut**),
  consommées par Tailwind via `rgb(var(--…) / <alpha-value>)`. Le bloc « night » est déclaré
  après `.dark` : à spécificité égale, c'est lui qui l'emporte.
- Le thème bleu nuit est un **vrai troisième thème** (fond `#0A1323`, surfaces `#0E192B`,
  `#142941`, `#172A40`, accent turquoise `#78D9E9`), pas une barre latérale sombre imposée aux
  deux autres modes. La classe `dark` reste posée pour les quelques règles `dark:` du projet
  (logo), car le bleu nuit est lui aussi un thème sombre.
- **Choix explicite** : `ThemeToggle` (en-tête) et `ThemePicker` (page `/apparence`) proposent
  trois cartes radio accessibles. L'ancien choix « système » n'existe plus : il est converti
  en thème explicite pour ne pas changer l'apparence de ceux qui l'utilisaient.
- **Préférence par compte** : le choix est enregistré en base (`users.theme`, migration
  `0020_user_theme`), auditée (`user.theme_changed`) et répliquée dans le cookie `teu_theme`.
  Il ne concerne que l'utilisateur connecté et le suit sur tous ses appareils.
- **Copie locale rattachée** : le navigateur conserve `teu-theme` (valeur) et
  `teu-theme-owner` (compte propriétaire). Une copie locale n'est reprise que si elle est
  « libre » ou si son propriétaire est le compte courant : sur un navigateur partagé, le thème
  de l'un n'hérite jamais à l'autre.
- **Anti-flash** : `ThemeScript` (script inline dans `<head>`) applique le thème **avant** le
  premier rendu, `<html suppressHydrationWarning>`. Le serveur rend déjà la palette du compte ;
  le script applique la **même** règle (préférence du compte prioritaire), jamais une copie
  locale plus ancienne.

### 4.6 Implémentation réelle (Lot 6)

| Élément | Composant | État |
|---|---|---|
| Sidebar desktop | `components/app-shell.tsx` (`Sidebar`) | 8 sections dépliables, filtrées par permission |
| Drawer mobile | `Sidebar` (voile + translation) | < `lg` |
| Barre supérieure | `AppShell` | actions rapides, sélecteur de boutique, recherche, cloche, thème, profil |
| Actions rapides | `components/quick-actions.tsx` | menu + modale (`components/modal.tsx`) ; « Ajouter une boutique » réutilise `ShopCreateForm` |
| Sélecteur de boutique | `POST /api/shops/select` → cookie `teu_shop` | vérifié côté serveur |
| Recherche globale | `components/global-search.tsx` → `GET /api/search` | boutiques accessibles uniquement |
| Notifications | `components/notifications-bell.tsx` + page `/notifications` | historique + préférences |
| État « Bientôt disponible » | badge dans la sidebar | modules non branchés |
| Coquille Mini App | `components/mini-app-shell.tsx` | bottom nav fixe + en-tête compact |
| Thème Telegram | `components/telegram-theme.ts`, `telegram-theme-sync.tsx` | themeParams → variables CSS + classe `.dark` |
| Bascule d'interface | `app/version-web/route.ts` + cookie `teu_ui` | web ↔ Mini App |
| Entrée Mini App | `app/mini-app/page.tsx` | échange initData puis redirection |

> **Honnêteté** : les entrées marquées « Bientôt » restent visibles mais non cliquables.
> Aucune donnée fictive n'est affichée.

### 4.7 Accessibilité (mesurée, pas affirmée)

**Contrastes** — ratios mesurés sur les jetons réels de `globals.css`, vérifiés par un test
automatisé (`src/config/__tests__/contrast.test.ts`) qui relit la feuille de style à chaque
`npm test` et échoue si une paire passe sous 4.5:1 :

| Paire | Clair | Sombre |
|---|---|---|
| texte courant sur carte / surface | 16,7:1 | 16,1:1 |
| texte atténué (`muted`) sur surface | 5,1:1 | 6,6:1 |
| lien / libellé primaire | 5,0:1 | 6,0:1 |
| texte blanc sur bouton primaire | 5,0:1 | 5,4:1 |
| message de statut sur fond teinté 10 % | 6,2:1 (succès) | ≥ 7:1 |

Deux corrections ont été nécessaires : le vert « succès » et le rouge « danger » étaient trop clairs
pour du texte (2,96:1 et 4,13:1) → `#166534` et `#B91C1C`. Le gris atténué est passé de `#64748B`
(4,44:1 sur surface) à `#5B6B82` (5,06:1). En sombre, le primaire de **texte** (`--primary-ink`)
est distinct du primaire de **bouton** (`--primary`), car une seule couleur ne peut pas être lisible
à la fois sur fond sombre et sous du blanc.

**Clavier**
- Anneau de focus visible partout (`.focusable`, `--primary-ink`).
- Boîtes de dialogue : Échap, clic sur le voile, **piège à focus**, focus rendu au déclencheur.
- Menus déroulants (actions rapides, profil) : fermeture au clic extérieur **et** à Échap, focus rendu.
- Navigation basse Mini App : vrais liens avec `aria-current="page"`.

**Autres**
- `prefers-reduced-motion` respecté (globaux).
- Icônes décoratives en `aria-hidden` ; images avec `alt` ; champs avec `label`.
- Audits automatisés en CI : `@axe-core/playwright` (WCAG 2.1 A/AA) via `e2e/accessibilite.spec.ts`.

> **Limite honnête** : les tests d'accessibilité navigateur **n'ont pas pu être exécutés dans
> l'environnement de développement** (pas de navigateur). Les contrastes, eux, sont mesurés
> automatiquement à chaque `npm test`. Le job CI lance les audits axe dès qu'un navigateur est dispo.

---

## 5. Responsive

| Breakpoint | Largeur | Layout |
|---|---|---|
| `sm` | ≥ 640 px | mobile large |
| `md` | ≥ 768 px | tablette |
| `lg` | ≥ 1024 px | desktop (sidebar) |
| `xl` | ≥ 1280 px | desktop large (tableaux denses) |

- Grilles fluides, tableaux avec scroll horizontal sur petit écran.
- Touch targets ≥ 44 px sur mobile.
- Menu latéral escamotable (drawer) sous `lg`.

---

## 6. Accessibilité (WCAG AA)

- Contrastes ≥ 4,5:1 (texte), 3:1 (éléments graphiques).
- **Navigation clavier complète** : focus visible, ordre logique, raccourcis non bloquants.
- Attributs ARIA sur les composants interactifs (modales, menus, onglets, toasts).
- `prefers-reduced-motion` : désactive les animations non essentielles.
- Formulaires : labels associés, erreurs annoncées.
- Langue de l'interface : français (attribut `lang="fr"`).

---

## 7. Icônes

- **Lucide** (style linéaire, cohérent, licence libre).
- Taille par défaut 20 px (16 dans les tableaux, 24 dans la sidebar).
- Jamais d'icône seule sans libellé accessible.

---

## 8. Maquettes (Phase 0)

| Maquette | Fichier |
|---|---|
| Connexion Web | `docs/mockups/login.html` |
| Tableau de bord Web | `docs/mockups/dashboard.html` |
| Commandes | `docs/mockups/commandes.html` |
| Mini App (téléphone) | `docs/mockups/mini-app.html` |
| Schéma base de données | `docs/mockups/database.html` |

Les maquettes sont des **illustrations de présentation** (données factices de démonstration), pas l'application.
