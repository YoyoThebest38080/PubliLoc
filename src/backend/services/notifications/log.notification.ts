/**
 * =============================================================================
 * PubliLoc — Fournisseur de Notification : Log (Développement / Test / Démo)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * N'envoie aucun email réel vers l'extérieur : consigne les messages de façon
 * structurée dans les journaux applicatifs via le logger Winston existant.
 * =============================================================================
 */

import crypto from 'crypto';
import {
  INotificationSender,
  NotificationMessage,
  NotificationResult,
} from './notification.interface';
import { logger } from '../../utils/logger';

export class LogNotificationSender implements INotificationSender {
  readonly providerName = 'log';

  /**
   * Consigne le message dans les logs applicatifs
   */
  async send(message: NotificationMessage): Promise<NotificationResult> {
    const timestamp = new Date().toISOString();
    const messageId = `log-${crypto.randomUUID()}`;

    logger.info(
      `[NOTIFICATION - EMAIL LOG] Destinataire: ${message.to} | Sujet: "${message.subject}"`,
      {
        context: 'LogNotificationSender',
        meta: {
          messageId,
          to: message.to,
          subject: message.subject,
          textPreview:
            message.text.length > 200 ? `${message.text.substring(0, 200)}...` : message.text,
          textLength: message.text.length,
          hasHtml: Boolean(message.html),
          metadata: message.metadata,
          timestamp,
        },
      },
    );

    return {
      success: true,
      messageId,
      timestamp,
      provider: this.providerName,
    };
  }
}

export const logNotificationSender = new LogNotificationSender();
