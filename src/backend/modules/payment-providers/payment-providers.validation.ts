/**
 * =============================================================================
 * PubliLoc — Module Prestataires de Paiement (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Validation typée par prestataire (PayPal, Stripe, Payplug, Adyen,
 * Mollie, PayFiP, Virement manuel) et union discriminée.
 * =============================================================================
 */

import { z } from 'zod';
import { SENSITIVE_MASK } from './payment-providers.types';
import { isEncrypted } from '../../utils/encryption';

// =============================================================================
// 1. SCHÉMAS TYPÉS PAR PRESTATAIRE
// =============================================================================

/**
 * Configuration PayPal (REST Orders v2 & Webhooks)
 * Source doc : PayPal Developer Docs — Orders v2 & Webhooks Management
 */
export const paypalConfigSchema = z
  .object({
    mode: z.enum(['sandbox', 'production'], {
      error: 'Le mode PayPal doit être soit "sandbox" soit "production"',
    }),
    clientId: z
      .string({ error: 'Le Client ID PayPal est requis' })
      .min(1, 'Le Client ID PayPal est requis')
      .trim(),
    clientSecret: z
      .string({ error: 'Le Client Secret PayPal est requis' })
      .min(1, 'Le Client Secret PayPal est requis')
      .trim(),
    webhookId: z
      .string({ error: 'L’identifiant du webhook PayPal est requis' })
      .min(1, 'L’identifiant du webhook PayPal est requis')
      .trim(),
  })
  .strict();

export type PaypalConfig = z.infer<typeof paypalConfigSchema>;

/**
 * Configuration Stripe (API Checkout / PaymentIntents & Webhooks)
 * Source doc : Stripe API Reference — Authentication & Webhook signatures
 */
export const stripeConfigSchema = z
  .object({
    mode: z.enum(['test', 'live'], {
      error: 'Le mode Stripe doit être soit "test" soit "live"',
    }),
    publishableKey: z
      .string({ error: 'La clé publiable Stripe est requise' })
      .min(1, 'La clé publiable Stripe est requise')
      .refine(
        (val) => val.startsWith('pk_test_') || val.startsWith('pk_live_'),
        {
          message: 'La clé publiable Stripe doit débuter par "pk_test_" ou "pk_live_"',
        }
      )
      .trim(),
    secretKey: z
      .string({ error: 'La clé secrète Stripe est requise' })
      .min(1, 'La clé secrète Stripe est requise')
      .refine(
        (val) =>
          val === SENSITIVE_MASK ||
          isEncrypted(val) ||
          val.startsWith('sk_test_') ||
          val.startsWith('sk_live_') ||
          val.startsWith('rk_test_') ||
          val.startsWith('rk_live_'),
        {
          message: 'La clé secrète Stripe doit débuter par "sk_test_" ou "sk_live_"',
        }
      )
      .trim(),
    webhookSecret: z
      .string({ error: 'Le secret de signature de webhook Stripe est requis' })
      .min(1, 'Le secret de signature de webhook Stripe est requis')
      .refine(
        (val) => val === SENSITIVE_MASK || isEncrypted(val) || val.startsWith('whsec_'),
        {
          message: 'Le secret de signature Stripe doit débuter par "whsec_"',
        }
      )
      .trim(),
  })
  .strict();

export type StripeConfig = z.infer<typeof stripeConfigSchema>;

/**
 * Configuration Payplug (API REST v1 Payments & IPN)
 * Source doc : Payplug Developer Documentation — Authentication & Webhooks
 */
export const payplugConfigSchema = z
  .object({
    mode: z.enum(['test', 'live'], {
      error: 'Le mode Payplug doit être soit "test" soit "live"',
    }),
    secretKey: z
      .string({ error: 'La clé secrète Payplug est requise' })
      .min(1, 'La clé secrète Payplug est requise')
      .refine(
        (val) =>
          val === SENSITIVE_MASK ||
          isEncrypted(val) ||
          val.startsWith('sk_test_') ||
          val.startsWith('sk_live_'),
        {
          message: 'La clé secrète Payplug doit débuter par "sk_test_" ou "sk_live_"',
        }
      )
      .trim(),
    notificationUrl: z
      .string({ error: 'L’URL de notification Payplug est requise' })
      .url('L’URL de notification Payplug doit être une URL valide (ex: https://...)')
      .trim(),
  })
  .strict();

