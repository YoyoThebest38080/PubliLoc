/**
 * =============================================================================
 * PubliLoc — Module Règlements & Paiements (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité aux exigences métier :
 * - Un paiement ne peut être enregistré que sur une facture au statut EMISE ou EN_RETARD
 * - Rejet formel si la facture est déjà PAYEE ou ANNULEE
 * - Montant strictement positif (> 0 centime)
 * - Contrôle de non-dépassement : la somme après enregistrement ne peut pas excéder montant_ttc_centimes
 * - Passage automatique à 'PAYEE' avec date_paiement dès que les paiements 'VALIDE' (ACOMPTE / SOLDE, hors REMBOURSEMENT)
 *   atteignent ou dépassent le montant_ttc_centimes
 * - Isolation stricte des accès par rôle (CITOYEN vs GESTIONNAIRE / ADMINISTRATEUR)
 * =============================================================================
 */

import {
  IPaymentsRepository,
  PaymentWithDetails,
  CreatePaymentDto,
  PaymentQueryFilters,
  PAYMENT_TYPES,
  PAYMENT_STATUSES,
} from './payments.types';
import { paymentsRepository } from './payments.repository';
import { BadRequestError, NotFoundError, ForbiddenError } from '../../errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../auth/auth.types';
import { logger } from '../../utils/logger';

export class PaymentsService {
  constructor(private repo: IPaymentsRepository = paymentsRepository) {}

