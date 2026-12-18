/**
 * =============================================================================
 * PubliLoc — Module Facturation (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Facturation conditionnée au statut VALIDEE de la réservation associée
 * - Contrôle de cohérence financière certifiée (HT + TVA = TTC à un centime près)
 * - Contrôle de cohérence temporelle (date_echeance > date_emission)
 * - Statut initial obligatoire : EMISE
 * - Isolation stricte des accès par rôle (CITOYEN vs GESTIONNAIRE/ADMINISTRATEUR)
 * =============================================================================
 */

import { query } from '../../database/pool';
import {
  IInvoicesRepository,
  InvoiceWithDetails,
  CreateInvoiceDto,
  InvoiceQueryFilters,
  INVOICE_STATUSES,
} from './invoices.types';
import { invoicesRepository } from './invoices.repository';
import { BadRequestError, NotFoundError, ForbiddenError } from '../../errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../auth/auth.types';
import { logger } from '../../utils/logger';

export type ReservationLookup = (reservationId: string) => Promise<{
  id: string;
  reference: string;
  statut: string;
  user_id: string;
} | null>;

const defaultReservationLookup: ReservationLookup = async (reservationId: string) => {
  const resQuery = await query<{
    id: string;
    reference: string;
    statut: string;
    user_id: string;
  }>('SELECT id, reference, statut, user_id FROM reservations WHERE id = $1', [reservationId]);
  return resQuery.rows[0] || null;
};

export class InvoicesService {
  constructor(
    private repo: IInvoicesRepository = invoicesRepository,
    private findReservation: ReservationLookup = defaultReservationLookup,
  ) {}

