/**
 * =============================================================================
 * PubliLoc — Module Documents & Pièces Justificatives (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Règles métier & contrôles d'accès :
 * - Contrôle d'unicité sur la référence document (si fournie)
 * - Validation stricte des statuts de vérification (NON_VERIFIE -> VALIDE ou REJETE)
 * - Restriction RBAC : la validation ou le rejet est strictement réservé aux GESTIONNAIRE et ADMINISTRATEUR
 * - Filtrage des consultations : les usagers réguliers ne peuvent accéder qu'à leurs propres documents
 * - Traçabilité structurée via logger
 * =============================================================================
 */

import { IDocumentsRepository, documentsRepository } from './documents.repository';
import {
  DocumentEntity,
  DocumentFilterOptions,
  CreateDocumentInput,
  UpdateDocumentVerificationStatusInput,
} from './documents.types';
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  ValidationError,
  UnauthorizedError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload, USER_ROLES } from '../auth/auth.types';
import { IDocumentStorage, getDocumentStorage } from '../../services/storage';
import { MAX_DOCUMENT_FILE_SIZE_BYTES } from './documents.schemas';

export class DocumentsService {
  constructor(
    private repo: IDocumentsRepository = documentsRepository,
    private getStorage: () => IDocumentStorage = () => getDocumentStorage(),
  ) {}