  /**
   * Enregistrement d'un nouveau règlement sur une facture
   * Exigences :
   * - Facture existante au statut EMISE ou EN_RETARD (rejet si PAYEE ou ANNULEE)
   * - montantCentimes > 0
   * - La somme totale des paiements ne doit pas excéder montant_ttc_centimes
   * - Passage automatique à PAYEE si solde atteint pour un acompte/solde
   */
  async createPayment(
    input: CreatePaymentDto,
    user: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<PaymentWithDetails> {
    // 1. Contrôle préalable du montant
    if (input.montantCentimes <= 0) {
      throw new BadRequestError(
        'Le montant du paiement doit être strictement supérieur à 0 centime.',
      );
    }

    // 2. Vérification de l'existence et du statut de la facture cible
    const invoice = await this.repo.getInvoiceSummaryForPayment(input.invoiceId);
    if (!invoice) {
      throw new NotFoundError(`La facture [${input.invoiceId}] n'existe pas.`);
    }

    if (invoice.statut === 'PAYEE') {
      throw new BadRequestError(
        `Impossible d'enregistrer un paiement : la facture [${invoice.reference}] est déjà intégralement réglée (statut "PAYEE").`,
      );
    }

    if (invoice.statut === 'ANNULEE') {
      throw new BadRequestError(
        `Impossible d'enregistrer un paiement : la facture [${invoice.reference}] est annulée (statut "ANNULEE").`,
      );
    }

    if (invoice.statut !== 'EMISE' && invoice.statut !== 'EN_RETARD') {
      throw new BadRequestError(
        `Impossible d'enregistrer un paiement : la facture [${invoice.reference}] est au statut "${invoice.statut}". Seules les factures au statut "EMISE" ou "EN_RETARD" peuvent recevoir des règlements.`,
      );
    }

    // 3. Contrôle du plafond : la somme après enregistrement ne doit pas dépasser le montant TTC de la facture
    const currentSum = await this.repo.getSumValidePaymentsByInvoiceId(input.invoiceId);
    const newSum = currentSum + input.montantCentimes;

    if (newSum > invoice.montant_ttc_centimes) {
      const soldeRestant = invoice.montant_ttc_centimes - currentSum;
      throw new BadRequestError(
        `Le montant du paiement (${input.montantCentimes} cts) excède le solde restant dû (${soldeRestant} cts) pour la facture [${invoice.reference}] dont le montant total est de ${invoice.montant_ttc_centimes} cts.`,
      );
    }

    // 4. Enregistrement transactionnel via le repository
    const payment = await this.repo.createPaymentTransaction(input, user.sub);

    const isNowPaid =
      payment.invoice_statut === 'PAYEE' ||
      (input.statut !== PAYMENT_STATUSES.ANNULE &&
        input.statut !== PAYMENT_STATUSES.ECHOUE &&
        (input.type === PAYMENT_TYPES.ACOMPTE || input.type === PAYMENT_TYPES.SOLDE) &&
        newSum >= invoice.montant_ttc_centimes);

    logger.info('Paiement enregistré avec succès', {
      context: 'PaymentsService.createPayment',
      correlationId: options?.correlationId,
      meta: {
        paymentId: payment.id,
        invoiceId: payment.invoice_id,
        invoiceReference: payment.invoice_reference,
        type: payment.type,
        moyenPaiement: payment.moyen_paiement,
        montantCentimes: payment.montant_centimes,
        statutFactureApresPaiement: isNowPaid ? 'PAYEE' : payment.invoice_statut,
        enregistrePar: user.sub,
      },
    });

    return payment;
  }

  /**
   * Consultation des paiements avec isolation d'accès stricte :
   * - CITOYEN : consultation autorisée uniquement pour une facture dont il est titulaire (403 sinon)
   * - GESTIONNAIRE / ADMINISTRATEUR : accès complet à tous les paiements ou filtré par invoiceId
   */
  async getPayments(
    user: JwtUserPayload,
    filters?: PaymentQueryFilters,
    options?: { correlationId?: string },
  ): Promise<PaymentWithDetails[]> {
    if (user.role === USER_ROLES.CITOYEN) {
      if (!filters?.invoiceId) {
        throw new BadRequestError(
          "L'identifiant de la facture (invoiceId) est requis pour consulter les règlements.",
        );
      }

      // Vérification que la facture appartient bien à l'usager connecté
      const invoice = await this.repo.getInvoiceSummaryForPayment(filters.invoiceId);
      if (!invoice) {
        throw new NotFoundError(`La facture [${filters.invoiceId}] n'existe pas.`);
      }

      if (invoice.reservation_user_id !== user.sub) {
        logger.warn("Tentative d'accès non autorisée aux paiements d'une facture tierce", {
          context: 'PaymentsService.getPayments',
          correlationId: options?.correlationId,
          meta: {
            invoiceId: filters.invoiceId,
            requestedBy: user.sub,
            ownerId: invoice.reservation_user_id,
          },
        });
        throw new ForbiddenError(
          "Accès refusé : vous n'êtes pas autorisé à consulter les règlements de cette facture car vous n'êtes pas le titulaire de la réservation associée.",
        );
      }

      logger.info('Consultation des paiements usager pour une facture', {
        context: 'PaymentsService.getPayments',
        correlationId: options?.correlationId,
        meta: { userId: user.sub, invoiceId: filters.invoiceId },
      });

      return this.repo.getPaymentsByInvoiceId(filters.invoiceId);
    }

    // Rôle GESTIONNAIRE ou ADMINISTRATEUR : accès complet
    logger.info('Consultation administrative des paiements', {
      context: 'PaymentsService.getPayments',
      correlationId: options?.correlationId,
      meta: { requestedBy: user.sub, role: user.role, filters },
    });

    if (filters?.invoiceId) {
      return this.repo.getPaymentsByInvoiceId(filters.invoiceId);
    }

    return this.repo.getAllPayments(filters);
  }

  /**
   * Consultation d'un paiement individuel par identifiant
   * Contrôle de propriété pour les usagers CITOYEN (403 si facture tierce)
   */
  async getPaymentById(
    id: string,
    user: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<PaymentWithDetails> {
    const payment = await this.repo.getPaymentById(id);
    if (!payment) {
      throw new NotFoundError(`Le règlement [${id}] n'existe pas.`);
    }

    if (user.role === USER_ROLES.CITOYEN && payment.reservation_user_id !== user.sub) {
      logger.warn("Tentative d'accès non autorisée à un règlement individuel", {
        context: 'PaymentsService.getPaymentById',
        correlationId: options?.correlationId,
        meta: {
          paymentId: id,
          requestedBy: user.sub,
          ownerId: payment.reservation_user_id,
        },
      });
      throw new ForbiddenError(
        "Accès refusé : vous n'êtes pas autorisé à consulter ce règlement car vous n'êtes pas le titulaire de la réservation associée.",
      );
    }

    return payment;
  }
}

export const paymentsService = new PaymentsService();
