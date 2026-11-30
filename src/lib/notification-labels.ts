/**
 * Canaux, types et **libellés** des notifications.
 *
 * Ce fichier ne touche **pas** la base : il peut être importé aussi bien
 * par un composant client que par un composant serveur. Les libellés y
 * vivent pour que la page des paramètres, le formulaire de préférences et
 * la documentation disent la même chose.
 */

export const NOTIFICATION_CHANNELS = ["web", "telegram"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_TYPES = ["order", "stock", "finance", "shop", "system"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  web: "Web",
  telegram: "Telegram",
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  order: "Commandes",
  stock: "Stocks",
  finance: "Finances",
  shop: "Boutiques",
  system: "Système",
};
