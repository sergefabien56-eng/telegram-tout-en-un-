# Sauvegarde et restauration (R5)

Objectif : pouvoir **exporter** les données à tout moment et **restaurer** la base
après une perte, sans outil payant. Tout est scripté en Node (aucun `pg_dump`
requis) pour fonctionner sur l'offre gratuite.

## 1. Ce qui est sauvegardé

La base PostgreSQL contient aujourd'hui **14 tables** :
`users`, `sessions`, `password_reset_tokens`, `app_settings`, `shops`,
`shop_members`, `shop_invites`, `account_link_codes`, `telegram_accounts`,
`user_notification_prefs`, `notifications`, `jobs`, `audit_logs`, `login_attempts`.

Les tables des commandes, produits et mouvements de stock seront ajoutées quand
les modules correspondants seront branchés (Phase 2). Le dump les inclura alors
automatiquement, sans changer la procédure.

Un dump comprend :

- le DDL reconstruit depuis `information_schema` (tables, colonnes, types, clés, séquences) ;
- les données en `INSERT` (échappement SQL correct, `jsonb` inclus) ;
- un en-tête avec la date, l'origine et un **checksum SHA-256**.

Les secrets ne sont **jamais** dans le dépôt : `DATABASE_URL`, `ENCRYPTION_KEY`,
`SESSION_SECRET` restent hors git (`.env.local`, secrets GitHub/Render).

> ⚠️ Le dump contient des données personnelles (e-mails, noms). Il ne doit pas être
> commité ni partagé publiquement : `backups/` est dans `.gitignore`.

## 2. Export depuis l'application (aucun secret à configurer)

Le plus simple : connecté en **propriétaire**, ouvrir **Santé** dans le menu puis
cliquer **« Télécharger le dump (.sql.gz) »**.

- le serveur possède déjà la base : **aucune variable `DATABASE_URL` à copier**
  dans GitHub ;
- le fichier est le même format que celui du script ;
- l&apos;action est inscrite au journal d&apos;audit (`admin.database_export`) et
  téléchargeable une seule fois par clic ;
- réservé aux rôles propriétaires (403 sinon).

## 3. Sauvegarde manuelle en ligne de commande

```bash
export $(grep -E '^DATABASE_URL' .env.local | xargs)   # si la variable n'est pas déjà en place
node scripts/backup.mjs                # backups/backup-AAAA-MMJJ-HHMMSS.sql
node scripts/backup.mjs --compress     # + gzip (recommandé)
```

Vérification rapide :

```bash
gzip -t backups/backup-….sql.gz && echo "gzip OK"
sha256sum backups/backup-….sql.gz
```

## 4. Sauvegarde planifiée (gratuit, optionnel)

`.github/workflows/backup.yml` s'exécute :

| Fréquence                      | Action                                            |
| ------------------------------ | ------------------------------------------------- |
| tous les jours à **03:37 UTC** | dump compressé + vérification du checksum         |
| dimanche (même heure)          | + test de restauration complet sur schéma jetable |
| à la demande                   | bouton **Run workflow** de l'onglet Actions       |

Le fichier est conservé **14 jours** comme artefact GitHub (`backup-sql`),
téléchargeable depuis l'onglet Actions → « Sauvegarde quotidienne ».

### Prérequis : le secret `DATABASE_URL` (seulement pour cette automatisation)

L'export depuis l'application (§2) n'a besoin de rien. Le workflow, lui, ne peut
pas lire la base tant que ce secret n'est pas créé :

1. Dépôt → **Settings → Secrets and variables → Actions → New repository secret** ;
2. nom `DATABASE_URL`, valeur = l'URI Postgres copiée depuis Neon (ou depuis
   Render → service → onglet **Environment** → variable `DATABASE_URL`) ;
3. sans lui — ou si sa valeur est mal formée (hôte illisible) — le job affiche un
   message et **reste vert** : l&apos;automatisation est optionnelle, elle ne doit
   pas mettre le dépôt en rouge.

Le job affiche une ligne `URL : protocole=… hôte=… base=… mot de passe=présent`
avant de se connecter (jamais le mot de passe) : si `hôte=` ne contient pas
`neon.tech`, c'est que la valeur collée est incomplète.

> Un dump produit par le workflow et un dump produit par l'application sont
> strictement identiques : les deux passent par `scripts/lib/dump-sql.mjs`.

### Copie sur Cloudflare R2 (optionnel, gratuit 10 Go)

Si l'on veut une copie hors de GitHub, ajouter en **variables** `R2_BUCKET` et en
**secrets** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
(Cloudflare → R2 → Manage API Tokens). L'étape est ignorée automatiquement tant
que `R2_BUCKET` est vide.

### Copie sur Google Drive

