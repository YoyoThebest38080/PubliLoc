/**
 * =============================================================================
 * PubliLoc — Module Télépaiement PayFiP (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Spécifications officielles PayFiP (DGFiP)
 * - Création du titre par appel SOAP à la DGFiP avec obtention de l'idOp officiel
 * - Interrogation systématique via recupererDetailPaiementSecurise pour confirmation
 * - Validation transactionnelle stricte avec rattachement au modèle de paiement existant
 * - Sécurisation des notifications asynchrones par jeton d'authentification
 * - Préservation de l'état de la facture en cas d'échec ou d'abandon pour réitération
 * - Gestion du cycle de vie de l'idOp (validité 15 min, consommation et nouvelle tentative)
 * =============================================================================
 */

import crypto from 'crypto';
import { query, getPool } from '../../database/pool';
import {
  PayfipInitiateDto,
  PayfipInitiateResult,
  PayfipNotificationPayload,
  PayfipNotificationResult,
  PayfipStatusResult,
  PayfipTransactionEntity,
  PAYFIP_TRANSACTION_STATUSES,
  PAYFIP_RESULT_CODES,
} from './payfip.types';
import { IPayfipClient, payfipClient } from './payfip.client';
import { paymentsRepository } from './payments.repository';
import {
  IPaymentsRepository,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
} from './payments.types';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../auth/auth.types';
import { logger } from '../../utils/logger';
import {
  IPaymentProvidersInternalReader,
  paymentProvidersService,
} from '../payment-providers/payment-providers.service';

export class PayfipService {
  constructor(
    private client: IPayfipClient = payfipClient,
    private paymentsRepo: IPaymentsRepository = paymentsRepository,
    private paymentProviders: IPaymentProvidersInternalReader = paymentProvidersService
  ) {}

  /**
   * Permet d'injecter un faux client pour les tests
   */
  public setClient(client: IPayfipClient): void {
    this.client = client;
  }

  /**
   * Helper pour construire l'URL absolue de notification conforme DGFiP (max 250 car.)
   */
  public buildAbsoluteNotificationUrl(
    baseNotifConfig: string | undefined,
    tokenSecurite: string,
    originUrl?: string
  ): string {
    let baseUrl = (baseNotifConfig || '').trim();

    if (!baseUrl || baseUrl.startsWith('/')) {
      const defaultPath = baseUrl || '/api/payments/payfip/notification';
      // Construire l'URL absolue à partir d'APP_URL, originUrl ou fallback
      const host =
        process.env.APP_URL ||
        process.env.NEXT_PUBLIC_APP_URL ||
        originUrl ||
        'http://localhost:3000';
      const cleanHost = host.replace(/\/+$/, '');
      baseUrl = `${cleanHost}${defaultPath.startsWith('/') ? defaultPath : `/${defaultPath}`}`;
    }

    const separator = baseUrl.includes('?') ? '&' : '?';
    const finalUrl = `${baseUrl}${separator}token=${tokenSecurite}`;

    if (finalUrl.length > 250) {
      throw new BadRequestError(
        `L'URL de notification PayFiP dépasse la limite réglementaire DGFiP de 250 caractères (${finalUrl.length} caractères). Veuillez raccourcir le domaine ou le chemin configuré.`
      );
    }

    return finalUrl;
  }

  /**
   * Helper pour construire l'URL absolue ou relative de retour usager
   */
  public buildReturnUrl(
    returnUrlConfig: string | undefined,
    inputReturnUrl?: string,
    originUrl?: string
  ): string {
    if (inputReturnUrl && inputReturnUrl.trim()) {
      return inputReturnUrl.trim();
    }
    const defaultPath = (returnUrlConfig || '').trim() || '/paiement/payfip/retour';
    if (defaultPath.startsWith('http://') || defaultPath.startsWith('https://')) {
      return defaultPath;
    }
    const host =
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      originUrl ||
      'http://localhost:3000';
    const cleanHost = host.replace(/\/+$/, '');
    return `${cleanHost}${defaultPath.startsWith('/') ? defaultPath : `/${defaultPath}`}`;
  }

