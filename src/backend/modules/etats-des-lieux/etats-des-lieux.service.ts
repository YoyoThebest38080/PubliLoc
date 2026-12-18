/**
 * =============================================================================
 * PubliLoc — Module États des Lieux (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Création réservée aux rôles GESTIONNAIRE et ADMINISTRATEUR
 * - Réservation obligatoirement VALIDEE ou TERMINEE
 * - Interdiction stricte des doublons par type (ENTREE / SORTIE) sur une même réservation
 * - Consultation en lecture seule pour l'usager propriétaire de la réservation
 * - Intégration des photos justificatives du module documents (PHOTO_ETAT_DES_LIEUX)
 * - Traçabilité via logger
 * =============================================================================
 */

import { IEtatsDesLieuxRepository, EtatsDesLieuxRepository } from './etats-des-lieux.repository';
import {
  CreateEtatDesLieuxInput,
  UpdateEtatDesLieuxInput,
  EtatDesLieuxEntity,
  EtatDesLieuxWithDetails,
  EtatDesLieuxFilterOptions,
  DegradationItem,
  EtatDesLieuxPhoto,
} from './etats-des-lieux.types';
import { createEtatDesLieuxSchema, updateEtatDesLieuxSchema } from './etats-des-lieux.schemas';
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  BadRequestError,
  UnauthorizedError,
  ValidationError,
} from '../../errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../auth/auth.types';
import { logger } from '../../utils/logger';
import {
  technicalTasksService,
  TechnicalTasksService,
} from '../technical-tasks/technical-tasks.service';

export const VALID_RESERVATION_STATUSES = ['VALIDEE', 'TERMINEE'] as const;

/**
 * Supprime le champ `cout_estime_centimes` des dégradations pour les usagers non-gestionnaires / non-administrateurs.
 * Règle métier : les estimations financières des dégradations sont réservées à la régie et aux agents municipaux.
 */
function sanitizeDegradationsForCitizen<T extends { degradations?: DegradationItem[] }>(
  entity: T,
): T {
  if (!entity || !Array.isArray(entity.degradations)) {
    return entity;
  }

  return {
    ...entity,
    degradations: entity.degradations.map(deg => {
      const { cout_estime_centimes: _omitted, ...sanitized } = deg;
      return sanitized as DegradationItem;
    }),
  };
}

export class EtatsDesLieuxService {
  constructor(private repo: IEtatsDesLieuxRepository = new EtatsDesLieuxRepository()) {}

  /**
   * Crée un état des lieux pour une réservation validée, confirmée ou terminée
   */
  async createEtatDesLieux(
    input: CreateEtatDesLieuxInput,
    user: JwtUserPayload,
  ): Promise<EtatDesLieuxEntity> {
    if (!user || !user.sub) {
      throw new UnauthorizedError('Authentification requise');
    }

    if (user.role !== USER_ROLES.GESTIONNAIRE && user.role !== USER_ROLES.ADMINISTRATEUR) {
      throw new ForbiddenError(
        'Seuls les gestionnaires et administrateurs peuvent réaliser un état des lieux',
      );
    }

    // Validation des données d'entrée
    const parseResult = createEtatDesLieuxSchema.safeParse(input);
    if (!parseResult.success) {
      throw new ValidationError(
        'Données invalides pour la création de l’état des lieux',
        parseResult.error.flatten(),
      );
    }
    const validatedData = parseResult.data;

    // Vérification de l'existence et du statut de la réservation
    const reservation = await this.repo.getReservationSummary(validatedData.reservation_id);
    if (!reservation) {
      throw new NotFoundError(
        `La réservation avec l'identifiant ${validatedData.reservation_id} est introuvable`,
      );
    }

    if (
      !(VALID_RESERVATION_STATUSES as readonly string[]).includes(reservation.statut.toUpperCase())
    ) {
      throw new BadRequestError(
        `Un état des lieux ne peut être créé que pour une réservation validée ou terminée (statut actuel : "${reservation.statut}")`,
      );
    }

    // Vérification de l'unicité stricte par type
    const existing = await this.repo.findByReservationAndType(
      validatedData.reservation_id,
      validatedData.type,
    );
    if (existing) {
      throw new ConflictError(
        `Un état des lieux de type "${validatedData.type}" existe déjà pour cette réservation. Les doublons sont interdits ; veuillez modifier l'état des lieux existant.`,
      );
    }

    logger.info("Création d'un état des lieux", {
      context: 'EtatsDesLieuxService.createEtatDesLieux',
      meta: {
        reservationId: validatedData.reservation_id,
        type: validatedData.type,
        agentId: user.sub,
      },
    });

    const created = await this.repo.create({
      ...validatedData,
      realise_par_user_id: user.sub,
    });

    // Phase 12 : Déclenchement automatique des tâches de réparation de dommage
    if (
      created.degradations &&
      Array.isArray(created.degradations) &&
      created.degradations.length > 0
    ) {
      for (const degradation of created.degradations) {
        try {
          await technicalTasksService.generateDamageTask({
            degradation,
            reservationId: created.reservation_id,
          });
        } catch (taskErr: unknown) {
          logger.error(
            'Erreur non-bloquante lors de la génération automatique de tâche de réparation',
            {
              context: 'EtatsDesLieuxService.createEtatDesLieux',
              meta: {
                degradationId: degradation.id,
                error: (taskErr as Error)?.message || String(taskErr),
              },
            },
          );
        }
      }
    }

    return created;
  }

