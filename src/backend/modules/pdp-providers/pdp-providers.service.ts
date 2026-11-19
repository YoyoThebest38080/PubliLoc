/**
 * =============================================================================
 * PubliLoc — Module Plateformes de Dématérialisation Partenaires (PDP / PPF)
 * (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Catalogue pdp_providers & Contrôle d'activation technique
 * - Validation typée par plateforme (schémas Zod dédiés)
 * - Masquage et protection des secrets (jamais en clair, jamais journalisés)
 * =============================================================================
 */

import {
  IPdpProvidersRepository,
  pdpProvidersRepository,
} from './pdp-providers.repository';
import {
  PdpProviderDto,
  mapEntityToDto,
  UpdatePdpProviderInput,
  restoreSensitiveConfiguration,
  isPdpProviderAvailable,
  encryptSensitiveConfiguration,
  decryptSensitiveConfiguration,
  findPreEncryptedSensitiveInputs,
  hasUnencryptedSensitiveFields,
} from './pdp-providers.types';
import {
  pdpProviderIdParamSchema,
  updatePdpProviderSchema,
  UpdatePdpProviderInputValidated,
  validatePdpConfiguration,
} from './pdp-providers.validation';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload } from '../auth/auth.types';

export interface UpdatePdpProviderContext {
  adminUser?: JwtUserPayload;
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface DecryptedPdpProviderConfig {
  id: string;
  code: string;
  libelle: string;
  actif: boolean;
  configuration: Record<string, unknown>;
}

export interface IPdpProvidersInternalReader {
  getInternalDecryptedConfig(
    code: string,
    options?: { requireActive?: boolean }
  ): Promise<DecryptedPdpProviderConfig | null>;
}

export class PdpProvidersService implements IPdpProvidersInternalReader {
  constructor(
    private repository: IPdpProvidersRepository = pdpProvidersRepository
  ) {}

