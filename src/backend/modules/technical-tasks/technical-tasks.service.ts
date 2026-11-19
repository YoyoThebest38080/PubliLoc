/**
 * =============================================================================
 * PubliLoc — Module Tâches Techniques (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 12 : Orchestration métier et génération automatique des tâches techniques :
 * - Préparation de salle (sur validation de réservation)
 * - Nettoyage (sur clôture / terminaison de réservation)
 * - Réparation dommage (sur constat de dégradation en état des lieux)
 * =============================================================================
 */

import {
  ITechnicalTasksRepository,
  TechnicalTasksRepository,
  technicalTasksRepository,
} from './technical-tasks.repository';
import {
  TechnicalTaskEntity,
  TechnicalTaskWithDetails,
  CreateTechnicalTaskInput,
  UpdateTechnicalTaskInput,
  TechnicalTaskFilterOptions,
  TechnicalTaskStatus,
  TechnicalTaskPriority,
  TECHNICAL_TASK_TYPES,
  TECHNICAL_TASK_PRIORITIES,
  TECHNICAL_TASK_STATUSES,
} from './technical-tasks.types';
import {
  createTechnicalTaskSchema,
  updateTechnicalTaskSchema,
  changeTaskStatusSchema,
} from './technical-tasks.schemas';
import { NotFoundError, ValidationError, BadRequestError } from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload } from '../auth/auth.types';

export class TechnicalTasksService {
  constructor(
    private repository: ITechnicalTasksRepository = technicalTasksRepository
  ) {}

  /**
   * Création manuelle d'une tâche technique par un gestionnaire ou administrateur
   */
  async createTask(
    input: CreateTechnicalTaskInput,
    user?: JwtUserPayload
  ): Promise<TechnicalTaskEntity> {
    const parseResult = createTechnicalTaskSchema.safeParse(input);
    if (!parseResult.success) {
      throw new ValidationError(
        'Données invalides pour la création de la tâche technique',
        parseResult.error.flatten()
      );
    }

    const data = parseResult.data;

    logger.info('Création manuelle d’une tâche technique', {
      context: 'TechnicalTasksService.createTask',
      meta: {
        titre: data.titre,
        type: data.type,
        priorite: data.priorite,
        userId: user?.sub,
      },
    });

    return this.repository.create({
      titre: data.titre,
      description: data.description ?? null,
      type: data.type,
      priorite: data.priorite,
      statut: data.statut,
      reservation_id: data.reservation_id ?? null,
      room_id: data.room_id ?? null,
      damage_id: data.damage_id ?? null,
      assigne_a_user_id: data.assigne_a_user_id ?? null,
      date_echeance: data.date_echeance ? new Date(data.date_echeance) : null,
      rapport: data.rapport ?? null,
    });
  }

  /**
   * Consultation d'une tâche technique par son identifiant
   */
  async getTaskById(id: string): Promise<TechnicalTaskWithDetails> {
    const task = await this.repository.findById(id);
    if (!task) {
      throw new NotFoundError(`Tâche technique introuvable avec l'identifiant ${id}`);
    }
    return task;
  }

  /**
   * Liste filtrée et paginée des tâches techniques
   */
  async getAllTasks(
    options: TechnicalTaskFilterOptions = {}
  ): Promise<{ tasks: TechnicalTaskWithDetails[]; total: number }> {
    return this.repository.findAll(options);
  }

  /**
   * Mise à jour des informations d'une tâche technique
   */
  async updateTask(
    id: string,
    input: UpdateTechnicalTaskInput,
    user?: JwtUserPayload
  ): Promise<TechnicalTaskEntity> {
    const parseResult = updateTechnicalTaskSchema.safeParse(input);
    if (!parseResult.success) {
      throw new ValidationError(
        'Données invalides pour la mise à jour de la tâche technique',
        parseResult.error.flatten()
      );
    }

    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Tâche technique introuvable avec l'identifiant ${id}`);
    }

    const updatePayload: UpdateTechnicalTaskInput = { ...parseResult.data };

    // Clôture automatique si passage à TERMINEE
    if (parseResult.data.statut === TECHNICAL_TASK_STATUSES.TERMINEE && !existing.date_cloture) {
      updatePayload.date_cloture = new Date();
    } else if (
      parseResult.data.statut &&
      parseResult.data.statut !== TECHNICAL_TASK_STATUSES.TERMINEE &&
      existing.statut === TECHNICAL_TASK_STATUSES.TERMINEE
    ) {
      updatePayload.date_cloture = null;
    }

    logger.info('Mise à jour d’une tâche technique', {
      context: 'TechnicalTasksService.updateTask',
      meta: { taskId: id, updates: updatePayload, userId: user?.sub },
    });

    const updated = await this.repository.update(id, updatePayload);
    if (!updated) {
      throw new NotFoundError(`Impossible de mettre à jour la tâche technique ${id}`);
    }

