-- Rattache les entrées d'audit existantes à leur boutique.
--
-- Le journal Predisait une colonne `shop_id` indexée, mais l'aide `audit()`
-- ne la renseignait jamais : la colonne restait vide et les écrans qui
-- filtrent le journal par boutique ne pouvaient s'appuyer que sur l'auteur
-- de l'action. Une action faite par le système, ou par un membre depuis
-- parti, devenait invisible.
--
-- Ce correctif est une reprise de données : il ne modifie que la colonne
-- `shop_id`, à partir d'indices déjà présents dans la ligne (l'entité visée
-- ou les métadonnées). Aucune ligne n'est supprimée, et une entrée dont la
-- boutique n'existe plus reste non rattachée — c'est la bonne issue.
--
-- Idempotent : seules les lignes encore vides (`shop_id IS NULL`) sont
-- concernées, donc la migration peut être rejouée sans effet de bord.

-- Règle 1 : l'action porte sur une boutique (`entity_type = 'shop'`).
-- L'identifiant de l'entité est alors celui de la boutique.
UPDATE "audit_logs" AS audit
SET "shop_id" = shop."id"
FROM "shops" AS shop
WHERE audit."shop_id" IS NULL
  AND audit."entity_type" = 'shop'
  AND shop."id"::text = audit."entity_id";

-- Règle 2 : l'action porte sur une autre entité (dépense, achat,
-- rapprochement...) mais ses métadonnées portent la boutique concernée.
UPDATE "audit_logs" AS audit
SET "shop_id" = shop."id"
FROM "shops" AS shop
WHERE audit."shop_id" IS NULL
  AND audit."entity_type" <> 'shop'
  AND shop."id"::text = audit."new_value"->>'shopId';