  /**
   * Récupère un état des lieux avec ses détails, son agent, sa réservation et ses photos
   */
  async getEtatDesLieuxById(id: string, user: JwtUserPayload): Promise<EtatDesLieuxWithDetails> {
    if (!user || !user.sub) {
      throw new UnauthorizedError('Authentification requise');
    }

    const entity = await this.repo.findById(id);
    if (!entity) {
      throw new NotFoundError(`État des lieux avec l'identifiant ${id} introuvable`);
    }

    const reservation = await this.repo.getReservationSummary(entity.reservation_id);
    if (!reservation) {
      throw new NotFoundError(`Réservation associée à l'état des lieux ${id} introuvable`);
    }

    const isStaff =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    // Contrôle d'accès RBAC : Usager ne peut voir que les états des lieux de sa réservation
    if (!isStaff) {
      if (reservation.user_id !== user.sub) {
        throw new ForbiddenError(
          'Accès interdit : vous ne pouvez consulter que les états des lieux de vos propres réservations',
        );
      }
    }

    const agent = (await this.repo.getAgentSummary(entity.realise_par_user_id)) || undefined;
    const photos = await this.repo.findPhotosForEtatDesLieux(id);

    const detailed: EtatDesLieuxWithDetails = {
      ...entity,
      reservation,
      agent,
      photos,
    };

    if (!isStaff) {
      return sanitizeDegradationsForCitizen(detailed);
    }

    return detailed;
  }

  /**
   * Récupère tous les états des lieux d'une réservation avec contrôle d'accès
   */
  async getEtatsDesLieuxByReservation(
    reservationId: string,
    user: JwtUserPayload,
  ): Promise<EtatDesLieuxWithDetails[]> {
    if (!user || !user.sub) {
      throw new UnauthorizedError('Authentification requise');
    }

    const reservation = await this.repo.getReservationSummary(reservationId);
    if (!reservation) {
      throw new NotFoundError(`La réservation avec l'identifiant ${reservationId} est introuvable`);
    }

    const isStaff =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    // Contrôle d'accès RBAC
    if (!isStaff) {
      if (reservation.user_id !== user.sub) {
        throw new ForbiddenError(
          'Accès interdit : vous ne pouvez consulter que les états des lieux de vos propres réservations',
        );
      }
    }

    const entities = await this.repo.findByReservationId(reservationId);

    const detailedList: EtatDesLieuxWithDetails[] = await Promise.all(
      entities.map(async entity => {
        const agent = (await this.repo.getAgentSummary(entity.realise_par_user_id)) || undefined;
        const photos = await this.repo.findPhotosForEtatDesLieux(entity.id);
        return {
          ...entity,
          reservation,
          agent,
          photos,
        };
      }),
    );

    if (!isStaff) {
      return detailedList.map(item => sanitizeDegradationsForCitizen(item));
    }

    return detailedList;
  }

  /**
   * Liste les états des lieux avec filtres optionnels (pour gestionnaires/administrateurs)
   */
  async listEtatsDesLieux(
    filters: EtatDesLieuxFilterOptions,
    user: JwtUserPayload,
  ): Promise<EtatDesLieuxEntity[]> {
    if (!user || !user.sub) {
      throw new UnauthorizedError('Authentification requise');
    }

    const isStaff =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    if (!isStaff) {
      // Si usager citoyen sans réservation spécifiée, accès interdit
      if (!filters.reservation_id) {
        throw new ForbiddenError(
          'Accès interdit : filtre sur une réservation obligatoire pour les usagers',
        );
      }
      const reservation = await this.repo.getReservationSummary(filters.reservation_id);
      if (!reservation || reservation.user_id !== user.sub) {
        throw new ForbiddenError(
          'Accès interdit : vous ne pouvez consulter que les états des lieux de vos propres réservations',
        );
      }
    }

    const entities = await this.repo.findAll(filters);

    if (!isStaff) {
      return entities.map(item => sanitizeDegradationsForCitizen(item));
    }

    return entities;
  }

  /**
   * Met à jour un état des lieux existant (seuls gestionnaires et administrateurs autorisés)
   */
  async updateEtatDesLieux(
    id: string,
    input: UpdateEtatDesLieuxInput,
    user: JwtUserPayload,
  ): Promise<EtatDesLieuxEntity> {
    if (!user || !user.sub) {
      throw new UnauthorizedError('Authentification requise');
    }

    if (user.role !== USER_ROLES.GESTIONNAIRE && user.role !== USER_ROLES.ADMINISTRATEUR) {
      throw new ForbiddenError(
        'Seuls les gestionnaires et administrateurs peuvent modifier un état des lieux',
      );
    }

    const parseResult = updateEtatDesLieuxSchema.safeParse(input);
    if (!parseResult.success) {
      throw new ValidationError(
        'Données invalides pour la mise à jour de l’état des lieux',
        parseResult.error.flatten(),
      );
    }

    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError(`État des lieux avec l'identifiant ${id} introuvable`);
    }

