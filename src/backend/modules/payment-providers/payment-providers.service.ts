/**
 * =============================================================================
 * PubliLoc — Module Prestataires de Paiement (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Catalogue payment_providers & Contrôle d'activation technique
 * - Validation typée par prestataire (schémas Zod dédiés)
 * - Masquage et protection des secrets (jamais en clair, jamais journalisés)
 * =============================================================================
 */

import {
  IPaymentProvidersRepository,
  paymentProvidersRepository,
  QueryableClient,
} from './payment-providers.repository';
import {
  PaymentProviderDto,
  mapEntityToDto,
  UpdatePaymentProviderInput,
  restoreSensitiveConfiguration,
  encryptSensitiveConfiguration,
  decryptSensitiveConfiguration,
  findPreEncryptedSensitiveInputs,
  hasUnencryptedSensitiveFields,
} from './payment-providers.types';
import {
  paymentProviderIdParamSchema,
  updatePaymentProviderSchema,
  UpdatePaymentProviderInputValidated,
  validateProviderConfiguration,
} from './payment-providers.validation';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload } from '../auth/auth.types';

export interface UpdateProviderContext {
  adminUser?: JwtUserPayload;
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface DecryptedPaymentProviderConfig {
  id: string;
  code: string;
  libelle: string;
  actif: boolean;
  configuration: Record<string, unknown>;
}

export interface IPaymentProvidersInternalReader {
  getInternalDecryptedConfig(
    code: string,
    options?: { txClient?: QueryableClient; requireActive?: boolean }
  ): Promise<DecryptedPaymentProviderConfig | null>;
}

export class PaymentProvidersService implements IPaymentProvidersInternalReader {
  constructor(
    private repository: IPaymentProvidersRepository = paymentProvidersRepository
  ) {}

  /**
   * Point d'interception unique de lecture interne (clients techniques uniquement).
   * Déchiffre uniquement les champs sensibles au moment d'utiliser un client technique
   * (jamais exposé en réponse HTTP). Tolère les valeurs héritées en clair.
   */
  async getInternalDecryptedConfig(
    code: string,
    options?: { txClient?: QueryableClient; requireActive?: boolean }
  ): Promise<DecryptedPaymentProviderConfig | null> {
    const entity = await this.repository.findByCode(code, options?.txClient);
    if (!entity) {
      return null;
    }

    if (options?.requireActive && !entity.actif) {
      return {
        id: entity.id,
        code: entity.code,
        libelle: entity.libelle,
        actif: false,
        configuration: {},
      };
    }

    return {
      id: entity.id,
      code: entity.code,
      libelle: entity.libelle,
      actif: entity.actif,
      configuration: decryptSensitiveConfiguration(
        entity.code,
        entity.configuration || {}
      ),
    };
  }

  /**
   * Retourne la liste complète du catalogue des prestataires de paiement.
   * Les champs sensibles (clés secrètes, tokens) sont automatiquement masqués.
   */
  async getAllProviders(correlationId?: string): Promise<PaymentProviderDto[]> {
    logger.info('Consultation du catalogue des prestataires de paiement', {
      correlationId,
      context: 'PaymentProvidersService.getAllProviders',
    });

    const entities = await this.repository.findAll();
    return entities.map(mapEntityToDto);
  }

  /**
   * Récupère un prestataire spécifique par son identifiant unique.
   * Les champs sensibles sont automatiquement masqués.
   */
  async getProviderById(id: string, correlationId?: string): Promise<PaymentProviderDto> {
    const parseId = paymentProviderIdParamSchema.safeParse(id);
    if (!parseId.success) {
      throw new ValidationError('Identifiant de prestataire de paiement invalide', [
        { path: 'id', message: parseId.error.issues[0]?.message || 'UUID invalide' },
      ]);
    }

    const entity = await this.repository.findById(parseId.data);
    if (!entity) {
      throw new NotFoundError(`Prestataire de paiement introuvable (ID: ${id})`);
    }

    return mapEntityToDto(entity);
  }

  /**
   * Met à jour l'activation et/ou la configuration d'un prestataire existant.
   *
   * Règles métier strictes :
   * 1. La configuration est validée par le schéma Zod dédié au prestataire (code).
   * 2. L'activation d'un prestataire (actif = true) avec une configuration vide ou non conforme est formellement rejetée.
   * 3. Si l'administrateur conserve le masque secret (••••••••), la valeur existante en base est préservée.
   * 4. Point d'interception unique en écriture : les champs sensibles sont chiffrés AES-256-GCM avant UPDATE.
   * 5. Aucune valeur de secret n'est journalisée en clair dans les logs ou audit_logs.
   */
  async updateProvider(
    id: string,
    rawInput: UpdatePaymentProviderInput,
    context?: UpdateProviderContext
  ): Promise<PaymentProviderDto> {
    // 1. Validation de l'identifiant UUID
    const parseId = paymentProviderIdParamSchema.safeParse(id);
    if (!parseId.success) {
      throw new ValidationError('Identifiant de prestataire de paiement invalide', [
        { path: 'id', message: parseId.error.issues[0]?.message || 'UUID invalide' },
      ]);
    }
    const validatedId = parseId.data;

    // 2. Validation du payload racine (actif et/ou configuration)
    const parseResult = updatePaymentProviderSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const errorDetails = parseResult.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError(
        'Erreur de validation lors de la mise à jour du prestataire de paiement',
        errorDetails
      );
    }
    const input: UpdatePaymentProviderInputValidated = parseResult.data;

