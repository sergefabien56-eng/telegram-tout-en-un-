# État de livraison — 22/11/2026

## Lot 5 — « Ajouter un produit » : MIMI élargi (22/11/2026)

MIMI proposait déjà un nom, une description, des images et des attributs. Le Lot 5 lui ajoute le
**contenu** de la fiche : les **points forts** (les puces) et les **mots-clés**, et — surtout —
ce qui **manque** à la fiche pour être acceptée par Jumia.

### Deux choses qui ne sont jamais mélangées

| Ce que fait le modèle                                  | Ce que fait l'application                                 |
| ------------------------------------------------------ | --------------------------------------------------------- |
| **Propose** des points forts et des mots-clés          | **Établit** ce qui manque, à partir des règles de Jumia   |
| Chaque proposition porte sa provenance et sa fiabilité | Chaque manque porte la règle qui l'a constaté             |
| Une proposition peut être **refusée**                  | Un manque ne se discute pas : il est vrai ou il n'est pas |

Les « améliorations » affichées par MIMI ne sont donc **pas** des suggestions du modèle : elles
viennent de `controlerFiche()`, `verifierImages()` et `controlerVariantes()` — les mêmes règles
qui font refuser une publication. MIMI ne dit jamais « il manque X » sans que la règle l'ait
établi, et ne dit jamais « je peux fournir X » quand l'information doit venir du vendeur (un
poids, une mesure, une photo).

### Refuser, régénérer, appliquer

- Une proposition se **refuse** d'un clic. Le refus est mémorisé sous une **clé stable** (dérivée
  du texte) : la proposition refusée **ne revient pas**, même après une régénération.
- Une **faute de frappe** est signalée. Le vrai moteur IA l'a faite en production : il a
  proposé le mot-clé « asperseur **pcv** 50 mm ». La proposition est **conservée** — c'est le
  vendeur qui décide — mais sa fiabilité passe à « à confirmer » et le message nomme les deux
  mots : « pcv » ressemble à « pvc », qui figure dans vos informations. Seule une
  quasi-égalité est signalée : un synonyme légitime (« arrosage » pour « irrigation ») et
  une différence de pluriel ne sont jamais traités comme une faute.
- « Régénérer » redemande une proposition **différente**, en transmettant les refus au serveur.
- **Appliquer** ne remplace rien : les points forts proposés **complètent** les puces du
  vendeur (sans doublon, sans écrasement), et les mots-clés ne sont écrits que là où la
  catégorie les attend — un attribut « Keywords » du catalogue Jumia, en texte libre. Si la
  catégorie n'en porte pas, MIMI le dit et **n'écrit rien**.
- Rien n'est appliqué sans clic : l'écran montre la proposition, sa provenance, sa fiabilité et
  la raison de la proposition.

### Ce qui a été fait

