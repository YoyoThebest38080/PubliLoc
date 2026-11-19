/**
 * =============================================================================
 * PubliLoc — Module Configuration Notifications (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Fournisseurs supportés validés
 * - Traçabilité dans audit_logs (ACTION_ADMIN / CONFIGURATION)
 * - Test d'envoi à chaud via le provider actif
 * =============================================================================
 */

import {
  NotificationConfigDto,
  UpdateNotificationConfigInput,
  TestNotificationInput,
  mapEntityToNotificationConfigDto,
} from './notification-config.types';
import {
  INotificationConfigRepository,
  notificationConfigRepository,
} from './notification-config.repository';
import {
  updateNotificationConfigSchema,
  normalizeUpdateNotificationInput,
  testNotificationSchema,
  SUPPORTED_NOTIFICATION_PROVIDERS,
} from './notification-config.validation';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { encryptSecret, isEncrypted } from '../../utils/encryption';
import { JwtUserPayload } from '../auth/auth.types';
import { getNotificationSender, NotificationResult, INotificationSender } from '../../services/notifications';

export interface NotificationConfigContext {
  adminUser?: JwtUserPayload;
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export class NotificationConfigService {
  constructor(
    private repository: INotificationConfigRepository = notificationConfigRepository,
    private getSender: () => Promise<INotificationSender> = () => getNotificationSender()
  ) {}

  /**
   * Consultation de la configuration actuelle des notifications
   */
  async getConfig(correlationId?: string): Promise<NotificationConfigDto> {
    logger.info('Consultation de la configuration des notifications', {
      correlationId,
      context: 'NotificationConfigService.getConfig',
    });

    const config = await this.repository.getConfig();
    if (!config) {
      throw new NotFoundError(
        'Configuration communale introuvable. La ligne de configuration doit être initialisée (id = 1).'
      );
    }

    return mapEntityToNotificationConfigDto(
      config,
      [...SUPPORTED_NOTIFICATION_PROVIDERS]
    );
  }

  /**
   * Mise à jour partielle de la configuration des notifications
   */
  async updateConfig(
    rawInput: UpdateNotificationConfigInput,
    context?: NotificationConfigContext
  ): Promise<NotificationConfigDto> {
    // 1. Validation syntaxique Zod
    const parseResult = updateNotificationConfigSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const errorDetails = parseResult.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError(
        'Erreur de validation lors de la mise à jour de la configuration des notifications',
        errorDetails
      );
    }

    const normalized = normalizeUpdateNotificationInput(parseResult.data);

    // 2. Contrôle de support du fournisseur
    if (normalized.provider !== undefined) {
      const isSupported = (SUPPORTED_NOTIFICATION_PROVIDERS as readonly string[]).includes(
        normalized.provider
      );
      if (!isSupported) {
        throw new BadRequestError(
          `Fournisseur de notification non supporté : "${normalized.provider}". Fournisseurs supportés : ${SUPPORTED_NOTIFICATION_PROVIDERS.join(', ')}.`
        );
      }
    }

    // 3. Récupération de l'état actuel
    const existing = await this.repository.getConfig();
    if (!existing) {
      throw new NotFoundError(
        'Configuration communale introuvable. La ligne de configuration doit être initialisée (id = 1).'
      );
    }

    // 4. Fusion sécurisée des configurations (préservation et chiffrement AES-256-GCM du mot de passe)
    let finalConfig = normalized.configuration;
    if (finalConfig && typeof finalConfig === 'object') {
      const existingConfig =
        existing.notification_config &&
        typeof existing.notification_config === 'object' &&
        !Array.isArray(existing.notification_config)
          ? (existing.notification_config as Record<string, unknown>)
          : {};

      const newPassword =
        typeof finalConfig.password === 'string'
          ? finalConfig.password.trim()
          : typeof finalConfig.pass === 'string'
          ? finalConfig.pass.trim()
          : undefined;

      if (!newPassword) {
        // Conserver le mot de passe existant s'il était déjà renseigné
        const existingPassword = (existingConfig.password || existingConfig.pass) as string | undefined;
        if (existingPassword) {
          // Si le mot de passe était déjà chiffré, le conserver ; s'il était encore en clair, le chiffrer à cette occasion
          const encryptedExistingPassword = isEncrypted(existingPassword)
            ? existingPassword
            : encryptSecret(existingPassword);

          finalConfig = {
            ...finalConfig,
            password: encryptedExistingPassword,
          };
          if ('pass' in finalConfig) {
            delete finalConfig.pass;
          }
        }
      } else {
        // Nouveau mot de passe saisi : chiffrement au repos AES-256-GCM
        finalConfig = {
          ...finalConfig,
          password: encryptSecret(newPassword),
        };
        if ('pass' in finalConfig) {
          delete finalConfig.pass;
        }
      }
    }

    // 5. Persistance en base de données
    const updated = await this.repository.update({
      notification_provider: normalized.provider,
      notification_config: finalConfig,
      updated_by_user_id:
        context?.adminUser?.sub ||
        (context?.adminUser as unknown as { id?: string })?.id ||
        null,
    });

    if (!updated) {
      throw new NotFoundError(
        'Échec de la mise à jour de la configuration des notifications'
      );
    }

    // Fonction d'obfuscation pour les journaux d'audit
    const sanitizeForAudit = (cfg: unknown): unknown => {
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return cfg;
      const clone = { ...(cfg as Record<string, unknown>) };
      if ('password' in clone && clone.password) {
        clone.password = '***[MASQUÉ]***';
      }
      if ('pass' in clone && clone.pass) {
        clone.pass = '***[MASQUÉ]***';
      }
      return clone;
    };

    // 6. Traçabilité dans audit_logs
    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: '1',
        userId:
          context?.adminUser?.sub ||
          (context?.adminUser as unknown as { id?: string })?.id ||
          null,
        details: {
          action: 'UPDATE_NOTIFICATION_CONFIG',
          updatedFields: Object.keys(normalized),
          previousValues: {
            notification_provider: existing.notification_provider,
            notification_config: sanitizeForAudit(existing.notification_config),
          },
          newValues: {
            notification_provider: updated.notification_provider,
            notification_config: sanitizeForAudit(updated.notification_config),
          },
          adminEmail: context?.adminUser?.email,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn(
        'Échec non-bloquant de la journalisation d’audit pour la configuration de notification',
        {
          context: 'NotificationConfigService.updateConfig',
          error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
        }
      );
    }

    logger.info('Configuration des notifications mise à jour avec succès', {
      correlationId: context?.correlationId,
      context: 'NotificationConfigService.updateConfig',
      meta: {
        provider: updated.notification_provider,
        adminEmail: context?.adminUser?.email,
      },
    });

    return mapEntityToNotificationConfigDto(
      updated,
      [...SUPPORTED_NOTIFICATION_PROVIDERS]
    );
  }

