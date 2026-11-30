# Gestion comptable — TOUT EN UN BUSINESS MANAGER

- **Version** : 1.0
- **Date** : 30/11/2026
- **Statut** : livré (migration `0021_accounting`)
- **Module** : Finances & comptabilité → rubrique **Gestion comptable**

> Ce document décrit le fonctionnement réel de la gestion comptable : ce qui
> vient de quelle source, ce qui est saisi, ce qui est calculé, et — surtout —
> **ce qui n'est pas rapproché et pourquoi**.

---

## 1. Objet

La rubrique « Gestion comptable » regroupe **trois vues réelles** :

| Vue                | Route             | Ce qu'elle montre                                                                                                                |
| ------------------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Dépenses**       | `/depenses`       | Les sorties de trésorerie que le vendeur saisit, leur répartition par catégorie, et leur total.                                  |
| **Achats**         | `/achats`         | Les bons de commande et factures fournisseurs saisis, le détail de leurs lignes, et la couverture des prix d'achat du catalogue. |
| **Rapprochements** | `/rapprochements` | Les versements Jumia confrontés aux sorties saisies, avec un statut explicite pour chaque élément.                               |

Les trois vues sont **des pages réelles**, proposées **en onglets** à
l'intérieur de la rubrique (mode `onglets`, comme « Gestion du stock »). La
navigation du projet impose qu'une rubrique regroupe ses vues : la
« Gestion comptable » reste **une seule entrée** de menu.

---

## 2. Sources des données

| Donnée                        | Source                                                               | Qui la renseigne           |
| ----------------------------- | -------------------------------------------------------------------- | -------------------------- |
| Relevés, versements, clôtures | API Jumia `/payout-statement`, synchronisée dans `payout_statements` | Jumia                      |
| Dépenses                      | Table `expenses`                                                     | Le vendeur                 |
| Achats et leurs lignes        | Tables `purchases`, `purchase_lines`                                 | Le vendeur                 |
| Prix d'achat du catalogue     | `product_variants.purchase_price_minor`                              | Le vendeur (écran `/prix`) |
| Commandes livrées             | Tables `orders`, `order_items`                                       | Jumia                      |

**Règle R0 — aucune invention.** Aucun montant, solde, coût, marge ou
rapprochement de cette rubrique n'est estimé. Une donnée absente est
**signalée** (« non renseigné », « indisponible », « non rapproché »), jamais
remplacée par un zéro ni par une moyenne.

---

## 3. Saisie : les dépenses

- Champs : intitulé, catégorie, montant, date d'engagement, fournisseur,
  référence du justificatif, note.
- Le montant est saisi en **unités majeures** et converti en **unités
  mineures entières** côté serveur (`toMinorUnits`). Le franc CFA n'a pas de
  décimale : un montant non représentable est refusé, pas arrondi.
- La **date d'engagement** (`incurred_at`) est la date métier : elle est
  stockée au début de la journée en UTC, et affichée sans décalage de fuseau.
- Catégories reconnues : logistique, emballage, transport, marketing,
  fournitures, main-d'œuvre, impôts et taxes, frais bancaires, autre.
- La suppression est définitive et journalisée dans l'audit.

## 4. Saisie : les achats

- En-tête : fournisseur, date d'achat, référence, statut (`received` /
  `cancelled`), note.
- Lignes : désignation, quantité, prix d'achat unitaire, SKU catalogue
  facultatif.
- **Le total n'est jamais saisi** : il se déduit des lignes
  (`quantité × prix d'achat unitaire`). Aucune valeur totale n'est stockée,
  donc aucun total ne peut diverger de ses lignes.
- Le prix d'achat d'une ligne est le **prix réellement payé** à l'achat. Il
  est distinct du prix d'achat du catalogue (`/prix`), qui sert de référence
  de comparaison.
- Un achat **annulé** n'est pas une sortie de trésorerie : il est écarté du
  rapprochement, avec son motif.
- Une ligne peut être rattachée à une déclinaison du catalogue. Le
  rattachement est **vérifié côté serveur** (la déclinaison doit appartenir à
  la boutique) et n'écrit jamais dans le catalogue.

---

## 5. Le moteur de rapprochement

Le moteur (`src/lib/accounting/reconciliation.ts`) est une fonction **pure** :
mêmes entrées → même sortie, sans état, sans accès à la base. Il est
couvert par des tests unitaires (`src/lib/accounting/__tests__/`).

### 5.1 Volet A — contrôles sur chaque relevé Jumia

À partir des colonnes persistées du relevé :

```
sous_total_1 = ca_articles + frais_totaux + autres_produits
sous_total_2 = sous_total_1 + remboursements
écart_clôture = clôture_publiée − (solde_ouverture + sous_total_2)
```

- Les frais de livraison sont **déjà compris** dans les frais totaux : ils ne
  s'ajoutent pas une seconde fois.
- L'**écart de clôture est un contrôle, pas une formule de remplacement** : la
  clôture publiée par Jumia reste la vérité comptable. L'écart est affiché tel
  quel, jamais absorbé.
- Le statut du versement est déduit de la comparaison clôture / montant
  versé : `rapproché`, `partiel`, `surverse`, `marqué payé sans montant`,
  `non versé`, `clôture négative`.

### 5.2 Volet B — rapprochement de trésorerie (premier entrant, premier sorti)

- **Encaissements** : les versements Jumia effectivement reçus (relevés
  payés, montant positif).
- **Sorties** : les dépenses et les achats (non annulés).
- Les encaissements sont consommés **du plus ancien au plus récent**. Chaque
  sortie est servie par les encaissements encore disponibles, dans cet ordre.
- Chaque sortie reçoit un statut : `rapproché` (couverte en totalité),
  `partiel`, `non rapproché` (aucun encaissement disponible).