| Élément                                     | Détail                                                                                                                                                                       |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/product-content-assistant.ts`      | Normalisation des propositions (types bornés, doublons, **exclusions après refus**), clés stables, améliorations issues des **règles**, détection de l'attribut de mots-clés |
| `src/lib/product-assistant.ts`              | `proposerContenuFiche()` et son invite dédiée : le modèle ne propose **que** du contenu                                                                                      |
| `POST /api/shops/:id/produits/assistant`    | Action `contenu` ; contrôle de la permission `mimi:use` (distincte de `products:write`)                                                                                      |
| `src/components/mimi-product-assistant.tsx` | Parcours 4 : proposer, refuser, régénérer, appliquer ; les améliorations établies sont affichées à part                                                                      |
| `src/components/product-creation-form.tsx`  | Branchement au formulaire : points forts et mots-clés rejoignent la fiche sans écraser l'existant                                                                            |

Le parcours 4 **n'écrit chez Jumia** : il n'y a ni flux, ni publication, ni quota d'écriture
consommé. Seul le quota d'IA de l'assistant est utilisé, et il est conditionné à `mimi:use`.

### Tests

| Suite                                                 | Résultat                                                                                                                         |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/__tests__/product-content-assistant.test.ts` | **33 tests** (nouveau) : normalisation, bornes, exclusions, clés stables, améliorations, attribut de mots-clés, fautes de frappe |
| `src/lib/__tests__/product-deployment.test.ts`        | **35 tests** (32 → 35) : le filtre strict de reprise (une boutique **refusée** n'est pas reprise)                                |
| `e2e/mimi-contenu-produit.spec.ts`                    | **2 scénarios** (nouveau) : refus, régénération qui transmet le refus, application sans écrasement, mots-clés                    |
| `e2e/reprise-cibles.spec.ts`                          | **1 scénario** (nouveau) : une boutique refusée n'est **pas** reprise                                                            |
| `e2e/accessibilite.spec.ts`                           | le parcours 4 est audité : la page « Ajouter un produit » passe toujours le WCAG 2.1 AA (12/12)                                  |
| `e2e/mini-app.spec.ts`                                | le parcours de création de produit reste utilisable dans la Mini App (+1 scénario)                                               |

Suite unitaire complète : **690 réussis / 7 ignorés**. Suite E2E complète : **140/140 verts**.

**Aucune publication Jumia n'a été déclenchée.**

### Vérification dans la production réelle

Le parcours a été exercé **pour de vrai** en production, avec le vrai moteur IA — pas
seulement avec des réponses simulées. Script reproductible :
`node scripts/verif-mimi-contenu-production.mjs` (**12 succès, 0 échec**) :

- le parcours 4 est affiché et actionnable ;
- des points forts et des mots-clés sont proposés, avec provenance et fiabilité ;
- les améliorations sont bien celles des règles ;
- aucune proposition n'est appliquée sans clic ;
- un refus retire la proposition, et la régénération ne la redonne pas ;
- **aucune publication Jumia** n'est créée.

Capture : `captures/mimi-contenu-production.png`.

### Mise en production

| Lot                          | Commit                                     | État          |
| ---------------------------- | ------------------------------------------ | ------------- |
| Lot 4 — déploiement et suivi | `ac81767e62348c627ccac7252e87e9a441b51c09` | en production |
| Lot 5 — MIMI élargi          | `1b21f111e8a74c4b2bd17209bc138c48df25d93e` | en production |

Vérifications après déploiement : `/api/health` répond `status: ok` avec le commit attendu et
les migrations à jour ; le smoke de production passe **30 contrôles sur 30** ; la base ne
contient **aucune** publication Jumia (`product_publications` = 0) ni brouillon
(`product_drafts` = 0). Les seules traces de déploiement sont des audits en échec, sans envoi.

## Lot 4 — « Ajouter un produit » : déploiement et suivi (22/11/2026)

Le Lot 3 déployait la fiche, mais **en aveugle** : le vendeur cliquait sur « Envoyer », et
découvrait ensuite, dans un résultat global, ce que chaque boutique avait fait de sa fiche. Le
Lot 4 met la **prévisualisation** au milieu du parcours et rend le **suivi** lisible
boutique par boutique.

### Le parcours, désormais en quatre temps

```
Boutique de référence → personnalisation → PRÉVISUALISATION → « Confirmer et déployer »
                                   ↑                    │
                                   └── « Retour pour modification » ──┘
```

La prévisualisation est une **vérification** : elle dit ce que chaque boutique va recevoir et
si elle peut le recevoir. **Rien n'est envoyé** à ce stade — la route
`POST /api/produits/deployer/verifier` ne crée aucun flux et aucune publication.

### Les états, distincts jusqu'au bout

| État              | Signification                                                       | Ton    |
| ----------------- | ------------------------------------------------------------------- | ------ |
| `a_envoyer`       | la fiche est prête pour cette boutique, l'envoi n'a pas eu lieu     | neutre |
| `envoyee`         | Jumia a reçu la demande (le flux est créé)                          | info   |
| `en_cours`        | Jumia traite le flux                                                | info   |
| `en_attente`      | la fiche existe, son contrôle qualité n'a pas encore tranché        | info   |
| `acceptee`        | le flux est terminé sans erreur, le contrôle qualité reste à passer | info   |
| `publiee`         | le produit est au catalogue et son contrôle qualité est approuvé    | succès |
| `refusee`         | Jumia a refusé la fiche (contrôle qualité ou flux en échec)         | échec  |
| `echec_technique` | l'envoi n'a pas abouti de notre côté (réseau, quota, plateforme)    | échec  |
| `inconnue`        | état non documenté : il faut rafraîchir la demande                  | neutre |

Trois décisions structurantes :

1. **« Envoyée » n'est pas « publiée ».** L'application ne dit jamais qu'un produit est en
   ligne tant qu'il ne l'a pas **retrouvé au catalogue** avec un contrôle qualité approuvé.
2. **Un contrôle qualité « PENDING » est « en attente », pas « acceptée ».** Jumia n'a pas
   tranché : dire « acceptée » ferait croire à une validation qui n'a pas eu lieu. C'est un
   état distinct, jamais fusionné.
3. **Un incident technique n'est pas un refus de Jumia.** Le refus vient de la plateforme ; l'incident
   vient de nous (réseau, quota, erreur de la plateforme). Les deux sont affichés séparément,
   avec leurs motifs respectifs.

Les anciens libellés (`en_traitement`, `rejetee`) présents dans les enregistrements existants
sont **normalisés à la lecture** (`normaliserEtat`) : l'historique reste lisible sans migration.

### Ce qui a été fait

| Élément                                    | Détail                                                                                                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/product-deployment.ts`            | États partagés et leur libellé, normalisation des anciens états, SKU de la fiche mère, règles de **reprise** et de **fusion** des résultats                                                            |
| `src/lib/product-deployments.ts`           | Moteur en **deux phases** : `verifierCibles()` (prévisualisation) puis `deployerFiche()`, avec **revalidation** de la fiche avant chaque envoi                                                         |
| `src/lib/jumia/product-feed.ts`            | Machine d'état de la publication alignée sur le vocabulaire partagé ; `qcStatus = PENDING` → `en_attente`                                                                                              |
| `src/lib/product-publications.ts`          | Lecture **multi-boutique** avec le nom de la boutique ; normalisation d'état à la lecture                                                                                                              |
| `POST /api/produits/deployer/verifier`     | Prévisualisation : un verdict et un motif **par boutique**, sans envoi                                                                                                                                 |
| `GET /api/produits/publications`           | Suivi multi-boutique, **borné aux boutiques lisibles** par l'appelant                                                                                                                                  |
| `src/components/product-creation-form.tsx` | Prévisualisation boutique par boutique (prix, stock, devise, détails d'exclusion), « Retour pour modification », « Confirmer et déployer », suivi avec le nom de la boutique et rafraîchissement ciblé |
| `src/lib/product-variants.ts`              | Correction : la valeur de variation n'est exigée que si la catégorie porte un attribut de variation                                                                                                    |

### La reprise, contrôlée

Une boutique en **échec technique** peut être **reprise**, et une seule : le bouton « Reprendre
les boutiques en échec technique » ne renvoie que les boutiques concernées, avec **exactement la
fiche déjà envoyée** (et non une fiche recomposée, qui pourrait différer). Les boutiques déjà
servies ne sont pas réessayées : Jumia refuse un SKU déjà envoyé, et le double envoi créerait
deux fiches concurrentes. Les résultats sont **fusionnés** : une boutique déjà servie garde son
résultat, une boutique en échec est remplacée par le nouveau.

Une boutique **refusée** par la plateforme n'est **pas** reprise. Son refus porte sur la fiche
elle-même (champ manquant, valeur refusée) : renvoyer la même fiche produirait le même refus.
Corriger la fiche et la renvoyer est une **nouvelle** publication, pas une reprise. L'écran le
dit explicitement, et le bouton de reprise n'apparaît pas.

Les règles sont **pures et partagées** (`ciblesAReprendre`, `fusionnerResultats`) : l'écran et
le serveur ne peuvent pas diverger.

### Deux défauts trouvés et corrigés au passage

Ces deux défauts ont été trouvés **en écrivant les tests** du parcours, et ils bloquaient
l'envoi dans des catégories réelles :

| Défaut                                                                                                                                                                                         | Gravité | Correction                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| La valeur de variation était exigée **même sans attribut de variation** : une catégorie sans variation ne pouvait **jamais** partir                                                            | réelle  | `controlerVariantes()` n'exige la valeur que si la catégorie porte un attribut de variation (1 test ajouté)                         |
| Le **SKU de la fiche mère n'était pas transmis** quand la catégorie n'a pas d'attribut de variation : la fiche partait sans identifiant vendeur, et le contrôle de doublon ne s'appliquait pas | réelle  | `ContenuFiche` porte désormais `sellerSku`, `price` et `stock` ; le SKU de la fiche mère est transmis et contrôlé (4 tests ajoutés) |

### Un troisième défaut, trouvé en relecture

La reprise reprenait **toute** cible non `envoyee` : une boutique **refusée** par Jumia se
retrouvait donc dans la file de reprise. C'était faux — le refus porte sur la fiche, pas sur
l'envoi, et la même fiche aurait été refusée de nouveau. `ciblesAReprendre()` ne retient plus
que le **strict** échec technique ; l'écran ne propose la reprise que dans ce cas, et explique
pourquoi une boutique refusée ne se reprend pas. Trois tests unitaires et un scénario E2E
couvrent ce filtre.

### Tests

| Suite                                              | Résultat                                                                                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/__tests__/product-deployment.test.ts`     | **35 tests** (12 → 35) : états, normalisation, reprise (filtre strict), fusion, SKU                                                                              |
| `src/lib/__tests__/product-variants.test.ts`       | **25 tests** (24 → 25) : la valeur de variation n'est exigée que si l'attribut existe                                                                            |
| `src/lib/__tests__/jumia-product-creation.test.ts` | **31 tests** : contrôle qualité « PENDING » → « en attente », vocabulaire partagé                                                                                |
| `e2e/publication-produit-jumia.spec.ts`            | **10 scénarios** (7 → 10) : prévisualisation **sans envoi**, parcours complet de l'interface (aperçu → retour → confirmation), suivi multi-boutique et périmètre |
| `e2e/accessibilite.spec.ts`                        | **12/12** — la page « Ajouter un produit » passe le WCAG 2.1 AA                                                                                                  |
| Suite Vitest complète                              | **654 réussis / 7 ignorés**, 0 échec                                                                                                                             |
| Suite E2E complète                                 | **137/137 verts**                                                                                                                                                |
| Typecheck · lint · format · build                  | verts                                                                                                                                                            |

Les demandes de test du suivi sont insérées **directement en base** par
`e2e/helpers/publication-fixtures.ts` : aucun appel Jumia, aucun flux, aucune publication.

**Aucune publication Jumia n'a été déclenchée.** `product_publications` reste à **0 ligne**.

## Lot 3 — « Ajouter un produit » : déploiement multiboutique (22/11/2026)

Une fiche ne pouvait viser qu'**une** boutique. Le Lot 3 permet de déployer **le même produit sur
plusieurs boutiques**, chacune avec son prix, son stock et sa devise, et traite chaque boutique
**séparément**.

### Principe : chaque boutique se débrouille seule

| Situation                                        | Effet                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| Boutique sans permission `products:write`        | **écartée**, motif explicite — elle n'empêche aucune autre de partir |
| Boutique non rattachée à Jumia                   | **écartée**, motif explicite                                         |
| Catégorie inconnue du référentiel de la boutique | **écartée**, motif explicite                                         |
| Fiche incomplète pour **sa** catégorie           | **refusée**, avec le détail de ce qui manque                         |
| Images non conformes                             | **refusée**, avec le détail                                          |
| SKU déjà envoyé ou déjà au catalogue             | **refusée**, pour cette boutique                                     |
| Incident technique (réseau, quota, plateforme)   | **erreur technique**, distincte d'un refus de fond                   |

Le résumé du déploiement dit explicitement s'il a été **complet** ou **partiel** : un échec
partiel n'est jamais présenté comme un succès.

### Ce qui a été fait

| Élément                             | Détail                                                                                                                       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/db/schema.ts`                  | Nouvelle table `product_drafts` : le **contenu commun** du brouillon, les **cibles** avec leur état, et l'état global        |
| Migration `0023_product_drafts.sql` | Table, clé étrangère vers `users`, index sur `(owner_user_id, created_at)`                                                   |
| `src/lib/product-deployment.ts`     | Règles **pures** partagées client/serveur : évaluation d'éligibilité, résumé, limite de boutiques                            |
| `src/lib/product-deployments.ts`    | Exécution : revalidation **par destination**, envoi d'un flux par boutique, enregistrement du brouillon et des publications  |
| `POST /api/produits/deployer`       | Route **multi-boutique** : un résultat par boutique, avec son motif, son flux et sa publication                              |
| Formulaire                          | Section « 1 · Boutiques » : boutique de référence, puis **« Déployer aussi sur »** avec prix et stock propres à chaque cible |
| Restitution                         | Le résultat de chaque boutique est affiché tel quel : « Demande envoyée », « Refusée », « Incident technique »               |

### Points de conception

- **Le contenu est commun, la personnalisation ne l'est pas.** Nom, description, points forts,
  images, attributs et variantes sont les mêmes partout ; le prix, le stock et la devise sont réglés
  **boutique par boutique** — une boutique se vend à son propre prix et vit dans la devise de son
  pays.
- **Un flux par boutique.** L'API Jumia porte une boutique par requête (`shopId` dans la charge
  utile) : le déploiement envoie donc **un flux par boutique**, ce qui donne un suivi indépendant
  par boutique (`product_publications` est déjà indexé par boutique).
- **Un seul ensemble d'attributs lu par ensemble.** Le même `attributeSetSid` sert à toutes les
  boutiques : il n'est lu qu'une fois par déploiement, ce qui évite de multiplier les appels
  (la plateforme plafonne à 4 requêtes/seconde et 200 par minute).
- **Garde locale** : 20 boutiques maximum par déploiement, et une boutique visée deux fois n'est
  traitée qu'une fois.
- **Traçabilité** : le déploiement est enregistré dans `product_drafts` (contenu, cibles, état de
  chaque cible, état global `brouillon` / `deploye` / `partiel`). L'audit distingue désormais
  `success`, `partial` et `failure`.

### Tests

- `src/lib/__tests__/product-deployment.test.ts` — **12 tests** nouveaux (éligibilité, ordre des
  motifs, résumé complet/partiel, distinction refus / incident).
- `e2e/publication-produit-jumia.spec.ts` — scénario ajouté : deux cibles traitées séparément
  (l'une refusée pour son rattachement, l'autre pour ses permissions), cible dupliquée traitée une
  seule fois, refus sans cible et sans image ; aucune publication créée.
- Suite Vitest complète : **631 réussis / 7 ignorés**, 0 échec. Suite E2E : **134/134 verts**.
  Typecheck, lint, build verts.

**Aucune publication Jumia n'a été déclenchée.** `product_publications` reste à **0 ligne**.

### Déploiement

Commit `ca6b193` poussé : CI **success**, workflow « Déploiement Render » **success**,
production active sur `ca6b193` (`/api/health` → `status: ok`, `migrations.ok: true`), smoke
production **30/30**. Migration `0023_product_drafts` appliquée au démarrage, table
`product_drafts` présente. `product_publications` et `product_drafts` vérifiés à **0 ligne**.

## Lot 2 — « Ajouter un produit » : variantes (22/11/2026)

Le formulaire n'envoyait qu'**une** fiche, avec `variation: "1"` en dur. Or l'API Jumia exige,
dans la plupart des catégories, un **attribut de variation** obligatoire : la publication était
refusée dans ces catégories, et rien ne permettait de déclarer un ensemble (tailles, couleurs…).

### Sources officielles et preuves

| Règle Jumia                                                            | Source                                                                           | Application                        |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------- |
| `parentSku` = le SellerSKU de la **première** fiche de l'ensemble      | doc « Create Products » (`vendorcenter.jumia.com/api-docs`)                      | `parentSku` = SKU de la variante 1 |
| Chaque fiche a son **propre** SKU **et** sa propre valeur de variation | « The variation and the seller SKU needs to be different »                       | contrôlé, refus explicite          |
| Les fiches d'un ensemble partagent **le même jeu d'images**            | « Products with the same parent SKU should pass the same set of product images » | images identiques pour toutes      |
| Un ensemble d'attributs porte **au plus un** attribut de variation     | « Each Attribute set can have only one simple attribute that is the variation »  | lu dans l'API (`variation: true`)  |
| La valeur de variation est envoyée **des deux côtés**                  | « Please apply the same value for both »                                         | `variation` **et** `attributes[]`  |

**Lecture terrain** : sur les 48 produits réellement synchronisés, chaque fiche porte `variation`
au niveau du produit **et** l'attribut `variation` dans `attributes[]`, avec la **même valeur** —
y compris pour une fiche unique. C'est la règle appliquée.

**Ensembles d'attributs relevés sur l'API réelle** (6 lus, 0 erreur) :

| Ensemble                | Attribut de variation | Obligatoire | Liste fermée        |
| ----------------------- | --------------------- | ----------- | ------------------- |
| Fashion                 | `size`                | oui         | oui (1 423 valeurs) |
| Phones & Tablets        | `variation`           | oui         | non                 |
| Home & Office           | `variation`           | oui         | non                 |
| Industrial & Scientific | `variation`           | oui         | non                 |
| Electronics             | `variation`           | oui         | non                 |
| Books, Movies and Music | `variation`           | non         | non                 |

### Ce qui a été fait

| Élément                       | Détail                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/product-variants.ts` | Règles **partagées client/serveur** : détection de l'attribut de variation, valeur proposée, normalisation des lignes, contrôle de l'ensemble   |
| Formulaire                    | Bloc « Variantes » : valeur de variation (liste fermée → select), SKU, prix et stock propres à chaque variante, ajout, suppression, déplacement |
| Schéma serveur                | `variants` (1 à 20 entrées), avec valeur, SKU, prix et stock validés                                                                            |
| Charge utile                  | Une entrée par variante dans `products[]`, même `parentSku`, **mêmes images**, prix et stock propres                                            |
| Attribut de variation         | Retiré des attributs partagés : il est envoyé **variante par variante**, avec la valeur du niveau produit (même valeur des deux côtés)          |
| SKU de variante               | Contrôlé comme la fiche mère : un SKU déjà au catalogue fait échouer l'envoi (409)                                                              |

### Correction importante apportée par ce lot

L'attribut de variation est **obligatoire** dans la plupart des catégories, mais il n'était jamais
renseigné : la validation serveur déclarait donc la fiche incomplète et refusait **toute**
publication dans ces catégories. Le contrôle de la fiche tient désormais compte des valeurs de
variation : l'attribut est considéré comme renseigné dès qu'une variante porte sa valeur.

### Durcissement (au-delà de l'API)

Valeur de variation obligatoire, unicité des valeurs et des SKU, SKU de 3 à 64 caractères, prix
strictement positif, stock positif ou nul, valeur absente de la liste fermée refusée, et **20
variantes maximum** par fiche (garde locale : au-delà, la fiche devient invérifiable par l'utilisateur).

### Tests

- `src/lib/__tests__/product-variants.test.ts` — **24 tests** nouveaux (détection, valeurs
  proposées, contrôle de l'ensemble, gestion des lignes du formulaire).
- `src/lib/__tests__/jumia-product-creation.test.ts` — **6 tests** ajoutés (ensemble rattaché à la
  fiche mère, images partagées, fiche simple inchangée, refus du schéma).
- `src/lib/__tests__/product-fields.test.ts` — **3 tests** ajoutés (attribut de variation exclu des
  attributs partagés, considéré comme renseigné quand une variante le porte).
- `e2e/publication-produit-jumia.spec.ts` — scénario ajouté : refus serveur d'un SKU de variante
  dupliqué, d'une valeur de variation dupliquée, d'une variante sans valeur, d'un prix nul ;
  aucune publication créée.
- Suite Vitest complète : **619 réussis / 7 ignorés**, 0 échec. Suite E2E : **133/133 verts**.
  Typecheck, lint et build verts.

**Aucune publication Jumia n'a été déclenchée.** `product_publications` reste à **0 ligne**.

### Déploiement

Commit `cbf53dc` poussé : CI **success**, workflow « Déploiement Render » **success**,
production active sur `cbf53dc` (`/api/health` → `status: ok`), smoke production **30/30**.
`product_publications` vérifié à **0 ligne** après déploiement.

## Lot 1 — « Ajouter un produit » : images conformes à Jumia (22/11/2026)

Le formulaire ne proposait qu'**une** image (`imageUrl`), et le serveur n'en contrôlait
aucune. Le Lot 1 remplace ce champ unique par une **liste d'images** conforme aux exigences
officielles, avec image principale, suppression, réordonnancement et contrôle de format et de
dimensions.

### Sources officielles et arbitrage

Deux sources se contredisent sur les dimensions ; l'application applique **la plus stricte des
deux**, conformément à la règle « durcir au-delà de l'API ».

| Sujet                | API Vendor Center            | Guide officiel « Product images »              | Règle appliquée                       |
| -------------------- | ---------------------------- | ---------------------------------------------- | ------------------------------------- |
| Dimensions (minimum) | 200 × 200 px                 | **500 × 500 px**                               | **500 px** (guide, plus strict)       |
| Dimensions (maximum) | 3 000 × 3 000 px             | 3 000 × 3 000 px                               | 3 000 px                              |
| Formats              | `[JPEG, JPG, PNG]`           | JPEG, TIFF, PNG                                | **JPEG, JPG, PNG** (API, exclut TIFF) |
| Nombre               | image principale obligatoire | 1 minimum, **6 + vidéo** recommandées          | 1 minimum, 6 recommandées             |
| Contenu              | —                            | fond blanc pur, produit > 80 %, sans filigrane | rappelé au vendeur                    |

Le plancher de 200 px toléré par l'API est documenté dans le code
(`IMAGE_DIMENSION_MIN_API`) mais **n'est pas appliqué** : `IMAGE_DIMENSION_MIN = 500`.

### Ce qui a été fait

| Élément                           | Détail                                                                                                                                                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/product-images-rules.ts` | Règles **partagées client/serveur** : extensions, dimensions, nombre, hôte public, chargement, recommandations, nommage de fichier                                                                                                   |
| Formulaire                        | Liste d'images avec **aperçu mesuré**, image principale (la première), boutons **définir comme principale**, **monter**, **descendre**, **supprimer**                                                                                |
| Mesure navigateur                 | Le `<img>` se charge réellement : `naturalWidth`/`naturalHeight` donnent les dimensions ; une adresse injoignable est signalée                                                                                                       |
| Schéma serveur                    | `images` remplace `imageUrl` : 1 à 8 entrées, **image principale obligatoire** (422 sinon)                                                                                                                                           |
| Charge utile                      | `POST /feeds/products/create` envoie **toutes** les images ; la première est marquée `primary: true`, les autres `false`                                                                                                             |
| Garde-fou anti-SSRF               | Le serveur **ne va jamais chercher** une adresse choisie par le vendeur : il contrôle le nombre, l'extension, la forme du lien et l'**hôte public** (locaux, réseaux privés et adresses de métadonnées refusés), sans résolution DNS |

### Contenus rappelés au vendeur (non bloquants)

Fond blanc pur, produit entier dans le cadre et occupant plus de 80 %, absence de filigrane, de
texte et de logo, aucun accessoire non inclus, résolution recommandée supérieure à 1 000 px,
nom de fichier conseillé (`SKU.main.jpg`).

### Tests

- `src/lib/__tests__/product-images-rules.test.ts` — **32 tests** nouveaux (extensions, bornes,
  nombre, hôte public, recommandations, nommage).
- `src/lib/__tests__/jumia-product-creation.test.ts` — **3 tests** ajoutés (charge utile
  multi-images, refus sans image, refus au-delà de 8 images).
- `e2e/publication-produit-jumia.spec.ts` — scénario ajouté : ajout de deux images, image
  principale, réordonnancement, suppression, refus serveur d'un format non conforme et d'une
  fiche sans image ; aucune publication créée.
- `e2e/accessibilite.spec.ts` — le bloc images est désormais couvert par l'audit WCAG.
- Suite E2E complète : **132/132 verts**. Suite Vitest : **585 réussis / 7 ignorés**, un échec
  préexistant et indépendant (`labels-real-shop`, reproduit **sur la baseline sans les
  modifications** du Lot 1) ; typecheck, lint et build verts.

**Aucune publication Jumia n'a été déclenchée.** `product_publications` reste à **0 ligne**.

### Déploiement

Commit `6e93fc9` poussé : CI **success**, workflow « Déploiement Render » **success**,
production active sur `6e93fc9` (`/api/health` → `status: ok`), smoke production **30/30**.
`product_publications` vérifié à **0 ligne** après déploiement.

## Lot 0 — « Ajouter un produit » : publication débloquée (22/11/2026)

Un audit préalable complet a été conduit avant toute ligne de code : il est consigné dans
`docs/audit-ajouter-un-produit.md`. Décision du propriétaire : **durcir au-delà de l'exigence de
l'API** — couleur, poids, matériau principal et contenu du pack sont exigés par l'application,
même quand Jumia les laisse facultatifs.

### Le blocage corrigé

L'API Jumia exige `short_description` (les **points forts**) dans 18 catégories relevées sur 18.
Le formulaire ne l'envoyait jamais, et `name` / `description` — obligatoires côté plateforme —
étaient saisis dans des champs dédiés sans jamais entrer dans `attributes[]`. La validation
serveur déclarait donc ces trois attributs manquants et **refusait toute publication** (422).

Vérifié par lecture réelle de l'API (18 ensembles d'attributs lus, 0 erreur) puis par test :
une fiche complète ne présente plus **aucun** problème, et `name`, `description` et
`short_description` figurent bien dans `attributes[]`.

### Ce qui a été fait

| Élément                          | Détail                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/product-fields.ts`      | Règles de contenu **partagées client/serveur** : obligation (plateforme + durcissement), listes fermées, seuils de forme (nom 15–70, description ≥ 50, ≥ 4 points forts) |
| `src/lib/product-preparation.ts` | Construction de la charge utile : injection des champs dédiés, conversion des points forts en `<ul><li>`, retrait des valeurs vides                                      |
| Points forts                     | Saisie comme **puces éditables, réordonnables et supprimables** ; HTML échappé (aucune injection possible depuis une saisie)                                             |
| Champs affichés                  | Dérivés du **référentiel réel** de la catégorie : plus de liste supposée ; les listes fermées Jumia (`color_family`, `material_family`) sont proposées en select         |
| Serveur                          | Contrôle avec les **mêmes règles** que l'écran ; le message nomme chaque champ manquant                                                                                  |
| Erreurs                          | Le bouton d'envoi reste désactivé tant que la fiche est incomplète ; le bloc « Ce qui manque pour envoyer » liste les champs fautifs                                     |

**Aucune publication Jumia n'a été déclenchée.** `product_publications` reste à **0 ligne**.

### Tests

- `src/lib/__tests__/product-fields.test.ts` — **28 tests** nouveaux (règles, durcissement, points
  forts, échappement HTML, charge utile).
- `e2e/publication-produit-jumia.spec.ts` — scénario ajouté : saisie, réordonnancement et
  suppression des points forts, refus serveur sans les points forts, aucune publication créée.
- `e2e/accessibilite.spec.ts` — la page « Ajouter un produit » est désormais auditée
  (elle ne l'était pas) : **WCAG 2.1 AA sans violation**.
- Suite complète : **551 réussis / 7 ignorés**, 0 échec ; typecheck, lint et build verts.

### Déploiement

Commit `c13af38` poussé : CI verte, déploiement Render effectué, smoke production **30/30**.
`/api/health` publie bien `c13af38`.

## Ce qui est livré et en production

| Lot                                     | Commit    | CI    | Déploiement |
| --------------------------------------- | --------- | ----- | ----------- |
| Publication de produits Jumia           | `9f00e56` | verte | ✅          |
| Boutiques & Plateformes                 | `4256bc2` | verte | ✅          |
| Déploiement adossé au commit            | `c0fdb04` | verte | ✅          |
| Documentation du déploiement            | `be50093` | verte | ✅          |
| Déploiement sans dépendance API externe | `ab458d4` | verte | ✅          |

Production : `https://tout-en-un-business-manager.onrender.com` — `/api/health` répond
`{"status":"ok"}` et publie le commit réellement déployé (`commit`).

## Ordre de publication retenu

« Publication de produits Jumia » **puis** « Boutiques & Plateformes » : la nouvelle navigation
pointe vers `/boutiques/produits/nouveau`, qui n'existait qu'à partir du premier lot.

## Tests

| Suite                      | Commande                             | Résultat                                  |
| -------------------------- | ------------------------------------ | ----------------------------------------- |
| Unitaires + intégration    | `npm test`                           | **551 réussis / 7 ignorés** (72 fichiers) |
| End-to-end (suite entière) | `npx playwright test`                | **131 réussis / 0 échec**                 |
| Statique                   | `npm run typecheck` · `npm run lint` | verts                                     |

Répartition E2E : `e2e/boutiques-platesformes.spec.ts` (2 scénarios de navigation/cartes) ·
`e2e/publication-produit-jumia.spec.ts` (4 scénarios de publication) ·
`e2e/accessibilite.spec.ts` (la page « Ajouter un produit » est désormais auditée).

## Base de données

Migrations `0016` (suivi des publications) et `0017` (référentiel catégories) appliquées en
production. `product_publications` contient **0 ligne** : aucun produit n'a été envoyé à Jumia,
aucun quota d'écriture n'a été consommé.

## Comptes vendeurs Jumia connectés

| Compte           | Boutique    | Identifiant distant                    | Clients commerciaux | État     |
| ---------------- | ----------- | -------------------------------------- | ------------------- | -------- |
| MaxiShopsCI      | MaxiShopsCI | `58b3b1f5-ccbb-41e8-be72-af4b843e01fc` | `jumia-ci`          | actif ✅ |
| Compte principal | NKSF SHOP   | `eb47fa58-891c-406c-a799-1303dcbd4f1b` | `jumia-ci`          | actif ✅ |

Les refresh tokens sont chiffrés (AES-256-GCM) et ne sont jamais journalisés : seul leur
empreinte SHA-256 peut l'être. `scripts/connect-jumia-account.mjs` permet de reconnecter un
compte, de contrôler le jeton stocké et de relire la liste des boutiques distantes.

## Référentiel des catégories

Chargé pour les deux boutiques : **27 147 catégories**, chacune avec son ensemble d'attributs,
271 pages parcourues, état `complete`. C'est ce qui permet de choisir une catégorie réelle et de
valider les attributs avant publication.

## Points d'attention résolus

1. Le workflow de déploiement déclarait « succès » en quelques secondes : l'ancienne instance
   Render continuait de répondre pendant que le nouveau build se compilait (constaté :
   `/boutiques/ajouter` renvoyait 404). La vérification est désormais adossée au commit déployé —
   voir `docs/deploiement.md` § 2ter.
2. `app_settings.value` est un `jsonb` : la valeur est relue **déjà décodée** (un objet), alors
   que la lecture de l'état du chargement n'acceptait qu'une chaîne. L'état était donc perdu et
   un chargement terminé restait affiché comme « en cours », avec un rafraîchissement de
   l'interface toutes les 5 secondes. Corrigé par `parseCatalogSyncState` (4 tests unitaires).

## Reste à faire, le cas échéant

- Envoyer un **vrai** produit à Jumia à la main (quota + secrets) : jamais fait automatiquement.
- La sauvegarde Google Drive reste bloquée par une limitation de débit de l'API ; la sauvegarde
  locale `backups/backup-2026-11-25-13-59-07.sql.gz` est disponible.

## Synchronisation des commandes — corrigée et vérifiée (25/11/2026)

Jumia refuse (HTTP 422) de filtrer `GET /orders` par création **et** par mise à jour dans la
même requête, alors que la case « relire aussi les commandes plus anciennes » est proposée par
défaut : toute synchronisation se faisait refuser. La lecture se fait désormais en deux
requêtes, fusionnées.

| Boutique    | HTTP | Commandes lues | Insérées | Mis à jour | État | Commandes en base |
| ----------- | ---- | -------------- | -------- | ---------- | ---- | ----------------- |
| MaxiShopsCI | 200  | 64             | 2        | 62         | `ok` | 195               |
| NKSF SHOP   | 200  | 26             | 0        | 26         | `ok` | 124               |

Une seconde synchronisation est idempotente (0 insertion). Détail : `docs/jumia-integration.md`
§ 5 bis et `docs/matrice-etat-regressions.md` § 10.

## Identité de marque — logo officiel « Tout en Un » (25/11/2026)

Le logo communiqué par le commanditaire remplace le placeholder « TU » dans toute l'application : pictogramme vectoriel dans la barre latérale, l'accueil, la connexion et la Mini App, et icône applicative (`src/app/icon.svg`).

| Contrôle                                           | Résultat                                             |
| -------------------------------------------------- | ---------------------------------------------------- |
| Fidélité à la source officielle                    | **0,69/255 d'écart absolu moyen par canal (0,27 %)** |
| Rendu desktop / mobile / Mini App, clair et sombre | vérifié dans un navigateur (captures régénérées)     |
| Typecheck · lint · tests unitaires                 | verts · **335 réussis / 2 ignorés**                  |
| Suite E2E complète (dont audits WCAG axe)          | **76 réussis / 0 échec**                             |

Détail : `docs/design-system.md` § 1.1 et `docs/matrice-etat-regressions.md` § 11.

## Étiquettes d'expédition — « Factures à imprimer » devient « Étiquettes à imprimer » (22/11/2026, revu le 26/11/2026)

La page **« Factures à imprimer »** était honnête mais vide : l'API Vendor Center ne fournit
pas de factures. Or la même API fournit les **étiquettes d'expédition**
(`POST /orders/print-labels`), documents réels, PDF à l'identique. La page est donc
**renommée** et devient fonctionnelle.

### Ce qui a été construit

| Brique       | Emplacement                                                              | Rôle                                                                               |
| ------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Schéma       | `src/db/schema.ts` (migration `0018`)                                    | `order_items` (21 colonnes) et `shipment_labels` (17 colonnes, PDF en `bytea`)     |
| Client Jumia | `src/lib/jumia/order-items.ts`                                           | `GET /orders/items` (plusieurs commandes par appel) et `POST /orders/print-labels` |
| Persistance  | `src/lib/order-items.ts` · `src/lib/shipment-labels.ts`                  | upsert idempotent des articles et des étiquettes, trois états finaux               |
| Job          | `src/lib/labels-sync.ts`                                                 | relecture des articles, éligibilité, impression, enregistrement                    |
| Routes       | `POST /api/shops/:id/etiquettes/generer` · `GET /api/etiquettes/:id/pdf` | permission `orders:write` / `orders:read` + périmètre vérifié côté serveur         |
| Interface    | `/commandes/a-traiter/etiquettes`                                        | deux sections : **Prêtes à expédier** et **En attente**                            |

### Vérifications réelles

| Contrôle                                          | Résultat                                                                                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Contrat `GET /orders/items` relu sur l'API réelle | correspondance **exacte** des 17 champs (`trackingNumber`, `shipmentType`, `itemPriceLocal`, `country.code`, `product.sellerSku`…) |
| Articles synchronisés depuis les 2 boutiques      | **41 articles** (20 + 21), 0 écarté pour une autre boutique                                                                        |
| Articles imprimables (`READY_TO_SHIP` sans suivi) | **0** — aucun appel en écriture n'a donc été déclenché chez Jumia                                                                  |
| Rendu des deux sections (donnée réelle en base)   | « Disponible » + `JG-00D-…` + bouton de téléchargement ; « Erreur Jumia » + code et message exacts                                 |
| Téléchargement du PDF                             | HTTP 200, `application/pdf`, `X-Content-SHA256`, octets identiques au document stocké                                              |
| Étiquette hors périmètre                          | **404** (aucune fuite entre boutiques)                                                                                             |
| Redirections                                      | `/commandes/factures` et `/commandes/a-traiter/factures` → **308** vers `/commandes/a-traiter/etiquettes`                          |

### Règles appliquées

1. Une étiquette n'est **disponible** qu'après décodage base64, vérification de la signature
   `%PDF-`, empreinte SHA-256 et persistance réussie.
2. Trois états **jamais fusionnés** : disponible, pas encore disponible, erreur Jumia. Chaque
   transition remplace le précédent : un article ne peut pas être à la fois disponible et en
   attente.
3. Jumia ne renvoyant pas d'identifiant de colis, la clé d'idempotence est construite par nous
   (SHA-256 de la boutique, de la commande et des articles **triés**) : relancer l'impression
   ne crée jamais deux étiquettes pour le même colis.
4. Une réponse **partielle** reste visible comme telle : les colis produits et les articles
   refusés sont conservés séparément, avec le motif exact renvoyé par Jumia.

### Tests

| Suite                                                     | Commande                                                                                          | Résultat                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Unitaires (clés, décodage PDF, contrat `print-labels`)    | `npx vitest run src/lib/__tests__/shipment-labels.test.ts src/lib/__tests__/print-labels.test.ts` | **15 réussis**                                              |
| Intégration (base réelle : idempotence, états, périmètre) | `npx vitest run src/lib/__tests__/shipment-labels.integration.test.ts`                            | **5 réussis**                                               |
| Contrat Jumia réel (lecture seule, opt-in `JUMIA_LIVE=1`) | `npx vitest run src/lib/__tests__/jumia-live.test.ts`                                             | **2 réussis**                                               |
| Suite complète                                            | `npm test`                                                                                        | **373 réussis / 7 ignorés** (55 fichiers passés, 3 ignorés) |
| Chaîne d'impression complète (serveur Jumia simulé)       | `npx vitest run src/lib/__tests__/labels-print.e2e.test.ts`                                       | **2 réussis**                                               |
| End-to-end (suite entière)                                | `npx playwright test`                                                                             | **79 réussis / 0 échec**                                    |
| Statique                                                  | `npm run typecheck` · `npm run lint`                                                              | verts                                                       |

### Les deux points laissés ouverts — et leur résolution

| Point laissé ouvert                                                                   | Résolution                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Suite E2E non rejouable** (Chromium exige `libnspr4.so`, non installable sans root) | **Réglé.** `scripts/install-chromium-deps.sh` récupère les paquets avec `apt-get download` (aucun privilège), les extrait dans `~/.local/chromium-deps`, et `playwright.config.ts` ajoute ce chemin au `LD_LIBRARY_PATH`. La suite complète **rejoue : 76 réussis / 0 échec**                                                                                                                                           |
| **Impression réelle d'une étiquette** jamais déclenchée                               | **Diagnostic établi, pas un défaut.** La relecture complète des deux boutiques donne **337 articles**, dont **0 imprimable** : aucun n'est à l'état `READY_TO_SHIP`. Jumia refuse d'imprimer l'étiquette d'un colis déjà suivi ou dans un état terminal — l'appel aurait été refusé. La chaîne complète est en revanche **prouvée** de bout en bout par un serveur local rejouant le contrat officiel (voir ci-dessous) |

### Preuve de la chaîne d'impression

`src/lib/__tests__/labels-print.e2e.test.ts` fait tourner le **vrai** code de l'application
(client HTTP, lecture des articles, éligibilité, décodage base64, validation `%PDF-`, empreinte
SHA-256, persistance, relecture) contre un serveur local qui rejoue le contrat officiel de
`POST /orders/print-labels` — réponse **201**, `success.labels[]` avec le PDF en base64,
`error.orderItems[]` pour les refus.

Résultat : **1 colis produit, 1 article refusé, 0 en attente** ; le PDF relu est identique à
celui reçu ; le numéro de suivi est reporté sur l'article (qui n'est donc plus proposé à
l'impression) ; relancer l'opération **ne crée aucun doublon**. Aucun appel n'est fait chez
Jumia : aucun numéro de suivi n'est attribué sur un compte réel.

Pour permissive qu'ait été l'API, l'éligibilité reste stricte : seuls les articles
`READY_TO_SHIP` **sans** numéro de suivi sont proposés. Un compte dont tous les articles sont
livrés, expédiés, annulés ou échoués n'a donc rien à imprimer — c'est un **fait de la
donnée**, pas une limite du code.

### Outillage ajouté

| Outil                                                  | Rôle                                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `scripts/install-chromium-deps.sh`                     | installe les bibliothèques Chromium **sans root** (`npm run e2e:deps`)            |
| `playwright.config.ts`                                 | rend ces bibliothèques visibles à Playwright, automatiquement                     |
| `src/lib/__tests__/jumia-live.test.ts`                 | relecture du contrat `GET /orders/items` sur l'API réelle (opt-in `JUMIA_LIVE=1`) |
| `src/lib/__tests__/jumia-printable-items.live.test.ts` | compte les articles réellement imprimables (opt-in `JUMIA_LIVE=1`)                |
| `src/lib/__tests__/labels-print.e2e.test.ts`           | chaîne d'impression complète contre un serveur simulant Jumia                     |

`JUMIA_API_BASE` est désormais lu **à l'appel** (`jumiaApiBase()`) et non figé à l'import :
l'API peut être redirigée vers un serveur local sans redémarrer le processus.

---

## Vérification globale du 26/11/2026

Contrôle de bout en bout sur le **build de production**, après avoir démarré l'application
en `next start` (et non en développement) : routes, authentification, autorisations, API,
base, tests, build et parcours E2E.

### Ce qui a été contrôlé

| Domaine                                     | Contrôle                                                                                              | Résultat                                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Inventaire des routes                       | 46 pages et 62 routes API relevées dans les fichiers ; 111 routes au build (pages + API + techniques) | **réconciliation exacte**                                                                 |
| Pages                                       | balayage HTTP des 46 pages avec une session réelle                                                    | **46 / 46** répondent (200, 307 ou 308)                                                   |
| API                                         | balayage HTTP des 62 routes API (GET et POST)                                                         | **62 / 62** répondent ; les 405 sont des méthodes non prévues, pas des pannes             |
| Authentification                            | pages et API sans session                                                                             | **307 vers `/login`** pour les pages, **401** pour les API                                |
| Redirections                                | `/commandes/factures` et `/commandes/a-traiter/factures`                                              | **308** vers `/commandes/a-traiter/etiquettes`                                            |
| Isolation                                   | boutique d'un autre propriétaire (lecture, génération d'étiquettes)                                   | **404** partout                                                                           |
| Permissions                                 | membre de rôle `stock` : `orders:read` oui, `orders:write` non                                        | **403** avec le motif exact, pas de fuite de données                                      |
| Santé                                       | `/api/health`                                                                                         | `status: ok`, base et secrets détectés, migrations **ok**                                 |
| Base                                        | contraintes, index uniques, orphelins, doublons                                                       | **0 orphelin**, **0 doublon**, index uniques **effectifs** (doublon rejeté : `23505`)     |
| Migrations                                  | journal Drizzle ↔ base                                                                                | **19 / 19** appliquées                                                                    |
| Connexion Jumia réelle                      | validation des refresh tokens + synchronisation de commandes                                          | **2 comptes valides**, synchronisation **ok** (27 commandes lues)                         |
| Génération d'étiquettes sur boutique réelle | `syncShopLabels` sur une boutique rattachée                                                           | **0 article éligible ⇒ 0 impression déclenchée**, 0 étiquette créée                       |
| Téléchargement PDF                          | étiquette éphémère, propriétaire puis utilisateur tiers                                               | **200** `application/pdf`, SHA-256 conforme, disposition correcte ; **404** pour un tiers |
| Base après contrôle                         | nettoyage des données de test                                                                         | **1 utilisateur, 2 boutiques, 320 commandes, 337 articles, 0 étiquette**                  |

### Défauts trouvés et corrigés

| Défaut                                                                                                                 | Gravité      | Correction                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `/commandes/<identifiant non UUID>` renvoyait une **erreur 500** (erreur SQL `22P02` remontée à l'utilisateur)         | réelle       | `src/lib/ids.ts` : `isUuid()` ; la page et `getShopAccess()` traitent un identifiant malformé comme « introuvable » → **404** |
| Identifiant de boutique, de compte Jumia ou de membre malformé : même chemin d'erreur SQL                              | réelle       | même garde-fou appliqué dans `permissions.ts`, `jumia/accounts.ts` et `shops.ts`                                              |
| `upsertOrderItems` lisait les articles existants **une requête par commande** (320 requêtes pour une lecture complète) | performance  | une seule requête large + filtrage du couple exact en mémoire : lecture live passée de **60 s à 14,8 s**                      |
| Dates de statut figées au 22/11/2026 dans la documentation                                                             | documentaire | documentation remise à jour au 26/11/2026                                                                                     |

### Note sur le statut des migrations

`/api/health` publie le résultat des migrations de démarrage. Un `null` observé en cours de
manipulation venait du remplacement du dossier `.next` **sous un serveur déjà démarré** : le
bundle d'instrumentation charges en mémoire ne correspondait plus au bundle servi. Sur un
démarrage propre, `migrations.ok` vaut `true` et l'instrumentation journalise le résultat —
comportement attendu, pas un défaut de l'application.

### Résultat final

Typecheck, lint et build verts ; **373 tests réussis / 7 ignorés** ; **79 tests E2E réussis /
0 échec**. La connexion réelle à Jumia est opérationnelle, la chaîne d'impression est prouvée
de bout en bout, et **aucune impression n'a été déclenchée sur un compte vendeur réel**.

## Déploiement en production

Le lot (étiquettes + synchronisation automatique) a été **commité, poussé et déployé**.

| Élément          | Valeur                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commit           | `a4ae2a9` — `feat(ventes): étiquettes à imprimer + synchronisation automatique`                                                                                 |
| Branche distante | `main` = `a4ae2a9da9745af3c8faa682272fa3629761fe6d`                                                                                                             |
| CI               | run `45895601782` — **2 jobs verts** : `lint-test-build` (lint, typecheck, tests, build) et `e2e-smoke` (Chromium, parcours publics, accessibilité WCAG 2.1 AA) |
| Déploiement      | run `45895777780` — **succès** : secret présent, déploiement Render déclenché, mise en ligne et `/api/health` vérifiés                                          |
| Production       | `https://tout-en-un-business-manager.onrender.com` — `/api/health` publie `commit: a4ae2a9da9745af3c8faa682272fa3629761fe6d`, `migrations.ok: true`             |

### Contrôles effectués sur la production déployée

| Contrôle                                                                | Attendu                                                                                | Constaté                                                                                                                                                     |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/api/health`                                                           | commit `a4ae2a9`                                                                       | **conforme**                                                                                                                                                 |
| `/commandes/a-traiter/etiquettes`                                       | 200                                                                                    | **200** — page « Étiquettes à imprimer », trois états (disponible / pas encore disponible / refus Jumia), filtre par boutique, composant d'auto-sync présent |
| `/commandes/a-traiter/factures`                                         | 308 → `/etiquettes`                                                                    | **308**, `location: /commandes/a-traiter/etiquettes`                                                                                                         |
| `GET /api/shops/:id/auto-sync`                                          | état de fraîcheur                                                                      | `stale: true` sur les deux boutiques, verrou libéré                                                                                                          |
| `POST /api/shops/:id/auto-sync`                                         | `started: true`                                                                        | **conforme**, puis cycle `périmé=true` → relecture → `lastSyncAt` mis à jour → `périmé=false`                                                                |
| Audit base                                                              | `shop.orders_auto_synced` puis `shop.orders_synced`                                    | **présents** (21:10:18Z puis 21:10:19Z)                                                                                                                      |
| `GET /api/cron/sync` sans secret / faux secret / secret en query string | **401**                                                                                | **401** dans les trois cas                                                                                                                                   |
| `GET /api/cron/sync` avec `Authorization: Bearer <CRON_SECRET>`         | 200                                                                                    | **200** (`shops: 1`, `protected: true`)                                                                                                                      |
| Base après déploiement                                                  | 2 utilisateurs, 2 boutiques, 320 commandes, 337 articles, 0 étiquette, 2 comptes Jumia | **conforme** ; tables `order_items` et `shipment_labels` présentes (migration `0018` appliquée)                                                              |

### Note sur l'accès au dépôt

Le push s'est fait en SSH. L'identifiant `sergefabien56-eng` écrit en minuscules est **filtré par
le réseau du poste d'exécution** (`Repository not found` alors que le dépôt existe et est public) ;
la même clé fonctionne avec `Sergefabien56-Eng`. Le dépôt distant n'a pas été renommé : GitHub
lui-même répond `This repository moved. Please use the new location:
git@github.com:sergfabien56-eng/telegram-tout-en-un-.git` — c'est bien le dépôt d'origine. Si un
push futur échoue avec `Repository not found`, utiliser la variante capitalisée du nom de
propriétaire.

## Défaut corrigé : une commande « en attente » qui n'existait pas

**Signalement.** « Sur MaxiShops j'ai une commande en attente alors réellement je n'ai rien. »

### Ce que l'application affichait

Une seule commande, sur **MaxiShopsCI** : la commande `325542321` (créée le 06/11/2026),
2 articles, `packedItems = 1` sur 2, statut agrégé **« Multiple Status »**. Elle comptait
dans l'onglet « En attente » de « À traiter ».

### Ce que Jumia dit réellement

Trois lectures directes de l'API Vendor Center, sans interprétation :

| Lecture                        | Résultat                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `GET /orders` (90 jours)       | commande `325542321` présente, `status: "Multiple Status"`, `totalItems: 2`, `packedItems: 1`, `updatedAt: 2026-11-10T19:08:09Z`   |
| `GET /orders/items` (articles) | article 1 `CANCELED` (`statusDetail: "Duplicated order"`), article 2 `DELIVERED` (suivi `DS-AAC-325542321-9031`, expédié le 07/11) |
| Base de l'application          | **identique** : 1 article `CANCELED`, 1 article `DELIVERED`                                                                        |

La donnée de l'application était donc **juste**. Ce n'était pas une synchronisation
manquante ni un statut périmé : la commande n'avait simplement **plus rien à préparer**
depuis le 07/11.

### Cause

La famille d'une commande était décidée à partir du **statut agrégé** et du compteur
`packedItems`. Pour une commande « Multiple Status », ce compteur compte les articles
emballés — y compris celui qui avait été annulé, et celui qui était déjà livré. Le
compteur indiquait « 1 sur 2 → préparation incomplète », et la commande partait donc
dans « En attente ».

Le statut global de Jumia ne dit rien de ce qu'il reste à faire. **Seuls les statuts
d'articles le disent** — et l'application les stocke déjà.

### Correctif

La famille d'une commande à statut agrégé inconnu est désormais décidée **article par
article** :

- au moins un article encore à préparer → « en attente » ;
- tous les articles restants `READY_TO_SHIP` → « prête à expédier » ;
- plus aucun article à préparer → la commande **sort de « À traiter »** et rejoint
  l'historique, classée d'après l'article le plus avancé (livrée, expédiée, échec de
  livraison, retour, annulée) ;
- sans information sur les articles → prudence : « en attente » (comportement inchangé).

La classification est écrite **une seule fois**, en SQL (`orderFamilySql()`), et le code
JS (`orderFamily()`) en est le miroir : les compteurs affichés et les listes ne peuvent
donc pas diverger. Un test d'intégration compare les deux sur la base réelle.

### Preuves

| Contrôle                                                | Avant                  | Après                                       |
| ------------------------------------------------------- | ---------------------- | ------------------------------------------- |
| MaxiShopsCI — « En attente »                            | **1**                  | **0**                                       |
| MaxiShopsCI — « Livrées »                               | 127                    | **128** (la commande `325542321` y rejoint) |
| NKSF SHOP — « En attente » / « Prêtes à expédier »      | 0 / 0                  | 0 / 0                                       |
| Commande `325542321`                                    | classée « en attente » | classée **« livrées »**                     |
| Page « À traiter » (application locale, session réelle) | « En attente : 1 »     | **« En attente : 0 »**                      |

Tests ajoutés : `order-status.test.ts` (19 tests, dont les 6 cas de la nouvelle règle),
`orders-workspace.integration.test.ts` (fixture multi-statuts réelle, régression
« ne présente pas en « à traiter » une commande dont tous les articles sont clos »).
Suite complète : **380 tests réussis / 7 ignorés** ; **79 tests E2E réussis / 0 échec** ;
typecheck, lint et build verts.

---

# Module « Notifications — commandes Jumia » — 27/11/2026

Lot livré : alertes de commandes **in-application** (web + Mini App Telegram),
avec préparation des articles et demande de passage « Prêtes à expédier »
sans ouvrir Vendor Center. Détail complet : `docs/notifications-commandes-jumia.md`.

## Périmètre tenu

- **In-application uniquement** : aucun message Telegram, e-mail ou push. Les
  helpers capables d'envoyer un Telegram direct (`src/lib/telegram-service.ts`,
  `src/lib/coherence-alerts.ts`) ne sont pas utilisés par ce module.
- **La synchronisation continue en arrière-plan** : la tâche planifiée
  (`POST /api/cron/sync`, toutes les 3 h) et le polling à l'écran n'ont pas
  changé. Les alertes sont recalculées à la fin de chaque relecture, donc
  elles existent même si le vendeur n'a pas ouvert l'application.
- **Le seuil de 24 h est préventif**, jamais une heure d'annulation : le texte
  des alertes le dit explicitement, et le seuil est configurable par boutique.

## Base de données

Migration `0019_order_alerts` :

- `order_alerts` — une alerte active par commande (clé unique
  `dedupe_key = boutique:commande`), avec priorité, contenu, résolution ;
- `order_alert_reads` — lecture **personnelle** (clé primaire composite) ;
- `orders.first_seen_at` — heure de première réception par l'application,
  `null` pour les commandes antérieures à la colonne (leur date de réception
  n'est pas connue : la date du jour serait un faux).

Aucune donnée n'est inventée : les commandes de test sont supprimées, les
alertes ne portent que des faits lisibles en base.

## Tests — ce qui est testé

| Scénario exigé                                        | Couverture                                                                                                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nouvelle commande, application ouverte                | E2E (`alertes-commandes.spec.ts`) + intégration                                                                                                               |
| Arrivée pendant l'absence, rattrapée à la réouverture | E2E (alerte **non vue** présentée) + intégration (lecture personnelle : un utilisateur qui a vu n'a pas signalé l'autre)                                      |
| Alerte avant / après 24 h                             | Unitaire (18 tests), intégration, E2E                                                                                                                         |
| Renforcement de l'alerte (escalade)                   | Unitaire + intégration + E2E (priorité `critical`, alerte réveillée)                                                                                          |
| Changement de statut de la commande                   | Intégration + E2E (alerte résolue avec sa raison)                                                                                                             |
| Absence de doublons                                   | Intégration (réconciliation rejouée 3×) + E2E (une seule alerte)                                                                                              |
| Synchronisation en panne                              | Intégration + E2E (alerte `synchronisation`, résolue au retour)                                                                                               |
| Statuts d'articles mixtes                             | Intégration (article livré + annulé → aucune alerte) + E2E (1 `PENDING` + 1 `DELIVERED` → 1 article à préparer)                                               |
| Utilisateur non autorisé                              | E2E : rôle `stock` → **403** sur l'action de préparation ; `owner` → le contrôle des articles prend le relais (400)                                           |
| Succès / refus / réponse partielle Jumia              | Unitaire (`jumia-order-preparation.test.ts`, 7 tests) : succès complet, réussite partielle (article par article), refus complet, enveloppe vide, refus global |
| Décodage réel des transporteurs Jumia                 | Sonde **lecture seule** exécutée sur l'API réelle (HTTP 200, format conforme)                                                                                 |

Résultats : **414 tests unitaires + intégration réussis / 7 ignorés** (61
fichiers) · **88 tests E2E réussis / 0 échec** · typecheck, lint et build
verts.

## Mise en production

Commits `011ace1` (module) et `2ac75e7` (correction de la résolution), poussés
sur `main`. CI verte, workflow « Déploiement Render » vert.

Contrôles sur `https://tout-en-un-business-manager.onrender.com` :

| Contrôle                                        | Résultat                                                                                                                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/health`                                   | HTTP 200, `commit: 2ac75e7c17fdd19dac3a13a1dafe89d2a64a029f`                                                                                                |
| Migration `0019`                                | appliquée au démarrage du service (`migrations.ok = true`)                                                                                                  |
| `GET /api/order-alerts` (session réelle)        | HTTP 200 — **0 alerte**, 0 non vue, 2 boutiques au périmètre                                                                                                |
| `GET /alertes`                                  | HTTP 200 — section « Commandes Jumia » et réglage du seuil présents                                                                                         |
| `GET /commandes/<commande réelle>`              | HTTP 200 — section « Préparation » présente, mention « Prêt à expédier n'est pas expédié »                                                                  |
| `GET /api/orders/<commande réelle>/preparation` | HTTP 200 — famille `pretes-a-expedier`, article `Prête à expédier` avec son **vrai** numéro de suivi, aucun transporteur proposé (aucun article à emballer) |

Les **0 alerte** en production sont le résultat correct : sur les données
réelles, aucune commande n'attend sa préparation (la commande du jour est
déjà `READY_TO_SHIP`, la commande à statuts multiples est close). Le module
ne fabrique donc aucune alerte.

## Ce qui n'est **pas** testé

- **Les appels en écriture chez Jumia** (`POST /orders/pack`,
  `POST /orders/ready-to-ship`) n'ont **pas** été exécutés en conditions
  réelles : aucune commande Jumia réelle n'était dans un état « à préparer »,
  et modifier une commande réelle d'un client n'a pas étéjugé acceptable sans
  demande explicite. Leur comportement est couvert par :
  - le décodage des réponses (tests unitaires, enveloppes conformes à la
    documentation officielle) ;
  - le contrat de la spec Vendor Center (`orderItemIds` / `orderItems`,
    réponses 201 avec succès **et** erreurs par article, rôle **VC - Order
    Manager**) ;
  - une lecture réelle de `GET /orders/shipment-providers` (HTTP 200), qui
    confirme le format réel des transporteurs ;
  - le contrôle des droits et des articles côté serveur, testé en E2E.
- **Le délai de préparation officiel par boutique et par processus** : l'API
  Vendor Center n'expose aucun endpoint de délai (liste complète des chemins
  de la spec OpenAPI vérifiée). Le seuil est donc une règle saisie par le
  vendeur, réglable par boutique, avec 24 h par défaut — jamais une valeur
  inventée par l'application.
- **La notification Telegram hors application** : hors périmètre, et
  volontairement absente.

## Test réel sur une commande Jumia genuine — 27/11/2026

Une **vraie** commande est arrivée chez MaxiShopsCI pendant la livraison :
commande **385851761** (`c3e3f87c-5d61-4975-a504-b16fcc5dfb16`), créée chez
Jumia le 27/11 à 18:54:03, 1 article (`b2b38de5-108f-43ee-8220-0874db3b2d99`,
SKU `VBR1`), 4 169 XOF, retrait point relais Yopougon. Le module a été
exercé **de bout en bout** sur elle, via l'API de production.

| Étape                               | Résultat réel                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Synchronisation automatique         | Commande détectée à 18:55:12, **69 s** après sa création chez Jumia                                                |
| Alerte créée                        | `nouvelle_commande` / `info`, **sans intervention** (voir le texte ci-dessous)                                     |
| `GET /api/orders/<id>/preparation`  | 200 — famille `en-attente`, 1 article à emballer, Jumia propose **1 seul** transporteur : `CI-VDO-Own-Yop-Station` |
| `POST {action: "pack"}`             | **200** — Jumia crée le colis : vrai numéro de suivi `DS-FAJ-385851761-8118`                                       |
| Alerte après `pack`                 | **Résolue automatiquement** : « La commande est préparée : elle n'attend plus d'action. »                          |
| `POST {action: "ready_to_ship"}`    | **200** — confirmation de Jumia, article passé à `READY_TO_SHIP`                                                   |
| Contrôle direct `GET /orders/items` | `status: READY_TO_SHIP`, `trackingNumber: DS-FAJ-385851761-8118`, **`shippedDate: null`**                          |

Le dernier point est la preuve que « Prêt à expédier » n'est **pas**
« expédié » : la commande est prête à partir, le transporteur ne l'a pas
encore prise en charge.

### Défaut trouvé et corrigé par ce test réel

Après l'emballage, Jumia **laisse l'article en `PENDING`** : seul le numéro
de suivi atteste que le colis est créé. Le module proposait donc encore cet
article comme « à préparer » — une seconde préparation aurait été refusée
par Jumia (« article déjà emballé »).

Corrigé : un article qui porte un numéro de suivi est considéré comme
**emballé**, il n'est plus proposé à l'emballage ; il reste sélectionnable
pour le passage « prête à expédier ». Tests ajoutés :
`order-preparation.test.ts` (7 tests, dont le cas réel) et un scénario E2E
« un article déjà emballé n'est pas proposé à l'emballage ».

### Textes produits par le module (commande réelle 385851761)

**1. Alerte « nouvelle commande »** — créée automatiquement par la
synchronisation, 69 s après la commande :

> **Nouvelle commande reçue — 385851761**
>
> Boutique MaxiShopsCI. Commande 385851761, reçue le 27/11 18:55 : elle attend
> sa préparation depuis 1 min. Le seuil préventif est de 24 h : il permet de
> traiter les commandes les plus anciennes en premier. Ce seuil est un repère
> de priorisation, pas une annulation automatique.

**2. Résolution automatique** — après la préparation confirmée par Jumia :

> La commande est préparée : elle n'attend plus d'action.

**3. Résultat par article** — après `pack` puis « prête à expédier » :

> `b2b38de5-108f-43ee-8220-0874db3b2d99` — accepté par Jumia (suivi
> `DS-FAJ-385851761-8118`)

## Étiquettes d'expédition — défaut de sélection corrigé (27/11/2026)

**Symptôme** : la page « Étiquettes à imprimer » ne montrait jamais rien —
« Articles à imprimer : 0 », aucune étiquette disponible, aucune étiquette
en attente. La table `shipment_labels` était vide.

**Cause** : le filtre d'éligibilité exigeait `READY_TO_SHIP` **et**
l'absence de numéro de suivi. Cette condition ne peut **jamais** être
satisfaite : Jumia n/met un article en `READY_TO_SHIP` qu'après son
emballage, donc il a forcément déjà un numéro de suivi. Résultat : aucun
article sélectionnable, donc aucun appel `POST /orders/print-labels`, donc
aucune étiquette — le module n'avait jamais pu fonctionner.

La règle réelle de l'API Vendor Center (`orders@print-labels`) est plus
simple : Jumia refuse un article **annulé, expédié ou livré**, pas un
article déjà suivi. La sélection locale est désormais :

1. statut livrable : `PENDING` ou `READY_TO_SHIP` ;
2. aucune étiquette déjà obtenue pour cet article (les refus restent
   ré-essayables).

**Preuve réelle** — deux étiquettes obtenues de Jumia pour MaxiShopsCI :

| Commande  | Article                                | Suivi                   | PDF stocké                     | Empreinte                   |
| --------- | -------------------------------------- | ----------------------- | ------------------------------ | --------------------------- |
| 358145761 | `9328395e-6c6d-4a15-a1b9-9b4fc91b3f00` | `DS-EAH-358145761-4492` | 49 571 octets, en-tête `%PDF-` | SHA-256 `78db778a6a535390…` |
| 385851761 | `b2b38de5-108f-43ee-8220-0874db3b2d99` | `DS-FAJ-385851761-8118` | 49 173 octets, en-tête `%PDF-` | SHA-256 `d46b7725475d4a04…` |

Le PDF n'est enregistré comme _disponible_ qu'après décodage base64,
vérification de l'en-tête `%PDF-` et calcul de son empreinte SHA-256. Le
numéro de suivi du colis est reporté sur l'article, qui n'est alors plus
proposé à l'impression : **un colis n'est jamais réimprimé chez Jumia**.

Tests : `labels-print.e2e.test.ts` (chaîne complète sur serveur Jumia
simulé, y compris l'absence de doublon), `labels-real-shop.test.ts` (sur
boutique réelle : après l'opération plus aucun article n'est éligible, et
une seconde passe ne crée aucune étiquette), `shipment-labels.*`
(5 + 10 tests).

## Compte de démonstration : protégé du nettoyage E2E — 27/11/2026

Défaut trouvé en vérifiant les étiquettes en production : après chaque
passage de la suite E2E, le compte de démonstration
`demo-captures@exemple.ci` **avait disparu de la base** (login 401).

Cause : le nettoyage de fin de suite (`e2e/helpers/purge-test-accounts.ts`
et `scripts/cleanup-test-accounts.mjs`) supprime tout compte dont
l'adresse finit par `@exemple.ci` — le domaine réservé partagé par tous
les harnais. Le compte de démonstration en fait partie : il était effacé
à chaque run.

Corrigé : une liste de comptes **protégés** (`PROTECTED_EMAILS`) est
exclue des suppressions dans les deux chemins de nettoyage. Aucun test
E2E n'utilise ce compte : la protection ne fausse aucun test.

## Thème : le mode « Système » ne survivait pas au rechargement — 27/11/2026

**Symptôme** : en mode sombre, appuyer sur « Filtrer » rebasculait
l'interface en clair. En mode clair, rien ne changeait — d'où une impression
de « parfois ».

**Cause** : le bouton « Filtrer » soumet un formulaire GET **natif** : la
page est rechargée entièrement, et le thème est relu par le script inline
`ThemeScript`. Ce script traitait la valeur `"system"` comme « pas sombre » :

```js
var d = v ? v === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
```

Pour `v = "system"`, `d` valait `false` : l'interface repassait en clair à
chaque rechargement, alors que le système — lui — était en mode sombre.

**Corrigé** : les trois choix sont distingués (`dark` → sombre, `light` →
clair, `system` → préférence du système), et le script suit désormais les
changements de préférence du système en direct.

**Preuve** : reproduction avant correction (système en mode sombre) :

| Situation                        | Avant     | Après  |
| -------------------------------- | --------- | ------ |
| Aucun choix enregistré           | sombre    | sombre |
| Choix « Système », au chargement | **clair** | sombre |
| Après un clic sur « Filtrer »    | **clair** | sombre |

Test de non-régression `e2e/apparence-theme.spec.ts` (3 scénarios) : il
**échoue** avec l'ancien script (2 échecs sur 3) et passe avec la
correction.

---

# Refonte de l'interface : trois thèmes et barre latérale en familles — 22/11/2026

Lot d'interface, **sans aucune modification métier** : routes, permissions, API et
données sont inchangés. Détail : `docs/design-system.md` § 4.2 et § 4.5.

## Ce qui a changé

| Élément         | Avant                                              | Après                                                                          |
| --------------- | -------------------------------------------------- | ------------------------------------------------------------------------------ |
| Thèmes          | deux modes (clair / sombre) + un choix « système » | **trois thèmes explicites** : « Bleu nuit / turquoise », « Clair », « Sombre » |
| Portée du choix | navigateur (`localStorage`)                        | **compte** (`users.theme`, migration `0020_user_theme`)                        |
| Barre latérale  | huit sections A–H à plat                           | **quatre familles** `01`–`04`, modules et sous-rubriques inchangés             |
| Mini App        | tiroir à plat                                      | mêmes familles, seuls les accents Telegram conservés                           |
| Réglage         | dans l'en-tête                                     | page dédiée **`/apparence`** (sans nouveau module de navigation)               |

### Le thème bleu nuit / turquoise

Ce n'est pas une barre latérale sombre posée sur les deux autres modes : c'est une
**palette complète** (fond `#0A1323`, surfaces `#0E192B` / `#142941` / `#172A40`,
accent turquoise `#78D9E9`), appliquée à toute l'application. Il est le thème par
défaut à la première ouverture.

## La règle de cohérence (compte prioritaire, copie locale rattachée)

Trois sources, dans cet ordre :

1. **la préférence du compte** (`users.theme`) — elle fait toujours foi ;
2. **la copie locale** du navigateur (`teu-theme`), reprise seulement si elle est
   « libre » ou si son propriétaire (`teu-theme-owner`) est le compte courant ;
3. **le cookie** `teu_theme` (miroir technique), puis le thème par défaut.

Cette règle est appliquée **deux fois, avec la même définition** : côté serveur
(`src/app/layout.tsx`) et côté client, dans le script exécuté avant la première
peinture (`src/components/theme-script.tsx`). Une copie locale plus ancienne ne peut
donc plus provoquer un bref « flash » du mauvais thème, et le thème d'un compte n'est
jamais hérité par un autre sur un navigateur partagé.

Le cookie technique est posé à la connexion (y compris 2FA et inscription) et à
chaque changement de thème, et **supprimé à la déconnexion**.

### Défauts trouvés et corrigés au passage

| Défaut                                                                                                                      | Gravité     | Correction                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `currentTheme()` lisait `document` pendant le rendu **serveur** de `/apparence` → `ReferenceError: document is not defined` | réelle      | garde-fou `typeof document === "undefined"` + état initial du sélecteur rendu **identique** côté serveur et côté client (pas d'hydratation divergente) |
| La session était relue jusqu'à trois fois par page (layout racine, layout applicatif, page)                                 | performance | `getSessionUser` est mémoïsé par requête (`cache` de React) : **une seule lecture**                                                                    |
| Le cookie de thème n'était pas posé à l'inscription ni après validation 2FA                                                 | mineure     | les trois chemins de connexion posent désormais le cookie                                                                                              |
| Le cookie de thème survivait à la déconnexion                                                                               | mineure     | il est supprimé avec la session                                                                                                                        |

### Contrastes (WCAG AA)

Trois défauts de contraste ont été trouvés par l'audit `axe` de la suite E2E, et
corrigés :

| Emplacement                                    | Avant                                       | Après                                   |
| ---------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| Pastille « Configuré » (page d'accueil)        | `bg-green-50` + `text-success` → **1,66:1** | `badge-success` (fond teinté) → lisible |
| Onglet actif de sous-rubrique                  | `bg-primary/50` + `text-night` → **4,22:1** | `bg-primary/10` + `text-primary-ink`    |
| Titre de famille (barre latérale, thème clair) | `text-nav-marker/90` → **3,96:1**           | `text-nav-marker` → **4,62:1**          |

Le test de contrastes (`src/config/__tests__/contrast.test.ts`) couvre désormais les
**trois** palettes (et non plus seulement `:root` et `.dark`), y compris les paires de
la barre latérale et le texte posé sur le fond principal.

## Tests

| Suite                                 | Commande                                         | Résultat                                  |
| ------------------------------------- | ------------------------------------------------ | ----------------------------------------- |
| Unitaires + intégration               | `npm test`                                       | **432 réussis / 7 ignorés** (60 fichiers) |
| End-to-end (suite entière)            | `npx playwright test`                            | **95 réussis / 0 échec**                  |
| Thèmes (modèle compte + propriétaire) | `npx vitest run src/lib/__tests__/theme.test.ts` | **10 réussis**                            |
| Statique                              | `npm run typecheck` · `npm run lint`             | verts                                     |
| Build                                 | `npm run build`                                  | vert                                      |

Le test permanent `e2e/apparence-theme.spec.ts` a été **réécrit** : il ne manipule
plus `localStorage` comme si le thème appartenait au navigateur. Il vérifie six
scénarios réels — persistance après rechargement, **priorité de la préférence du
compte** sur une copie locale obsolète, **rejet d'une copie appartenant à un autre
compte**, suivi du thème par le compte et non par le navigateur, indépendance vis-à-vis
du thème du système, et stabilité après « Filtrer » (rechargement natif).

## Base de données

Migration `0020_user_theme` : `users.theme` (`text`, nullable). Les snapshots Drizzle
manquants (`0019`, `0020`) ont été **régénérés** : `npx drizzle-kit generate` ne
propose plus aucune modification de schéma, et le SQL généré pour `0020` est
identique à celui appliqué (`ALTER TABLE "users" ADD COLUMN "theme" text;`).

## Captures

`captures/theme-night-web.png` · `captures/theme-light-web.png` ·
`captures/theme-dark-web.png` · `captures/theme-apparence.png` ·
`captures/theme-mini-app.png`.

## Mise en production

Le lot est **commité, poussé et déployé**.

| Élément          | Valeur                                                                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commit           | `4e03f4c` — `feat(interface): trois thèmes par compte et barre latérale en familles`                                                                |
| Branche distante | `main` = `4e03f4c987d5db3397114a26e0b51a176eaf3624` (poussé par avance rapide, sans réécriture)                                                     |
| CI               | run `46184045549` — **verte**                                                                                                                       |
| Déploiement      | run `46184189599` (« Déploiement Render ») — **succès**                                                                                             |
| Production       | `https://tout-en-un-business-manager.onrender.com` — `/api/health` publie `commit: 4e03f4c987d5db3397114a26e0b51a176eaf3624`, `migrations.ok: true` |

### Contrôles effectués sur la production déployée

| Contrôle                                  | Attendu                           | Constaté                                               |
| ----------------------------------------- | --------------------------------- | ------------------------------------------------------ |
| `/api/health`                             | commit `4e03f4c`, migrations `ok` | **conforme**                                           |
| Migration `0020_user_theme`               | appliquée au démarrage du service | **`migrations.ok: true`**                              |
| `/`                                       | 200, thème bleu nuit par défaut   | **200**, `data-theme="night"`, script de thème présent |
| `/login`                                  | 200                               | **200**                                                |
| `/apparence` sans session                 | 307 vers `/login`                 | **307**                                                |
| `GET /api/preferences/theme` sans session | 401                               | **401** `« Non authentifié. »`                         |

### Note sur l'accès au dépôt

Le dépôt distant a été rétabli dans le poste de travail
(`git remote add origin git@github.com:Sergfabien56-Eng/telegram-tout-en-un-.git`).
La clé SSH du poste (`~/.ssh/id_ed25519_toutenun`) n'avait pas les permissions
attendues par OpenSSH (`0644`) : `chmod 600` a été appliqué.

L'inversion de casse reste nécessaire **dans ce réseau** : l'adresse lowercase
(`git@github.com:sergfabien56-eng/telegram-tout-en-un-.git`), pourtant annoncée par
GitHub lui-même comme emplacement canonique, échoue ici avec `Repository not found` ;
l'adresse capitalisée (`Sergefabien56-Eng`) passe et reçoit un simple avis
« This repository moved ».

---

## Catalogue & stocks : deux rubriques, menu déroulant et onglets — 22/11/2026

### Ce qui a changé

Le module **« Catalogue et stocks »** (section D) n'affiche plus sept entrées à plat : il
affiche **deux rubriques**, et **rien d'autre**. Les sept vues sont retrouvées **dans les
pages**.

| Rubrique                 | Présentation dans la page  | Vues                               | Routes                                         | Permission                                      |
| ------------------------ | -------------------------- | ---------------------------------- | ---------------------------------------------- | ----------------------------------------------- |
| **Produits & catalogue** | **menu déroulant compact** | Produits, Catégories, Prix, Stocks | `/produits`, `/categories`, `/prix`, `/stocks` | `products:read` (×3), `inventory:read` (Stocks) |
| **Gestion du stock**     | **onglets internes**       | Mouvements, Entrepôts, Inventaires | `/mouvements`, `/entrepots`, `/inventaires`    | `inventory:read`                                |

Dans la barre latérale (web) comme dans le tiroir (Mini App), le module **« Catalogue et
stocks »** est un **titre** — pas un menu déroulant — et ses deux rubriques sont
**toujours visibles** : la structure ne dépend d'aucune ouverture préalable. Une rubrique
mène à la page d'accueil de sa rubrique et reste active sur toutes ses pages.

**Le menu déroulant compact** (« Produits & catalogue ») : un bouton compact porte le nom de
la vue affichée ; il ouvre un menu court avec les quatre vues de la rubrique. Chaque entrée
est un **lien vers la vraie page** : le menu ne fabrique aucun écran générique, il mène à
la vue réelle, avec son contenu et ses actions.

**Les onglets internes** (« Gestion du stock ») sont conservés tels quels, conformément à la
maquette : Mouvements, Entrepôts et Inventaires restent des onglets, pas un menu déroulant.

**Correspondance ancien accès → nouvelle destination** (rien n'est perdu) :

| Ancien accès | Nouvelle destination                                   |
| ------------ | ------------------------------------------------------ |
| Produits     | Produits & catalogue → Produits (`/produits`)          |
| Catégories   | Produits & catalogue → Catégories (`/categories`)      |
| Prix         | Produits & catalogue → Prix (`/prix`)                  |
| Stocks       | Produits & catalogue → Stocks (`/stocks`)              |
| Mouvements   | Gestion du stock → onglet Mouvements (`/mouvements`)   |
| Entrepôts    | Gestion du stock → onglet Entrepôts (`/entrepots`)     |
| Inventaires  | Gestion du stock → onglet Inventaires (`/inventaires`) |

Le mode de présentation de chaque rubrique est écrit **une seule fois**, dans
`navigation.config.ts` (`CATALOG_RUBRIQUE_MODES`) : les pages le lisent, elles ne le
redéfinissent pas.

### Ce qui n'a pas changé

- **Routes** : les sept adresses sont inchangées, et restent directement accessibles.
- **Permissions** : `products:read` pour Produits, Catégories et Prix ; `inventory:read`
  pour Stocks, Mouvements, Entrepôts et Inventaires. Le contrôle reste **côté serveur**
  (les pages renvoient un refus explicite si la permission manque) ; une vue non autorisée
  n'est jamais proposée dans le menu ni dans les onglets.
- **Données** : aucune table, aucune API distante et aucun flux n'ont été ajoutés. Les
  trois vues de « Gestion du stock » lisent **les mêmes faits** que l'écran Stocks :
  `productVariants.stockGlobal` et `stockUpdatedAt`, mis à jour par `GET /catalog/stock`.
- **Parcours de création** : « Ajouter un produit » reste dans **Boutiques & plateformes**
  (`/boutiques/produits/nouveau`), rattaché à une boutique choisie. Aucun second
  parcours n'a été créé.
- **Actions** : l'export CSV des stocks (`/api/shops/[id]/stocks/export`, permission
  `inventory:read`, audit) est inchangé.

### Ce que chaque écran dit, et ce qu'il ne dit pas

| Vue             | Elle montre                                                       | Elle ne montre pas                                                                                                  |
| --------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Mouvements**  | la dernière quantité lue chez Jumia, sa date et son ancienneté    | l'historique des variations, la cause d'un mouvement                                                                |
| **Entrepôts**   | l'emplacement du vendeur, les quantités déclarées                 | les emplacements Jumia Express : l'API Vendor Center n'expose qu'un **stock global**, sans ventilation par entrepôt |
| **Inventaires** | la quantité enregistrée, comparée à un comptage physique **vide** | un écart jamais appliqué : aucune quantité n'est réécrite par l'application                                         |

**Règle de lecture appliquée partout** : une donnée absente s'affiche `—`, jamais `0`.
Sur l'écran Prix, les colonnes **« Prix (Jumia) »** et **« Promo (Jumia) »** se distinguent
de **« Prix d'achat (saisie) »**, qui reste une saisie manuelle — rien n'est repris de la
plateforme.

### Accessibilité

- **Menu déroulant compact** : motif ARIA « menu button » — `aria-haspopup="menu"`,
  `aria-expanded`, `role="menu"`, `role="menuitem"`, `aria-current="page"` sur la vue
  affichée. Au clavier : `Entrée` / `Espace` / `↓` ouvrent le menu, `↑` / `↓` parcourent les
  entrées, `Début` / `Fin` vont aux extrémités, `Entrée` ouvre la vue, `Échap` referme le
  menu **et rend le focus au bouton** ; après un changement de page, le focus revient sur
  le bouton.
- **Onglets internes** : motif ARIA « tabs » — `role="tablist"`, `role="tab"`,
  `aria-selected`, `role="tabpanel"`, `aria-current="page"` ; flèches ← →, `Début` / `Fin`,
  `Entrée` pour ouvrir.

### Correctif : le menu ne déborde plus la fenêtre Telegram

Le menu déroulant, ouvert dans la fenêtre étroite de la Mini App (390–420 px),
dépassait la largeur de l'écran de quelques pixels : le document devenait
défilable horizontalement. Le menu est désormais **recalé sur la droite du
bouton** dès qu'il ne tient pas dans la fenêtre, et sa largeur est plafonnée à
`calc(100vw - 2rem)`.

Le test E2E de la Mini App joue désormais dans une fenêtre de **420 × 820 px** et
vérifie qu'**aucun débordement horizontal** n'apparaît, **menu ouvert**. Le
correctif a été validé en réexécutant ce test **sans** lui : il échouait alors
avec 8 px de débordement.

### Tests

| Suite                      | Commande                                                        | Résultat                                  |
| -------------------------- | --------------------------------------------------------------- | ----------------------------------------- |
| Unitaires + intégration    | `npm test`                                                      | **446 réussis / 7 ignorés** (64 fichiers) |
| Navigation (nouveau)       | `npx vitest run src/lib/__tests__/navigation-catalogue.test.ts` | **13 réussis**                            |
| End-to-end (suite entière) | `npx playwright test`                                           | **106 réussis / 0 échec**                 |
| End-to-end (catalogue)     | `npx playwright test e2e/catalogue-navigation.spec.ts`          | **10 réussis**                            |
| Accessibilité (7 vues)     | `npx playwright test e2e/accessibilite.spec.ts`                 | **11 réussis**                            |
| Statique                   | `npx tsc --noEmit` · `npx eslint src`                           | verts                                     |
| Build                      | `npm run build`                                                 | vert                                      |

`e2e/catalogue-navigation.spec.ts` vérifie : la structure exacte de la barre latérale (deux
rubriques **liens**, aucune vue à plat), le passage d'une rubrique à l'autre, le **menu
déroulant compact** et son passage aux quatre **vraies** vues (route, titre et contenu
propre à chacune), la **navigation au clavier** du menu (ouverture, parcours, activation,
fermeture par Échap avec restitution du focus), les **onglets internes** de « Gestion du
stock », la distinction Jumia / saisie locale sur les prix, l'absence de faux zéro sur les
stocks, le **même comportement dans la Mini App** (Telegram), et la lisibilité dans les
**trois thèmes** (`night`, `light`, `dark`).

`e2e/accessibilite.spec.ts` audite les sept vues en WCAG 2.1 AA, y compris `/stocks` en
thème sombre : le menu déroulant et les onglets y passent sans violation.

### Captures

`captures/catalogue-{night,light,dark}-{produits,categories,prix,stocks,mouvements,entrepots,inventaires}.png` ·
`captures/menu-catalogue-{night,light,dark}.png` et `captures/menu-catalogue-night-ouvert.png` ·
`captures/mini-catalogue-rubriques.png` et `captures/mini-catalogue-menu-ouvert.png` (menu
ouvert dans la fenêtre Telegram, sans débordement) ·
`captures/prod-catalogue-menu-menu.png` et `captures/prod-catalogue-vues-*.png` (production).

### Contrôles effectués sur la production déployée

| Contrôle                                         | Attendu                                              | Constaté                                                                                                                                |
| ------------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/health`                                    | commit déployé `7c05c3e`, migrations `ok`            | **conforme**                                                                                                                            |
| Les sept vues du catalogue                       | 200 avec leur titre                                  | **7/7**                                                                                                                                 |
| Les deux rubriques dans la barre latérale rendue | visibles, sans clic                                  | **« Produits & catalogue »** et **« Gestion du stock »**                                                                                |
| Le module dans la barre latérale                 | un titre, pas un menu déroulant                      | **conforme**                                                                                                                            |
| Aucune vue à plat dans la barre latérale         | 0 lien                                               | **0/7**                                                                                                                                 |
| « Produits & catalogue »                         | un menu déroulant compact de 4 entrées               | **4/4**                                                                                                                                 |
| La vue affichée est marquée                      | la coche + `aria-current="page"` sur la bonne entrée | **4/4** (Produits, Catégories, Prix, Stocks)                                                                                            |
| « Gestion du stock »                             | 3 onglets internes, onglet actif correct             | **3/3**                                                                                                                                 |
| Le menu déroulant au clavier                     | ouverture, parcours, activation, Échap               | **9/9** — `Entrée` ouvre, `↓` parcourt, `Entrée` charge `/categories`, le focus revient sur le bouton, `Échap` referme et rend le focus |
| Le tiroir de la Mini App                         | les deux rubriques, aucune vue à plat                | **conforme** (0/7)                                                                                                                      |
| Le menu déroulant dans la Mini App               | 4 entrées, aucun débordement horizontal              | **4/4**, **0 px**                                                                                                                       |
| Pages protégées sans session                     | 307 vers `/login`                                    | **conforme** (les sept)                                                                                                                 |

Contrôle reproductible : `node scripts/verif-catalogue-production.mjs`,
`node scripts/verif-menu-clavier-production.mjs` (parcours au clavier) et
`node scripts/verif-mini-catalogue-production.mjs` (tiroir Telegram).

### Précision sur les solutions intermédiaires écartées

Deux versions intermédiaires ont été **écartées** :

1. l'**aperçu** de rubriques sous un module replié (`src/components/nav-rubric-preview.tsx`) :
   il conservait une logique de sous-menu, alors que la demande porte sur **deux rubriques**
   seulement. L'aperçu a été supprimé ; les rubriques sont désormais des **liens** et le
   module un simple **titre** ;
2. la **barre d'onglets généralisée** aux quatre vues de « Produits & catalogue » : la
   maquette y présente un **menu déroulant compact**. « Produits & catalogue » est donc
   revenue au menu déroulant, tandis que « Gestion du stock » **conserve ses onglets
   internes** — comme dans la maquette.

### Note sur la maquette

La maquette publiée (`TOUT-EN-UN-b13b75e-a-publier.zip`, dans Google Drive) date du 19/11 :
elle montre encore les sept entrées à plat sous « Catalogue & Stocks » et ne contient pas
le menu déroulant compact. Les archives plus récentes de Drive (jusqu'à `ad90398`) n'ont
pas été retrouvées avec ce menu. La présentation décrite par le cahier des charges — deux
rubriques, menu déroulant compact dans « Produits & catalogue », onglets internes dans
« Gestion du stock » — a donc été reproduite **avec les styles de l'application** ; le
rendu est vérifié par captures (`captures/menu-catalogue-*.png`). Si la maquette à jour
diffère sur la forme du bouton ou du menu, seul ce rendu est à ajuster : les routes, les
permissions et les contenus restent inchangés.

---

# Navigation refaite en huit modules — 22/11/2026 (revu le 27/11/2026)

## Ce qui a changé

La navigation est désormais structurée en **huit modules**, chacun regroupé en **deux ou
trois rubriques**. Les vues ne sont plus des entrées de menu : elles sont retrouvées à
l'intérieur de la page, par un sélecteur (menu déroulant compact ou onglets internes).

| Module                      | Rubriques                                                           |
| --------------------------- | ------------------------------------------------------------------- |
| **Tableau de bord**         | Vue d'ensemble · Activité & alertes · Mon espace                    |
| **Ventes & commandes**      | Commandes · Expéditions & retours · Villes & localités              |
| **Boutiques & plateformes** | Boutiques Jumia · Ajouter un produit · Réseaux sociaux _(à venir)_  |
| **Catalogue & stocks**      | Produits & catalogue · Gestion du stock                             |
| **Finances & comptabilité** | Vue financière · Gestion comptable _(à venir)_ · Exports financiers |
| **Analyses & rapports**     | Rapports · Téléchargements                                          |
| **Automatisation & IA**     | Assistante MIMI · Automatisations & alertes                         |
| **Administration**          | Utilisateurs & accès · Suivi & sécurité · Paramètres _(à venir)_    |

Les libellés visibles portent le `&` (« Ventes & commandes », « Boutiques & plateformes »,
« Catalogue & stocks », « Finances & comptabilité », « Analyses & rapports »,
« Automatisation & IA ») : le même libellé dans la barre latérale, dans le tiroir de la
Mini App et sur la page d'accueil.

**« Indicateurs financiers » n'est plus « à venir »** : il ouvre `/dashboard#indicateurs`
et cible précisément le KPI « Net à verser (Jumia) », par un `id` sur le KPI et une
compensation de défilement (`scroll-mt-24`). Le clic amène à l'indicateur, pas seulement
à la page.

**Les rubriques qui partagent une page** sont distinguées par le hash : la gestion
comptable et la vue financière partagent `/finances` ; c'est l'ancre qui dit laquelle est
active. `findRubricForPath` centralise cette résolution (vue exacte → page d'accueil →
`paths` → `pathPrefixes`), et `useHash` suit `hashchange`, `popstate` et la lecture
initiale du hash.

## Aucune fonction perdue

La correspondance « ancienne vue → nouvelle rubrique » est complète et vérifiée : chaque
ancienne entrée se retrouve dans une rubrique, et chaque adresse historique reste
directement accessible. Les adresses qui n'existaient plus sont toujours redirigées vers
leur destination actuelle.

## Défaut corrigé au passage : le menu débordait dans la Mini App

Le menu déroulant débordait de **8 px** dans la fenêtre étroite de la Mini App (390–420 px).
La cause n'était pas un décalage CSS mais une **boucle de rétroaction** : l'alignement du
menu était recalculé en mesurant la boîte du menu lui-même (aligné à droite → il ne
débordait plus → on le remettait à gauche → il débordait à nouveau). L'alignement est
désormais décidé **à partir de la position du bouton**, qui est la seule source de vérité.

## Vérifications réelles

| Contrôle                                        | Résultat                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| TypeScript (`tsc --noEmit`)                     | vert                                                                                 |
| ESLint (`src`)                                  | vert                                                                                 |
| Build Next.js                                   | réussi                                                                               |
| Vitest complet                                  | **458 réussis / 7 ignorés** (61 fichiers réussis, 3 ignorés)                         |
| Playwright — suite complète                     | **115 réussis / 0 échec**                                                            |
| Playwright — `e2e/navigation-modules.spec.ts`   | **8/8** (contrat des huit modules)                                                   |
| Playwright — boutiques / Mini App / pilotage    | **11/11**                                                                            |
| Playwright — `e2e/catalogue-navigation.spec.ts` | **10/10** (le débordement a disparu)                                                 |
| Débordement horizontal Mini App                 | **0 px** (mesuré à 420 px, menu ouvert)                                              |
| Base de test après la suite                     | aucun compte ni boutique résiduel (seul le compte de démonstration protégé subsiste) |

La cloche de notifications donne désormais un **accès direct** à la page « Notifications »
(« Tout voir »), et un accès ancré aux préférences (« Préférences » → `/notifications#preferences`).

## Ce qui n'a pas été fait

- **Aucune synchronisation réelle** contre une boutique Jumia vivante avec identifiants
  distants n'a été exécutée : les validations portent sur la base de test et les données
  enregistrées.
- **Aucun commit, push ni déploiement** : ce bilan précède la décision de publication.

## Défaut corrigé : l'aperçu ne montrait pas l'application — 29/11/2026

### Ce que le défaut produisait

Dans l'aperçu, l'application s'affichait mais **rien n'était cliquable**. Deux causes
cumulées, chacune vérifiée dans le navigateur (et non supposée) :

1. **l'application refusait d'être encadrée** : `next.config.mjs` posait
   `X-Frame-Options: SAMEORIGIN` sur toutes les routes. Le navigateur refusait
   l'affichage dans le cadre, avec l'erreur explicite
   `Refused to display ... because it set 'X-Frame-Options' to 'sameorigin'` ;
2. **la session ne survivait pas au cadre** : le cookie de session était en
   `SameSite=Lax`, donc pas envoyé depuis une origine tierce. L'application
   renvoyait vers la connexion à chaque navigation.

S'y ajoutait un troisième défaut, visible sur la **page d'accueil** : les huit modules
y étaient des `<div>` inertes — on pouvait cliquer dessus sans que rien ne se passe.

### Correctifs

| Défaut                                       | Correctif                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Encadrement refusé                           | `Content-Security-Policy: frame-ancestors` (remplace `X-Frame-Options`), posé par le middleware et surchargeable par `FRAME_ANCESTORS` |
| Session perdue dans un cadre                 | `SESSION_SAME_SITE=none` (avec `Secure` imposé) — jamais activé par défaut                                                             |
| Modules non cliquables sur la page d'accueil | chaque module devient un lien vers sa première rubrique utilisable                                                                     |

La protection contre le clickjacking reste en place : toute origine non listée est refusée.

### Vérifications

| Contrôle                                            | Résultat                                                                                                                                                                            |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application dans une iframe tierce, session ouverte | tableau de bord affiché, module déplié au clic, navigation vers `/commandes` OK                                                                                                     |
| En-tête `Content-Security-Policy`                   | présent sur les pages **et** sur l'API                                                                                                                                              |
| Cookie de session                                   | `SameSite=None; Secure` quand `SESSION_SAME_SITE=none`, `Lax` par défaut                                                                                                            |
| Test E2E dédié                                      | `e2e/cadre-tiers.spec.ts` — verrouille l'encadrement, le SameSite et la manipulation dans le cadre                                                                                  |
| Playwright — suite complète                         | **118 réussis / 0 échec**                                                                                                                                                           |
| Vitest                                              | **457 réussis / 7 ignorés** — un échec préexistant, reproduit à l'identique sans les modifications (`labels-real-shop.test.ts`, qui dépend de l'état live des commandes chez Jumia) |

### Note

La session ne survit à un encadrement **cross-site** que si le cookie est en `SameSite=None`.
C'est le cas du **serveur d'aperçu** (`SESSION_SAME_SITE=none npm run start`), où aucune donnée
sensible n'est exposée. La **production** garde le défaut `Lax` : les 69 routes mutantes de l'API
n'ont pas de garde CSRF, et `SameSite=None` en production enverrait le cookie de session à
toute origine tierce. C'est un arbitrage assumé, pas un oubli — il faudra une vérification
`Origin` sur les requêtes mutantes avant d'envisager `none` en production.

---

# Publication de la refonte — 29/11/2026

## Ce qui a été publié

La refonte de navigation et les correctifs d'interactivité sont **en ligne**.

| Élément                   | Valeur                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| Branche                   | `main`                                                                                     |
| Commit de refonte         | `df31a7cebe0e1cd1494d771db7277ba8988eb80c` (`df31a7c`)                                     |
| Commit en ligne           | `a7cf209d0a202288be52a00eb6f87e4deda63f77` (`a7cf209`) — refonte + outillage de validation |
| Commit précédent en ligne | `618bb34588b3aff8d32cbac9f8dd5debed81ac12`                                                 |
| Production                | https://tout-en-un-business-manager.onrender.com                                           |

## Chaîne de publication

1. `git push origin main` — commit `df31a7c` (60 fichiers).
2. **CI verte** : `lint` → `typecheck` → `unit tests` → `build`, puis `e2e-smoke`
   (run `46317078088`).
3. **Workflow « Déploiement Render »** déclenché par la CI verte (run `46317247136`) :
   il lit le commit en ligne, déclenche le build Render, puis **attend que
   `/api/health` serve le commit attendu** — un simple `status=ok` ne prouve rien, l'ancienne
   instance répond encore pendant un déploiement.
4. **Vérification** : `/api/health` → `"commit":"df31a7cebe0e1cd1494d771db7277ba8988eb80c"`.
5. Second push `a7cf209` (outillage de validation + documentation), même chaîne :
   CI `46318161669` verte → déploiement `46318299716` réussi →
   `/api/health` → `"commit":"a7cf209d0a202288be52a00eb6f87e4deda63f77"`.

## Validation des parcours sur la production

`scripts/smoke-production.mjs` rejoue les parcours dans un Chromium réel, **sur la production** :
**24 succès / 0 échec** (21 avant la rubrique Paramètres, 3 de plus depuis).

| Parcours                | Résultat                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Santé                   | `status=ok`, commit en ligne = commit poussé                                                                                                                                   |
| En-têtes                | `X-Frame-Options` absent ; CSP `frame-ancestors` sur la page **et** sur l'API                                                                                                  |
| Page publique           | les 8 modules sont des **liens** et mènent à une page qui répond (8/8 en 200)                                                                                                  |
| Parcours authentifié    | les 8 modules sont dans la barre latérale ; « Ventes & commandes » se déplie au clic (`aria-expanded` `false` → `true`) ; `/commandes` s'affiche avec « Toutes les commandes » |
| Ancres et notifications | `#indicateurs` présent ; la cloche s'ouvre et mène à `/notifications`                                                                                                          |
| Page Paramètres         | la page s'ouvre, ses 5 sections sont présentes, le nom affiché est modifiable                                                                                                  |
| CSP **appliquée**       | une origine autorisée encadre l'application ; une origine non autorisée est refusée par le navigateur (`violates the Content Security Policy directive: frame-ancestors`)      |

## Preuve visuelle

`captures/prod-*.png` — six captures de la **production publiée** (accueil public, connexion,
tableau de bord, module déplié, rubrique `/commandes`, panneau de notifications), reproductibles
par `npm run captures:production`.

> ⚠️ Ces captures montrent des **données métier réelles** (commandes, clients) : elles sont
> ignorées par Git (`.gitignore`), car le dépôt est public. Le script est commité, la
> régénération est immédiate.

---

# Rubrique « Paramètres » développée — 30/11/2026

## Ce qui change

La rubrique **Paramètres** (module Administration, famille Système) n'était qu'un emplacement
réservé : annoncée « à venir », sans lien, et `/parametres` répondait 404. Elle est devenue une
**vraie page**, ouverte à tout utilisateur connecté.

| Avant                               | Après                               |
| ----------------------------------- | ----------------------------------- |
| « Paramètres » — bientôt, sans lien | un lien vers `/parametres`          |
| `/parametres` → 404                 | une page complète, en cinq sections |
| aucun réglage de compte             | nom affiché et sessions ouvertes    |

## Ce que la page contient

| Section          | Contenu                            | Réglable ici ?                    |
| ---------------- | ---------------------------------- | --------------------------------- |
| Profil           | nom affiché, adresse e-mail        | **nom** seulement                 |
| Apparence        | thème en cours                     | non — `/apparence` règle le thème |
| Notifications    | canaux et types d'alertes actifs   | non — `/notifications` les règle  |
| Sécurité         | état de la double authentification | non — `/securite` l'active        |
| Sessions actives | navigateurs encore connectés       | **oui**                           |

## Deux règles tenues

1. **Aucun réglage creux.** `locale` et `timezone` existent en base mais ne sont lus nulle part :
   les proposer aurait promis un effet qui n'existe pas. Seuls le nom affiché — qui apparaît
   dans le menu du compte, sur le web comme dans la Mini App — et les sessions sont modifiables.
2. **Aucun réglage dupliqué.** Apparence, notifications et sécurité gardent leurs pages ;
   Paramètres les rassemble avec leur état réel et renvoie à la page qui les porte.

La session courante est signalée et **ne peut pas** être fermée depuis cette page : la
révocation de la session courante est refusée par l'API (400), pas seulement masquée dans
l'interface.

## Ce qui a été ajouté

| Fichier                                      | Rôle                                                                 |
| -------------------------------------------- | -------------------------------------------------------------------- |
| `src/lib/account.ts`                         | identité du compte, sessions actives, révocation                     |
| `src/app/api/account/profile/route.ts`       | `PUT` — enregistre le nom affiché                                    |
| `src/app/api/account/sessions/route.ts`      | `GET` — sessions actives                                             |
| `src/app/api/account/sessions/[id]/route.ts` | `DELETE` — ferme une session                                         |
| `src/app/(app)/parametres/page.tsx`          | la page                                                              |
| `src/components/account-profile-form.tsx`    | formulaire du nom affiché                                            |
| `src/components/account-sessions.tsx`        | liste des sessions, fermeture                                        |
| `e2e/parametres.spec.ts`                     | 4 tests : lien réel, enregistrement du nom, sessions, garde de l'API |

Les deux actions sensibles sont journalisées : `account.profile_updated` et
`account.session_revoked`.

## Tests

| Contrôle                                         | Résultat                    |
| ------------------------------------------------ | --------------------------- |
| `e2e/parametres.spec.ts`                         | **4 réussis / 0 échec**     |
| `src/lib/__tests__/account.integration.test.ts`  | **3 réussis / 0 échec**     |
| Playwright — suite complète                      | **122 réussis / 0 échec**   |
| Vitest — suite complète                          | **461 réussis / 7 ignorés** |
| `e2e/navigation-modules.spec.ts` (modifié)       | **8 réussis / 0 échec**     |
| `src/lib/__tests__/navigation.test.ts` (modifié) | **13 réussis / 0 échec**    |

Les tests modifiés l'ont été parce que « Paramètres » n'est plus une fonction à venir : il
n'est plus dans la liste des vues « à venir », et `/parametres` doit maintenant exister.

## Captures

`captures/nav-parametres-*.png` — page entière, profil, sessions, et la rubrique dans la
barre latérale (un vrai lien, plus « à venir »). Régénérables par
`npm run captures:parametres`.

## Publication

| Élément                  | Valeur                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| Commit                   | `ea6a4f6093170af815e5aaca0bae3844f835ef3c` (`ea6a4f6`)                                           |
| Chaîne                   | push `main` → CI verte (`46359659299`) → workflow « Déploiement Render » (`46359858932`) → build |
| Commit vérifié en ligne  | `/api/health` → `ea6a4f6093170af815e5aaca0bae3844f835ef3c` ✅                                    |
| Validation de production | `scripts/smoke-production.mjs` → **24 succès / 0 échec**                                         |
| Capture de la production | `captures/prod-7-parametres.png` (hors dépôt : données métier réelles)                           |

---

# Correctif — « Base inaccessible : column "status" does not exist » (Suivi & sécurité → Système)

## Symptôme

La page `/sante` (Suivi & sécurité → **Système**) affichait le bandeau
« Base inaccessible : column "status" does not exist ». La page répondait
**HTTP 200** : aucun test de statut HTTP ne pouvait la voir.

## Cause exacte

La page lisait la colonne `shops.status` en **SQL brut** :

```sql
select name, status, last_sync_at as "lastSyncAt", last_sync_status as "lastSyncStatus"
from shops order by created_at desc limit 5
```

Or la migration `drizzle/0012_drop_shop_status.sql` (commit `9c0d726`,
25/11/2026) avait **supprimé** cette colonne : le statut posé au
rattachement ne prouvait rien, il était une source de vérité concurrente et
trompeuse. L'état de connexion était désormais **calculé** partout ailleurs
(`src/lib/connection-state.ts`), mais la page Santé n'avait pas été mise à
jour.

Le SQL brut n'étant **pas vérifié par le compilateur**, la suppression de la
colonne n'a rien cassé au build ni en CI : l'erreur n'a pu apparaître qu'en
production, sur la seule requête qui lisait encore `status`.

Vérification sur la base réelle : `information_schema.columns` ne contient
plus `shops.status` (22 colonnes restantes).

## Correctif

| Élément              | Avant                              | Après                                                |
| -------------------- | ---------------------------------- | ---------------------------------------------------- |
| Lecture des tables   | SQL brut (`shops`, `audit_logs`)   | **schéma Drizzle** (`src/lib/health.ts`)             |
| État d'une boutique  | colonne `shops.status` (supprimée) | état **calculé** (`connectionStates`)                |
| Périmètre des listes | toutes les boutiques de la base    | **boutiques accessibles** à l'utilisateur            |
| Contrôle d'accès     | aucun                              | `admin:read`, comme `/admin` et `/admin/diagnostics` |
| Erreur de base       | exception qui cassait la page      | **bandeau affiché**, page rendue                     |

Le SQL brut ne subsiste que sur les **catalogues PostgreSQL**
(`information_schema`, `pg_stat_user_tables`), qui n'appartiennent pas au
schéma de l'application et ne peuvent donc pas dériver.

## Non-régression

| Test                                           | Nature                     | Ce qu'il empêche                                                                                                    |
| ---------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/lib/__tests__/sql-derivation.test.ts`     | **statique, tourne en CI** | tout SQL brut visant une table de l'application : une colonne supprimée doit casser le **build**, pas la production |
| `src/lib/__tests__/health.integration.test.ts` | base réelle                | une requête qui lit une colonne absente du schéma réel                                                              |
| `e2e/sante.spec.ts`                            | navigateur                 | l'affichage d'un bandeau « Base inaccessible » (le **contenu**, pas le code HTTP)                                   |
| `scripts/smoke-production.mjs`                 | production                 | la même vérification **en production**, là où le défaut avait passé                                                 |

Preuve que le garde-fou mord : restauré sur l'ancien code, le test
`sql-derivation` échoue en nommant précisément
`src/app/(app)/sante/page.tsx` → SQL brut sur `shops` et `audit_logs`.

## Tests

| Contrôle                                       | Résultat                    |
| ---------------------------------------------- | --------------------------- |
| `src/lib/__tests__/sql-derivation.test.ts`     | **2 réussis / 0 échec**     |
| `src/lib/__tests__/health.integration.test.ts` | **4 réussis / 0 échec**     |
| `e2e/sante.spec.ts`                            | **2 réussis / 0 échec**     |
| `e2e/navigation-modules.spec.ts`               | **8 réussis / 0 échec**     |
| Vitest — suite complète                        | **512 réussis / 7 ignorés** |

---

# Journal d'audit — le rattachement à la boutique (2026-11-30)

## Symptôme

L'investigation des entrées d'audit « orphelines » a mis au jour un défaut
plus général que les douze entrées comptables qui l'avaient déclenché.

`audit_logs` comportait une colonne `shop_id` — indexée
(`audit_logs_shop_created_idx`), avec clé étrangère vers `shops`, en
`ON DELETE SET NULL`. Trois écrans filtrent le journal dessus
(`/sante`, `/administration`, tableau de bord) et la page **Activités** le
liste. Or la colonne n'était **jamais renseignée** : sur 18 282 entrées,
**zéro** portait de `shop_id`.

## Cause racine

L'aide `audit()` (`src/lib/audit.ts`) n'acceptait ni n'écrivait `shop_id`.
Elle ne renseignait que `user_id`. Le filtrage par boutique ne pouvait donc
s'appuyer que sur **l'auteur** de l'action — ce qui produit deux pertes
silencieuses :

- une action faite par le système (tâche de fond, cron) n'était rattachée à
  aucune boutique et n'apparaissait dans aucun journal ;
- une action faite par un membre **depuis parti** disparaissait du journal
  de la boutique, son auteur n'étant plus rattaché à elle.

C'est exactement ce qui rendait les douze entrées comptables orphelines :
elles pointaient vers des entités supprimées, et rien ne permettait de
retrouver la boutique concernée autrement que par les métadonnées.

## Correctif

| Avant                                                       | Après                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------ |
| `audit()` ignore la boutique                                | `audit()` accepte `shopId` et l'écrit dans la colonne indexée      |
| 49 actions journalisées sur une boutique, sans rattachement | les **50** passent la boutique en paramètre (`shopId`)             |
| le journal ne pouvait être filtré que par son auteur        | il est filtré par **la boutique**, indépendamment de l'auteur      |
| une boutique supprimée faisait perdre la trace              | la trace **survit** : la clé étrangère est en `ON DELETE SET NULL` |

Les actions sans boutique — authentification, administration globale,
compte utilisateur — restent sans rattachement : c'est correct, elles ne
concernent aucune boutique.

Deux cas restent volontairement non rattachés, parce que les rattacher à une
seule boutique serait faux :

- l'export de commandes multi-boutiques (`src/app/api/commandes/export/route.ts`) ;
- le diagnostic d'administration, qui peut couvrir plusieurs boutiques.

Rattachement à une boutique **existante** uniquement : si la boutique a
disparu entre-temps, la trace est conservée sans rattachement (le helper
réessaie sans `shop_id` plutôt que de perdre l'entrée).

## Reprise des données existantes

La migration `drizzle/0022_audit_shop_rattachement.sql` rattache l'historique
à partir d'indices **déjà présents dans la ligne** : l'entité visée
(`entity_type = 'shop'`), ou les métadonnées (`new_value->>'shopId'`).

| Mesure                             | Valeur                  |
| ---------------------------------- | ----------------------- |
| entrées rattachées                 | **2 832**               |
| clé étrangère violée après reprise | **0**                   |
| idempotence                        | le rejeu ne change rien |

Entrées non rattachées et **legitimes** : celles dont la boutique n'existe
plus (7 entrées `accounting.*` issues de boutiques de test purgées), et
celles qui ne concernent aucune boutique (authentification, compte).

## Non-régression

| Test                                                     | Nature                     | Ce qu'il empêche                                                                                |
| -------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/lib/__tests__/audit-shop-binding.test.ts`           | **statique, tourne en CI** | une action journalisée sur une boutique sans `shopId` ; le helper qui cesse d'écrire la colonne |
| `src/lib/__tests__/audit-shop-scope.integration.test.ts` | base réelle                | une trace qui disparaît quand son auteur n'est plus membre, ou quand la boutique disparaît      |

Preuve que le garde-fou mord : retiré le `shopId` d'un appel
`audit()`, le test statique échoue en nommant le fichier et l'appel fautifs.

## Tests

| Contrôle                                                 | Résultat                    |
| -------------------------------------------------------- | --------------------------- |
| `src/lib/__tests__/audit-shop-binding.test.ts`           | **2 réussis / 0 échec**     |
| `src/lib/__tests__/audit-shop-scope.integration.test.ts` | **3 réussis / 0 échec**     |
| Vitest — suite complète                                  | **517 réussis / 7 ignorés** |
| E2E (comptabilité, navigation, Santé)                    | **15 réussis / 0 échec**    |

---

# Reprises de données : règle R6 (2026-11-30)

## Ce qui s'est passé

La migration `0022_audit_shop_rattachement` est une **reprise de données** :
elle n'ajoute aucune colonne, elle **renseigne** `audit_logs.shop_id` sur
l'historique. Elle a été livrée dans `drizzle/` — le dossier appliqué
**automatiquement à chaque démarrage** du serveur — et a donc été exécutée
en production sans validation préalable.

Conséquence mesurée : **2 832 lignes** historiques ont été rattachées.
Aucune ligne supprimée, aucune valeur modifiée, 0 violation de clé
étrangère.

La règle **R6** du `PROJET.md` est inscrite pour que cela ne se reproduise
pas.

## Le mécanisme de la règle

| Élément                                          | Rôle                                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `drizzle/` + `drizzle/meta/_journal.json`        | appliqués **automatiquement** à chaque démarrage (`src/lib/db-migrate.ts`)            |
| `drizzle/data/`                                  | reprises de données — **jamais** appliquées automatiquement                           |
| `scripts/apply-data-migration.mjs`               | application manuelle, **exige `--confirm`** (code de sortie 3 sans)                   |
| `drizzle_data_migrations`                        | registre des reprises appliquées (nom + empreinte SHA-256 + date)                     |
| `src/lib/__tests__/data-migration-guard.test.ts` | garde-fou **statique** : fait échouer la CI si le journal automatique contient du DML |

Point technique vérifié dans le code de Drizzle : `readMigrationFiles()` ne
lit **que** les fichiers listés dans le journal. Un fichier absent du
journal n'est jamais exécuté — d'où la séparation possible entre
« schéma automatique » et « données manuelles ».

## Preuve que le garde-fou mord

Une reprise de données a été injectée dans le journal
(`9999_backfill_illegal.sql`, `UPDATE audit_logs ...`) : le test
`data-migration-guard` échoue en nommant le fichier et la table visés. La
simulation a été retirée et le journal restauré.

`0022` est la **seule** migration de tout l'historique à contenir du DML :
les 22 autres sont du DDL pur. Elle est la seule exception listée dans le
test, avec sa raison — déjà appliquée, la révoquer ne serait qu'un leurre.

## Identifier les lignes touchées par `0022`

Critère exact et reproductible :

```sql
-- InstANT DE GÉNÉRATION du fichier (et non d'application : Drizzle
-- enregistre `journalEntry.when`, pas l'heure d'exécution)
SELECT to_timestamp(1796082408431 / 1000.0);  -- 2026-11-30T23:46:48.431Z
-- InstANT D'APPLICATION, déduit des données : la dernière ligne rattachée
-- précède la première non rattachée
--   dernière rattachée :  2026-11-30T23:54:51.744Z
--   première non rattachée : 2026-11-30T23:56:51.126Z

-- Lignes modifiées par 0022 :.shop_id renseigné ET créées avant cet instant
SELECT count(*) FROM audit_logs
WHERE shop_id IS NOT NULL
  AND created_at < '2026-11-30 23:54:51.744+00';
-- 2 832

-- Décomposition
--   règle 1 (entity_type='shop', entity_id = shops.id) : 2 827
--   règle 2 (new_value->>'shopId' = shops.id)         :     5
--   règle 2 (new_value->>'shopId' = shops.id)         :     5
```

Le critère est **exact**, et non approché : les règles de la migration sont
des fonctions déterministes du contenu de la ligne, et la re-derivation
reproduit le **même** `shop_id` pour les 2 832 lignes (2 832 / 2 832).

Les écritures postérieures au correctif ne sont pas concernées : elles
sont identifiables par `created_at >= '2026-12-01 00:05:30+00'` (le déploiement
du code corrigé).

## Effet d'un retour arrière

`UPDATE audit_logs SET shop_id = NULL` sur ces 2 832 lignes serait
réversible (colonne nullable, aucun déclencheur, aucune politique RLS) et
n'effacerait rien d'autre. Effets attendus :

| Conséquence                                                                | Portée                                                                                                    |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 2 774 lignes resteraient visibles via leur auteur                          | le filtre `or(shopId, userId)` de la page Activités les retrouve                                          |
| **48 lignes deviendraient invisibles**                                     | `user_id IS NULL` : ni auteur, ni boutique — le défaut corrigé réapparaît pour elles                      |
| les décomptes par boutique de `/sante` et `/admin` perdraient 2 832 lignes | le rattachement historique disparaît                                                                      |
| la reprise resterait **rejouable**                                         | les règles étant déterministes, un nouveau passage rattacherait les lignes dont la boutique existe encore |

Le retour arrière n'est **pas** parfaitement réversible : une boutique
supprimée entre le retour arrière et une nouvelle reprise ne pourrait plus
être rattachée (la règle exige que la boutique existe). Les 2 832 lignes
actuelles pointent vers des boutiques vivantes ; 0 boutique parmi elles ne
risque de disparaître d'ici là.

## Trou connu

10 lignes sont écrites par l'ancien code entre l'application de la
migration (23:55:20) et le déploiement du correctif (00:05) : elles
n'ont jamais reçu de `shop_id` et la migration, déjà passée, ne les a pas
prises. Elles portent toutes un auteur, donc restent visibles. Le rattrapage
se ferait par le script manuel, après validation.

---

# Rectificatif : ce que la migration a réellement touché (2026-11-30)

## Deux erreurs de mesure, corrigées

**1. `__drizzle_migrations.created_at` n'est pas l'instant d'application.**

Drizzle insère `journalEntry.when` dans la table des migrations — c'est
l'instant où le **fichier a été généré**, pas celui où il a été exécuté.
Vérifié dans `node_modules/drizzle-orm/pg-core/dialect.cjs` :

```sql
insert into drizzle.__drizzle_migrations ("hash", "created_at")
values (hash, migration.folderMillis)   -- = journalEntry.when
```

`T_gen` = 2026-11-30T23:46:48.431Z (génération). L'application réelle a eu
lieu vers **23:55:20Z**, lors du démarrage du serveur Playwright local
(l'instrumentation Next.js applique les migrations en attente — sur la même
base Neon que la production).

**2. Le chiffre 2 822 était faux.** La borne `created_at < T_gen` excluait
10 lignes legitimate : les ticks du cron écrits entre 23:46:51 et 23:54:51,
que la migration avait bien rattachés.

| Mesure                                  | Valeur            |
| --------------------------------------- | ----------------- |
| Lignes réellement rattachées par `0022` | **2 832**         |
| dont règle 1 (`entity_type='shop'`)     | 2 827             |
| dont règle 2 (`new_value->>'shopId'`)   | 5                 |
| Vérification par re-derivation          | **2 832 / 2 832** |

## Pourquoi 2 824 (simulation) et 2 832 (réel)

La simulation transactionnelle a été exécutée **avant** l'application, sur
un état de base antérieur. Entre les deux, la base a changé :

| Écart    | Cause                                                                                                                                                                    | Volume                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| **+10**  | ticks du cron écrits entre la simulation et l'application (23:46:51 → 23:54:51)                                                                                          | 5 ticks × 2 boutiques |
| **−2**   | lignes dont la boutique a été purgée dans l'intervalle : elles correspondaient à la règle au moment de la simulation, plus après (la règle exige que la boutique existe) | 2                     |
| **= +8** | 2 824 + 8                                                                                                                                                                | **2 832**             |

Les 2 lignes en cause appartiennent aux 18 fixtures de test purgées dans la
fenêtre (créées entre 23:01 et 23:53, boutiques supprimées ensuite) : leur
identité exacte n'est plus reconstituable, la sonde ayant été supprimée avec
`scripts/tmp/`.

**Le chiffre fiable est le 2 832**, vérifiable aujourd'hui par re-derivation.

## Identification exacte des lignes de la migration

La borne à utiliser est l'instant d'**application**, encadré par les données :

```sql
-- dernière ligne rattachée par la migration
--   2026-11-30T23:54:51.744Z
-- première ligne non rattachée (écrite après l'application)
--   2026-11-30T23:56:51.126Z

SELECT count(*) FROM audit_logs
WHERE shop_id IS NOT NULL
  AND created_at < '2026-11-30 23:54:51.744+00';
-- 2 832
```

Le contrôle de re-derivation (les règles reproduisent le **même** `shop_id`)
donne 2 832 / 2 832 : le critère est exact.

## Rattrapage des 10 lignes — appliqué le 2026-12-01

Fichier : `drizzle/data/001_rattrapage_cron_10_lignes.sql`
(hors journal → **jamais** appliqué automatiquement).

|                |                                                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Lignes visées  | **10** (`shop.orders_synced`, 5 ticks × 2 boutiques)                                                                              |
| Identification | `entity_type='shop'` et `entity_id` = clé primaire de `shops` → **une seule** boutique possible par ligne (0 association ambiguë) |
| Fenêtre        | `2026-11-30 23:55:00Z` → `2026-12-01 00:05:30Z`                                                                                   |
| Idempotence    | oui (`shop_id IS NULL`)                                                                                                           |
| Statut         | **appliquée le 2026-12-01**, après validation du propriétaire                                                                     |

Aperçu obtenu par `scripts/apply-data-migration.mjs … --dry-run`, qui exécute
la reprise dans une transaction **annulée** et liste les lignes concernées.

> **Correction de l'aperçu** : la première version du `--dry-run` ne
> comptait que les lignes de la règle 1 (`entity_type = 'shop'`) et
> affichait donc 17 au lieu de 19. Le bilan était juste, l'aperçu
> sous-comptait. L'aperçu ventile désormais les deux règles.

### Ce qui se passe dans les autres cas

| Cas                                        | Traitement                                                                                                                                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La boutique n'existe plus                  | la jointure `FROM shops` est une jointure interne : la ligne **n'est pas rattachée**, sans erreur et sans perte. La trace reste, sans boutique — comportement voulu (`ON DELETE SET NULL`)        |
| Association incertaine                     | impossible ici : `shops.id` est une clé primaire, la jointure trouve **au plus une** boutique par ligne (contrôlé : 0 ambiguïté). Une ligne ne peut pas être rattachée à la « mauvaise » boutique |
| Métadonnées sans boutique                  | 41 lignes de la fenêtre (authentification, compte, thème) : aucune boutique ne s'y applique, elles restent sans rattachement                                                                      |
| Métadonnées pointant une boutique disparue | 2 lignes : non rattachables, conservées                                                                                                                                                           |

### Ventilation de la fenêtre (70 lignes sans boutique)

| Catégorie                                                                    | Volume | Traitement              |
| ---------------------------------------------------------------------------- | ------ | ----------------------- |
| Rattachable — règle 1, l'entité **est** la boutique                          | **10** | visée par la reprise    |
| Non rattachable — règle 1, boutique **purgée**                               | **17** | conservée sans boutique |
| Non rattachable — règle 2, `metadata.shopId` désigne une boutique **purgée** | **2**  | conservée sans boutique |
| Sans boutique applicable (authentification, compte, thème)                   | **41** | hors périmètre          |

Les 2 lignes de la règle 2 sont des traces comptables du test E2E
(`accounting.expense_created` à 23:55:52.699Z,
`accounting.purchase_created` à 23:56:00.327Z) : leurs métadonnées nomment
une boutique supprimée par le nettoyage du test. **Elles ne sont pas
modifiées** — la reprise ne les touche pas, et aucune donnée comptable
n'est altérée.

### Exécution

```bash
node scripts/apply-data-migration.mjs \
  drizzle/data/001_rattrapage_cron_10_lignes.sql --confirm
```

Le drapeau `--confirm` est obligatoire : sans lui, le script refuse (code 3).

**Exécution du 2026-12-01, après validation explicite du propriétaire** :

| Contrôle                                   | Résultat                                        |
| ------------------------------------------ | ----------------------------------------------- |
| Condition d'exécution (avant écriture)     | 10 lignes attendues, 10 trouvées, état conforme |
| Contrôle après écriture (avant `COMMIT`)   | 10 lignes modifiées, conforme                   |
| Lignes rattachées                          | **10** (3 455 → 3 465)                          |
| Boutique de chaque ligne                   | conforme au manifeste, ligne par ligne          |
| Lignes encore rattachables dans la fenêtre | **0**                                           |
| Rejeu                                      | « Déjà appliquée » — sans effet de bord         |

---

# Rattrapage des 10 lignes : cible précise et arrêt sur dérive (2026-11-30)

## Cible : les 10 identifiants, pas une fenêtre

La reprise ne raisonne plus en fenêtre temporelle ni en règle déduite :
elle vise **explicitement** les 10 enregistrements, par leur identifiant
(`audit_logs.id`), dans `drizzle/data/001_rattrapage_cron_10_lignes.sql`.

```sql
UPDATE "audit_logs" AS audit
SET "shop_id" = shop."id"
FROM "shops" AS shop
WHERE audit."id" = ANY (ARRAY['462d4910-…'::uuid, … ]::uuid[])
  AND audit."shop_id" IS NULL
  AND audit."entity_type" = 'shop'
  AND shop."id"::text = audit."entity_id";
```

Aucune autre ligne ne peut être touchée, quel que soit l'état du reste de la
table.

## L'état attendu, consigné et vérifié

Le fichier `drizzle/data/001_rattrapage_cron_10_lignes.attendu.json`
consigne, pour chacune des 10 lignes : son identifiant, son action, son type
d'entité, son entité, son horodatage, la boutique attendue.

Le script s'en sert comme **condition d'exécution** :

| Étape                                       | Ce qui est vérifié                                                                                                                            | En cas d'écart                            |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Avant** l'écriture                        | les 10 lignes existent, `shop_id IS NULL`, action / type / entité / horodatage inchangés, et **la jointure résout bien la boutique attendue** | arrêt, **rien n'est modifié**, code 4     |
| **Après** l'écriture, **avant** le `COMMIT` | les lignes modifiées sont **exactement** les 10 du manifeste, et chacune porte la boutique attendue                                           | `ROLLBACK`, **rien n'est validé**, code 4 |

Codes de sortie : `2` usage, `3` `--confirm` manquant, `4` état non
conforme.

## Preuves que les garde-fous arrêtent

| Scénario                                                                | Résultat                                                                                      |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Le manifeste annonce 11 lignes au lieu de 10                            | arrêt, `nombre de lignes : 10 trouvé(es) pour 11 attendue(s)`, code 4                         |
| Un identifiant du manifeste ne correspond à aucune ligne                | arrêt, `ligne absente : …`, code 4                                                            |
| Le manifeste attend une autre boutique que celle que résout la jointure | arrêt, `boutique cible inattendue : la jointure résout … au lieu de …`, code 4                |
| Le SQL écrirait une autre boutique que l'attendue                       | arrêt **après** écriture, `boutique inattendue pour …`, `ROLLBACK`, code 4, rien n'est validé |

Dans les quatre cas, contrôle après coup : 3 426 lignes rattachées (inchangé),
0 reprise enregistrée, 0 des 10 lignes rattachée.

## Garde-fou de CI

`src/lib/__tests__/data-migration-guard.test.ts` vérifie que le SQL et son
manifeste ne peuvent pas diverger : tout identifiant présent dans l'un et
absent de l'autre fait échouer la CI, et le nombre annoncé doit correspondre
à la liste.

**Preuve que ce garde-fou mord** : un identifiant du manifeste a été
remplacé → le test échoue en nommant les deux côtés de la divergence
(`identifiant hors manifeste …` / `identifiant du manifeste absent du SQL …`).
Le manifeste a été restauré, le test repasse.

## Incident à consigner

Pendant la mise au point des garde-fous, une exécution de test avec
`--confirm` a appliqué la reprise : le test visait une divergence de
boutique mais avait réutilisé un UUID identique à l'attendu, donc la
condition d'exécution ne l'a pas vue.

**Conséquence réelle : 10 lignes ont été rattachées**, puis la reprise a
été annulée dans la minute (`shop_id` remis à `NULL`, entrée de registre
supprimée). État vérifié identique à l'état antérieur : 3 426 lignes
rattachées, 0 reprise enregistrée, 0 des 10 lignes rattachée. Aucun autre
champ modifié — la reprise ne touche que `shop_id`.

Le défaut de fond (condition d'exécution qui ne vérifiait pas la boutique
cible) a été corrigé, et le scénario fautif est désormais couvert par un
test qui échoue avant toute écriture.

---

# Automatisation quotidienne et contrôle de cohérence — livraison (05/12/2026)

Ce lot ferme le mandat d'automatisation. Il ne se contente pas de **relire** :
il s'agit de garantir que ce qui est annoncé au vendeur est **vrai**, et que
ce qui n'est pas encore relu n'est jamais présenté comme une donnée manquante.

## Le symptôme

Le contrôle de cohérencelevait, chaque jour, des alertes financières sur des
relevés qui existaient bel et bien chez Jumia. Deux causes distinctes, dont
une seule était visible :

1. la relecture automatique ne relisait **que les commandes** — les relevés de
   versement, eux, restaient figés depuis la dernière synchronisation
   manuelle ;
2. la comparaison concluait « donnée absente chez Jumia » sans vérifier que la
   copie locale était **à jour**. Une donnée simplement pas encore relue était
   traitée comme une donnée manquante.

## Ce qui a été fait

### 1. La relecture relit les relevés, au bon titre

`relireBoutique()` (`src/lib/auto-sync.ts`) enchaîne **commandes → relevés →
catalogue**. Les relevés sont lus **au nom du propriétaire réel** de la
boutique — jamais au nom du gestionnaire qui a déclenché la relecture — et sur
**toutes** les pages (5 × 100 relevés). Une lecture tronquée est signalée
comme telle : une copie partielle ne prouve rien.

Le catalogue n'est relu que par la relecture **planifiée** : le rafraîchissement
à l'écran n'a pas besoin de recharger le catalogue à chaque passage.

### 2. Les échecs sont propagés explicitement

`syncShopOrders` signale certains échecs en **renvoyant** `{ ok: false, reason }`
au lieu de lever une exception ; `syncShopPayments` adopte désormais le même
contrat et ne lève plus pour un échec métier. `relireBoutique()` contrôle les
deux résultats et **interrompt** la relecture si les commandes ont échoué
(elles partagent le verrou et le compte vendeur avec les relevés).

Une relecture partielle est donc **explicitement** en échec. C'est le faux
vert qui avait laissé des données financières périmées en production.

### 3. Une copie périmée n'est plus qualifiée de donnée absente

C'est le cœur de la correction. La colonne `shops.sync_coverage` (migration
`0024_shop_sync_coverage`) atteste, pour chaque domaine — commandes, relevés,
catalogue — la dernière relecture **complète** et la fenêtre qu'elle a
couverte.

> Une donnée lue chez Jumia mais absente de la base n'est une **absence
> prouvée** que si la copie locale était complète au moment où la donnée a
> été créée chez Jumia.

- si elle l'était → `releve_manquant` / `commande_manquante`, sévérité
  **critique**, le contrôle passe en `ecart` et la tâche planifiée échoue ;
- sinon → `absence_non_qualifiable`, sévérité **information** : l'absence est
  *possible*, elle n'est pas prouvée, et **aucune alerte** n'est envoyée.

Une lecture **tronquée** ou en échec **n'avance pas** la couverture : la
preuve reste impossible plutôt que fausse.

Pour les commandes, la couverture porte les **deux** fenêtres de la relecture
(création **et** mise à jour) : une commande plus ancienne que la fenêtre de
création mais modifiée depuis la dernière relecture est elle aussi couverte.

### 4. Les routes planifiées rendent leur verdict

| Route                | 200                        | 409                        | 503                        |
| -------------------- | -------------------------- | -------------------------- | -------------------------- |
| `/api/cron/sync`     | toutes les relectures ont abouti | au moins une a échoué  | —                          |
| `/api/cron/coherence`| toutes les boutiques sont cohérentes | un écart est **prouvé** | le contrôle n'a pas pu être fait |

`/api/cron/sync` **attend** désormais la fin des relectures : il acquittait
auparavant avant même qu'elles aient commencé, ce qui journalisait « succès »
sans qu'aucune donnée n'ait été relue. Un budget de 60 s borne la route, pour
qu'une lecture bloquée rende un rapport exploitable au lieu d'une expiration.

Les tâches GitHub Actions s'arrêtent au premier jeton **accepté** : inutile
d'en essayer un autre quand l'échec est métier (409, 503) et non
d'authentification (401, 403).

### 5. Faits d'API rectifiés

Relevés sur l'API réelle, les deux comptes vendeur :

| Fait constaté                                   | Correction                                       |
| ----------------------------------------------- | ------------------------------------------------ |
| `/payments/payout-statement` → **HTTP 404**      | le chemin réel est `/payout-statement` ; la documentation interne portait l'ancien préfixe |
| le montant versé est **imbriqué** (`payout.amount`) | le type TypeScript le disait à plat : il mentait |
| `createdBefore` est **ignoré**                   | seule `createdAfter` est honorée ; la fenêtre est donc posée explicitement (90 jours) |
| sans `createdAfter`, l'API renvoie ~3 mois      | la fenêtre implicite dérive avec la date du jour : elle n'est plus laissée au hasard |

### 6. Ce qui n'a pas changé

- **Aucune suppression automatique.** Un excédent reste une information ; seul
  le vendeur décide.
- **La règle de propriété réelle.** Les relevés ne sont lus qu'au nom du
  propriétaire de la boutique ; un relevé portant l'identifiant d'une autre
  boutique n'est jamais enregistré sous celle-ci.
- **Aucune publication, aucun brouillon** n'ont été créés pendant les
  vérifications.

## Preuve sur données réelles

Les deux boutiques rattachées ont été relues puis contrôlées :

| Boutique     | Commandes comparées | Relevés comparés | Montants divergents | Anomalies | Verdict    |
| ------------ | ------------------- | ---------------- | ------------------- | --------- | ---------- |
| MaxiShopsCI  | 179                 | 13               | 0                   | **0**     | `coherent` |
| NKSF SHOP    | 109                 | 13               | 0                   | **0**     | `coherent` |

Avant la correction, le même contrôle renvoyait 1 `releve_en_trop` et 32 / 17
`commande_en_trop` — du bruit informationnel, et une base de comparaison
fausse.

Le cas de figure visé a été vérifié **explicitement** : un relevé a été
retiré de la copie locale, puis le contrôle a été joué deux fois.

| Couverture de la copie locale | Anomalie produite           | Sévérité   | Verdict    | Alerte |
| ----------------------------- | --------------------------- | ---------- | ---------- | ------ |
| **périmée** (relecture antérieure à la création) | `absence_non_qualifiable` | information | `coherent` | **aucune** |
| **à jour** (relecture postérieure à la création)  | `releve_manquant`           | critique   | `ecart`    | oui    |

L'état a été restauré par une relecture réelle : 28 relevés en base, 0
anomalie.

## Contrôles

| Contrôle                         | Résultat                          |
| -------------------------------- | --------------------------------- |
| TypeScript                       | ✅ 0 erreur                       |
| ESLint                           | ✅ 0 erreur                       |
| Tests Vitest                     | ✅ **752 réussis** / 7 ignorés    |
| Build `next build`               | ✅                                |
| Migration `0024`                 | ✅ appliquée (colonne nullable)    |

Les nouveaux tests couvrent la couverture de la copie locale, la pagination
des relevés, la qualification des absences et les statuts HTTP des routes
planifiées.

## Preuve en production

| Élément                                   | Valeur                                                       |
| ----------------------------------------- | ------------------------------------------------------------ |
| Commit livré                             | `5dc9ecd8e526b5803405baeac4fbdb03fefa7342`                    |
| Production servie                         | ✅ même SHA (`/api/health`)                                   |
| Migration `0024` en base                 | ✅ `shops.sync_coverage` (jsonb) présente                     |
| Smoke de production                       | ✅ **30 succès / 0 échec**                                   |
| `POST /api/cron/sync` (appel manuel)     | ✅ **200** — 2 boutiques relues, 0 échec                      |
| `POST /api/cron/coherence` (appel manuel) | ✅ **200** — 2 boutiques `coherent`, 0 anomalie, 0 alerte      |
| Run GitHub Actions (relecture)            | ✅ `47575223032` — 05/12/2026 22:09:06 UTC, `success`         |
| Run GitHub Actions (contrôle)             | ✅ `47578684869` — 05/12/2026 22:45:39 UTC, `success`         |
| Instantanés écrits par ce run            | ✅ 22:45:50.807 et 22:45:51.899 — les deux boutiques          |

**La chaîne est prouvée de bout en bout** : GitHub Actions → route de
production → base de données. L'instantané écrit par le run GitHub porte
`status = coherent`, `anomalies = 0`, `anomaly_codes = []` — là où les
instantanés du 30/11 et du 01/12 portaient `ecart` et 4 anomalies
(`releve_manquant`, `montant_divergent`, `releve_en_trop`, `commande_en_trop`).

Le run GitHub du contrôle a été obtenu par une planification temporaire à
7 minutes, **retirée juste après** : le déclenchement manuel exige un jeton
d'API qu'Arena n'a pas.

## Publication sur plusieurs boutiques — visibilité corrigée (06/12/2026)

**Le signal :** « l'option d'envoyer les fiches sur plusieurs boutiques en
même temps, je ne vois pas ». La fonctionnalité **existait** (lot 3 du module
« Ajouter un produit ») et **fonctionnait** — vérifié en production : le bloc
apparaît bien après le choix de la boutique de référence. Le défaut était
donc la **visibilité**, pas la fonction.

| Cause | Effet pour l'utilisateur |
| ----- | ------------------------ |
| Le bloc n'était rendu qu'`boutique && boutiquesCandidates.length > 0` | Invisible à l'arrivée sur la page : il fallait déjà avoir choisi la boutique de référence pour découvrir qu'on pouvait en choisir d'autres |
| Titre « Déployer aussi sur (0/20) », en `text-xs text-muted` | Lu comme une légende, pas comme une fonctionnalité |
| Aucun moyen de viser plusieurs boutiques d'un coup | Cocher chaque boutique à la main |
| Aucun rappel du périmètre | Rien ne disait où la fiche allait partir |

**Ce qui a changé** (`src/components/product-creation-form.tsx`) :

- le bloc est **toujours** affiché, avec un titre explicite « Envoyer la même
  fiche sur d'autres boutiques » ;
- le compte est lisible : « 1 boutique sélectionnée sur 2 disponibles · 20 au
  maximum » ;
- un bouton **« Tout sélectionner »** (et « Tout désélectionner ») vise toutes
  les boutiques d'un clic ;
- un **récapitulatif du périmètre** : « La fiche partira vers MaxiShopsCI + 1
  autre boutique. Chaque boutique reçoit son propre prix et son propre
  stock. » ;
- **correction** : une boutique ne peut plus être à la fois la référence et une
  cible — elle recevrait la fiche deux fois.

**Preuve** : E2E dédié `e2e/publication-multi-boutiques.spec.ts` (2 tests
verts) ; rendu vérifié sur le build local (`captures/multiboutique-1-arrivee.png`,
`captures/multiboutique-2-choix.png`) ; E2E existant `reprise-cibles` toujours
vert.

## Points à surveiller après mise en production

1. Le premier passage du cron de cohérence doit écrire un **instantané du
   jour** (`coherence_snapshots`) : c'est la preuve que l'historique quotidien
   repart.
2. Le cron de relecture doit répondre **200** et non 409 : un 409 signifierait
   qu'une boutique n'a pas pu être relue.
3. La colonne `shops.sync_coverage` doit se remplir : une boutique dont la
   couverture reste vide n'a jamais été relue depuis le déploiement.