    // 3. Vérification de l'existence du prestataire en base
    const existing = await this.repository.findById(validatedId);
    if (!existing) {
      throw new NotFoundError(`Prestataire de paiement introuvable (ID: ${validatedId})`);
    }

    const willBeActive = input.actif !== undefined ? input.actif : existing.actif;

    // 4. Traitement et validation de la configuration
    let finalConfigToPersist: Record<string, unknown> | undefined = undefined;

    if (input.configuration !== undefined) {
      // Interdire l'injection directe de valeurs préfixées enc:v1: depuis l'API
      const preEncryptedFields = findPreEncryptedSensitiveInputs(
        existing.code,
        input.configuration
      );
      if (preEncryptedFields.length > 0) {
        throw new ValidationError(
          `Erreur de validation lors de la mise à jour du prestataire [${existing.libelle}]`,
          preEncryptedFields.map((field) => ({
            path: `configuration.${field}`,
            message: `Le champ sensible "${field}" ne doit pas être transmis déjà chiffré.`,
          }))
        );
      }

      // Restauration des secrets existants si la valeur soumise est le masque '••••••••'
      const mergedConfig = restoreSensitiveConfiguration(
        existing.code,
        input.configuration,
        existing.configuration
      );

      const isConfigEmpty = Object.keys(mergedConfig).length === 0;

      if (willBeActive && isConfigEmpty) {
        throw new BadRequestError(
          `L'activation du prestataire de paiement [${existing.libelle}] est impossible avec une configuration vide. Veuillez renseigner les paramètres requis avant activation.`
        );
      }

      if (!isConfigEmpty) {
        const validation = validateProviderConfiguration(existing.code, mergedConfig);
        if (!validation.success) {
          const errorDetails = validation.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          }));
          throw new ValidationError(
            `Configuration invalide pour le prestataire [${existing.libelle}]`,
            errorDetails
          );
        }
        finalConfigToPersist = validation.data;
      } else {
        finalConfigToPersist = {};
      }
    } else if (willBeActive) {
      // Cas où seul `actif: true` est envoyé : vérifier la configuration existante
      const existingConfig = existing.configuration || {};
      const isConfigEmpty = Object.keys(existingConfig).length === 0;

      if (isConfigEmpty) {
        throw new BadRequestError(
          `L'activation du prestataire de paiement [${existing.libelle}] est impossible avec une configuration vide. Veuillez renseigner les paramètres requis avant activation.`
        );
      }

      const validation = validateProviderConfiguration(existing.code, existingConfig);
      if (!validation.success) {
        const errorDetails = validation.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        throw new BadRequestError(
          `L'activation du prestataire de paiement [${existing.libelle}] est impossible : la configuration actuelle ne satisfait pas les paramètres requis (${errorDetails.map((e) => e.message).join(', ')}).`
        );
      }

      // Si des secrets en clair hérités subsistent lors de l'activation, les chiffrer avant UPDATE
      if (hasUnencryptedSensitiveFields(existing.code, existingConfig)) {
        finalConfigToPersist = validation.data;
      }
    }

    // Point d'interception unique en écriture : chiffrement des champs sensibles avant UPDATE
    if (finalConfigToPersist !== undefined) {
      finalConfigToPersist = encryptSensitiveConfiguration(
        existing.code,
        finalConfigToPersist
      );
    }

    // 5. Persistance en base de données
    const updated = await this.repository.update(validatedId, {
      actif: input.actif,
      configuration: finalConfigToPersist,
    });

    if (!updated) {
      throw new NotFoundError(
        `Échec de la mise à jour : prestataire introuvable (ID: ${validatedId})`
      );
    }

    // 6. Traçabilité réglementaire dans audit_logs (SANS aucune valeur de secret)
    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: validatedId,
        userId:
          context?.adminUser?.sub ||
          (context?.adminUser as unknown as { id?: string })?.id ||
          null,
        details: {
          action: 'UPDATE_PAYMENT_PROVIDER',
          providerCode: existing.code,
          providerLibelle: existing.libelle,
          providerId: validatedId,
          updatedFields: Object.keys(input),
          previousActif: existing.actif,
          newActif: updated.actif,
          adminEmail: context?.adminUser?.email,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn(
        'Échec non-bloquant de l’écriture du journal d’audit pour la mise à jour du prestataire',
        {
          context: 'PaymentProvidersService.updateProvider',
          error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
        }
      );
    }

    logger.info('Prestataire de paiement mis à jour avec succès', {
      correlationId: context?.correlationId,
      context: 'PaymentProvidersService.updateProvider',
      meta: {
        providerId: validatedId,
        providerCode: existing.code,
        actif: updated.actif,
        adminEmail: context?.adminUser?.email,
      },
    });

    // 7. Renvoi du DTO avec secrets masqués
    return mapEntityToDto(updated);
  }
}

export const paymentProvidersService = new PaymentProvidersService();
