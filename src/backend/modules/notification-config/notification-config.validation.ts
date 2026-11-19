/**
 * =============================================================================
 * PubliLoc — Module Configuration Notifications (Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Validation stricte des entrées de configuration des notifications
 * =============================================================================
 */

import { z } from 'zod';
import { UpdateNotificationConfigInput } from './notification-config.types';

export const SUPPORTED_NOTIFICATION_PROVIDERS = ['log', 'smtp'] as const;

export const updateNotificationConfigSchema = z
  .object({
    provider: z.string().min(1).optional(),
    configuration: z.record(z.string(), z.unknown()).optional(),
    notification_provider: z.string().min(1).optional(),
    notification_config: z.record(z.string(), z.unknown()).optional(),
    notificationProvider: z.string().min(1).optional(),
    notificationConfig: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (data) =>
      data.provider !== undefined ||
      data.configuration !== undefined ||
      data.notification_provider !== undefined ||
      data.notification_config !== undefined ||
      data.notificationProvider !== undefined ||
      data.notificationConfig !== undefined,
    {
      message: 'Au moins un champ de configuration doit être fourni.',
    }
  );

export function normalizeUpdateNotificationInput(
  raw: z.infer<typeof updateNotificationConfigSchema>
): {
  provider?: string;
  configuration?: Record<string, unknown>;
} {
  const provider =
    raw.provider ??
    raw.notificationProvider ??
    raw.notification_provider;

  const configuration =
    raw.configuration ??
    raw.notificationConfig ??
    raw.notification_config;

  return {
    provider: provider !== undefined ? provider.trim().toLowerCase() : undefined,
    configuration,
  };
}

export const testNotificationSchema = z.object({
  to: z.string().email('Adresse email du destinataire invalide').optional(),
  subject: z.string().min(1, 'Le sujet ne peut pas être vide').max(200).optional(),
  text: z.string().min(1, 'Le corps du texte ne peut pas être vide').optional(),
});
