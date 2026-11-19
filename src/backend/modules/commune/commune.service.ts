/**
 * =============================================================================
 * PubliLoc — Module Configuration Communale & Contenus Légaux (Service)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - DTOs publics vs d'administration
 * - Validation des données d'horaires et coordonnées
 * - Traçabilité obligatoire dans audit_logs (ACTION_ADMIN / CONFIGURATION)
 * =============================================================================
 */

import {
  communeRepository,
  CommuneRepository,
} from './commune.repository';
import {
  AdminCommuneConfigDto,
  CommuneConfigEntity,
  PublicCommuneConfigDto,
  UpdateCommuneConfigInput,
} from './commune.types';
import { ValidationError } from '../../errors/app-error';

export interface AuditContext {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
}

export class CommuneService {
  constructor(private repository: CommuneRepository = communeRepository) {}

  private toPublicDto(entity: CommuneConfigEntity): PublicCommuneConfigDto {
    return {
      nomCommune: entity.nom_commune,
      codePostal: entity.code_postal,
      siret: entity.siret,
      adresse: entity.adresse,
      telephone: entity.telephone,
      emailContact: entity.email_contact,
      logoDocId: entity.logo_doc_id,
      activeThemeId: entity.active_theme_id,
      horairesAccueil: Array.isArray(entity.horaires_accueil) ? entity.horaires_accueil : [],
      horairesRemarques: entity.horaires_remarques || '',
      mentionsLegalesTexte: entity.mentions_legales_texte || '',
      donneesPersonnellesTexte: entity.donnees_personnelles_texte || '',
      accessibiliteTexte: entity.accessibilite_texte || '',
      accessibiliteStatut: entity.accessibilite_statut || 'partiellement_conforme',
      conditionsGeneralesTexte: entity.conditions_generales_texte || '',
      reglementGeneralDocId: entity.reglement_general_doc_id,
    };
  }

  private toAdminDto(entity: CommuneConfigEntity): AdminCommuneConfigDto {
    const publicDto = this.toPublicDto(entity);
    return {
      ...publicDto,
      id: entity.id,
      delaiMinReservationJours: entity.delai_min_reservation_jours,
      delaiAnnulationSansFraisJours: entity.delai_annulation_sans_frais_jours,
      dureeValiditeOptionHeures: entity.duree_validite_option_heures,
      rgpdDureeConservationAnnees: entity.rgpd_duree_conservation_annees,
    };
  }

  /**
   * Consultation publique des informations institutionnelles et légales
   */
  async getPublicConfig(): Promise<PublicCommuneConfigDto> {
    const entity = await this.repository.getConfig();
    return this.toPublicDto(entity);
  }

  /**
   * Consultation de la configuration administrative complète (Back-office)
   */
  async getAdminConfig(): Promise<AdminCommuneConfigDto> {
    const entity = await this.repository.getConfig();
    return this.toAdminDto(entity);
  }

  /**
   * Mise à jour de la configuration communale par un administrateur
   */
  async updateConfig(
    input: UpdateCommuneConfigInput,
    auditContext: AuditContext
  ): Promise<AdminCommuneConfigDto> {
    // 1. Validation de base
    if (input.emailContact !== undefined) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(input.emailContact.trim())) {
        throw new ValidationError('Le courriel de contact fourni est invalide.');
      }
    }

    if (input.horairesAccueil !== undefined) {
      if (!Array.isArray(input.horairesAccueil)) {
        throw new ValidationError("La liste des horaires d'accueil doit être un tableau.");
      }
      for (const slot of input.horairesAccueil) {
        if (!slot || typeof slot.jours !== 'string' || typeof slot.heures !== 'string') {
          throw new ValidationError(
            "Chaque créneau d'accueil doit comporter des libellés valides pour 'jours' et 'heures'."
          );
        }
      }
    }

    // 2. Mise à jour en base
    const updatedEntity = await this.repository.updateConfig(input);

    // 3. Traçabilité dans audit_logs
    await this.repository.recordAuditLog({
      action: 'MODIF_CONFIG',
      entiteType: 'CONFIGURATION',
      entiteId: '1',
      userId: auditContext.userId,
      details: {
        champsModifies: Object.keys(input),
        correlationId: auditContext.correlationId,
      },
      ipAddress: auditContext.ipAddress,
      userAgent: auditContext.userAgent,
    });

    return this.toAdminDto(updatedEntity);
  }
}

export const communeService = new CommuneService();