  /**
   * 1. Initiation d'un paiement en ligne PayFiP pour une facture
   *    Gère la reprise d'idOp valide ou la génération d'un nouvel idOp via DGFiP
   */
  async initiatePayment(
    input: PayfipInitiateDto,
    user: JwtUserPayload,
    options?: { correlationId?: string; originUrl?: string }
  ): Promise<PayfipInitiateResult> {
    // 1. Contrôle d'activation globale du paiement en ligne sur la commune
    const configRes = await query<{ paiement_en_ligne_actif: boolean }>(
      'SELECT paiement_en_ligne_actif FROM commune_config WHERE id = 1 LIMIT 1;'
    );
    if (!configRes.rows[0]?.paiement_en_ligne_actif) {
      throw new BadRequestError(
        'Le télépaiement en ligne est actuellement désactivé par la commune.'
      );
    }

    // 2. Contrôle d'activation du prestataire PayFiP via le point d'interception interne
    const provider = await this.paymentProviders.getInternalDecryptedConfig(
      'PAYFIP',
      { requireActive: true }
    );
    if (!provider || !provider.actif) {
      throw new BadRequestError(
        "Le prestataire de télépaiement PayFiP (DGFiP) n'est pas activé sur cette commune."
      );
    }

    const payfipConf = provider.configuration || {};
    const numcli =
      (payfipConf.numcli as string) ||
      (payfipConf.identifiantClient as string) ||
      '999999';
    const mode =
      payfipConf.mode === 'PRODUCTION' ? 'PRODUCTION' : 'TEST';
    const saisie = (payfipConf.saisie as 'T' | 'W') || 'T';

    // 3. Vérification de l'existence et du statut de la facture
    const invoice = await this.paymentsRepo.getInvoiceSummaryForPayment(
      input.invoiceId
    );
    if (!invoice) {
      throw new NotFoundError(`La facture [${input.invoiceId}] n'existe pas.`);
    }

    if (invoice.statut === 'PAYEE') {
      throw new BadRequestError(
        `Impossible d'initier un paiement : la facture [${invoice.reference}] est déjà intégralement réglée.`
      );
    }

    if (invoice.statut === 'ANNULEE') {
      throw new BadRequestError(
        `Impossible d'initier un paiement : la facture [${invoice.reference}] est annulée.`
      );
    }

    if (invoice.statut !== 'EMISE' && invoice.statut !== 'EN_RETARD') {
      throw new BadRequestError(
        `Impossible d'initier un paiement : la facture [${invoice.reference}] est au statut "${invoice.statut}".`
      );
    }

    // 4. Contrôle d'autorisation RBAC :
    // Un citoyen ne peut payer que sa propre facture
    if (
      user.role === USER_ROLES.CITOYEN &&
      invoice.reservation_user_id !== user.sub
    ) {
      throw new ForbiddenError(
        "Accès refusé : vous n'êtes pas le titulaire de cette facture."
      );
    }

    // 5. Calcul du solde restant dû
    const sumValide = await this.paymentsRepo.getSumValidePaymentsByInvoiceId(
      input.invoiceId
    );
    const soldeRestant = invoice.montant_ttc_centimes - sumValide;

    if (soldeRestant <= 0) {
      throw new BadRequestError(
        `Le solde restant dû pour la facture [${invoice.reference}] est nul.`
      );
    }

    // 6. Gestion des tentatives précédentes (Point 5 du CDC) :
    // Vérifier si une transaction existante au statut INITIALISE est encore valable (< 15 min)
    const existingTxRes = await query<PayfipTransactionEntity>(
      `SELECT * FROM payfip_transactions
       WHERE invoice_id = $1
       ORDER BY created_at DESC
       LIMIT 1;`,
      [invoice.id]
    );

    const existingTx = existingTxRes.rows[0];
    if (existingTx && existingTx.statut === PAYFIP_TRANSACTION_STATUSES.INITIALISE) {
      const ageMinutes = (Date.now() - new Date(existingTx.created_at).getTime()) / 60000;
      if (ageMinutes < 15 && existingTx.montant_centimes === soldeRestant) {
        logger.info('Réutilisation de la transaction PayFiP encore valide (< 15 min)', {
          context: 'PayfipService.initiatePayment',
          correlationId: options?.correlationId,
          meta: {
            idOp: existingTx.id_op,
            invoiceId: invoice.id,
            ageMinutes: Math.round(ageMinutes * 10) / 10,
          },
        });
        return {
          success: true,
          idOp: existingTx.id_op,
          redirectUrl: existingTx.redirect_url,
          montantCentimes: existingTx.montant_centimes,
          invoiceReference: invoice.reference,
        };
      }
    }

    // 7. Génération d'un jeton aléatoire sécurisant la transaction
    const tokenSecurite = crypto.randomBytes(32).toString('hex');

    // URLs de callback et retour absolues vérifiées
    const urlcli = this.buildReturnUrl(
      payfipConf.url_retour as string | undefined,
      input.returnUrl,
      options?.originUrl
    );

    const urlnotif = this.buildAbsoluteNotificationUrl(
      payfipConf.url_notification as string | undefined,
      tokenSecurite,
      options?.originUrl
    );

    // 8. Appel SOAP au web service DGFiP (obtention du vrai idOp)
    const creerResult = await this.client.creerPaiementSecurise({
      numcli,
      exer: new Date().getFullYear(),
      refdet: invoice.reference,
      montant: soldeRestant,
      mel: user.email,
      urlnotif,
      urlcli,
      urlredirect: urlcli,
      objet: `Facture ${invoice.reference}`,
      saisie,
      mode,
    });

    // 9. Enregistrement transactionnel de l'opération dans `payfip_transactions`
    const insertRes = await query<PayfipTransactionEntity>(
      `INSERT INTO payfip_transactions (
        id_op,
        invoice_id,
        user_id,
        reference_dette,
        montant_centimes,
        mel_redevable,
        statut,
        mode,
        redirect_url,
        token_securite
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *;`,
      [
        creerResult.idOp,
        invoice.id,
        user.sub,
        invoice.reference,
        soldeRestant,
        user.email,
        PAYFIP_TRANSACTION_STATUSES.INITIALISE,
        mode,
        creerResult.redirectUrl,
        tokenSecurite,
      ]
    );

    const tx = insertRes.rows[0];

    logger.info('Transaction PayFiP initiée avec succès auprès de la DGFiP', {
      context: 'PayfipService.initiatePayment',
      correlationId: options?.correlationId,
      meta: {
        transactionId: tx.id,
        idOp: tx.id_op,
        invoiceId: invoice.id,
        invoiceReference: invoice.reference,
        montantCentimes: soldeRestant,
        userId: user.sub,
        mode,
      },
    });

    return {
      success: true,
      idOp: tx.id_op,
      redirectUrl: tx.redirect_url,
      montantCentimes: tx.montant_centimes,
      invoiceReference: invoice.reference,
    };
  }

