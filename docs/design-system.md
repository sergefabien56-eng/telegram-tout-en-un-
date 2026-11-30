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

La navigation repose sur **trois niveaux** : module → rubrique → vues. Le fichier de
configuration est la **seule** source de vérité : il alimente le menu latéral (desktop),
le tiroir de la Mini App, la page d'accueil publique et les tests.

```ts
export type NavSection = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H";

/** Une vue : une page réelle, avec sa route et son contrôle d'accès. */
export type NavView = {
  key: string;
  label: string;
  href: string;        // peut porter une ancre : "/page#partie"
  permission?: string;
  soon?: boolean;      // fonction non développée : visible, jamais cliquable
};

/** Une rubrique : une entrée de menu, qui mène à une page et regroupe des vues. */
export type NavRubric = {
  key: string;
  label: string;
  href: string;        // page d'accueil de la rubrique
  icon: string;        // nom Lucide
  section: NavSection;
  permission?: string; // "module:action", vérifié côté serveur
  permissions?: string[];
  soon?: boolean;
  views: NavView[];
  paths?: string[];       // chemins rattachés à la rubrique
  pathPrefixes?: string[]; // préfixes rattachés (l'entrée la plus spécifique l'emporte)
};

export const NAV_SECTIONS: { key: NavSection; label: string }[] = [
  { key: "A", label: "Tableau de bord" },
  { key: "B", label: "Ventes & commandes" },
  { key: "C", label: "Boutiques & plateformes" },
  { key: "D", label: "Catalogue & stocks" },
  { key: "E", label: "Finances & comptabilité" },
  { key: "F", label: "Analyses & rapports" },
  { key: "G", label: "Automatisation & IA" },
  { key: "H", label: "Administration" },
];

export const NAV_RUBRICS: Record<NavSection, NavRubric[]> = { /* A … H */ };
```

Les **libellés des modules portent le `&`** (« Ventes & commandes », « Boutiques & plateformes »,
« Catalogue & stocks », « Finances & comptabilité », « Analyses & rapports »,
« Automatisation & IA ») : c'est le libellé visible, identique partout — barre latérale, tiroir
de la Mini App, page d'accueil.

Une vue n'est **jamais** une entrée de menu : elle est retrouvée à l'intérieur de la page,
par un sélecteur (menu déroulant compact ou onglets internes). Le menu ne fabrique aucun
écran : chaque entrée mène à la **vraie** page, avec son contenu et ses actions.

#### 4.1.1 Résolution d'une page vers sa rubrique

`findRubricForPath(pathname, hash)` centralise la résolution : une page peut être partagée
par deux rubriques (par exemple `/finances`, vue financière et gestion comptable). La
priorité est donnée à la **vue exacte** (route + ancre), puis à la page d'accueil de
rubrique, puis aux `paths` et `pathPrefixes` déclarés.

Les rubriques qui partagent une page sont distinguées par le **hash** : le sélecteur de vues
lit `window.location.hash` (`useHash`, qui suit `hashchange`, `popstate` et la lecture
initiale) et coche la vue correspondante. Une vue « à venir » qui partage l'adresse d'une
autre ne prend jamais la place de la vue réelle.

La même mécanique permet à un lien d'indicateur de viser une **partie précise** d'une page :
« Indicateurs financiers » pointe vers `/dashboard#indicateurs`, et le KPI visé porte cet
`id` (avec une compensation de défilement `scroll-mt-24`) : le clic amène à l'indicateur,
pas seulement à la page.

#### 4.1.2 Rubriques de navigation (module → rubrique → vues)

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

Le module **« Finances et comptabilité »** (section E) suit la même règle : la
rubrique **Gestion comptable** regroupe trois vues et les propose **en onglets
internes**, comme la gestion du stock.

| Rubrique | Présentation dans la page | Vues | Routes | Permission |
|---|---|---|---|---|
| **Vue financière** | **menu déroulant compact** | Vue financière, Relevés Jumia | `/finances`, `/finances#releves` | `finance:read` |
| **Gestion comptable** | **onglets internes** | Dépenses, Achats, Rapprochements | `/depenses`, `/achats`, `/rapprochements` | `finance:read` |
| **Exports financiers** | **menu déroulant compact** | Exports financiers | `/finances#export-finances` | `finance:read` |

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
  L'alignement est décidé **à partir de la position du bouton**, jamais à partir de la
  boîte du menu : mesurer le menu pour le replacer créait une boucle (menu aligné à
  droite → il ne déborde plus → on le remet à gauche → il déborde à nouveau), qui
  laissait le menu déborder de quelques pixels dans la Mini App.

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

#### 4.1.3 Les huit modules et leurs rubriques

