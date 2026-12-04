# Audit « Ajouter un produit » — avant toute ligne de code

**Date :** 22/11/2026
**Portée :** application TOUT EN UN BUSINESS MANAGER / NKS Business Manager
**Nature :** audit vérifiable. **Aucune modification de code, aucune publication Jumia réelle.**

Toutes les affirmations ci-dessous sont vérifiables dans le dépôt (chemin + symbole) ou par
lecture de l'API Jumia réelle (lecture seule, aucun quota d'écriture consommé).

---

## 0. Verdict en une phrase

La rubrique n'est **pas** une coquille vide : elle est fonctionnelle, mono-boutique, et adossée à
un vrai référentiel Jumia. Mais **elle ne peut pas publier un produit sur une catégorie réelle
aujourd'hui**, pour une raison vérifiée : l'API Jumia exige l'attribut `short_description`
(obligatoire dans 18 catégories sur 18 de l'échantillon) et le formulaire ne le fournit jamais.
C'est le premier chantier, et il n'apparaît nulle part dans le code existant.

---

## 1. Ce qui fonctionne déjà (vérifié)

### 1.1 Le parcours et l'interface

| Élément                  | Emplacement                                                    | Constat                                                                                              |
| ------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Page d'entrée            | `src/app/(app)/boutiques/produits/nouveau/page.tsx`            | Existante, liée au menu sous `permission: "products:write"` (`src/navigation.config.ts:303-319`)     |
| Formulaire principal     | `src/components/product-creation-form.tsx` (939 lignes)        | 6 sections numérotées, boutique → MIMI → catégorie → informations → attributs → aperçu/envoi → suivi |
| Assistant MIMI           | `src/components/mimi-product-assistant.tsx` (622 lignes)       | 3 parcours + 2 actions complémentaires                                                               |
| Contrôle final explicite | `product-creation-form.tsx` (case « J'ai vérifié… »)           | La case `confirmation` conditionne le bouton d'envoi (`complet`)                                     |
| Suivi des demandes       | Section « Demandes envoyées » + bouton « Vérifier chez Jumia » | Liste par boutique, état, `feedId`, `qcStatus`, erreurs                                              |

### 1.2 Les garde-fous qui sont en place (et qu'il ne faut pas casser)

- **Aucune publication au clic de sélection** : `send()` n'est appelé que depuis le bouton
  « Envoyer à Jumia », lui-même désactivé si `complet` est faux.
- **Aucune publication implicite par MIMI** : `appliquerPropositions()` ne remplit que des
  champs **vides** (`if (suivant[row.field] === undefined || suivant[row.field] === "")`) —
  pas d'écrasement silencieux. Les propositions de poids et matériau portent
  `needsHumanVerification`, et une case à cocher « Je confirme cette valeur » est exigée.
- **Permission serveur** : `products:write` exigé dans
  `src/app/api/shops/[id]/produits/publications/route.ts`, avec audit `result: "blocked"`.
- **Isolation boutique** : `getShopAccess(user.id, id)` sur toutes les routes ; l'API est
  scopée par `:id` de boutique.
- **« Envoyé » ≠ « publié »** : `src/lib/jumia/product-feed.ts:300-309` ne déclare `publiee`
  que si le produit est **retrouvé au catalogue** avec un QC approuvé.
- **Doublons** : refus `409` si le SKU a déjà été envoyé (`findExistingSku`) ou s'il existe déjà
  au catalogue (`skuExistsInCatalog`).
- **Validation des attributs refaite côté serveur** avant chaque envoi
  (`validateAgainstAttributeSet`), et non seulement dans le formulaire.

### 1.3 L'intégration Jumia réellement branchée

Endpoints effectivement appelés par le code :

| Appel                               | Utilisation                                     | Fichier                                    |
| ----------------------------------- | ----------------------------------------------- | ------------------------------------------ |
| `GET /catalog/categories`           | remplissage du référentiel local                | `src/lib/jumia/catalog-referentiel.ts:127` |
| `GET /catalog/attribute-sets/{sid}` | attributs réels de la catégorie                 | `catalog-referentiel.ts:146`               |
| `GET /catalog/brands`               | marques                                         | `catalog-referentiel.ts:163`               |
| `GET /catalog/products`             | relecture catalogue (recherche du `productSid`) | `src/lib/jumia/product-feed.ts:209`        |
| `POST /feeds/products/create`       | création                                        | `src/lib/jumia/product-feed.ts:94`         |

**État réel en base (lecture directe) :** 54 294 catégories Jumia en base pour 2 boutiques
(`jumia_catalog_categories`), `product_publications` = **0 ligne**. Aucune publication n'a donc
jamais été tentée sur ce compte.

**Test en lecture réelle effectué pendant l'audit** (boutique `NKSF SHOP`, lecture seule) :
jeton obtenu, `GET /catalog/attribute-sets/{sid}` fonctionnel sur 18 ensembles d'attributs
distincts, **0 erreur**, `GET /catalog/brands` fonctionnel.

---

## 2. Capacités réelles de l'intégration MIMI existante

### 2.1 Ce qui existe et fonctionne

| Parcours                           | Route                                      | Base                                             | État                                                  |
| ---------------------------------- | ------------------------------------------ | ------------------------------------------------ | ----------------------------------------------------- |
| Photo → texte                      | `POST …/produits/assistant` action `photo` | `src/lib/product-assistant.ts`                   | ✅ réel, Gemini/Groq via `src/lib/ai/provider.ts`     |
| Nom → images Web                   | action `images`                            | `src/lib/product-images.ts`                      | ✅ réel, **Openverse**                                |
| Contrôle de correspondance d'image | action `verifier-image`                    | `product-images.ts`                              | ✅ réel                                               |
| Infos fournisseur → attributs      | action `attributs`                         | `product-assistant.ts`                           | ✅ réel                                               |
| Nom/photo → catégories             | action `categories`                        | `product-assistant.ts` + `searchLocalCategories` | ✅ réel, **classes parmi le référentiel Jumia local** |

**Sur les images Web** (`src/lib/product-images.ts`) : le filtre `license_type=commercial` est
envoyé **côté Openverse**, puis **chaque licence est revérifiée** (`describeLicense`) avec
retour de `commercialUse`, `attributionRequired`, partage à l'identique, source, auteur, licence
et version. **Aucune image n'est générée.** C'est exactement la contrainte « source + droits
commerciaux, aucune image IA substitut » : elle est déjà respectée.

**Sur l'analyse d'image** (`normalizePhotoAnalysis`, `normalizeProposals`) : seuls les
caractéristiques **visibles** sont retenues ; `product_weight` et `main_material` exigent une
vérification humaine tant qu'ils ne sont pas établis ; une valeur « inconnue » devient `null` ;
aucun champ absent n'est inventé. C'est exactement la contrainte « ne jamais inventer poids,
matériau, contenu du pack » : elle est déjà respectée.

### 2.2 Les limites réelles de MIMI

1. **MIMI n'est pas le chat à outils.** Les 5 outils de `src/lib/ai/tools.ts`
   (`get_sales_kpis`, `get_stock_alerts`, `get_financial_summary`, `compare_shops`,
   `search_products`) servent le chat `/mimi`, **pas** la création de produit. Le parcours
   produit utilise des appels modèle dédiés dans `product-assistant.ts`.
2. **MIMI ne propose que 4 champs d'attributs** : `color`, `product_weight`, `main_material`,
   `package_content` (`product-assistant.ts:57-60`).
3. **Ni points forts, ni mots-clés, ni « améliorations »** : `short_description` est absent du
   code MIMI **et** du formulaire. La hiérarchie de contenu Jumia (nom / description /
   points forts) n'est couverte qu'aux 2/3 premiers niveaux.
4. **Pas de régénération à la demande** : les propositions s'affichent, mais il n'existe pas de
   bouton « régénérer » (on peut re-lancer le parcours, ce qui remplace la liste).
5. **Pas de refus explicite d'une proposition** : on peut ne pas l'appliquer, mais il n'y a pas
   d'action « refuser » qui mémorise le refus.
6. **Permission `mimi:use` non vérifiée** sur `/produits/assistant` : la route n'exige que
   `products:write`. Un rôle sans `mimi:use` peut donc déclencher des appels modèle.
7. **MIMI n'est pas la source des catégories** : elle **classe** parmi les catégories existantes
   (`classifyCategories`). C'est le bon niveau de confiance, et il est respecté.

---

## 3. Capacités et limites vérifiées de l'API Jumia

Sources : documentation officielle Vendor Center (`vendorcenter.jumia.com/api-docs/`, version 2.0
du 11/08/2026) + lectures réelles du compte `NKSF SHOP`.

### 3.1 Création de produit

`POST /feeds/products/create` — `{ shopId, products: [...] }` → renvoie un `feedId`.
Limite : **1 000 produits par flux**. Rate limit au niveau **mastershop** : 200 req/min et
**4 req/s** (HTTP 429 au-delà).

Champs réels du produit (extrait de l'exemple officiel) : `name.value`, `description.value`,
`parentSku`, `sellerSku`, `gtinBarcode`, `variation`, `brand{code,name}`, `category{code,name}`,
`additionalCategories`, `images[{url,primary}]`, `price{value,salePrice}`,
`businessClients[{businessClientCode,price}]`, `stock`, `attributes[{name,value}]`.

Points vérifiés dans le code existant :

- `parentSku` est **obligatoire même hors variante** (constat d'un intégrateur tiers et
  confirmé par la structure du payload) — le code l'envoie déjà à `sellerSku`. ✔
- `brand.code` et `category.code` sont des **chaînes** dans les réponses de l'API — le code
  renvoie les chaînes, sans conversion numérique. ✔
- Le prix local est porté par `businessClients` (`jumia-ci` pour la CI) — le code l'envoie. ✔
- **Le `productSid` n'est jamais renvoyé par un flux de création** : il n'existe qu'après
  relecture du catalogue. Le code le fait correctement. ✔

### 3.2 Variantes

- Le mécanisme officiel est `parentSku` (identifiant du **product set**) + `variation` (chaîne
  « 1 », « 2 », …) + `sellerSku` propre à chaque déclinaison.
- **C'est l'attribut `variation: true` dans l'ensemble d'attributs qui décide.** Vérifié en
  lecture réelle :
  - catégorie _Sleepwear & Robes_ (1001026) : attribut de variation = `size`, liste de
    **1 423 options**, `mandatory: true`.
  - catégorie _Sachima_ (1006931) : attribut de variation = `variation` lui-même.
  - **18 ensembles lus** : `variation` est obligatoire dans **14 cas sur 18**.
- Contraintes officielles citées : « Duplicate Variation on Product with seller sku […] and
  Product set parent sku […] » et « Product with variation […] already exists in parent sku […] ».
- **Le code actuel ne construit jamais de product set** : `buildCreateFeedPayload` produit
  toujours **un seul** produit avec `variation: "1"` et `parentSku = sellerSku`.
- Le schéma `FeedProduct` accepte déjà `parentSku` / `variation` / `sellerSku` distincts, et la
  charge utile est déjà un **tableau** `products[]` : le multi-produit est donc **possible sans
  casser l'API**, mais il n'est pas construit.

### 3.3 Catégories et attributs

- `GET /catalog/categories` : **aucun filtre par nom**. D'où la copie locale
  (`jumia_catalog_categories`) + recherche dessus. ✔ déjà en place.
- `GET /catalog/attribute-sets/{id}` : **non paginé**, renvoie **tous** les attributs de
  l'ensemble, avec `mandatory`, `variation`, `type`, `options[]`, `translatable`.
- Types d'attributs officiels : 0 TEXT, 1 TEXT_AREA, 2 NUMBER, 3 MULTI_SELECTION, 4 SELECTION,
  5 DATE, 6 BOOLEAN, 7 DATE_TIME, 8 NUMBER_FLOAT. ✔ le code lit `type`.

**Mesure réelle sur 18 ensembles d'attributs distincts :**

| Attribut            | Catégories où il apparaît | Dont obligatoire | Taux      |
| ------------------- | ------------------------- | ---------------- | --------- |
| `name`              | 18                        | 18               | **100 %** |
| `description`       | 18                        | 18               | **100 %** |
| `product_weight`    | 18                        | 18               | **100 %** |
| `short_description` | 18                        | 18               | **100 %** |
| `variation`         | 16                        | 14               | 88 %      |
| `color`             | 18                        | 0                | 0 %       |
| `color_family`      | 18                        | 0 (109 options)  | 0 %       |
| `material_family`   | 18                        | 0 (123 options)  | 0 %       |
| `main_material`     | 18                        | 0                | 0 %       |
| `package_content`   | 18                        | 0                | 0 %       |

**Conséquence directe et vérifiée :** `color`, `main_material` et `package_content` sont
**facultatifs** partout dans l'échantillon. La règle « couleur, poids, matériau, pack vérifiés
avant envoi » du cahier des charges est donc **plus stricte que Jumia** — c'est un choix
produit, pas une contrainte plateforme, et il faut l'assumer comme tel dans l'interface.
`product_weight` en revanche est obligatoire partout.

**Corrélation à retenir :** `material_family` (123 options) et `color_family` (109 options) sont
des **listes fermées**, alors que `main_material` et `color` sont du **texte libre**. Le
formulaire actuel propose `color` et `main_material` en texte libre et n'expose jamais
`color_family` ni `material_family` : le vendeur saisit donc une valeur qui Jumia n'attend pas
dans le champ qu'elle attend.

### 3.4 Suivi des publications

- `GET /feeds/{feedId}` : état du flux, `feedItems[]` avec statut par produit.
- `GET /catalog/products` : `productSid` + `qc.status` + `businessClients[].qc` (avec
  `rejectionReason` / `rejectionComment`).
- Règle officielle : **« QC APPROVED » + actif + visible** avant de considérer le produit
  comme publié. ✔ le code l'applique.
- Règle plateforme : on ne peut mettre à jour que le stock, le prix et le statut des produits
  dont le QC a été approuvé **au moins une fois**.
- **Le code n'implémente aucun des flux de mise à jour** : `POST /feeds/products/update`,
  `/stock`, `/price`, `/status` sont **absents** de `src/lib/jumia/`. Seule la création existe.
- **Aucun rafraîchissement automatique** : `refreshPublication` n'est appelé que par la route
  manuelle `/api/shops/:id/produits/publications/:publicationId`. Aucun cron ne suit les
  publications en attente.

### 3.5 Contraintes de création relevées dans la table d'erreurs officielle

Extraites mot pour mot de la section « Product Creation » de la doc Jumia :

- `[MainImage] is mandatory and cannot be empty`
- `Product Image [] extension [gif] is not allowed. The available image extension list are [[JPEG, JPG, PNG]]`
- `Product Image [] Dimensions Height X should be between 200 and 3000 and Width Y should be between 200 and 3000`
- `Image has invalid link [http://...]` · `Connection timeout while connecting to specified Image URL`
- `The initial Stock is mandatory in order to create a Product`
- `The Global Price is mandatory in order to create a Product`
- `Required field [Product.Brand.Code] is missing or null`
- `The submitted currency [] is different from the shop default currency []`
- `Selected primary category [] has a different attribute list than Category []`
- `Attribute [{0}] not found on payload` · `Attribute [{0}] with the value [{1}] is a not valid number`
- `Attribute [{0}] should have a value with a length between [{1}] and [{2}]`
- `The attribute [{0}] with the value [{1}] should be in accordance to the format [{2}]`
- `Product name or translations [] contains Brand name []`
- `Product Name [] has prohibited characters []`

**Le code actuel ne vérifie ni l'extension, ni les dimensions, ni le format de l'image** : la
validation ne porte que sur le format d'URL (`z.string().url()`). Le contrôle qualité Jumia
rejettera donc les images non conformes après coup, au lieu de le dire avant l'envoi.

### 3.6 Exigences d'image (documentées par Jumia, hors API)

- Minimum **1 image**, recommandé **6 images** + une vidéo YouTube.
- Résolution : min 500×500, max 3000×3000 (VendorHub GH) ; Seller Center plus strict :
  680×850 à 2000×2000.
- Image principale : fond **blanc pur** (RGB 255,255,255), produit > 80 % de l'image, produit
  entier dans le cadre, sans texte/logo/bordure/filet d'eau.
- Interdits : mannequins visibles, accessoires non inclus, images floues/pixelisées, badges
  Jumia, produits d'occasion.
- **Le nom de fichier** doit être composé de l'identifiant produit, du code variante et de
  l'extension (`sellersku124.main.jpg`).

### 3.7 Recherche d'images sur Internet

Le cahier des charges impose : plusieurs résultats, source, **droits d'usage commercial
vérifiés**, et **aucune image IA fabriquée en substitut**.

État : `src/lib/product-images.ts` satisfies déjà les 3 exigences :
`license_type=commercial` envoyé à Openverse, licence **revérifiée** côté code, attribution
conservée et affichée, aucune génération d'image.
**Limite assumée :** Openverse est un moteur d'images libres, il ne donne pas d'images produits
commerciaux de marque. Les images trouvées seront donc des visuels génériques, pas des photos du
produit vendu. C'est une limite de la source, pas un défaut d'implémentation — elle doit être
dite à l'utilisateur, pas masquée.

---

## 4. Écarts entre la maquette et l'application réelle

### 4.1 Sur la maquette

`docs/mockups/interactive.html` **ne contient pas de parcours « Ajouter un produit »**. Le menu
de la maquette marque `Produits` et `Stocks` en **« Bientôt disponible »** (`soon:true`), et la
page `Boutiques` ne propose qu'une fiche boutique. Aucun écran de création de produit, aucune
section « Informations produit / Variantes / Spécifications », aucune étape de sélection
multiboutique.

**Conséquence :** l'écart « maquette vs réel » ne peut pas être établi sur ces écrans — il n'y a
rien à comparer. Le cahier des charges du propriétaire (trois sections, variantes, spécifications,
déploiement multiboutique) est **plus avancé que la maquette**, qui est en retard sur
l'application réelle. Toute « maquette » à utiliser comme référence doit donc être **créée**,
ou le cahier des charges lui-même sert de référence.

### 4.2 Entre le cahier des charges et l'application réelle

| Exigence du cahier des charges                                                                                                                        | État réel                                                                                                                                                                                                                                                                        | Écart                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Fiche/brouillon commun → sélection boutiques → personnalisation par boutique → prévisualisation → confirmation → envoi → suivi indépendant            | Mono-boutique de bout en bout                                                                                                                                                                                                                                                    | **Total** : aucun brouillon persisté, aucun draft, aucune personnalisation par boutique      |
| Images multiples, aperçu, principale, réordonnancement, suppression, **validation selon exigences Jumia réelles**                                     | **1 seule URL d'image**, texte libre, validation = `z.url()`                                                                                                                                                                                                                     | **Total** : ni multiples, ni réordonnancement, ni validation extension/dimensions/fond blanc |
| Nom, catégorie Jumia, marque, couleur, poids en kg, description, **points forts éditables/réordonnables**                                             | Nom, catégorie, marque, couleur, poids, description présents ; **points forts absents** (`short_description` jamais envoyé)                                                                                                                                                      | **Majeur** — voir §5                                                                         |
| Variantes proposées **uniquement si la catégorie le permet**, SKU/prix/quantité/attributs propres, ajout/modif/suppression, détection des doublons    | **Aucune variante** dans le formulaire ; `variation: true` pourtant **lu** par le parseur d'attributs                                                                                                                                                                            | **Total**                                                                                    |
| Spécifications : matériau principal, contenu du pack, attributs obligatoires/facultatifs **réellement retournés**                                     | Matériau et pack présents comme texte libre ; `material_family` / `color_family` (listes fermées) **jamais exposés**                                                                                                                                                             | **Partiel**                                                                                  |
| Catégorie issue du référentiel Jumia réel de la boutique, aucun intitulé/code fictif                                                                  | ✔ conforme : 54 294 catégories réelles, code + chemin complet, marque = code réel                                                                                                                                                                                                | **Conforme**                                                                                 |
| Couleur, poids, matériau, pack vérifiés avant envoi ; règles définitives = catégorie/boutique                                                         | Vérification humaine existe ; mais `color`/`main_material`/`package_content` sont **facultatifs** chez Jumia et `color_family`/`material_family` sont ignorés                                                                                                                    | **Partiel** : la règle proposée n'est pas la règle Jumia                                     |
| MIMI : titre, description, points forts, mots-clés, améliorations, attributs ; acceptables, modifiables, refusables, régénérables sans écrasement     | Titre, description ✔ ; attributs ✔ ; **points forts, mots-clés, améliorations absents** ; refus explicite absent ; régénération absente                                                                                                                                          | **Majeur**                                                                                   |
| Analyse d'image ne démontre que le visible ; ne jamais inventer poids/matériau/pack                                                                   | ✔ conforme et testé (`product-assistant.test.ts`)                                                                                                                                                                                                                                | **Conforme**                                                                                 |
| Recherche d'images : plusieurs résultats + source + droits vérifiés, aucune IA substitutive                                                           | ✔ conforme (Openverse, licence revérifiée)                                                                                                                                                                                                                                       | **Conforme**                                                                                 |
| « Déployer le produit » ouvrant d'abord la sélection ; aucune publication au clic de sélection                                                        | Bouton « Envoyer à Jumia » mono-boutique, aucune phase de sélection                                                                                                                                                                                                              | **Total**                                                                                    |
| Boutiques enregistrées accessibles, nom + état de connexion ; sélection/désélection/sélection globale                                                 | `GET /api/shops` renvoie déjà `connection` (6 états) ; le formulaire **ne l'affiche pas** et n'en montre qu'une seule                                                                                                                                                            | **Partiel** : la donnée existe, l'interface ne l'expose pas                                  |
| Prix et quantité distincts par boutique                                                                                                               | Un seul prix, un seul stock                                                                                                                                                                                                                                                      | **Total**                                                                                    |
| Revalidation par destination ; chaque boutique non éligible signalée sans bloquer les autres                                                          | Mono-boutique                                                                                                                                                                                                                                                                    | **Total**                                                                                    |
| Prévisualisation complète par boutique, erreurs, « Retour pour modification », « Confirmer et déployer »                                              | Aperçu unique mono-boutique, pas de retour arrière                                                                                                                                                                                                                               | **Total**                                                                                    |
| Aucun déploiement automatique par MIMI, prévisualisation ou sélection                                                                                 | ✔ conforme                                                                                                                                                                                                                                                                       | **Conforme**                                                                                 |
| Traitement indépendant par boutique, prévention des doubles envois, reprise contrôlée, états distincts                                                | Doublons ✔ (par boutique) ; traitement indépendant ✘ ; reprise ✘ ; états : `envoyee/en_traitement/acceptee/rejetee/publiee` — **ni « à envoyer », ni « en attente », ni « échec technique » distinct**                                                                           | **Majeur**                                                                                   |
| « Envoyé » ≠ « publié »                                                                                                                               | ✔ conforme, testé                                                                                                                                                                                                                                                                | **Conforme**                                                                                 |
| Tests : validations, images, variantes, MIMI, multiboutique, prix/stocks distincts, permissions, échecs partiels, suivi, Web, Mini App, accessibilité | `e2e/publication-produit-jumia.spec.ts` (3 tests : boutique obligatoire, MIMI n'invente rien + refus serveur, permissions) ; pas de test image, variante, multiboutique, échecs partiels ; page produit **absente** du test d'accessibilité ; **Mini App sans parcours produit** | **Majeur**                                                                                   |

---

## 5. Le blocage qui doit être traité en premier

**Constat vérifié, en lecture réelle sur l'API Jumia :**

Pour la catégorie _Sachima_ (1006931), l'ensemble d'attributs impose
`name`, `description`, `product_weight`, `short_description` comme obligatoires.
Le payload produit par le formulaire actuel passe `name` et `description` dans des champs dédiés
(`name`, `description` du schéma Zod), **pas** dans la liste `attributes`.

Test de la fonction serveur `validateAgainstAttributeSet` avec les vrais attributs :

```
[A] payload avec TOUS les champs (dont name/description en doublon)
    manquants: (aucun)   invalides: (aucun)
[B] payload réel du formulaire actuel
    manquants: description, name, short_description
```

→ **Le serveur refuse actuellement l'envoi avec un 422 « Attributs obligatoires manquants :
description, name, short_description ».** Le parcours « Ajouter un produit » ne peut donc pas
publier, sur une catégorie réelle, dans l'état actuel. Ce n'est pas une théorie : c'est le
résultat de la fonction de validation de l'application confrontée aux attributs réels de l'API.

**Ce que cela révèle sur la règle de conception :** le nom et la description sont **à la fois**
des champs dédiés **et** des attributs Jumia obligatoires. Il faut décider une seule source de
vérité, et le formulaire doit produire un `attributes[]` cohérent.

**Deuxième écart du même ordre :** `color` et `main_material` sont des champs texte libre,
mais Jumia attend ses listes fermées `color_family` (109 options) et `material_family`
(123 options). `package_content` est en revanche réellement un texte libre
(« What's in the box? »). La règle « les règles définitives viennent de la catégorie/boutique »
exige donc de **dériver le comportement du champ de l'attribut réellement retourné**
(type TEXT vs SELECTION vs MULTI_SELECTION), pas d'appliquer une listeuniverselle supposée.

---

## 6. Faits établis, en un tableau

| Sujet                          | Fait vérifié                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Publication jamais testée      | `product_publications` = **0 ligne** en base                                                                                                                                    |
| Catégories réelles             | **54 294** sur 2 boutiques                                                                                                                                                      |
| Attributs réellement lus       | 18 ensembles, 0 erreur ; `short_description` obligatoire **18/18**                                                                                                              |
| Variantes                      | mécanisme `parentSku`+`variation` documenté et supporté par le payload ; **jamais construit** par l'application                                                                 |
| Images                         | 1 seule URL ; extensions/dimensions/fond blanc **non validés**                                                                                                                  |
| Points forts                   | `short_description` obligatoire 100 % — **absent de tout le code**                                                                                                              |
| MIMI                           | 3 parcours réels + 2 actions ; 4 champs d'attributs ; **ni points forts, ni mots-clés, ni améliorations** ; images Openverse avec licence revérifiée ; `mimi:use` non contrôlée |
| Maquette                       | **aucun** écran « Ajouter un produit » ; menu « Bientôt disponible »                                                                                                            |
| Multi-boutique                 | état de connexion **déjà disponible** dans `GET /api/shops`, non exposé dans le formulaire                                                                                      |
| Brouillon / draft              | **inexistant** en base                                                                                                                                                          |
| Mise à jour produit/stock/prix | **absente** de `src/lib/jumia/`                                                                                                                                                 |
| Suivi automatique              | **absent** ; rafraîchissement manuel uniquement                                                                                                                                 |

---

## 7. Ce qui est proposé pour la suite

L'audit est terminé. **Aucune ligne de code n'a été écrite pour la refonte.**

Découpage progressif proposé, du plus bloquant au plus visible :

**Lot 0 — débloquer la publication (préalable à tout)**

1. Décider la source de vérité `name`/`description` et produire un `attributes[]` cohérent.
2. Ajouter `short_description` (points forts) comme champ dédié, éditable et réordonnable,
   **validé par la catégorie**.
3. Refaire `CHAMPS_CONSEILLES` sur les attributs réellement retournés : exposition de
   `color_family` / `material_family` quand ils existent en SELECTION/MULTI_SELECTION.

**Lot 1 — images conformes à Jumia** 4. Images multiples, aperçu, principale, réordonnancement, suppression. 5. Validation **avant envoi** : extension (JPEG/JPG/PNG), dimensions 200–3000, accessibilité de
l'URL. Rappel : les dimensions et le fond blanc ne se contrôlent pas côté serveur de façon
fiable — le contrôle exact d'image devra se faire côté navigateur ou être assumé comme
indicatif.

**Lot 2 — variantes** 6. Proposition des variantes **uniquement** si la catégorie contient un attribut `variation:true`. 7. Product set (`parentSku` + `variation` incrémentée), SKU/prix/stock par déclinaison,
détection de doublon de SKU et de variation.

**Lot 3 — déploiement multiboutique** 8. Persistance du brouillon commun (nouvelle table), personnalisation par boutique,
prix/stock distincts, revalidation par destination, boutique non éligible signalée sans
bloquer les autres.

**Lot 4 — déploiement et suivi** 9. « Déployer le produit » → sélection → personnalisation → prévisualisation par boutique →
« Retour pour modification » → « Confirmer et déployer ». 10. Traitement indépendant par boutique, prévention des doubles envois, reprise contrôlée,
états distincts (à envoyer / en cours / envoyé / en attente / accepté / publié / refusé /
échec technique), suivi indépendant par boutique.

**Lot 5 — MIMI élargi et tests** 11. Points forts, mots-clés, « améliorations » ; proposition refusable et régénérable ; contrôle
de `mimi:use` sur `/produits/assistant`. 12. Tests : variantes, images, multiboutique, prix/stocks distincts, échecs partiels,
permissions, accessibilité de la page produit, parcours Mini App.

**Point d'arbitrage demandé au propriétaire :** le cahier des charges demande de rendre
obligatoires couleur, poids, matériau et pack, alors que l'API Jumia n'en rend que le poids
obligatoire (18/18). Faut-il **suivre Jumia** (recommandé : moins de rejets au contrôle
qualité) ou **durcir** au-delà de la plateforme (au risque de bloquer l'envoi de fiches
parfaitement acceptables par Jumia) ?

---

_Fin de l'audit. Aucune modification de code, aucune publication Jumia. Les seules écritures
effectuées sont des requêtes de lecture (`GET`) sur l'API Jumia et des `SELECT` sur la base._

---

## Addendum — Lot 0 réalisé (22/11/2026)

Décision du propriétaire : **durcir au-delà de l'API**. Le durcissement porte sur couleur, poids,
matériau principal et contenu du pack : l'application les exige même quand Jumia les laisse
facultatifs (18/18 catégories relevées : seul `product_weight` est obligatoire côté plateforme).

Le blocage du §5 est **corrigé** :

- `src/lib/product-fields.ts` — règles **partagées client/serveur** : obligation (plateforme +
  durcissement), listes fermées, seuils de forme issus des descriptions officielles
  (nom 15–70, description ≥ 50, ≥ 4 points forts).
- `src/lib/product-preparation.ts` — construction de la charge utile : injection de `name` et
  `description` dans `attributes[]`, conversion des points forts en `<ul><li>`, retrait des
  valeurs vides.
- Les points forts sont saisis comme **puces éditables, réordonnables et supprimables**, avec
  échappement HTML.
- Les champs affichés sont dérivés du **réferentiel réel** de la catégorie ; les listes fermées
  (`color_family`, `material_family`) sont proposées en select au lieu d'un texte libre.
- Contrôle serveur avec les **mêmes règles** que l'écran : le message nomme chaque champ manquant.

Vérifié par lecture réelle de l'API (18 ensembles, 0 erreur) : une fiche complète ne présente
**aucun** problème, et `name`, `description` et `short_description` figurent dans `attributes[]`.

Tests : 28 tests unitaires nouveaux (`product-fields.test.ts`), 1 scénario E2E de publication
(points forts), 1 audit WCAG de la page produit. Suite unitaire **551/551**, suite E2E
**131/131**, typecheck, lint et build verts. **Aucune publication Jumia déclenchée** —
`product_publications` reste à 0 ligne.

Lots restants : images (Lot 1), variantes (Lot 2), déploiement multiboutique (Lot 3), déploiement
et suivi (Lot 4), MIMI élargi (Lot 5).

---

## Addendum — Lot 4 réalisé (22/11/2026)

Les points 9 et 10 du plan sont livrés.

**9. Parcours de déploiement.** « Prévisualiser le déploiement » ouvre un aperçu **boutique par
boutique** : nom de la boutique, verdict (« prête à recevoir » ou « écartée »), motif, prix et
stock dans sa devise, nombre d'images et de variantes, détails d'exclusion. La route
`POST /api/produits/deployer/verifier` ne crée **aucun** flux et **aucune** publication : c'est
une vérification. Deux boutons suivent — « Retour pour modification » (la fiche est conservée
telle quelle) et « Confirmer et déployer » (l'envoi n'a lieu qu'ici).

**10. Traitement indépendant, reprise, états.** Chaque boutique garde son résultat ; les
boutiques déjà servies ne sont pas réessayées ; la reprise ne renvoie que les boutiques en
échec, avec **exactement** la fiche déjà envoyée. Les états sont distincts jusqu'au bout :
`a_envoyer`, `envoyee`, `en_cours`, `en_attente`, `acceptee`, `publiee`, `refusee`,
`echec_technique`, `inconnue`. Un contrôle qualité « PENDING » est « en attente » — jamais
« acceptée ». Un incident technique reste distinct d'un refus de Jumia. Le suivi se lit
boutique par boutique (`GET /api/produits/publications`), borné aux boutiques lisibles, et le
rafraîchissement ne relit qu'une demande, dans sa boutique.

Les anciens libellés (`en_traitement`, `rejetee`) sont normalisés à la lecture : l'historique
reste lisible sans migration.

**Deux défauts trouvés en écrivant les tests**, tous deux bloquants pour des catégories réelles :

- la valeur de variation était exigée **même sans attribut de variation** — une catégorie sans
  variation ne pouvait jamais partir ;
- le **SKU de la fiche mère n'était pas transmis** sans variante — la fiche partait sans
  identifiant vendeur et le contrôle de doublon ne s'appliquait pas.

Tests : 20 tests unitaires ajoutés (`product-deployment` 12 → 32, `product-variants` 24 → 25,
`jumia-product-creation` 31), 3 scénarios E2E ajoutés (prévisualisation sans envoi, parcours
complet de l'interface, suivi multi-boutique avec périmètre). Suite unitaire **654 réussis /
7 ignorés**, suite E2E **137/137**, audit WCAG **12/12**, typecheck, lint et build verts.
**Aucune publication Jumia déclenchée** — `product_publications` reste à 0 ligne.

**Relecture après mise en production : un défaut corrigé.** La reprise reprenait toute cible
non `envoyee` — donc aussi une boutique **refusée** par la plateforme. Or le refus porte sur la
fiche elle-même : la même fiche se serait fait refuser de nouveau. `ciblesAReprendre()` ne
retient plus que le **strict** échec technique, l'écran n'affiche le bouton de reprise que dans
ce cas, et explique pourquoi une boutique refusée ne se reprend pas (3 tests unitaires, 1
scénario E2E). La coquille « Confirmer et deploying » a par ailleurs été corrigée en « Confirmer
et déployer ».

---

## Addendum — Lot 5 réalisé (22/11/2026)

MIMI propose désormais le **contenu** de la fiche : points forts et mots-clés, avec un refus
explicite et une régénération qui ne redonne pas ce qui a été refusé.

Le **parcours 4** de l'assistant (dans le formulaire « Ajouter un produit ») affiche :

- les **points forts** et les **mots-clés** proposés, chacun avec sa provenance, sa fiabilité et
  la raison de la proposition ;
- les **améliorations** — ce qui manque à la fiche pour passer les contrôles Jumia. Elles ne
  viennent **pas** du modèle : elles sont établies par `controlerFiche()`, `verifierImages()` et
  `controlerVariantes()`, les mêmes règles qui font refuser une publication ;
- un refus d'un clic, **mémorisé** : la proposition refusée ne revient pas, y compris après
  « Régénérer ».

Applying est explicite : les points forts proposés **complètent** les puces du vendeur (sans
doublon, sans écrasement) et les mots-clés ne sont écrits que là où la catégorie les attend
(attribut « Keywords » du catalogue, en texte libre). Sinon MIMI le dit et **n'écrit rien**.

L'API MIMI contrôle désormais la permission **`mimi:use`**, distincte de `products:write`, et
expose l'action `contenu`. Le parcours n'écrit chez Jumia : ni flux, ni publication, ni quota
d'écriture.

**Parcours exercé pour de vrai en production** (`node scripts/verif-mimi-contenu-production.mjs`,
12 succès / 0 échec, capture `captures/mimi-contenu-production.png`) : le parcours 4 répond
avec le vrai moteur IA, les propositions portent provenance et fiabilité, un refus est mémorisé
et la régénération ne redonne pas la proposition refusée, et **aucune publication Jumia** n'est
créée.

**Défaut trouvé en production, en exerçant le parcours pour de vrai** (le vrai moteur IA a
proposé le mot-clé « asperseur **pcv** 50 mm ») : une faute de frappe dans un mot-clé n'était pas
signalée. Elle l'est désormais — la proposition est **conservée**, sa fiabilité passe à « à
confirmer » et le mot fautif est nommé. Un synonyme légitime n'est jamais traité comme une
faute : seule une quasi-égalité (« pcv » pour « pvc ») est signalée. 9 tests ajoutés.

Tests : **33 tests unitaires** créés (`product-content-assistant`), `product-deployment` 32 → 35
(filtre strict de reprise), **2 scénarios E2E** créés (`mimi-contenu-produit`), **1** créé
(`reprise-cibles`), **1** ajouté à `mini-app` (parcours produit dans la Mini App) et le
parcours 4 est ajouté à l'audit WCAG. Suite unitaire **690 réussis / 7 ignorés**, suite E2E
**140/140**, audit WCAG **12/12**, typecheck, lint, format et build verts. **Aucune publication
Jumia déclenchée.**

Lot restant : mise en production du Lot 5 et vérification finale.