- La page affiche, pour chaque sortie, **le relevé qui la couvre** et le
  montant couvert ; et, pour chaque encaissement, le montant affecté et le
  restant.

> Cette convention est **écrite et stable** : deux exécutions sur les mêmes
> données donnent le même résultat, et la page dit toujours quel relevé a
> couvert quelle sortie.

### 5.3 Volet C — les commandes ne sont pas rapprochées

L'API Jumia des relevés renvoie un **agrégat hebdomadaire** : ni ligne de
détail, ni référence de commande. La date de création d'une commande n'est
pas sa date d'imputation comptable.

Les essais de rapprochement commande ↔ relevé ont été faits sur les données
réelles et **tous échouent** : aucun décalage journalier (fenêtres de 7 à 35
jours) ni aucun décalage hebdomadaire (de −3 à +3 semaines) ne reproduit le
chiffre d'affaires Jumia. Un rapprochement construit sur cette base serait
une fabrication.

La page mesure donc un **contrôle de périmètre** — et le nomme ainsi :

```
écart_périmètre = CA des commandes livrées − CA articles des relevés Jumia
```

Cet écart **n'est pas une créance** : les deux séries n'ont ni la même date
d'imputation, ni le même périmètre. Il est présenté comme un constat, jamais
comme une perte.

### 5.4 Règles transverses

- **Devises** : seuls les éléments dans la devise de la boutique participent
  au rapprochement. Les autres sont **écartés avec leur motif**, jamais
  additionnés.
- **Période** : le filtre porte sur un mois civil (`AAAA-MM`), appliqué aux
  relevés, aux dépenses et aux achats.
- **Empreinte** : chaque rapprochement porte une empreinte SHA-256 de ses
  entrées. Deux exécutions sur les mêmes données ont la même empreinte.

---

## 6. Figer un rapprochement

Le rapprochement est **recalculé** à la demande : il n'est pas stocké comme
un état. Le bouton « Figer le rapprochement » enregistre une
**photographie** datée (`reconciliation_runs`) : nombre de relevés, éléments
rapprochés et non rapprochés, montant non couvert, et l'empreinte des données
utilisées.

Au rechargement, la page compare l'empreinte courante à celle de la
photographie et dit explicitement si **les données ont changé depuis** ou si
le rapprochement photographié est **toujours conforme**.

---

## 7. Coût de revient et marge

- La marge unitaire d'une déclinaison n'est calculée que si elle possède **un
  prix de vente et un prix d'achat**. Sinon elle n'existe pas.
- Le taux de marge affiché est la moyenne **pondérée par le prix de vente**
  des déclinaisons éligibles.
- Le coût de revient des ventes livrées est incomplet tant qu'un seul article
  vendu et livré n'a pas de prix d'achat : **la marge globale n'est alors pas
  publiée**.
- À la date de livraison, **aucun prix d'achat n'était saisi** sur les
  48 déclinaisons des deux boutiques : la marge était donc, et reste,
  indisponible tant que le vendeur ne renseigne pas ses prix d'achat sur
  `/prix`.

---

## 8. Traçabilité, permissions et audit

| Élément                           | Règle                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Lecture des trois vues            | `finance:read` (rôle `accountant` inclus)                                                                                            |
| Écriture (dépenses, achats, fige) | `finance:write`                                                                                                                      |
| Périmètre                         | Toute lecture et toute écriture passe par le `shop_id` : une donnée hors boutique n'est jamais renvoyée, jamais modifiable           |
| Journal d'audit                   | `accounting.expense_created/updated/deleted`, `accounting.purchase_created/updated/deleted`, `accounting.reconciliation_snapshotted` |
| Écriture journalisée              | Chaque création, modification et suppression est journalisée avec son auteur, son IP et son user-agent                               |
| Réponses d'API                    | Format unique `ok` / `fail` ; `401` sans session, `403` sans permission, `404` hors périmètre                                        |

---

## 9. API

| Méthode          | Route                                           | Permission             |
| ---------------- | ----------------------------------------------- | ---------------------- |
| `GET`            | `/api/shops/:id/depenses?periode=AAAA-MM`       | `finance:read`         |
| `POST`           | `/api/shops/:id/depenses`                       | `finance:write`        |
| `PATCH` `DELETE` | `/api/shops/:id/depenses/:expenseId`            | `finance:write`        |
| `GET`            | `/api/shops/:id/achats?periode=AAAA-MM`         | `finance:read`         |
| `POST`           | `/api/shops/:id/achats`                         | `finance:write`        |
| `PATCH` `DELETE` | `/api/shops/:id/achats/:purchaseId`             | `finance:write`        |
| `GET`            | `/api/shops/:id/rapprochements?periode=AAAA-MM` | `finance:read`         |
| `POST`           | `/api/shops/:id/rapprochements`                 | `finance:write` (fige) |

---

## 10. Limites connues

- **Aucune imputation commande ↔ relevé** n'est possible avec l'API Jumia
  actuelle. Si Jumia expose un jour un détail de relevé, le volet C pourra
  devenir un vrai rapprochement ; tant que ce n'est pas le cas, il reste un
  contrôle de périmètre.
- **Les prix d'achat** sont à saisir : tant qu'ils manquent, le coût de
  revient et la marge ne sont pas calculables.
- La **période de rapprochement** est mensuelle ; un rapprochement
  hebdomadaire par relevé est possible (chaque relevé est déjà un semaine),
  mais la saisie des dépenses et des achats suit le mois civil.
- Le rapprochement ne gère pas encore les **retours** comme sorties
  distinctes : ils apparaissent dans les relevés Jumia (colonne
  `refunds_minor`), pas comme sorties saisies.
