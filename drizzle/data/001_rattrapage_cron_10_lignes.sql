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
-- CIBLE : les 10 identifiants sont écrits explicitement. Aucune fenêtre
-- temporelle, aucune règle déduite : seuls ces 10 enregistrements sont
-- concernés, quel que soit l'état du reste de la table.
--
-- Ces 10 lignes ont été relevées le 2026-11-30 et leur état attendu est
-- consigné dans `001_rattrapage_cron_10_lignes.attendu.json`. Le script
-- d'application **vérifie cet état avant d'écrire** et s'arrête sans rien
-- modifier si le nombre ou les lignes ne correspondent plus (code 4).
--
-- SÛRETÉ
--
-- - `shop_id IS NULL` : seules les lignes encore vides sont concernées
--   (idempotence : un rejeu ne trouve plus rien à faire).
-- - `entity_type = 'shop'` et `entity_id = shop.id` : la jointure est
--   interne, donc si la boutique n'existait plus la ligne ne serait PAS
--   rattachée — sans erreur et sans perte. La trace resterait, sans
--   boutique, comme le veut `ON DELETE SET NULL`.
-- - `shops.id` est une clé primaire : au plus une boutique par ligne,
--   donc aucune association ambiguë possible.
--
-- AUCUNE AUTRE LIGNE N'EST TOUCHÉE, et ce fichier ne peut pas être
-- appliqué automatiquement : il est hors du journal Drizzle, et le
-- garde-fou `src/lib/__tests__/data-migration-guard.test.ts` le vérifie
-- à chaque CI.

UPDATE "audit_logs" AS audit
SET "shop_id" = shop."id"
FROM "shops" AS shop
WHERE audit."id" = ANY (ARRAY[
    '462d4910-bf73-4d72-aa67-db2ba6b5fed8'::uuid, -- 2026-11-30T23:56:51.126Z  MaxiShopsCI
    '6ac10e3f-5826-4ded-899f-2f5974b1593d'::uuid, -- 2026-11-30T23:56:51.432Z  NKSF SHOP
    '88297ddf-f909-4720-bc91-0e41938a3d33'::uuid, -- 2026-11-30T23:58:51.234Z  MaxiShopsCI
    '7cfd5955-282f-4289-80de-6d23d7786f2a'::uuid, -- 2026-11-30T23:58:51.540Z  NKSF SHOP
    'dc37bc8e-cd9a-48d9-a200-f89ec63fa04f'::uuid, -- 2026-12-01T00:00:51.327Z  MaxiShopsCI
    '8bd7d920-3e36-4197-82fe-f125e4debdd1'::uuid, -- 2026-12-01T00:00:51.527Z  NKSF SHOP
    '1438283f-887e-462c-a91a-bdb1bae8e177'::uuid, -- 2026-12-01T00:02:52.037Z  NKSF SHOP
    '0404b465-9594-4b3b-a379-509f5e5036f9'::uuid, -- 2026-12-01T00:02:52.227Z  MaxiShopsCI
    '5cbc27a6-b442-4faa-803b-f59a07a5a482'::uuid, -- 2026-12-01T00:04:51.181Z  NKSF SHOP
    '44d5cd4d-9988-49e6-a25a-45faff017e8f'::uuid  -- 2026-12-01T00:04:51.544Z  MaxiShopsCI
  ]::uuid[])
  AND audit."shop_id" IS NULL
  AND audit."entity_type" = 'shop'
  AND shop."id"::text = audit."entity_id";