export type PayplugConfig = z.infer<typeof payplugConfigSchema>;

/**
 * Configuration Adyen (Checkout API credentials & Standard Webhook HMAC)
 * Source doc : Adyen Docs — API credentials, Checkout API & Verify HMAC signatures
 */
export const adyenConfigSchema = z
  .object({
    mode: z.enum(['test', 'live'], {
      error: 'Le mode Adyen doit être soit "test" soit "live"',
    }),
    merchantAccount: z
      .string({ error: 'L’identifiant du compte marchand Adyen est requis' })
      .min(1, 'L’identifiant du compte marchand Adyen est requis')
      .trim(),
    apiKey: z
      .string({ error: 'La clé API Adyen est requise' })
      .min(1, 'La clé API Adyen est requise')
      .trim(),
    hmacKey: z
      .string({ error: 'La clé HMAC de webhook Adyen est requise' })
      .min(1, 'La clé HMAC de webhook Adyen est requise')
      .trim(),
    liveUrlPrefix: z.string().trim().optional(),
  })
  .strict();

export type AdyenConfig = z.infer<typeof adyenConfigSchema>;

/**
 * Configuration Mollie (Payments API & Webhooks)
 * Source doc : Mollie Developer Documentation — Authentication & Webhooks
 */
export const mollieConfigSchema = z
  .object({
    mode: z.enum(['test', 'live'], {
      error: 'Le mode Mollie doit être soit "test" soit "live"',
    }),
    apiKey: z
      .string({ error: 'La clé API Mollie est requise' })
      .min(1, 'La clé API Mollie est requise')
      .refine(
        (val) =>
          val === SENSITIVE_MASK ||
          isEncrypted(val) ||
          val.startsWith('test_') ||
          val.startsWith('live_'),
        {
          message: 'La clé API Mollie doit débuter par "test_" ou "live_"',
        }
      )
      .trim(),
    webhookUrl: z
      .string({ error: 'L’URL de webhook Mollie est requise' })
      .url('L’URL de webhook Mollie doit être une URL valide (ex: https://...)')
      .trim(),
    profileId: z.string().trim().optional(),
  })
  .strict();

export type MollieConfig = z.infer<typeof mollieConfigSchema>;

/**
 * Configuration PayFiP (Direction Générale des Finances Publiques — TIPI / PayFiP)
 * Source doc : Cahier des charges TIPI / PayFiP DGFiP
 */
export const payfipConfigSchema = z
  .object({
    mode: z.enum(['TEST', 'PRODUCTION']).optional(),
    modeTest: z.boolean().optional(),
    numcli: z.string().trim().optional(),
    identifiantClient: z.string().trim().optional(),
    saisie: z.enum(['T', 'W']).optional(),
    url_notification: z.string().trim().optional(),
    url_retour: z.string().trim().optional(),
    secret_token: z.string().trim().optional(),
    webhook_token: z.string().trim().optional(),
  })
  .strict()
  .refine(
    (data) =>
      (typeof data.numcli === 'string' && data.numcli.length > 0) ||
      (typeof data.identifiantClient === 'string' && data.identifiantClient.length > 0),
    {
      message: 'Le numéro client PayFiP (numcli ou identifiantClient) est requis',
      path: ['numcli'],
    }
  )
  .refine(
    (data) => data.mode !== undefined || data.modeTest !== undefined,
    {
      message: 'Le mode PayFiP (TEST/PRODUCTION ou modeTest) est requis',
      path: ['mode'],
    }
  );

export type PayfipConfig = z.infer<typeof payfipConfigSchema>;

/**
 * Configuration Virement Manuel administratif
 */
