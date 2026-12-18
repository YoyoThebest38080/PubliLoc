/**
 * =============================================================================
 * PubliLoc — Module Matériel & Équipements (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Règles métier & validations de cohérence :
 * - Les matériels inactifs ne doivent jamais apparaître dans les résultats publics
 * - Calcul strict du stock disponible (quantité stock - somme maintenances EN_COURS)
 * - Contrôle d'unicité sur le code du matériel
 * - Plafond de stock en maintenance : la quantité immobilisée ne peut excéder le stock physique
 * - Traçabilité structurée via logger
 * =============================================================================
 */

import { IEquipmentRepository, equipmentRepository } from './equipment.repository';
import {
  EquipmentEntity,
  EquipmentWithStock,
  EquipmentMaintenanceEntity,
  CreateEquipmentInput,
  UpdateEquipmentInput,
  CreateMaintenanceInput,
  UpdateMaintenanceInput,
  CloseMaintenanceInput,
  EquipmentCategory,
  EquipmentMaintenanceStatus,
} from './equipment.types';
import { NotFoundError, ConflictError, ValidationError } from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload } from '../auth/auth.types';

export class EquipmentService {
  constructor(private repo: IEquipmentRepository = equipmentRepository) {}

  /**
   * Consultation publique du matériel : ne retourne strictement que le matériel actif.
   * Calcule le stock disponible déduit des maintenances en cours.
   */
  async listPublicEquipment(params?: {
    categorie?: EquipmentCategory;
    search?: string;
    correlationId?: string;
  }): Promise<EquipmentWithStock[]> {
    logger.info('Consultation publique de la liste du matériel communal', {
      context: 'EquipmentService.listPublicEquipment',
      correlationId: params?.correlationId,
      meta: {
        categorie: params?.categorie,
        search: params?.search,
      },
    });

    return this.repo.findAll({
      actifOnly: true,
      categorie: params?.categorie,
      search: params?.search,
    });
  }

  /**
   * Consultation interne pour les gestionnaires et administrateurs.
   * Permet de lister tout le matériel ou de filtrer par statut actif/inactif et catégorie.
   */
  async listEquipmentForManager(params?: {
    actifOnly?: boolean;
    actif?: boolean;
    categorie?: EquipmentCategory;
    search?: string;
    defaultRoomId?: string;
    correlationId?: string;
  }): Promise<EquipmentWithStock[]> {
    logger.info('Consultation gestionnaire de la liste du matériel communal', {
      context: 'EquipmentService.listEquipmentForManager',
      correlationId: params?.correlationId,
      meta: {
        actifOnly: params?.actifOnly,
        actif: params?.actif,
        categorie: params?.categorie,
        search: params?.search,
      },
    });

    return this.repo.findAll({
      actifOnly: params?.actifOnly,
      actif: params?.actif,
      categorie: params?.categorie,
      search: params?.search,
      defaultRoomId: params?.defaultRoomId,
    });
  }

  /**
   * Récupération publique d'un équipement par son ID :
   * Si le matériel est inactif ou introuvable, renvoie une 404 (NotFoundError).
   */
  async getPublicEquipmentById(id: string, correlationId?: string): Promise<EquipmentWithStock> {
    const item = await this.repo.findById(id);

    if (!item || !item.actif) {
      logger.warn('Tentative d’accès public à un matériel inexistant ou inactif', {
        context: 'EquipmentService.getPublicEquipmentById',
        correlationId,
        meta: { equipmentId: id, found: !!item, actif: item?.actif },
      });
      throw new NotFoundError('Matériel communal introuvable ou inactif');
    }

    return item;
  }

  /**
   * Récupération d'un matériel pour un gestionnaire (inclut les matériels inactifs).
   */
  async getEquipmentById(id: string, correlationId?: string): Promise<EquipmentWithStock> {
    const item = await this.repo.findById(id);

    if (!item) {
      throw new NotFoundError('Matériel communal introuvable');
    }

    return item;
  }