| Module | Rubriques | Vues regroupées |
|---|---|---|
| **Tableau de bord** | Vue d'ensemble · Activité & alertes · Mon espace | Vue d'ensemble, Indicateurs financiers (`/dashboard#indicateurs`), Performances globales · Activités récentes, Alertes importantes · Recherche dans mon espace, Apparence |
| **Ventes & commandes** | Commandes · Expéditions & retours · Villes & localités | Toutes les commandes, À traiter, Clients · Expédiées, Retours · Villes & localités |
| **Boutiques & plateformes** | Boutiques Jumia · Ajouter un produit · Réseaux sociaux *(à venir)* | Toutes les boutiques, Ajouter une boutique Jumia, Synchronisations · Ajouter un produit · Réseaux sociaux *(à venir)* |
| **Catalogue & stocks** | Produits & catalogue · Gestion du stock | Produits, Catégories, Prix, Stocks · Mouvements, Entrepôts, Inventaires |
| **Finances & comptabilité** | Vue financière · Gestion comptable · Exports financiers | Vue financière, Relevés Jumia · Dépenses, Achats, Rapprochements · Exports financiers |
| **Analyses & rapports** | Rapports · Téléchargements | Tous les rapports, Par boutique, Par produit, Rentabilité · Téléchargements, Exports de commandes |
| **Automatisation & IA** | Assistante MIMI · Automatisations & alertes | Assistante MIMI · Règles *(à venir)*, Tâches planifiées *(à venir)*, Notifications |
| **Administration** | Utilisateurs & accès · Suivi & sécurité · Paramètres *(à venir)* | Utilisateurs, Rôles, Membres de la boutique · Journal d'activité, Système, Diagnostic des boutiques, Sécurité du compte · Paramètres *(à venir)* |

Une rubrique marquée « à venir » reste **visible** mais **jamais cliquable** : elle est
signalée par un badge, sans lien mort et sans donnée simulée. Une rubrique qui partage une
page avec une rubrique réelle est distinguée de l'autre par le **hash** de l'URL.

#### 4.1.4 Correspondance « ancienne vue → nouvelle rubrique »

Aucune fonction n'a été perdue : chaque ancienne entrée de menu se retrouve dans une
rubrique, et son adresse reste **directement accessible**.

| Ancienne entrée | Nouvelle rubrique | Vues | Adresse conservée |
|---|---|---|---|
| Tableau de bord | **Tableau de bord** › Vue d'ensemble | Vue d'ensemble, Indicateurs financiers, Performances globales | `/dashboard`, `/dashboard#indicateurs`, `/performances` |
| Activités | **Tableau de bord** › Activité & alertes | Activités récentes, Alertes importantes | `/activites`, `/alertes` |
| Recherche / Apparence | **Tableau de bord** › Mon espace | Recherche dans mon espace, Apparence | `/recherche`, `/apparence` |
| Commandes | **Ventes & commandes** › Commandes | Toutes les commandes, À traiter, Clients | `/commandes`, `/commandes/a-traiter`, `/commandes/clients` |
| Expédiées / Retours | **Ventes & commandes** › Expéditions & retours | Expédiées, Retours | `/commandes/expediees`, `/commandes/retours` |
| Villes & localités | **Ventes & commandes** › Villes & localités | Villes & localités | `/commandes/villes` |
| Boutiques / Connexions Jumia / Synchronisations / Réglages boutiques | **Boutiques & plateformes** › Boutiques Jumia | Toutes les boutiques, Ajouter une boutique Jumia, Synchronisations | `/boutiques`, `/boutiques/ajouter`, `/boutiques/synchronisations` |
| Ajouter un produit | **Boutiques & plateformes** › Ajouter un produit | Ajouter un produit | `/boutiques/produits/nouveau` |
| Réseau social | **Boutiques & plateformes** › Réseaux sociaux *(à venir)* | Réseaux sociaux | `/boutiques/reseaux-sociaux` |
| Produits / Catégories / Prix / Stocks | **Catalogue & stocks** › Produits & catalogue | Produits, Catégories, Prix, Stocks | `/produits`, `/categories`, `/prix`, `/stocks` |
| Mouvements / Entrepôts / Inventaires | **Catalogue & stocks** › Gestion du stock | Mouvements, Entrepôts, Inventaires | `/mouvements`, `/entrepots`, `/inventaires` |
| Finances / Relevés | **Finances & comptabilité** › Vue financière | Vue financière, Relevés Jumia | `/finances`, `/finances#releves` |
| Dépenses / Achats / Rapprochements | **Finances & comptabilité** › Gestion comptable | Dépenses, Achats, Rapprochements | `/depenses`, `/achats`, `/rapprochements` |
| Exports financiers | **Finances & comptabilité** › Exports financiers | Exports financiers | `/finances#export-finances` |
| Rapports / Rentabilité | **Analyses & rapports** › Rapports | Tous les rapports, Par boutique, Par produit, Rentabilité | `/rapports`, `/rapports#boutique`, `/rapports#produit`, `/rentabilite` |
| Téléchargements / Exports de commandes | **Analyses & rapports** › Téléchargements | Téléchargements, Exports de commandes | `/telechargements`, `/commandes/exports` |
| MIMI | **Automatisation & IA** › Assistante MIMI | Assistante MIMI | `/mimi` |
| Règles / Tâches planifiées / Notifications | **Automatisation & IA** › Automatisations & alertes | Règles *(à venir)*, Tâches planifiées *(à venir)*, Notifications | `/regles`, `/taches`, `/notifications` |
| Utilisateurs / Rôles / Membres | **Administration** › Utilisateurs & accès | Utilisateurs, Rôles, Membres de la boutique | `/utilisateurs`, `/roles`, `/admin#membres` |
| Journal d'activité / Système / Diagnostic / Sécurité | **Administration** › Suivi & sécurité | Journal d'activité, Système, Diagnostic des boutiques, Sécurité du compte | `/admin#journal`, `/sante`, `/admin/diagnostics`, `/securite` |
| Paramètres | **Administration** › Paramètres | Paramètres | `/parametres` |

