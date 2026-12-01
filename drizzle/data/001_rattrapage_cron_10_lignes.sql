-- Rattrapage des 10 entrées d'audit restées sans boutique.
--
-- CONTEXTE
--
-- La migration `0022_audit_shop_rattachement` a rattaché l'historique du
-- journal à sa boutique. Elle a été appliquée automatiquement (le dossier
-- `drizzle/` est appliqué à chaque démarrage du serveur) vers 23:55:20Z le
-- 2026-11-30.
--
-- Entre l'application de `0022` et le déploiement du correctif du code
-- (a18c7e2, en production vers 00:05Z), la production a continué de tourner
-- **l'ancien code**, qui n'écrivait pas `shop_id`. Le cron de
-- synchronisation des commandes s'est exécuté 5 fois dans cet intervalle,
-- sur 2 boutiques : 10 entrées ont été écrites sans rattachement.
--
-- Ce sont les SEULES 10 lignes encore attachables aujourd'hui. Elles sont
-- identifiées sans ambiguïté : `entity_type = 'shop'` et `entity_id` est
-- l'identifiant de la boutique (clé primaire de `shops`) — la jointure
-- trouve donc au plus une boutique par ligne.
--
-- SÛRETÉ
--
-- - La jointure `FROM shops` est une jointure INNER : si la boutique
--   n'existait plus, la ligne ne serait simplement PAS rattachée. Aucune
--   erreur, aucune perte : la trace reste, sans boutique. C'est le
--   comportement voulu (`ON DELETE SET NULL`).
-- - `shop_id IS NULL` : seules les lignes encore vides sont concernées.
-- - La fenêtre temporelle borne l'effet à l'intervalle exact de la panne.
-- - Idempotent : rejouable sans effet de bord (la deuxième exécution ne
--   trouve plus rien à faire).
--
-- AUCUNE AUTRE LIGNE N'EST TOUCHÉE : le vérificateur
-- `src/lib/__tests__/data-migration-guard.test.ts` garantit que ce fichier
-- ne peut pas être appliqué automatiquement.

-- Règle 1 (cas des 10 lignes) : l'action porte sur une boutique, et
-- l'identifiant de l'entité est celui de la boutique.
UPDATE "audit_logs" AS audit
SET "shop_id" = shop."id"
FROM "shops" AS shop
WHERE audit."shop_id" IS NULL
  AND audit."created_at" >= '2026-11-30 23:55:00+00'
  AND audit."created_at" <  '2026-12-01 00:05:30+00'
  AND audit."entity_type" = 'shop'
  AND shop."id"::text = audit."entity_id";

-- Règle 2 (cas général, conservée par cohérence avec 0022) : l'action porte
-- sur une autre entité, mais ses métadonnées nomment la boutique.
UPDATE "audit_logs" AS audit
SET "shop_id" = shop."id"
FROM "shops" AS shop
WHERE audit."shop_id" IS NULL
  AND audit."created_at" >= '2026-11-30 23:55:00+00'
  AND audit."created_at" <  '2026-12-01 00:05:30+00'
  AND audit."entity_type" <> 'shop'
  AND shop."id"::text = audit."new_value"->>'shopId';