  /**
   * Point d'interception unique de lecture interne (clients techniques uniquement).
   * Déchiffre uniquement les champs sensibles au moment d'instancier un client technique
   * (jamais exposé en réponse HTTP). Tolère les valeurs héritées en clair.
   */
  async getInternalDecryptedConfig(
    code: string,
    options?: { requireActive?: boolean }
  ): Promise<DecryptedPdpProviderConfig | null> {
    const entity = await this.repository.findByCode(code);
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
   * Retourne la liste complète du catalogue des plateformes PDP.
   * Les champs sensibles (clés secrètes, mots de passe, tokens) sont automatiquement masqués.
   */
  async getAllProviders(correlationId?: string): Promise<PdpProviderDto[]> {
    logger.info('Consultation du catalogue des plateformes PDP', {
      correlationId,
      context: 'PdpProvidersService.getAllProviders',
    });

    const entities = await this.repository.findAll();
    return entities.map(mapEntityToDto);
  }

  /**
   * Récupère une plateforme PDP spécifique par son identifiant unique UUID.
   * Les champs sensibles sont automatiquement masqués.
   */
  async getProviderById(id: string, correlationId?: string): Promise<PdpProviderDto> {
    const parseId = pdpProviderIdParamSchema.safeParse(id);
    if (!parseId.success) {
      throw new ValidationError('Identifiant de plateforme PDP invalide', [
        { path: 'id', message: parseId.error.issues[0]?.message || 'UUID invalide' },
      ]);
    }

    const entity = await this.repository.findById(parseId.data);
    if (!entity) {
      throw new NotFoundError(`Plateforme PDP introuvable (ID: ${id})`);
    }

    return mapEntityToDto(entity);
  }

  /**
   * Met à jour l'activation et/ou la configuration d'une plateforme PDP existante.
   *
   * Règles métier strictes :
   * 1. La configuration est validée par le schéma Zod dédié à la plateforme (code).
   * 2. L'activation d'une plateforme (actif = true) avec une configuration vide ou non conforme est formellement rejetée.
   * 3. Si l'administrateur conserve le masque secret (••••••••), la valeur existante en base est préservée.
   * 4. Point d'interception unique en écriture : les champs sensibles sont chiffrés AES-256-GCM avant UPDATE.
   * 5. Aucune valeur de secret n'est journalisée en clair dans les logs ou audit_logs.
   */
  async updateProvider(
    id: string,
    rawInput: UpdatePdpProviderInput,
    context?: UpdatePdpProviderContext
  ): Promise<PdpProviderDto> {
    // 1. Validation de l'identifiant UUID
    const parseId = pdpProviderIdParamSchema.safeParse(id);
    if (!parseId.success) {
      throw new ValidationError('Identifiant de plateforme PDP invalide', [
        { path: 'id', message: parseId.error.issues[0]?.message || 'UUID invalide' },
      ]);
    }
    const validatedId = parseId.data;

    // 2. Validation du payload racine (actif et/ou configuration)
    const parseResult = updatePdpProviderSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const errorDetails = parseResult.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError(
        'Erreur de validation lors de la mise à jour de la plateforme PDP',
        errorDetails
      );
    }
    const input: UpdatePdpProviderInputValidated = parseResult.data;

    // 3. Vérification de l'existence de la plateforme en base
    const existing = await this.repository.findById(validatedId);
    if (!existing) {
      throw new NotFoundError(`Plateforme PDP introuvable (ID: ${validatedId})`);
    }

    const willBeActive = input.actif !== undefined ? input.actif : existing.actif;

    // Règle d'activation : refus explicite des plateformes non raccordables en direct
    if (willBeActive && !isPdpProviderAvailable(existing.code)) {
      throw new BadRequestError(
        `L'activation de la plateforme [${existing.libelle}] est impossible : cette intégration n'est pas disponible pour le moment (absence d'API self-service publique confirmée).`
      );
    }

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
          `Erreur de validation lors de la mise à jour de la plateforme [${existing.libelle}]`,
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
          `L'activation de la plateforme de facturation [${existing.libelle}] est impossible avec une configuration vide. Veuillez renseigner les paramètres requis avant activation.`
        );
      }

      if (!isConfigEmpty) {
        const validation = validatePdpConfiguration(existing.code, mergedConfig);
        if (!validation.success) {
          const errorDetails = validation.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          }));
          throw new ValidationError(
            `Configuration invalide pour la plateforme [${existing.libelle}]`,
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
          `L'activation de la plateforme de facturation [${existing.libelle}] est impossible avec une configuration vide. Veuillez renseigner les paramètres requis avant activation.`
        );
      }

      const validation = validatePdpConfiguration(existing.code, existingConfig);
      if (!validation.success) {
        const errorDetails = validation.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        throw new BadRequestError(
          `L'activation de la plateforme de facturation [${existing.libelle}] est impossible : la configuration actuelle ne satisfait pas les paramètres requis (${errorDetails.map((e) => e.message).join(', ')}).`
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
        `Échec de la mise à jour : plateforme PDP introuvable (ID: ${validatedId})`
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
          action: 'UPDATE_PDP_PROVIDER',
          providerCode: existing.code,
          providerLibelle: existing.libelle,
          providerId: validatedId,
          updatedFields: Object.keys(input),
          previousActif: existing.actif,
          newActif: updated.actif,
          validationEnConditionsReelles:
            finalConfigToPersist?.validationEnConditionsReelles ??
            (existing.configuration as any)?.validationEnConditionsReelles ??
            false,
          adminEmail: context?.adminUser?.email,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditErr) {
      logger.warn(
        'Échec non-bloquant de l’écriture du journal d’audit pour la mise à jour de la plateforme PDP',
        {
          context: 'PdpProvidersService.updateProvider',
          error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
        }
      );
    }

    logger.info('Plateforme PDP mise à jour avec succès', {
      correlationId: context?.correlationId,
      context: 'PdpProvidersService.updateProvider',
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

export const pdpProvidersService = new PdpProvidersService();