  /**
   * Enregistre les métadonnées d'un document déjà stocké
   */
  async createDocument(
    input: CreateDocumentInput,
    user?: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<DocumentEntity> {
    logger.info("Enregistrement des métadonnées d'un nouveau document", {
      context: 'DocumentsService.createDocument',
      correlationId: options?.correlationId,
      meta: {
        type: input.type,
        nom_fichier: input.nom_fichier,
        mime_type: input.mime_type,
        taille_octets: input.taille_octets,
      },
    });

    if (input.taille_octets > MAX_DOCUMENT_FILE_SIZE_BYTES) {
      throw new ValidationError(
        `La taille du document (${(input.taille_octets / (1024 * 1024)).toFixed(2)} Mo) dépasse le plafond maximal autorisé de 10 Mo.`,
      );
    }

    if (input.reference) {
      const existing = await this.repo.findByReference(input.reference);
      if (existing) {
        throw new ConflictError(`Un document avec la référence "${input.reference}" existe déjà.`);
      }
    }

    const uploaderUserId = input.uploader_user_id || (user ? user.sub : null);

    const created = await this.repo.create({
      ...input,
      uploader_user_id: uploaderUserId,
    });

    logger.info(`Document enregistré avec succès (ID: ${created.id}, Réf: ${created.reference})`, {
      context: 'DocumentsService.createDocument',
      correlationId: options?.correlationId,
      meta: { id: created.id, reference: created.reference },
    });

    return created;
  }

  /**
   * Liste les documents selon filtres et permissions de l'utilisateur
   * - GESTIONNAIRE / ADMINISTRATEUR : peuvent lister tous les documents ou filtrer librement
   * - USAGER / CITOYEN : restreint strictement à leurs propres documents
   */
  async listDocuments(
    filters: DocumentFilterOptions,
    user?: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<DocumentEntity[]> {
    if (!user) {
      throw new UnauthorizedError('Authentification requise pour consulter les documents.');
    }

    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    let effectiveFilters: DocumentFilterOptions = { ...filters };

    if (!isManager) {
      // Un usager régulier ne peut consulter que ses propres documents
      if (filters.uploader_user_id && filters.uploader_user_id !== user.sub) {
        throw new ForbiddenError(
          "Vous n'êtes pas autorisé à consulter les documents d'un autre utilisateur.",
        );
      }
      effectiveFilters.uploader_user_id = user.sub;
    }

    logger.info('Consultation de la liste des documents', {
      context: 'DocumentsService.listDocuments',
      correlationId: options?.correlationId,
      meta: {
        userRole: user.role,
        filters: effectiveFilters,
      },
    });

    return this.repo.findAll(effectiveFilters);
  }

  /**
   * Récupère un document par son identifiant unique
   * Contrôle RBAC : le demandeur doit être gestionnaire/administrateur OU le propriétaire du document
   */
  async getDocumentById(
    id: string,
    user?: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<DocumentEntity> {
    const document = await this.repo.findById(id);
    if (!document) {
      throw new NotFoundError(`Document introuvable avec l'identifiant "${id}".`);
    }

    if (user) {
      const isManager =
        user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

      if (!isManager && document.uploader_user_id && document.uploader_user_id !== user.sub) {
        throw new ForbiddenError("Vous n'êtes pas autorisé à consulter ce document.");
      }
    }

    return document;
  }

  /**
   * Récupère un document par son URI de stockage avec contrôle RBAC
   * Le demandeur doit être gestionnaire/administrateur OU le propriétaire du document
   */
  async getDocumentByStorageUri(
    storageUri: string,
    user?: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<DocumentEntity> {
    const document =
      typeof this.repo.findByStorageUri === 'function'
        ? await this.repo.findByStorageUri(storageUri)
        : ((await this.repo.findAll()).find(d => d.storage_uri === storageUri) ?? null);

    if (!document) {
      throw new NotFoundError(`Document introuvable pour l'URI de stockage fournie.`);
    }

    if (user) {
      const isManager =
        user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

      if (!isManager && document.uploader_user_id && document.uploader_user_id !== user.sub) {
        throw new ForbiddenError("Vous n'êtes pas autorisé à consulter ce document.");
      }
    }

    return document;
  }

  /**
   * Met à jour le statut de vérification d'un document (NON_VERIFIE -> VALIDE, REJETE ou PURGE)
   * - VALIDE / REJETE : réservé aux profils GESTIONNAIRE et ADMINISTRATEUR
   * - PURGE : réservé exclusivement au profil ADMINISTRATEUR (droit à l'effacement / RGPD)
   *   Suppression physique effective du fichier via getDocumentStorage().deleteFile(storage_uri)
   *   avant mise à jour et effacement de storage_uri en base.
   */
  async updateVerificationStatus(
    id: string,
    input: UpdateDocumentVerificationStatusInput,
    user: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<DocumentEntity> {
    // 1. Contrôle d'accès RBAC selon l'opération
    if (input.statut_verification === 'PURGE') {
      if (user.role !== USER_ROLES.ADMINISTRATEUR) {
        throw new ForbiddenError(
          "Seuls les administrateurs peuvent procéder à la purge RGPD d'un document.",
        );
      }
    } else {
      const isManager =
        user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

      if (!isManager) {
        throw new ForbiddenError(
          'Seuls les gestionnaires et administrateurs peuvent modifier le statut de vérification des documents.',
        );
      }
    }

    // 2. Recherche du document
    const document = await this.repo.findById(id);
    if (!document) {
      throw new NotFoundError(`Document introuvable avec l'identifiant "${id}".`);
    }

    // 3. Irréversibilité stricte : un document déjà purgé ne peut plus changer de statut
    if (document.statut_verification === 'PURGE') {
      throw new ValidationError("Impossible de modifier le statut d'un document purgé.");
    }

    // 4. Contrôle de validité du statut
    if (
      input.statut_verification !== 'VALIDE' &&
      input.statut_verification !== 'REJETE' &&
      input.statut_verification !== 'PURGE'
    ) {
      throw new ValidationError(
        'Le statut de vérification doit être soit "VALIDE", "REJETE" ou "PURGE".',
      );
    }

    // 5. Contrôle du motif obligatoire pour la purge RGPD
    const motifEffectif = (input.motif_purge ?? input.motif_rejet)?.trim();
    if (input.statut_verification === 'PURGE' && !motifEffectif) {
      throw new ValidationError("Un motif est obligatoire pour procéder à la purge d'un document.");
    }

    // 6. Purge effective du fichier physique sous-jacent avant mise à jour en base
    if (
      input.statut_verification === 'PURGE' &&
      document.storage_uri &&
      document.storage_uri.trim() !== ''
    ) {
      const storage = this.getStorage();
      try {
        await storage.deleteFile(document.storage_uri);
      } catch (storageError: unknown) {
        // Idempotence : si le fichier physique est déjà absent (ENOENT / 404 / NotFoundError), on continue la purge
        const isAlreadyAbsent = (() => {
          if (storageError instanceof NotFoundError) {
            return true;
          }
          if (typeof storageError === 'object' && storageError !== null) {
            const err = storageError as { code?: unknown; status?: unknown; message?: unknown };
            const code =
              typeof err.code === 'string' || typeof err.code === 'number' ? err.code : undefined;
            const status = typeof err.status === 'number' ? err.status : undefined;
            const message = typeof err.message === 'string' ? err.message : undefined;

            return (
              code === 'ENOENT' ||
              code === 404 ||
              status === 404 ||
              (message !== undefined &&
                (message.includes('ENOENT') ||
                  message.includes('Not Found') ||
                  message.includes('not found') ||
                  message.includes('introuvable')))
            );
          }
          return false;
        })();

        if (!isAlreadyAbsent) {
          logger.error(
            'Échec de la suppression physique du document lors de la purge RGPD - Annulation de la transition',
            {
              context: 'DocumentsService.updateVerificationStatus',
              correlationId: options?.correlationId,
              error: storageError instanceof Error ? storageError : new Error(String(storageError)),
              meta: {
                documentId: id,
                storageUri: document.storage_uri,
              },
            },
          );
          throw storageError;
        }

        logger.warn(
          'Fichier physique déjà absent lors de la purge RGPD - poursuite de la purge logique',
          {
            context: 'DocumentsService.updateVerificationStatus',
            correlationId: options?.correlationId,
            meta: { documentId: id, storageUri: document.storage_uri },
          },
        );
      }
    }

    // 7. Mise à jour en base de données (après suppression physique effective)
    const updated = await this.repo.updateVerificationStatus(
      id,
      input.statut_verification,
      motifEffectif ?? null,
    );

    if (!updated) {
      throw new NotFoundError(`Document introuvable lors de la mise à jour (ID: ${id}).`);
    }

    logger.info(
      `Statut de vérification mis à jour pour le document ${id} (${document.statut_verification} -> ${input.statut_verification})`,
      {
        context: 'DocumentsService.updateVerificationStatus',
        correlationId: options?.correlationId,
        meta: {
          documentId: id,
          ancienStatut: document.statut_verification,
          nouveauStatut: input.statut_verification,
          motifRejet: motifEffectif,
          modifiePar: user.sub,
          estPurge: input.statut_verification === 'PURGE',
        },
      },
    );

    return updated;
  }
}

export const documentsService = new DocumentsService();