  /**
   * Envoi d'un courriel de test pour vérifier le bon fonctionnement du fournisseur actif
   */
  async sendTestNotification(
    rawInput: TestNotificationInput,
    context?: NotificationConfigContext
  ): Promise<NotificationResult> {
    const parseResult = testNotificationSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const errorDetails = parseResult.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError(
        'Erreur de validation lors du test d’envoi de notification',
        errorDetails
      );
    }

    const { to, subject, text } = parseResult.data;

    const recipient =
      to ||
      context?.adminUser?.email ||
      'admin@publiloc.local';

    const testSubject =
      subject ||
      `[PubliLoc] Test de notification - ${new Date().toLocaleDateString('fr-FR')}`;

    const testBody =
      text ||
      `Ceci est un message de test généré depuis la console d'administration PubliLoc.\n` +
      `Date et heure : ${new Date().toLocaleString('fr-FR')}\n` +
      `Opérateur : ${context?.adminUser?.email || 'Administrateur Système'}\n` +
      `Ce message confirme que la passerelle de notifications est opérationnelle.`;

    const sender = await this.getSender();

    const result = await sender.send({
      to: recipient,
      subject: testSubject,
      text: testBody,
      html: `<div style="font-family: sans-serif; padding: 20px; line-height: 1.5; color: #1e293b;">
        <h2 style="color: #0f172a; margin-top: 0;">PubliLoc — Test de Notification</h2>
        <p>Ceci est un message de test généré depuis la console d'administration PubliLoc.</p>
        <div style="background-color: #f1f5f9; padding: 12px 16px; border-radius: 8px; margin: 16px 0;">
          <strong>Date et heure :</strong> ${new Date().toLocaleString('fr-FR')}<br />
          <strong>Opérateur :</strong> ${context?.adminUser?.email || 'Administrateur Système'}<br />
          <strong>Fournisseur actif :</strong> ${sender.providerName}
        </div>
        <p style="color: #64748b; font-size: 13px;">Ce message confirme le bon fonctionnement de la passerelle de notification.</p>
      </div>`,
      metadata: {
        isTest: true,
        triggeredBy: context?.adminUser?.email,
        correlationId: context?.correlationId,
      },
    });

    logger.info('Test d’envoi de notification exécuté', {
      correlationId: context?.correlationId,
      context: 'NotificationConfigService.sendTestNotification',
      meta: {
        recipient,
        provider: result.provider,
        success: result.success,
        messageId: result.messageId,
      },
    });

    return result;
  }
}

export const notificationConfigService = new NotificationConfigService();