  /**
   * Création d'une nouvelle facture pour une réservation
   * Exigences :
   * - Réservation existante et au statut VALIDEE
   * - Montants HT + TVA = TTC (à un centime d'arrondi près)
   * - date_echeance strictement postérieure à date_emission
   * - Statut initial : EMISE
   */
  async createInvoice(
    input: CreateInvoiceDto,
    user: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<InvoiceWithDetails> {
    // 1. Vérification de l'existence et du statut de la réservation
    const reservation = await this.findReservation(input.reservationId);

    if (!reservation) {
      throw new NotFoundError(`La réservation [${input.reservationId}] n'existe pas.`);
    }

    if (reservation.statut !== 'VALIDEE') {
      throw new BadRequestError(
        `Impossible d'émettre une facture : la réservation [${reservation.reference}] est actuellement au statut "${reservation.statut}". Seules les réservations confirmées au statut "VALIDEE" peuvent faire l'objet d'une facturation.`,
      );
    }

    // 2. Contrôle de cohérence des montants financiers (HT + TVA = TTC à 1 centime d'arrondi près)
    if (input.montantHtCentimes < 0) {
      throw new BadRequestError('Le montant HT ne peut pas être négatif.');
    }
    if (input.montantTvaCentimes < 0) {
      throw new BadRequestError('Le montant de TVA ne peut pas être négatif.');
    }
    if (input.montantTtcCentimes < 0) {
      throw new BadRequestError('Le montant TTC ne peut pas être négatif.');
    }

    const sommeTheorique = input.montantHtCentimes + input.montantTvaCentimes;
    if (Math.abs(sommeTheorique - input.montantTtcCentimes) > 1) {
      throw new BadRequestError(
        `Incohérence des montants de facturation : le montant TTC (${input.montantTtcCentimes} cts) doit correspondre à la somme du montant HT (${input.montantHtCentimes} cts) et de la TVA (${input.montantTvaCentimes} cts) à un centime d'arrondi près.`,
      );
    }

    // 3. Contrôle des dates (date_echeance > date_emission)
    const dateEmissionStr = input.dateEmission
      ? input.dateEmission.includes('T')
        ? input.dateEmission.split('T')[0]
        : input.dateEmission
      : new Date().toISOString().split('T')[0];

    const dateEcheanceStr = input.dateEcheance.includes('T')
      ? input.dateEcheance.split('T')[0]
      : input.dateEcheance;

    const emissionTime = new Date(dateEmissionStr).getTime();
    const echeanceTime = new Date(dateEcheanceStr).getTime();

    if (isNaN(echeanceTime)) {
      throw new BadRequestError(
        `La date d'échéance (${input.dateEcheance}) n'est pas une date valide.`,
      );
    }

    if (echeanceTime <= emissionTime) {
      throw new BadRequestError(
        `La date d'échéance (${dateEcheanceStr}) doit être strictement postérieure à la date d'émission (${dateEmissionStr}).`,
      );
    }

    // 4. Création transactionnelle via le repository (avec nextval)
    const invoice = await this.repo.createInvoice({
      ...input,
      dateEmission: dateEmissionStr,
      dateEcheance: dateEcheanceStr,
    });

    logger.info('Facture générée avec succès', {
      context: 'InvoicesService.createInvoice',
      correlationId: options?.correlationId,
      meta: {
        invoiceId: invoice.id,
        reference: invoice.reference,
        reservationReference: invoice.reservation_reference,
        typeFacture: invoice.type_facture,
        montantTtcCentimes: invoice.montant_ttc_centimes,
        createdBy: user.sub,
      },
    });

    return invoice;
  }

  /**
   * Consultation de la liste des factures avec cloisonnement par rôle :
   * - CITOYEN : uniquement les factures liées à ses propres réservations
   * - GESTIONNAIRE / ADMINISTRATEUR : ensemble des factures avec filtres optionnels
   */
  async getInvoices(
    user: JwtUserPayload,
    filters?: InvoiceQueryFilters,
    options?: { correlationId?: string },
  ): Promise<InvoiceWithDetails[]> {
    if (user.role === USER_ROLES.CITOYEN) {
      logger.info('Consultation des factures usager', {
        context: 'InvoicesService.getInvoices',
        correlationId: options?.correlationId,
        meta: { userId: user.sub },
      });
      return this.repo.getInvoicesByUserId(user.sub);
    }

    // GESTIONNAIRE ou ADMINISTRATEUR : accès complet
    logger.info('Consultation globale des factures', {
      context: 'InvoicesService.getInvoices',
      correlationId: options?.correlationId,
      meta: { requestedBy: user.sub, role: user.role, filters },
    });
    return this.repo.getAllInvoices(filters);
  }

  /**
   * Consultation d'une facture par son identifiant unique
   * Contrôle de propriété : un CITOYEN ne peut accéder qu'aux factures de ses propres réservations (403 sinon)
   */
  async getInvoiceById(
    id: string,
    user: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<InvoiceWithDetails> {
    const invoice = await this.repo.getInvoiceById(id);

    if (!invoice) {
      throw new NotFoundError(`La facture [${id}] n'existe pas.`);
    }

    // Contrôle d'isolation d'accès
    if (user.role === USER_ROLES.CITOYEN && invoice.reservation_user_id !== user.sub) {
      logger.warn("Tentative de consultation non autorisée d'une facture", {
        context: 'InvoicesService.getInvoiceById',
        correlationId: options?.correlationId,
        meta: {
          invoiceId: id,
          requestedBy: user.sub,
          ownerId: invoice.reservation_user_id,
        },
      });
      throw new ForbiddenError(
        "Accès refusé : vous n'êtes pas autorisé à consulter cette facture car vous n'êtes pas le titulaire de la réservation associée.",
      );
    }

    return invoice;
  }

  /**
   * Annulation d'une facture par un gestionnaire ou un administrateur
   */
  async annulerFacture(
    id: string,
    user: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<InvoiceWithDetails> {
    const invoice = await this.repo.getInvoiceById(id);

    if (!invoice) {
      throw new NotFoundError(`La facture [${id}] n'existe pas.`);
    }

    if (invoice.statut === INVOICE_STATUSES.ANNULEE) {
      throw new BadRequestError(
        `Impossible d'annuler la facture [${invoice.reference}] : cette facture est déjà annulée.`,
      );
    }

    const updated = await this.repo.updateInvoiceStatus(id, INVOICE_STATUSES.ANNULEE);

    logger.info('Facture annulée avec succès', {
      context: 'InvoicesService.annulerFacture',
      correlationId: options?.correlationId,
      meta: {
        invoiceId: id,
        reference: invoice.reference,
        cancelledBy: user.sub,
      },
    });

    return updated;
  }
}

export const invoicesService = new InvoicesService();
