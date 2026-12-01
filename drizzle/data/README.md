# Reprises de données — appliquées manuellement, jamais automatiquement

Ce dossier accueille les migrations qui **modifient des données déjà
présentes** en base (UPDATE / DELETE / INSERT / TRUNCATE sur des tables
applicatives).

## Pourquoi ce dossier est séparé

Le dossier `drizzle/` est appliqué **automatiquement à chaque démarrage du
serveur** (`src/lib/db-migrate.ts` → `applyPendingMigrations()`). Drizzle
n applique que les fichiers listés dans `drizzle/meta/_journal.json` : un
fichier présent dans `drizzle/` mais **absent du journal** n'est jamais
exécuté automatiquement.

Conséquence directe : une reprise de données placée ici **ne peut pas**
partir en production par le simple fait d'un déploiement. Elle exige une
décision humaine.

> **Règle R6 du projet** (`PROJET.md`) : aucune reprise de données
> historiques n'est livrée en production sans la validation explicite du
> propriétaire.

## Procédure

1. Écrire le fichier SQL ici, nommé `NNN_court_description.sql`
   (exemple : `003_backfill_shop_labels.sql`).
2. Le rendre **idempotent** : il doit pouvoir être rejoué sans effet de bord
   (`WHERE shop_id IS NULL`, etc.).
3. **Faire valider** par le propriétaire avant toute exécution.
4. Appliquer explicitement :

   ```bash
   node scripts/apply-data-migration.mjs drizzle/data/003_backfill_shop_labels.sql --confirm
   ```

   Le drapeau `--confirm` est obligatoire : sans lui, le script n'applique
   rien. C'est le verrou qui rend la validation explicite réellement
   exigible.

5. Consigner le compte rendu dans `docs/etat-livraison.md`.

## Suivi

Les reprises appliquées sont enregistrées dans la table
`drizzle_data_migrations` (nom, empreinte SHA-256, date d'application), ce
qui rend l'opération **rejouable sans double effet** et l'historique
auditable.

## Historique

| Fichier | Statut | Lignes touchées |
|---|---|---|
| `001_rattrapage_cron_10_lignes.sql` | **appliquée** le 2026-12-01, après validation du propriétaire | 10 |
| *(hors de ce dossier)* `drizzle/0022_audit_shop_rattachement.sql` | appliquée **automatiquement** avant l'existence de la règle — voir `docs/etat-livraison.md` | 2 832 |
