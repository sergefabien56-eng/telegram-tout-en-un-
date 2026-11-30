import { z } from "zod";
import { EXPENSE_CATEGORY_KEYS } from "@/lib/accounting/types";

/**
 * Validation des saisies comptables.
 *
 * Les montants arrivent en **unités majeures** (FCFA) : la conversion en
 * unités mineures entières est faite par le serveur, avec la devise de la
 * boutique. Les dates arrivent au format `YYYY-MM-DD` : le jour est la
 * donnée métier (une dépense engagée le 12/11 est datée du 12/11), pas un
 * instant.
 */

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

/** Une date `YYYY-MM-DD` valide (jour réel, pas seulement le format). */
export const businessDateSchema = z
  .string()
  .trim()
  .regex(dateRegex, "Date attendue au format AAAA-MM-JJ.")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, "Date invalide.");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Texte trop long.")
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null));

/** Corps d'une dépense. */
export const expenseSchema = z.object({
  label: z.string().trim().min(1, "L'intitulé est obligatoire.").max(160),
  category: z
    .string()
    .trim()
    .min(1, "La catégorie est obligatoire.")
    .max(40)
    .refine((value) => EXPENSE_CATEGORY_KEYS.includes(value), "Catégorie inconnue."),
  /** Montant en unités majeures, strictement positif. */
  amount: z
    .number({ invalid_type_error: "Montant invalide." })
    .positive("Le montant doit être supérieur à zéro.")
    .max(1_000_000_000, "Montant trop élevé."),
  incurredAt: businessDateSchema,
  supplier: optionalText(120),
  reference: optionalText(120),
  note: optionalText(1000),
});

export type ExpenseInput = z.infer<typeof expenseSchema>;

/** Une ligne d'achat. */
export const purchaseLineSchema = z.object({
  description: z.string().trim().min(1, "La désignation est obligatoire.").max(200),
  quantity: z
    .number({ invalid_type_error: "Quantité invalide." })
    .int("La quantité doit être un entier.")
    .positive("La quantité doit être supérieure à zéro.")
    .max(100_000, "Quantité trop élevée."),
  /** Prix d'achat unitaire, en unités majeures. */
  unitPrice: z
    .number({ invalid_type_error: "Prix d'achat invalide." })
    .nonnegative("Le prix d'achat ne peut pas être négatif.")
    .max(1_000_000_000, "Prix d'achat trop élevé."),
  /** SKU vendeur de la déclinaison, si elle est identifiée. */
  sellerSku: optionalText(120),
  /** Identifiant de la déclinaison (vérifié côté serveur). */
  variantId: z.string().uuid("Déclinaison invalide.").optional().nullable(),
});

export type PurchaseLineInput = z.infer<typeof purchaseLineSchema>;

/** Corps d'un achat (en-tête + lignes). */
export const purchaseSchema = z.object({
  supplierName: z.string().trim().min(1, "Le fournisseur est obligatoire.").max(160),
  reference: optionalText(120),
  purchasedAt: businessDateSchema,
  status: z.enum(["received", "cancelled"]).default("received"),
  note: optionalText(1000),
  lines: z
    .array(purchaseLineSchema)
    .min(1, "Un achat comporte au moins une ligne.")
    .max(200, "Trop de lignes sur un même achat."),
});

export type PurchaseInput = z.infer<typeof purchaseSchema>;

/** Modification : tous les champs sont facultatifs, au moins un est requis. */
export const expenseUpdateSchema = expenseSchema
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Aucune modification.",
  );

export const purchaseUpdateSchema = purchaseSchema
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Aucune modification.",
  );

/** Convertit une date métier en instant UTC du début de journée. */
export function businessDateToInstant(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}