  /**
   * 2. Traitement de la notification serveur à serveur (Callback IPN DGFiP)
   *    Interroge OBLIGATOIREMENT PayFiP via recupererDetailPaiementSecurise
   */
  async handleNotification(
    payload: PayfipNotificationPayload,
    options?: { correlationId?: string }
  ): Promise<PayfipNotificationResult> {
    const rawIdOp = payload.idop || (payload as unknown as Record<string, unknown>).idOp;
    if (!rawIdOp || typeof rawIdOp !== 'string') {
      throw new BadRequestError(
        "L'identifiant d'opération PayFiP (idop) est requis pour la confirmation."
      );
    }

    const idOp = rawIdOp.trim();
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Recherche et verrouillage de la transaction PayFiP
      const txRes = await client.query<PayfipTransactionEntity>(
        `SELECT * FROM payfip_transactions WHERE id_op = $1 FOR UPDATE;`,
        [idOp]
      );
      const tx = txRes.rows[0];
      if (!tx) {
        throw new NotFoundError(
          `Transaction PayFiP [${idOp}] introuvable.`
        );
      }

      // 2. Vérification de sécurité supplémentaire (jeton par transaction ou global déchiffré)
      const prov = await this.paymentProviders.getInternalDecryptedConfig(
        'PAYFIP',
        { txClient: client as unknown as { query: typeof query } }
      );
      const provConf = prov?.configuration || {};
      const secretTokenGlobal =
        (provConf.secret_token as string) || (provConf.webhook_token as string);

      const receivedToken = payload.token ? payload.token.trim() : null;

      const isValidToken =
        (secretTokenGlobal && receivedToken === secretTokenGlobal) ||
        (receivedToken && receivedToken === tx.token_securite);

      if (!isValidToken) {
        logger.warn(
          'Rejet de notification PayFiP : signature ou jeton non vérifiable',
          {
            context: 'PayfipService.handleNotification',
            correlationId: options?.correlationId,
            meta: { idOp, hasReceivedToken: Boolean(receivedToken) },
          }
        );
        throw new UnauthorizedError(
          "Authentification de la notification PayFiP échouée : jeton de sécurité invalide ou manquant."
        );
      }

      // 3. Idempotence : si déjà confirmée, ne pas re-traiter
      if (tx.statut === PAYFIP_TRANSACTION_STATUSES.CONFIRME) {
        logger.info('Notification PayFiP déjà traitée (idempotence)', {
          context: 'PayfipService.handleNotification',
          correlationId: options?.correlationId,
          meta: { idOp, statut: tx.statut, paymentId: tx.payment_id },
        });
        await client.query('COMMIT');
        return {
          success: true,
          statut: tx.statut,
          paymentId: tx.payment_id || undefined,
          alreadyProcessed: true,
        };
      }

      // 4. Seule source de vérité : interrogation directe de la DGFiP (Point 3)
      const numcli =
        (provConf.numcli as string) ||
        (provConf.identifiantClient as string) ||
        '999999';

      const detail = await this.client.recupererDetailPaiementSecurise({
        idOp,
        mode: tx.mode === 'PRODUCTION' ? 'PRODUCTION' : 'TEST',
        numcli,
      });

      const resCode = (detail.resultat || '').trim().toUpperCase();

      logger.info('Résultat certifié reçu de la DGFiP par recupererDetailPaiementSecurise', {
        context: 'PayfipService.handleNotification',
        correlationId: options?.correlationId,
        meta: { idOp, resultatCode: resCode },
      });

      // Si le résultat n'est pas encore connu par PayFiP
      if (!resCode) {
        throw new BadRequestError(
          `Le résultat de la transaction PayFiP [${idOp}] n'est pas encore disponible auprès de la DGFiP.`
        );
      }

      // 5. Traitement selon code résultat DGFiP certifié
      // 'P' (Payé carte) ou 'V' (Validé prélèvement) = Succès
      if (
        resCode === PAYFIP_RESULT_CODES.PAYE ||
        resCode === PAYFIP_RESULT_CODES.VALIDE
      ) {
        // Enregistrement via le repository existant
        const payment = await this.paymentsRepo.createPaymentTransaction(
          {
            invoiceId: tx.invoice_id,
            type: PAYMENT_TYPES.SOLDE,
            moyenPaiement: PAYMENT_METHODS.PAYFIP,
            montantCentimes: tx.montant_centimes,
            referenceTransaction: tx.id_op,
            statut: PAYMENT_STATUSES.VALIDE,
            datePaiement: new Date().toISOString(),
          },
          tx.user_id || ''
        );

        // Mise à jour de la transaction PayFiP
        await client.query(
          `UPDATE payfip_transactions
           SET statut = $1,
               resultat_code = $2,
               payment_id = $3,
               completed_at = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $4;`,
          [
            PAYFIP_TRANSACTION_STATUSES.CONFIRME,
            resCode,
            payment.id,
            tx.id,
          ]
        );

        await client.query('COMMIT');

        logger.info('Paiement PayFiP confirmé et enregistré avec succès', {
          context: 'PayfipService.handleNotification',
          correlationId: options?.correlationId,
          meta: {
            idOp: tx.id_op,
            paymentId: payment.id,
            invoiceId: tx.invoice_id,
            montantCentimes: tx.montant_centimes,
            resultatCode: resCode,
          },
        });

        return {
          success: true,
          statut: PAYFIP_TRANSACTION_STATUSES.CONFIRME,
          paymentId: payment.id,
        };
      }

      // Cas Échec / Refus ('R' carte, 'Z' prélèvement) ou Annulation / Abandon ('A')
      const finalStatus =
        resCode === PAYFIP_RESULT_CODES.ABANDON
          ? PAYFIP_TRANSACTION_STATUSES.ANNULE
          : PAYFIP_TRANSACTION_STATUSES.REFUSE;

      await client.query(
        `UPDATE payfip_transactions
         SET statut = $1,
             resultat_code = $2,
             completed_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3;`,
        [finalStatus, resCode, tx.id]
      );

      // La facture n'est pas modifiée, préservant son statut (EMISE / EN_RETARD)
      await client.query('COMMIT');

      logger.info(
        `Transaction PayFiP clôturée avec code non abouti [${resCode}] -> ${finalStatus}`,
        {
          context: 'PayfipService.handleNotification',
          correlationId: options?.correlationId,
          meta: { idOp: tx.id_op, invoiceId: tx.invoice_id, finalStatus },
        }
      );

      return {
        success: true,
        statut: finalStatus,
        message:
          finalStatus === PAYFIP_TRANSACTION_STATUSES.ANNULE
            ? 'Le paiement a été annulé par l’usager.'
            : 'Le paiement a été refusé par l’établissement bancaire.',
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * 3. Consultation du statut de la transaction (page de retour usager ou vérification)
   *    Si la transaction est encore INITIALISE, interroge PayFiP via recupererDetailPaiementSecurise
   *    pour synchroniser automatiquement l'état si l'usager revient avant la notification.
   */
  async getTransactionStatus(
    idOp: string,
    user: JwtUserPayload,
    options?: { correlationId?: string }
  ): Promise<PayfipStatusResult> {
    if (!idOp || typeof idOp !== 'string') {
      throw new BadRequestError("L'identifiant d'opération (idOp) est requis.");
    }

    const res = await query<
      PayfipTransactionEntity & {
        invoice_reference: string;
        invoice_statut: string;
      }
    >(
      `SELECT t.*, i.reference as invoice_reference, i.statut as invoice_statut
       FROM payfip_transactions t
       JOIN invoices i ON i.id = t.invoice_id
       WHERE t.id_op = $1
       LIMIT 1;`,
      [idOp.trim()]
    );

    let tx = res.rows[0];
    if (!tx) {
      throw new NotFoundError(`Transaction PayFiP [${idOp}] introuvable.`);
    }

    // Contrôle d'accès : le citoyen ne peut consulter que ses propres transactions
    if (user.role === USER_ROLES.CITOYEN && tx.user_id !== user.sub) {
      throw new ForbiddenError(
        "Accès refusé : vous n'êtes pas autorisé à consulter cette transaction."
      );
    }

    // Synchronisation proactive si l'usager consulte alors que la transaction est encore INITIALISE
    if (tx.statut === PAYFIP_TRANSACTION_STATUSES.INITIALISE) {
      try {
        const prov = await this.paymentProviders.getInternalDecryptedConfig('PAYFIP');
        const provConf = prov?.configuration || {};
        const numcli =
          (provConf.numcli as string) ||
          (provConf.identifiantClient as string) ||
          '999999';

        const detail = await this.client.recupererDetailPaiementSecurise({
          idOp: tx.id_op,
          mode: tx.mode === 'PRODUCTION' ? 'PRODUCTION' : 'TEST',
          numcli,
        });

        const resCode = (detail.resultat || '').trim().toUpperCase();
        if (
          resCode === PAYFIP_RESULT_CODES.PAYE ||
          resCode === PAYFIP_RESULT_CODES.VALIDE ||
          resCode === PAYFIP_RESULT_CODES.REFUSE ||
          resCode === PAYFIP_RESULT_CODES.ABANDON ||
          resCode === 'Z'
        ) {
          // Exécuter la mise à jour via handleNotification avec le token de la transaction
          await this.handleNotification(
            {
              idop: tx.id_op,
              resultat: resCode,
              token: tx.token_securite,
            },
            { correlationId: options?.correlationId }
          );

          // Recharger l'état rafraîchi
          const refreshed = await query<
            PayfipTransactionEntity & {
              invoice_reference: string;
              invoice_statut: string;
            }
          >(
            `SELECT t.*, i.reference as invoice_reference, i.statut as invoice_statut
             FROM payfip_transactions t
             JOIN invoices i ON i.id = t.invoice_id
             WHERE t.id_op = $1
             LIMIT 1;`,
            [idOp.trim()]
          );
          if (refreshed.rows[0]) {
            tx = refreshed.rows[0];
          }
        }
      } catch (err) {
        logger.debug(
          'Interrogation proactive PayFiP non concluante (transaction peut-être non encore saisie par l’usager)',
          {
            context: 'PayfipService.getTransactionStatus',
            meta: { idOp: tx.id_op, err: (err as any)?.message },
          }
        );
      }
    }

    return {
      idOp: tx.id_op,
      statut: tx.statut,
      resultatCode: tx.resultat_code,
      montantCentimes: tx.montant_centimes,
      invoiceId: tx.invoice_id,
      invoiceReference: tx.invoice_reference,
      invoiceStatut: tx.invoice_statut,
      paymentId: tx.payment_id,
      completedAt: tx.completed_at ? tx.completed_at.toISOString() : null,
    };
  }
}

export const payfipService = new PayfipService();
