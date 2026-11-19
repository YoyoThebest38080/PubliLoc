/**
 * =============================================================================
 * PubliLoc — Fournisseur de Notification : SMTP Réel
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Utilise `nodemailer` pour la transmission de courriels vers un serveur SMTP
 * institutionnel ou d'entreprise (Orange, Gandi, Free, Office 365, etc.).
 *
 * Résilience :
 * - Capture et normalise toute erreur réseau ou d'authentification sans lever
 *   d'exception non gérée vers l'appelant métier.
 * =============================================================================
 */

import crypto from 'crypto';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import {
  INotificationSender,
  NotificationMessage,
  NotificationResult,
} from './notification.interface';
import { logger } from '../../utils/logger';
import { decryptSecret, isEncrypted } from '../../utils/encryption';

export interface SmtpConfig {
  host?: string;
  port?: number | string;
  secure?: boolean | string;
  user?: string;
  username?: string;
  password?: string;
  pass?: string;
  from?: string;
  [key: string]: unknown;
}

export class SmtpNotificationSender implements INotificationSender {
  readonly providerName = 'smtp';
  private transporter: Transporter;
  private fromAddress: string;
  private host: string;
  private port: number;

  constructor(
    config?: Record<string, unknown> | SmtpConfig,
    transporterOverride?: Transporter
  ) {
    const raw = (config || {}) as SmtpConfig;
    const isSecure = raw.secure === true || String(raw.secure) === 'true';
    const rawPort =
      raw.port !== undefined && raw.port !== null && raw.port !== ''
        ? Number(raw.port)
        : isSecure
        ? 465
        : 587;

    this.port = isNaN(rawPort) || rawPort <= 0 ? (isSecure ? 465 : 587) : rawPort;
    this.host = (raw.host || 'localhost').toString().trim();

    const user = (raw.user || raw.username || '').toString().trim();
    const rawPass = (raw.password || raw.pass || '').toString();
    const pass = isEncrypted(rawPass) ? decryptSecret(rawPass) : rawPass;

    this.fromAddress =
      (raw.from || '').toString().trim() || 'PubliLoc <ne-pas-repondre@publiloc.fr>';

    if (transporterOverride) {
      this.transporter = transporterOverride;
    } else {
      this.transporter = nodemailer.createTransport({
        host: this.host,
        port: this.port,
        secure: isSecure,
        ...(user
          ? {
              auth: {
                user,
                pass,
              },
            }
          : {}),
      });
    }
  }

  /**
   * Expédie un courriel via SMTP en encapsulant tout échec de connexion ou d'authentification
   * dans un NotificationResult avec success: false.
   */
  async send(message: NotificationMessage): Promise<NotificationResult> {
    const timestamp = new Date().toISOString();

    try {
      if (!message.to || !message.to.trim()) {
        return {
          success: false,
          error: 'Adresse de destination (to) manquante ou invalide',
          timestamp,
          provider: this.providerName,
        };
      }

      const info = await this.transporter.sendMail({
        from: this.fromAddress,
        to: message.to.trim(),
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      });

      const messageId = info.messageId || `smtp-${crypto.randomUUID()}`;

      logger.info(
        `[NOTIFICATION - SMTP] Courriel expédié avec succès à ${message.to} (Message-ID: ${messageId})`,
        {
          context: 'SmtpNotificationSender.send',
          meta: {
            messageId,
            to: message.to,
            subject: message.subject,
            host: this.host,
            port: this.port,
            timestamp,
          },
        }
      );

      return {
        success: true,
        messageId,
        timestamp,
        provider: this.providerName,
      };
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : String(err);

      logger.warn(
        `[NOTIFICATION - SMTP ERROR] Échec de transmission SMTP vers ${message.to} : ${errorMessage}`,
        {
          context: 'SmtpNotificationSender.send',
          meta: {
            to: message.to,
            subject: message.subject,
            host: this.host,
            port: this.port,
            error: errorMessage,
            timestamp,
          },
        }
      );

      return {
        success: false,
        error: errorMessage,
        timestamp,
        provider: this.providerName,
      };
    }
  }
}