    logger.info("Mise à jour d'un état des lieux", {
      context: 'EtatsDesLieuxService.updateEtatDesLieux',
      meta: {
        etatDesLieuxId: id,
        agentId: user.sub,
      },
    });

    const updated = await this.repo.update(id, parseResult.data);
    if (!updated) {
      throw new NotFoundError(`Impossible de mettre à jour l'état des lieux ${id}`);
    }

    // Phase 12 : Déclenchement automatique des tâches de réparation pour les dégradations (idempotent)
    if (
      updated.degradations &&
      Array.isArray(updated.degradations) &&
      updated.degradations.length > 0
    ) {
      for (const degradation of updated.degradations) {
        try {
          await technicalTasksService.generateDamageTask({
            degradation,
            reservationId: updated.reservation_id,
          });
        } catch (taskErr: unknown) {
          logger.error(
            'Erreur non-bloquante lors de la génération automatique de tâche de réparation',
            {
              context: 'EtatsDesLieuxService.updateEtatDesLieux',
              meta: {
                degradationId: degradation.id,
                error: (taskErr as Error)?.message || String(taskErr),
              },
            },
          );
        }
      }
    }

    return updated;
  }

  /**
   * Rattache une photo (document existant) à un constat d'état des lieux
   * Réservé aux gestionnaires et administrateurs
   */
  async attachPhoto(
    etatDesLieuxId: string,
    documentId: string,
    user: JwtUserPayload,
  ): Promise<EtatDesLieuxPhoto> {
    if (!user || !user.sub) {
      throw new UnauthorizedError('Authentification requise');
    }

    if (user.role !== USER_ROLES.GESTIONNAIRE && user.role !== USER_ROLES.ADMINISTRATEUR) {
      throw new ForbiddenError(
        'Accès interdit : seuls les gestionnaires ou administrateurs peuvent rattacher des photos à un état des lieux',
      );
    }

    const edl = await this.repo.findById(etatDesLieuxId);
    if (!edl) {
      throw new NotFoundError(`État des lieux avec l'identifiant ${etatDesLieuxId} introuvable`);
    }

    const photo = await this.repo.attachPhoto(etatDesLieuxId, documentId);
    if (!photo) {
      throw new NotFoundError(`Document avec l'identifiant ${documentId} introuvable`);
    }

    logger.info(`Photo rattachée à l'état des lieux ${etatDesLieuxId}`, {
      context: 'EtatsDesLieuxService.attachPhoto',
      meta: {
        etatDesLieuxId,
        documentId,
        agentId: user.sub,
      },
    });

    return photo;
  }

  /**
   * Rattache plusieurs photos à un état des lieux en gérant les échecs partiels
   * Garantit que le constat d'état des lieux reste intact et que les photos réussies sont rattachées
   */
  async attachPhotos(
    etatDesLieuxId: string,
    documentIds: string[],
    user: JwtUserPayload,
  ): Promise<{
    attached: EtatDesLieuxPhoto[];
    failed: Array<{ documentId: string; error: string }>;
  }> {
    if (!user || !user.sub) {
      throw new UnauthorizedError('Authentification requise');
    }

    if (user.role !== USER_ROLES.GESTIONNAIRE && user.role !== USER_ROLES.ADMINISTRATEUR) {
      throw new ForbiddenError(
        'Accès interdit : seuls les gestionnaires ou administrateurs peuvent rattacher des photos à un état des lieux',
      );
    }

    const edl = await this.repo.findById(etatDesLieuxId);
    if (!edl) {
      throw new NotFoundError(`État des lieux avec l'identifiant ${etatDesLieuxId} introuvable`);
    }

    const attached: EtatDesLieuxPhoto[] = [];
    const failed: Array<{ documentId: string; error: string }> = [];

    for (const docId of documentIds) {
      try {
        const photo = await this.repo.attachPhoto(etatDesLieuxId, docId);
        if (photo) {
          attached.push(photo);
        } else {
          failed.push({
            documentId: docId,
            error: `Document introuvable : ${docId}`,
          });
        }
      } catch (err: any) {
        failed.push({
          documentId: docId,
          error: err.message || 'Erreur lors du rattachement',
        });
      }
    }

    logger.info(`Rattachement photos pour l'état des lieux ${etatDesLieuxId}`, {
      context: 'EtatsDesLieuxService.attachPhotos',
      meta: {
        etatDesLieuxId,
        totalRequested: documentIds.length,
        attachedCount: attached.length,
        failedCount: failed.length,
      },
    });

    return { attached, failed };
  }
}