export const virementManuelConfigSchema = z
  .object({
    iban: z
      .string({ error: 'L’IBAN du compte municipal est requis' })
      .min(1, 'L’IBAN du compte municipal est requis')
      .trim(),
    bic: z
      .string({ error: 'Le code BIC/SWIFT est requis' })
      .min(1, 'Le code BIC/SWIFT est requis')
      .trim(),
    titulaire: z
      .string({ error: 'Le nom du titulaire du compte est requis' })
      .min(1, 'Le nom du titulaire du compte est requis')
      .trim(),
    instructions: z.string().trim().optional(),
  })
  .strict();

export type VirementManuelConfig = z.infer<typeof virementManuelConfigSchema>;

// =============================================================================
// 2. UNION DISCRIMINÉE & CATALOGUE DES SCHÉMAS
// =============================================================================

export const PROVIDER_CONFIG_SCHEMAS: Record<string, z.ZodTypeAny> = {
  PAYPAL: paypalConfigSchema,
  STRIPE: stripeConfigSchema,
  PAYPLUG: payplugConfigSchema,
  ADYEN: adyenConfigSchema,
  MOLLIE: mollieConfigSchema,
  PAYFIP: payfipConfigSchema,
  VIREMENT_MANUEL: virementManuelConfigSchema,
};

/**
 * Union discriminée sur le code du prestataire
 */
export const paymentProviderConfigurationUnionSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('PAYPAL'), configuration: paypalConfigSchema }),
  z.object({ code: z.literal('STRIPE'), configuration: stripeConfigSchema }),
  z.object({ code: z.literal('PAYPLUG'), configuration: payplugConfigSchema }),
  z.object({ code: z.literal('ADYEN'), configuration: adyenConfigSchema }),
  z.object({ code: z.literal('MOLLIE'), configuration: mollieConfigSchema }),
  z.object({ code: z.literal('PAYFIP'), configuration: payfipConfigSchema }),
  z.object({ code: z.literal('VIREMENT_MANUEL'), configuration: virementManuelConfigSchema }),
]);

/**
 * Obtient le schéma Zod associé à un code de prestataire
 */
export function getProviderConfigSchema(code: string): z.ZodTypeAny | null {
  return PROVIDER_CONFIG_SCHEMAS[code] || null;
}

/**
 * Valide un objet de configuration selon le schéma spécifique du prestataire
 */
export function validateProviderConfiguration(
  code: string,
  config: unknown
): { success: true; data: Record<string, unknown> } | { success: false; issues: z.ZodIssue[] } {
  const schema = getProviderConfigSchema(code);
  if (!schema) {
    return {
      success: false,
      issues: [
        {
          code: z.ZodIssueCode.custom,
          message: `Prestataire inconnu dans le catalogue : [${code}]`,
          path: ['code'],
        },
      ],
    };
  }

  const result = schema.safeParse(config);
  if (result.success) {
    return { success: true, data: result.data as Record<string, unknown> };
  }

  return { success: false, issues: result.error.issues };
}

// =============================================================================
// 3. SCHÉMAS POUR LES ENDPOINTS API
// =============================================================================

/**
 * Schéma Zod pour la mise à jour d'un prestataire de paiement (PATCH /api/payment-providers/:id)
 * Restriction stricte : le code n'est pas modifiable, uniquement actif et configuration.
 */
export const updatePaymentProviderSchema = z
  .object({
    actif: z
      .boolean({ error: 'Le champ actif doit être un booléen' })
      .optional(),

    configuration: z
      .record(z.string(), z.unknown(), {
        error: 'La configuration doit être un objet JSON valide',
      })
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.actif !== undefined || data.configuration !== undefined,
    {
      message: 'Au moins un champ modifiable (actif ou configuration) doit être fourni',
    }
  );

export type UpdatePaymentProviderInputValidated = z.infer<typeof updatePaymentProviderSchema>;

/**
 * Schéma de validation pour l'identifiant de prestataire (UUID)
 */
export const paymentProviderIdParamSchema = z
  .string({ error: 'L’identifiant du prestataire est obligatoire' })
  .trim()
  .uuid({ error: 'L’identifiant du prestataire doit être un UUID valide' });