  /**
   * Création d'un nouveau matériel communal.
   * Réservé aux gestionnaires et administrateurs.
   */
  async createEquipment(
    data: CreateEquipmentInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<EquipmentEntity> {
    // 1. Validation de cohérence métier
    this.validateEquipmentConsistency(data);

    // 2. Contrôle d'unicité du code
    const existing = await this.repo.findByCode(data.code);
    if (existing) {
      logger.warn('Conflit lors de la création de matériel : code déjà existant', {
        context: 'EquipmentService.createEquipment',
        correlationId: context.correlationId,
        meta: { code: data.code },
      });
      throw new ConflictError(`Un matériel avec le code "${data.code}" existe déjà.`);
    }

    // 3. Persistance
    const newEquipment = await this.repo.create(data);

    logger.info('Matériel municipal créé avec succès', {
      context: 'EquipmentService.createEquipment',
      correlationId: context.correlationId,
      meta: {
        equipmentId: newEquipment.id,
        code: newEquipment.code,
        createdBy: context.user.sub,
      },
    });

    return newEquipment;
  }

  /**
   * Mise à jour des informations d'un matériel communal.
   */
  async updateEquipment(
    id: string,
    data: UpdateEquipmentInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<EquipmentEntity> {
    // 1. Vérification de l'existence
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Matériel communal introuvable');
    }

    // 2. Unicité du code si modifié
    if (data.code && data.code.trim().toUpperCase() !== existing.code.toUpperCase()) {
      const duplicate = await this.repo.findByCode(data.code);
      if (duplicate && duplicate.id !== id) {
        throw new ConflictError(`Un matériel avec le code "${data.code}" existe déjà.`);
      }
    }

    // 3. Cohérence du stock
    if (data.quantite_stock !== undefined) {
      if (data.quantite_stock < 0) {
        throw new ValidationError('La quantité en stock doit être positive ou nulle.');
      }
      if (data.quantite_stock < existing.quantite_en_maintenance) {
        throw new ValidationError(
          `Le nouveau stock (${data.quantite_stock}) ne peut être inférieur aux ${existing.quantite_en_maintenance} unités actuellement immobilisées en maintenance.`,
        );
      }
    }

    // 4. Exécution de la mise à jour
    const updated = await this.repo.update(id, data);
    if (!updated) {
      throw new NotFoundError('Impossible de mettre à jour le matériel spécifié');
    }

    logger.info('Matériel municipal mis à jour avec succès', {
      context: 'EquipmentService.updateEquipment',
      correlationId: context.correlationId,
      meta: {
        equipmentId: id,
        updatedBy: context.user.sub,
      },
    });

    return updated;
  }

  /**
   * Désactivation d'un matériel (Soft Delete : actif = false).
   * Le matériel n'est pas supprimé physiquement pour préserver l'intégrité référentielle des réservations et contrats.
   */
  async deactivateEquipment(
    id: string,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<EquipmentEntity> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Matériel communal introuvable');
    }

    const deactivated = await this.repo.deactivate(id);
    if (!deactivated) {
      throw new NotFoundError('Impossible de désactiver le matériel');
    }

    logger.info('Matériel municipal désactivé avec succès', {
      context: 'EquipmentService.deactivateEquipment',
      correlationId: context.correlationId,
      meta: {
        equipmentId: id,
        code: deactivated.code,
        deactivatedBy: context.user.sub,
      },
    });

    return deactivated;
  }

  /**
   * Consultation des périodes de maintenance d'un équipement
   */
  async listMaintenances(
    equipmentId: string,
    params?: {
      statut?: EquipmentMaintenanceStatus;
      correlationId?: string;
    },
  ): Promise<EquipmentMaintenanceEntity[]> {
    const equipment = await this.repo.findById(equipmentId);
    if (!equipment) {
      throw new NotFoundError('Matériel communal introuvable');
    }

    return this.repo.getMaintenancesByEquipmentId(equipmentId, params?.statut);
  }