    return updated;
  }

  /**
   * Changement rapide de statut (A_FAIRE -> EN_COURS -> TERMINEE / ANNULEE)
   */
  async changeTaskStatus(
    id: string,
    newStatus: TechnicalTaskStatus,
    rapport?: string | null,
    user?: JwtUserPayload
  ): Promise<TechnicalTaskEntity> {
    const parseResult = changeTaskStatusSchema.safeParse({ statut: newStatus, rapport });
    if (!parseResult.success) {
      throw new ValidationError(
        'Statut de tâche invalide',
        parseResult.error.flatten()
      );
    }

    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Tâche technique introuvable avec l'identifiant ${id}`);
    }

    const updatePayload: UpdateTechnicalTaskInput = {
      statut: newStatus,
    };

    if (rapport !== undefined) {
      updatePayload.rapport = rapport;
    }

    if (newStatus === TECHNICAL_TASK_STATUSES.TERMINEE) {
      updatePayload.date_cloture = new Date();
    } else if (existing.statut === TECHNICAL_TASK_STATUSES.TERMINEE) {
      updatePayload.date_cloture = null;
    }

    logger.info(`Changement de statut tâche technique ${id} : ${existing.statut} -> ${newStatus}`, {
      context: 'TechnicalTasksService.changeTaskStatus',
      meta: { taskId: id, oldStatus: existing.statut, newStatus, userId: user?.sub },
    });

    const updated = await this.repository.update(id, updatePayload);
    if (!updated) {
      throw new NotFoundError(`Impossible de mettre à jour la tâche technique ${id}`);
    }

    return updated;
  }

  /**
   * Suppression d'une tâche technique
   */
  async deleteTask(id: string, user?: JwtUserPayload): Promise<void> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Tâche technique introuvable avec l'identifiant ${id}`);
    }

    logger.info(`Suppression de la tâche technique ${id}`, {
      context: 'TechnicalTasksService.deleteTask',
      meta: { taskId: id, userId: user?.sub },
    });

    await this.repository.delete(id);
  }

  // ===========================================================================
  // DÉCLENCHEURS AUTOMATIQUES (Idempotents)
  // ===========================================================================

  /**
   * Déclencheur 1 : À la validation d'une réservation (statut VALIDEE)
   * Génère une tâche PREPARATION_SALLE pour chaque salle avec date d'échéance calculée
   * avant la date de l'événement (ex: 2 heures avant, ou la veille si événement matinal).
   */
  async generatePreparationTasksForReservation(reservation: {
    id: string;
    reference: string;
    titre_evenement: string;
    rooms?: Array<{
      room_id: string;
      room_nom?: string;
      date_debut: string | Date;
      date_fin?: string | Date;
    }>;
  }): Promise<TechnicalTaskEntity[]> {
    const generated: TechnicalTaskEntity[] = [];
    const rooms = reservation.rooms || [];

    for (const room of rooms) {
      // Vérification anti-doublon idempotente
      const existing = await this.repository.findExistingTask({
        reservation_id: reservation.id,
        room_id: room.room_id,
        type: TECHNICAL_TASK_TYPES.PREPARATION_SALLE,
      });

      if (existing) {
        logger.info(
          `Tâche PREPARATION_SALLE déjà existante pour la réservation ${reservation.reference} et la salle ${room.room_id}, sautée.`,
          { context: 'TechnicalTasksService.generatePreparationTasksForReservation' }
        );
        continue;
      }

      // Échéance calculée 2 heures avant le début de l'événement
      const startDate = new Date(room.date_debut);
      const echeance = new Date(startDate.getTime() - 2 * 60 * 60 * 1000);

      const task = await this.repository.create({
        titre: `Préparation : ${room.room_nom || 'Salle communale'} - ${reservation.titre_evenement}`,
        description: `Préparation et mise en configuration de la salle pour l'événement "${reservation.titre_evenement}" (Réf : ${reservation.reference}). Début de l'occupation : ${startDate.toLocaleString('fr-FR')}.`,
        type: TECHNICAL_TASK_TYPES.PREPARATION_SALLE,
        priorite: TECHNICAL_TASK_PRIORITIES.NORMALE,
        statut: TECHNICAL_TASK_STATUSES.A_FAIRE,
        reservation_id: reservation.id,
        room_id: room.room_id,
        date_echeance: echeance,
      });

      generated.push(task);

      logger.info(
        `Tâche PREPARATION_SALLE générée automatiquement pour ${reservation.reference}`,
        {
          context: 'TechnicalTasksService.generatePreparationTasksForReservation',
          meta: { taskId: task.id, roomId: room.room_id, reservationId: reservation.id },
        }
      );
    }

    return generated;
  }

  /**
   * Déclencheur 2 : À la clôture / terminaison d'une réservation (statut TERMINEE)
   * Génère une tâche NETTOYAGE pour chaque salle associée.
   */
  async generateCleaningTasksForReservation(reservation: {
    id: string;
    reference: string;
    titre_evenement: string;
    rooms?: Array<{
      room_id: string;
      room_nom?: string;
      date_debut?: string | Date;
      date_fin: string | Date;
    }>;
  }): Promise<TechnicalTaskEntity[]> {
    const generated: TechnicalTaskEntity[] = [];
    const rooms = reservation.rooms || [];

    for (const room of rooms) {
      // Vérification anti-doublon idempotente
      const existing = await this.repository.findExistingTask({
        reservation_id: reservation.id,
        room_id: room.room_id,
        type: TECHNICAL_TASK_TYPES.NETTOYAGE,
      });

      if (existing) {
        logger.info(
          `Tâche NETTOYAGE déjà existante pour la réservation ${reservation.reference} et la salle ${room.room_id}, sautée.`,
          { context: 'TechnicalTasksService.generateCleaningTasksForReservation' }
        );
        continue;
      }

      // Échéance calculée : 24 heures après la fin de réservation
      const endDate = new Date(room.date_fin);
      const echeance = new Date(endDate.getTime() + 24 * 60 * 60 * 1000);

      const task = await this.repository.create({
        titre: `Nettoyage : ${room.room_nom || 'Salle communale'} - ${reservation.titre_evenement}`,
        description: `Nettoyage approfondi et remise en propreté de la salle suite à la clôture de la réservation "${reservation.titre_evenement}" (Réf : ${reservation.reference}). Fin de l'occupation : ${endDate.toLocaleString('fr-FR')}.`,
        type: TECHNICAL_TASK_TYPES.NETTOYAGE,
        priorite: TECHNICAL_TASK_PRIORITIES.NORMALE,
        statut: TECHNICAL_TASK_STATUSES.A_FAIRE,
        reservation_id: reservation.id,
        room_id: room.room_id,
        date_echeance: echeance,
      });

      generated.push(task);

      logger.info(
        `Tâche NETTOYAGE générée automatiquement pour ${reservation.reference}`,
        {
          context: 'TechnicalTasksService.generateCleaningTasksForReservation',
          meta: { taskId: task.id, roomId: room.room_id, reservationId: reservation.id },
        }
      );
    }

    return generated;
  }

  /**
   * Déclencheur 3 : Lors de l'enregistrement d'une dégradation dans un état des lieux
   * Génère une tâche REPARATION_DOMMAGE rattachée à la dégradation (damage_id).
   */
  async generateDamageTask(params: {
    degradation: {
      id: string;
      element: string;
      description: string;
      gravite: string;
      cout_estime_centimes?: number;
    };
    reservationId: string;
    roomId?: string | null;
  }): Promise<TechnicalTaskEntity | null> {
    const { degradation, reservationId, roomId } = params;

    // Vérification anti-doublon idempotente
    const existing = await this.repository.findExistingTask({
      damage_id: degradation.id,
      type: TECHNICAL_TASK_TYPES.REPARATION_DOMMAGE,
    });

    if (existing) {
      logger.info(
        `Tâche REPARATION_DOMMAGE déjà existante pour la dégradation ${degradation.id}, sautée.`,
        { context: 'TechnicalTasksService.generateDamageTask' }
      );
      return existing;
    }

    // Détermination de la priorité en fonction de la gravité constatée
    let priorite: TechnicalTaskPriority = TECHNICAL_TASK_PRIORITIES.NORMALE;
    let daysToFix = 14;

    switch (degradation.gravite?.toUpperCase()) {
      case 'CRITIQUE':
        priorite = TECHNICAL_TASK_PRIORITIES.URGENTE;
        daysToFix = 2;
        break;
      case 'ELEVEE':
      case 'MAJEURE':
        priorite = TECHNICAL_TASK_PRIORITIES.HAUTE;
        daysToFix = 5;
        break;
      case 'FAIBLE':
      case 'MINEURE':
        priorite = TECHNICAL_TASK_PRIORITIES.BASSE;
        daysToFix = 30;
        break;
      case 'MOYENNE':
      default:
        priorite = TECHNICAL_TASK_PRIORITIES.NORMALE;
        daysToFix = 14;
        break;
    }

    const dateEcheance = new Date();
    dateEcheance.setDate(dateEcheance.getDate() + daysToFix);

    const coutLabel = degradation.cout_estime_centimes
      ? ` Estimation coût : ${(degradation.cout_estime_centimes / 100).toFixed(2)} €.`
      : '';

    const task = await this.repository.create({
      titre: `Réparation dommage : ${degradation.element}`,
      description: `Dégradation constatée lors de l'état des lieux : ${degradation.description}. Gravité : ${degradation.gravite}.${coutLabel}`,
      type: TECHNICAL_TASK_TYPES.REPARATION_DOMMAGE,
      priorite,
      statut: TECHNICAL_TASK_STATUSES.A_FAIRE,
      reservation_id: reservationId,
      room_id: roomId ?? null,
      damage_id: degradation.id,
      date_echeance: dateEcheance,
    });

    logger.info(
      `Tâche REPARATION_DOMMAGE générée automatiquement pour dégradation ${degradation.id}`,
      {
        context: 'TechnicalTasksService.generateDamageTask',
        meta: { taskId: task.id, degradationId: degradation.id, priorite },
      }
    );

    return task;
  }
}

export const technicalTasksService = new TechnicalTasksService();