Les anciennes adresses qui n'existaient plus restent **redirigées** vers leur
destination actuelle (`/commandes/factures` → étiquettes d'expédition, etc.) : aucun lien
historique ne renvoie vers une page disparue.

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

## 6 bis. Encadrement de l'application (`frame-ancestors`)

L'application peut être **encadrée** par une liste d'origines explicite, posée par le
middleware (`src/middleware.ts`) :

```
Content-Security-Policy: frame-ancestors 'self' https://*.e2b.app https://*.arena.ai
                                        https://arena.ai https://*.onrender.com
```

- `Content-Security-Policy: frame-ancestors` remplace `X-Frame-Options` (que les navigateurs
  déprécient) : il permet d'énoncer les origines autorisées au lieu de tout interdire.
- Tout site non listé est **refusé** : la protection contre le clickjacking reste en place.
- La liste est surchargeable par `FRAME_ANCESTORS` (espaces séparés), lu **à l'exécution** —
  un déploiement impose ses propres origines sans reconstruire l'application.

### 6 bis.1 Session dans un cadre tiers

Dans une iframe, l'application et la page qui l'encadre sont sur des **origines différentes** :
le cookie de session, en `SameSite=Lax`, n'y est pas envoyé — l'application renverrait vers
la connexion à chaque navigation, et l'aperçu serait inutilisable.

| Valeur | Comportement | Usage |
|---|---|---|
| `SameSite=Lax` (défaut) | le cookie n'est pas envoyé depuis un cadre tiers — protection CSRF | production |
| `SESSION_SAME_SITE=none` | le cookie est envoyé (`Secure` imposé) | aperçu de développement |

Le réglage n'est **jamais** forcé par défaut : c'est une variable d'environnement, posée
explicitement par l'environnement qui encadre l'application.

---

## 6 ter. La page Paramètres (`/parametres`)

La rubrique **Paramètres** (module Administration, famille Système) n'était qu'un emplacement
réservé. Elle est devenue une **vraie page**, ouverte à tout utilisateur connecté : ces
réglages ne dépendent d'aucun rôle.

| Section | Contenu | Réglable ici ? |
|---|---|---|
| Profil | nom affiché, adresse e-mail | **nom** seulement |
| Apparence | thème en cours | non — la page `/apparence` règle le thème |
| Notifications | canaux et types d'alertes actifs | non — la page `/notifications` les règle |
| Sécurité | état de la double authentification | non — la page `/securite` l'active |
| Sessions actives | navigateurs encore connectés | **oui** — une session peut être fermée |

Deux règles ont guidé cette page :

1. **Aucun réglage ne doit être creux.** La langue (`locale`) et le fuseau horaire
   (`timezone`) existent dans la base mais ne sont lus nulle part : les proposer serait
   promettre un effet qui n'existe pas. Seuls le **nom affiché** — qui apparaît dans le menu
   du compte, sur le web comme dans la Mini App — et les **sessions** sont modifiables ici.
2. **Aucun réglage n'est dupliqué.** Apparence, notifications et sécurité gardent leurs pages
   ; Paramètres les **rassemble** et montre leur état réel, puis renvoie à la page qui les
   porte. Une seule source, jamais deux.

La session courante est signalée (« Cette session ») et ne peut pas être fermée depuis cette
page : la fermer, ce serait se déconnecter sans le vouloir. La révocation de la session
courante est refusée par l'API, pas seulement masquée dans l'interface.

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