  /**
   * Création d'une immobilisation pour panne ou révision technique
   */
  async createMaintenance(
    equipmentId: string,
    data: CreateMaintenanceInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<EquipmentMaintenanceEntity> {
    // 1. Vérification de l'existence du matériel
    const equipment = await this.repo.findById(equipmentId);
    if (!equipment) {
      throw new NotFoundError('Matériel communal introuvable');
    }

    // 2. Vérification de la quantité demandée
    if (data.quantite <= 0) {
      throw new ValidationError('La quantité immobilisée doit être strictement supérieure à 0.');
    }

    // 3. Plafond garanti : une maintenance ne peut immobiliser plus que le stock total
    if (data.quantite > equipment.quantite_stock) {
      throw new ValidationError(
        `Impossible d'immobiliser ${data.quantite} unités : le stock physique total est de ${equipment.quantite_stock} unités.`,
      );
    }

    // 4. Vérification du cumul des immobilisations en cours
    if (data.statut === undefined || data.statut === 'EN_COURS') {
      const activeMaintenanceQuantity = await this.repo.getActiveMaintenancesQuantity(equipmentId);
      const stockDisponible = equipment.quantite_stock - activeMaintenanceQuantity;

      if (data.quantite > stockDisponible) {
        throw new ValidationError(
          `Impossible d'immobiliser ${data.quantite} unités : seulement ${stockDisponible} unité(s) disponible(s) (${activeMaintenanceQuantity} déjà en maintenance sur un stock de ${equipment.quantite_stock}).`,
        );
      }
    }

    // 5. Création en base
    const maintenance = await this.repo.createMaintenance(equipmentId, {
      ...data,
      enregistre_par_user_id: context.user.sub,
    });

    logger.info('Période de maintenance enregistrée pour le matériel', {
      context: 'EquipmentService.createMaintenance',
      correlationId: context.correlationId,
      meta: {
        equipmentId,
        maintenanceId: maintenance.id,
        quantite: maintenance.quantite,
        createdBy: context.user.sub,
      },
    });

    return maintenance;
  }

  /**
   * Clôture d'une maintenance (résolution ou réforme définitive)
   */
  async closeMaintenance(
    equipmentId: string,
    maintenanceId: string,
    data: CloseMaintenanceInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<EquipmentMaintenanceEntity> {
    const equipment = await this.repo.findById(equipmentId);
    if (!equipment) {
      throw new NotFoundError('Matériel communal introuvable');
    }

    const maintenance = await this.repo.getMaintenanceById(equipmentId, maintenanceId);
    if (!maintenance) {
      throw new NotFoundError('Enregistrement de maintenance introuvable pour ce matériel');
    }

    if (maintenance.statut !== 'EN_COURS') {
      throw new ValidationError(
        `Cette maintenance est déjà clôturée avec le statut "${maintenance.statut}".`,
      );
    }

    const closed = await this.repo.closeMaintenance(equipmentId, maintenanceId, data);
    if (!closed) {
      throw new NotFoundError('Impossible de clôturer la maintenance spécifiée');
    }

    logger.info('Maintenance clôturée avec succès', {
      context: 'EquipmentService.closeMaintenance',
      correlationId: context.correlationId,
      meta: {
        equipmentId,
        maintenanceId,
        statut: closed.statut,
        closedBy: context.user.sub,
      },
    });

    return closed;
  }

  /**
   * Mise à jour des informations d'une maintenance existante
   */
  async updateMaintenance(
    equipmentId: string,
    maintenanceId: string,
    data: UpdateMaintenanceInput,
    context: {
      user: JwtUserPayload;
      correlationId?: string;
    },
  ): Promise<EquipmentMaintenanceEntity> {
    const equipment = await this.repo.findById(equipmentId);
    if (!equipment) {
      throw new NotFoundError('Matériel communal introuvable');
    }

    const maintenance = await this.repo.getMaintenanceById(equipmentId, maintenanceId);
    if (!maintenance) {
      throw new NotFoundError('Enregistrement de maintenance introuvable pour ce matériel');
    }

    if (data.quantite !== undefined) {
      if (data.quantite <= 0) {
        throw new ValidationError('La quantité immobilisée doit être strictement supérieure à 0.');
      }
      if (data.quantite > equipment.quantite_stock) {
        throw new ValidationError(
          `Impossible d'immobiliser ${data.quantite} unités : le stock physique total est de ${equipment.quantite_stock} unités.`,
        );
      }

      // Si la maintenance est toujours EN_COURS, contrôle du cumul des autres maintenances
      const targetStatut = data.statut ?? maintenance.statut;
      if (targetStatut === 'EN_COURS') {
        const otherActiveQuantity = await this.repo.getActiveMaintenancesQuantity(
          equipmentId,
          maintenanceId,
        );
        const maxAllowed = equipment.quantite_stock - otherActiveQuantity;
        if (data.quantite > maxAllowed) {
          throw new ValidationError(
            `La quantité (${data.quantite}) dépasse la capacité disponible (${maxAllowed}).`,
          );
        }
      }
    }

    const updated = await this.repo.updateMaintenance(equipmentId, maintenanceId, data);
    if (!updated) {
      throw new NotFoundError('Impossible de mettre à jour la maintenance');
    }

    logger.info('Maintenance mise à jour avec succès', {
      context: 'EquipmentService.updateMaintenance',
      correlationId: context.correlationId,
      meta: {
        equipmentId,
        maintenanceId,
        updatedBy: context.user.sub,
      },
    });

    return updated;
  }

  /**
   * Validations de cohérence pour un équipement
   */
  private validateEquipmentConsistency(data: CreateEquipmentInput): void {
    if (data.quantite_stock < 0) {
      throw new ValidationError('La quantité en stock doit être positive ou nulle.');
    }

    const validCategories: EquipmentCategory[] = [
      'MOBILIER',
      'AUDIOVISUEL',
      'CUISINE',
      'SCENIQUE',
      'AUTRE',
    ];
    if (!validCategories.includes(data.categorie)) {
      throw new ValidationError(`Catégorie invalide : "${data.categorie}".`);
    }

    if (data.caution_unitaire_centimes !== undefined && data.caution_unitaire_centimes < 0) {
      throw new ValidationError('La caution unitaire ne peut pas être négative.');
    }
  }
}

export const equipmentService = new EquipmentService();