Le connecteur Google Drive de cette session permet d'envoyer un dump existant :

```
upload_file(name = "backup-….sql.gz", file_path = "backups/backup-….sql.gz")
```

L'envoi est manuel (ou à la demande) : GitHub Actions ne peut pas appeler ce
connecteur. C'est volontaire — pas d'identifiants Google stockés dans le dépôt.

## 5. Restauration

```bash
# 1. valider le dump sans rien écrire
node scripts/restore.mjs backups/backup-….sql.gz --dry-run

# 2. restaurer réellement (demande confirmation)
node scripts/restore.mjs backups/backup-….sql.gz
node scripts/restore.mjs backups/backup-….sql.gz --yes      # sans confirmation
```

La restauration **écrase** les tables présentes dans le dump ; les clés étrangères
sont désactivées le temps de l'écriture, puis réactivées.

Pour s'entraîner sans risque sur la production :

```bash
node scripts/restore.mjs backups/backup-….sql.gz --schema restore_test --yes
```

## 6. Test de restauration automatisé

```bash
node scripts/backup-test.mjs
```

Sauvegarde → restauration dans un schéma jetable `restore_test` → comparaison du
nombre de lignes par table → suppression du schéma. Aucune donnée de production
n'est modifiée. Exécuté chaque dimanche par le workflow.

## 7. Limites honnêtes

- Pas de sauvegarde des **fichiers** stockés sur R2 (module non branché) : la
  restauration ne rétablit pas les fichiers ;
- pas de PITR fin : on restaure au moment du dump, pas à la seconde près ;
- l'artefact GitHub expire au bout de 14 jours : une copie externe (R2 ou Drive)
  est recommandée pour l'archivage.

---

## Vérification en conditions réelles

Exécution du **24 novembre 2026 à 08:01 UTC** (workflow `backup.yml`, run
`45352625217`) : toutes les étapes en succès, artefact `backup-sql`
**11 310 octets** déposé. C'est la preuve que le secret GitHub
`DATABASE_URL` est correct et que la copie automatique fonctionne de bout en bout.

Étapes observées :

```
Vérifie la valeur de DATABASE_URL -> success
Diagnostic de l'URL             -> success
Sauvegarde compressée           -> success
Vérifie l'intégrité du fichier  -> success
Artefact (14 jours)             -> success
```

Le job du dimanche ajoute `Test de restauration` ; `Copie vers Cloudflare R2`
reste ignoré tant que `R2_BUCKET` n'est pas défini.

## Copie externe (Google Drive)

Un exemplaire est déposé dans le Drive connecté à ce compte, pour survivre
à une perte de la base _et_ du dépôt.

| Date             | Fichier                             | Taille    | SHA-256                                                            |
| ---------------- | ----------------------------------- | --------- | ------------------------------------------------------------------ |
| 2026-11-30 05:37 | `backup-2026-11-30-05-37-17.sql.gz` | 2 200 741 o | `11103e32c8d88ed74b500d0bf508929573f3ca1ab218fb8dfbda8d637a3fccc3` |
| 2026-11-25 09:29 | `backup-2026-11-25-09-29-52.sql.gz` | 228 226 o | `3ac8ec84cd584d7ab0e9efb0da3dfc1455bb205e477b990edba17098d7c5d9eb` |
| 2026-11-24 07:56 | `backup-2026-11-24-07-56-51.sql.gz` | 11 122 o  | `ff4e48fc8426fc4a3f28936faf6835d981903c1984be36a253263cb240bca02b` |

Lien (exemplaire courant) :
<https://drive.google.com/file/d/1sBUAPpeo_6P8GTHrIaHECW6GoN7XkLr-/view>

L'exemplaire du **30/11/2026 à 05:37** a été produit **après** la livraison de
la rubrique **Paramètres** (commit `ea6a4f6`) et de la validation de production
(commit `ad05d20`) : 29 tables, dont 54 294 catégories de catalogue, 342 lignes
de commande, 17 905 entrées d'audit et 78 sessions. Contrôle d'intégrité après
dépôt : MD5 côté Drive `f14403f971492d119286ae1a0c2b35be`, identique au MD5 du
fichier local — la copie n'a pas été tronquée. Les quatre dumps antérieurs ont
été mis à la corbeille (récupérables) ; seul l'exemplaire courant reste en
racine du Drive.

L'exemplaire du **25/11/2026 à 09:29** a été produit **après** la migration
`0015` (index de déduplication par destinataire + canal des notifications) et
**avant** la livraison des alertes de cohérence : c'est l'état de la base au
moment du commit.

**Après chaque dépôt d'un dump, ajoutez ici la date, le nom, la taille et le
SHA-256**, et supprimez l'exemplaire précédent. C'est le seul endroit où la
date d'une copie externe est garantie.
