/**
 * =============================================================================
 * PubliLoc — Module Gabarit de Facturation (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table singleton invoice_template_config & Traçabilité audit_logs
 * =============================================================================
 */

import {
  IInvoiceTemplateRepository,
  invoiceTemplateRepository,
} from './invoice-template.repository';
import {
  InvoiceTemplateConfigEntity,
  InvoiceTemplateDto,
  mapEntityToDto,
  UpdateInvoiceTemplateInput,
} from './invoice-template.types';
import {
  updateInvoiceTemplateSchema,
  UpdateInvoiceTemplateInputValidated,
} from './invoice-template.validation';
import { BadRequestError, NotFoundError, ValidationError } from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload } from '../auth/auth.types';

export interface UpdateTemplateContext {
  adminUser?: JwtUserPayload;
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export class InvoiceTemplateService {
  constructor(private repository: IInvoiceTemplateRepository = invoiceTemplateRepository) {}

  /**
   * Récupère la configuration actuelle du gabarit de facturation municipal
   */
  async getTemplateConfig(correlationId?: string): Promise<InvoiceTemplateDto> {
    const entity = await this.repository.getTemplateConfig();

    if (!entity) {
      logger.error('Gabarit de facturation (id = 1) introuvable en base', {
        correlationId,
        context: 'InvoiceTemplateService.getTemplateConfig',
      });
      throw new NotFoundError('Gabarit de facturation introuvable en base de données');
    }

    return mapEntityToDto(entity);
  }

  /**
   * Met à jour les champs du gabarit de facturation
   * Seul un administrateur est habilité à modifier ces données engageant la collectivité.
   */
  async updateTemplateConfig(
    rawInput: UpdateInvoiceTemplateInput,
    context?: UpdateTemplateContext,
  ): Promise<InvoiceTemplateDto> {
    // 1. Validation de conformité du schéma
    const parseResult = updateInvoiceTemplateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const errorDetails = parseResult.error.issues.map(issue => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError(
        'Erreur de validation lors de la mise à jour du gabarit de facturation',
        errorDetails,
      );
    }

    const input: UpdateInvoiceTemplateInputValidated = parseResult.data;

    // 2. Contrôle du logo : accepté uniquement si l'ID existe déjà dans la table `documents`
    if (input.logoDocumentId) {
      const exists = await this.repository.documentExists(input.logoDocumentId);
      if (!exists) {
        throw new BadRequestError(
          `Le document spécifié pour le logo (ID: ${input.logoDocumentId}) est introuvable. Veuillez téléverser le document au préalable par un autre moyen avant de l’associer au gabarit.`,
        );
      }
    }

    // 3. Préparation des champs pour la persistance SQL
    const dbFields: Partial<Omit<InvoiceTemplateConfigEntity, 'id' | 'updated_at'>> = {};

    if (input.nomEntite !== undefined) dbFields.nom_entite = input.nomEntite;
    if (input.adresseLigne1 !== undefined) dbFields.adresse_ligne1 = input.adresseLigne1;
    if (input.adresseLigne2 !== undefined) dbFields.adresse_ligne2 = input.adresseLigne2;
    if (input.codePostal !== undefined) dbFields.code_postal = input.codePostal;
    if (input.ville !== undefined) dbFields.ville = input.ville;
    if (input.siret !== undefined) dbFields.siret = input.siret;
    if (input.emailContact !== undefined) dbFields.email_contact = input.emailContact;
    if (input.telephoneContact !== undefined) dbFields.telephone_contact = input.telephoneContact;
    if (input.ibanMasque !== undefined) dbFields.iban_masque = input.ibanMasque;
    if (input.mentionsLegalesPiedPage !== undefined) {
      dbFields.mentions_legales_pied_page = input.mentionsLegalesPiedPage;
    }
    if (input.logoDocumentId !== undefined) dbFields.logo_document_id = input.logoDocumentId;

    // 4. Mise à jour en base de données
    const updatedEntity = await this.repository.updateTemplateConfig(dbFields);

    // 5. Audit log réglementaire via le repository
    try {
      await this.repository.recordAuditLog({
        action: 'ACTION_ADMIN',
        entiteType: 'CONFIGURATION',
        entiteId: '1',
        userId:
          context?.adminUser?.sub || (context?.adminUser as unknown as { id?: string })?.id || null,
        details: {
          action: 'UPDATE_INVOICE_TEMPLATE',
          updatedFields: Object.keys(input),
          adminEmail: context?.adminUser?.email,
        },
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    } catch (auditError) {
      logger.warn(
        'Échec non-bloquant de l’écriture du journal d’audit pour la mise à jour du gabarit',
        {
          context: 'InvoiceTemplateService.updateTemplateConfig',
          error: auditError instanceof Error ? auditError : new Error(String(auditError)),
        },
      );
    }

    logger.info('Gabarit de facturation mis à jour avec succès', {
      correlationId: context?.correlationId,
      context: 'InvoiceTemplateService.updateTemplateConfig',
      meta: {
        adminUser: context?.adminUser?.email,
        updatedFields: Object.keys(input),
      },
    });

    return mapEntityToDto(updatedEntity);
  }
}

export const invoiceTemplateService = new InvoiceTemplateService();
