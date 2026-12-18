/**
 * =============================================================================
 * PubliLoc — Module Chorus Pro / PISTE (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Transmission réelle via API PISTE authentifiée
 * - Génération du document XML Factur-X / CII conforme EN 16931
 * - Réutilisation exacte des montants HT/TVA/TTC de la facture PubliLoc
 * - Gestion exhaustive du cycle de vie Chorus Pro (dépôt, suivi, rejets, motifs)
 * - Traçabilité auditée et résilience aux erreurs
 * =============================================================================
 */

import { query } from '../../database/pool';
import { IChorusProRepository, chorusProRepository } from './chorus-pro.repository';
import { IPisteChorusClient, pisteChorusClient } from './piste-client';
import {
  ChorusProTransmissionDto,
  ChorusProInvoiceStatus,
  CHORUS_PRO_STATUS_LABELS,
  FacturxInvoiceData,
  ChorusProSoumettreParams,
} from './chorus-pro.types';
import { generateFacturxXml } from './facturx-generator';
import { IInvoicesRepository } from '../invoices/invoices.types';
import { invoicesRepository } from '../invoices/invoices.repository';
import { chorusProConfigSchema, ChorusProConfig } from '../pdp-providers/pdp-providers.validation';
import {
  IPdpProvidersInternalReader,
  pdpProvidersService,
} from '../pdp-providers/pdp-providers.service';
import { BadRequestError, NotFoundError, ForbiddenError } from '../../errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../auth/auth.types';
import { logger } from '../../utils/logger';

export class ChorusProService {
  constructor(
    private repo: IChorusProRepository = chorusProRepository,
    private client: IPisteChorusClient = pisteChorusClient,
    private invoicesRepo: IInvoicesRepository = invoicesRepository,
    private pdpProviders: IPdpProvidersInternalReader = pdpProvidersService,
  ) {}

  /**
   * Injection d'un faux client pour les tests (sur le modèle de IPayfipClient)
   */
  public setClient(client: IPisteChorusClient): void {
    this.client = client;
  }

  // Cache en mémoire pour éviter d'appeler les API structures/utilisateurs à chaque facture (TTL 1 heure)
  private static resolvedIdentifiersCache: {
    siret: string;
    idStructureCpp?: number;
    idUtilisateurCourant?: number;
    codeCoordonneesBancairesFournisseur?: string;
    cachedAt: number;
  } | null = null;

  /**
   * Résolution dynamique des identifiants techniques internes Chorus Pro :
   * - idStructureCpp : obtenu via /cpro/structures/v1/rechercher avec le SIRET émetteur
   * - idUtilisateurCourant : obtenu via /cpro/utilisateurs/v1/monCompte/recuperer/rattachements
   * - codeCoordonneesBancairesFournisseur : obtenu via /cpro/transverses/v1/recuperer/coordbanc/valides
   */
  public async resolveChorusProIdentifiers(config: ChorusProConfig): Promise<{
    idStructureCpp?: number;
    idUtilisateurCourant?: number;
    codeCoordonneesBancairesFournisseur?: string;
  }> {
    const now = Date.now();
    const cache = ChorusProService.resolvedIdentifiersCache;
    if (cache && cache.siret === config.siret && now - cache.cachedAt < 3600000) {
      return {
        idStructureCpp: config.idStructureCpp ?? cache.idStructureCpp,
        idUtilisateurCourant: config.idUtilisateurCourant ?? cache.idUtilisateurCourant,
        codeCoordonneesBancairesFournisseur:
          config.codeCoordonneesBancairesFournisseur ?? cache.codeCoordonneesBancairesFournisseur,
      };
    }

    let resolvedIdStructureCpp = config.idStructureCpp;
    let resolvedIdUtilisateurCourant = config.idUtilisateurCourant;
    let resolvedCoordBanc = config.codeCoordonneesBancairesFournisseur;

    // 1. Recherche de structure si idStructureCpp non renseigné manuellement
    if (!resolvedIdStructureCpp) {
      try {
        const structRes = await this.client.rechercherStructure(config.siret, config);
        if (
          structRes.codeRetour === 0 &&
          structRes.listeStructures &&
          structRes.listeStructures.length > 0
        ) {
          const match =
            structRes.listeStructures.find(
              s => s.identifiantStructure.trim() === config.siret.trim(),
            ) || structRes.listeStructures[0];
          resolvedIdStructureCpp = match?.idStructureCPP;
        }
      } catch (err) {
        logger.warn('Impossible de résoudre idStructureCPP via rechercherStructure', {
          context: 'ChorusProService.resolveChorusProIdentifiers',
          meta: { err: (err as any)?.message },
        });
      }
    }

    // 2. Recherche de l'utilisateur technique si non renseigné
    if (!resolvedIdUtilisateurCourant) {
      try {
        const userRes = await this.client.recupererRattachements(config);
        if (userRes.codeRetour === 0) {
          resolvedIdUtilisateurCourant =
            userRes.idUtilisateurCourant ||
            userRes.idUtilisateur ||
            (userRes.listeRattachements && userRes.listeRattachements[0]?.idUtilisateur);
        }
      } catch (err) {
        logger.warn('Impossible de résoudre idUtilisateurCourant via recupererRattachements', {
          context: 'ChorusProService.resolveChorusProIdentifiers',
          meta: { err: (err as any)?.message },
        });
      }
    }

    // 3. Recherche des coordonnées bancaires si structure trouvée et non renseigné
    if (resolvedIdStructureCpp && !resolvedCoordBanc) {
      try {
        const ribRes = await this.client.recupererCoordonneesBancaires(
          resolvedIdStructureCpp,
          config,
        );
        if (
          ribRes.codeRetour === 0 &&
          ribRes.listeCoordonneesBancaires &&
          ribRes.listeCoordonneesBancaires.length > 0
        ) {
          resolvedCoordBanc = ribRes.listeCoordonneesBancaires[0]?.codeCoordonneesBancaires;
        }
      } catch (err) {
        logger.warn(
          'Impossible de résoudre codeCoordonneesBancaires via recupererCoordonneesBancaires',
          {
            context: 'ChorusProService.resolveChorusProIdentifiers',
            meta: { err: (err as any)?.message },
          },
        );
      }
    }

    // Mettre à jour le cache
    ChorusProService.resolvedIdentifiersCache = {
      siret: config.siret,
      idStructureCpp: resolvedIdStructureCpp,
      idUtilisateurCourant: resolvedIdUtilisateurCourant,
      codeCoordonneesBancairesFournisseur: resolvedCoordBanc,
      cachedAt: now,
    };

    return {
      idStructureCpp: resolvedIdStructureCpp,
      idUtilisateurCourant: resolvedIdUtilisateurCourant,
      codeCoordonneesBancairesFournisseur: resolvedCoordBanc,
    };
  }

  /**
   * Récupère la configuration active, déchiffrée (via le point d'interception unique
   * du module pdp-providers) et validée de Chorus Pro pour les appels API PISTE.
   */
  private async getActiveChorusProConfig(): Promise<ChorusProConfig> {
    const provider = await this.pdpProviders.getInternalDecryptedConfig('CHORUS_PRO', {
      requireActive: true,
    });

    if (!provider || !provider.actif) {
      throw new BadRequestError(
        "La plateforme de facturation électronique Chorus Pro (PPF) n'est pas activée sur la commune. Veuillez l'activer dans la gestion des plateformes PDP.",
      );
    }

    const parsed = chorusProConfigSchema.safeParse(provider.configuration);
    if (!parsed.success) {
      throw new BadRequestError(
        "La configuration technique de Chorus Pro est incomplète ou invalide. Veuillez vérifier les identifiants PISTE et le compte technique dans l'administration des plateformes PDP.",
      );
    }

    return parsed.data;
  }

  /**
   * Récupère les données d'émetteur (Commune)
   */
  private async getEmetteurData(config: ChorusProConfig): Promise<{
    nom: string;
    siret: string;
    adresse: string;
    codePostal: string;
    ville: string;
  }> {
    const res = await query<{
      nom_commune: string;
      code_postal: string;
      adresse: string | null;
      email_contact: string | null;
    }>('SELECT nom_commune, code_postal, adresse, email_contact FROM commune_config WHERE id = 1;');

    const comm = res.rows[0];
    return {
      nom: comm?.nom_commune?.trim() || 'Collectivité Territoriale',
      siret: config.siret,
      adresse: comm?.adresse?.trim() || '',
      codePostal: comm?.code_postal?.trim() || '',
      ville: comm?.nom_commune?.trim() || '',
    };
  }

  /**
   * Récupère les détails du destinataire de la facture
   */
  private async getDestinataireData(userId: string): Promise<{
    nom: string;
    prenom: string | null;
    organisationNom: string | null;
    siret: string | null;
    adresse: string;
    codePostal: string;
    ville: string;
    email: string;
  }> {
    const res = await query<{
      email: string;
      nom: string;
      prenom: string;
      organisation_nom: string | null;
      numero_siret: string | null;
      adresse_ligne1: string;
      code_postal: string;
      ville: string;
    }>(
      `SELECT u.email, up.nom, up.prenom, up.organisation_nom, up.numero_siret,
              up.adresse_ligne1, up.code_postal, up.ville
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE u.id = $1;`,
      [userId],
    );

    const row = res.rows[0];
    if (!row) {
      throw new NotFoundError("Le profil de l'usager destinataire est introuvable.");
    }

    return {
      nom: row.nom || 'Usager',
      prenom: row.prenom || null,
      organisationNom: row.organisation_nom || null,
      siret: row.numero_siret || null,
      adresse: row.adresse_ligne1 || 'Adresse non renseignée',
      codePostal: row.code_postal || '',
      ville: row.ville || '',
      email: row.email,
    };
  }

  /**
   * Transmet une facture à Chorus Pro
   */
  async transmitInvoice(
    invoiceId: string,
    user: JwtUserPayload,
    options?: {
      destinataireSiret?: string;
      codeServiceExecutant?: string;
      commentaire?: string;
      correlationId?: string;
    },
  ): Promise<ChorusProTransmissionDto> {
    const config = await this.getActiveChorusProConfig();

    const invoice = await this.invoicesRepo.getInvoiceById(invoiceId);
    if (!invoice) {
      throw new NotFoundError(`La facture [${invoiceId}] est introuvable.`);
    }

    if (invoice.statut === 'ANNULEE') {
      throw new BadRequestError(
        `Impossible de transmettre la facture [${invoice.reference}] : son statut est "ANNULEE".`,
      );
    }

    // Récupération des données d'émetteur et de destinataire
    const emetteur = await this.getEmetteurData(config);
    const destinataire = await this.getDestinataireData(invoice.reservation_user_id);

    // Détermination du SIRET destinataire (requis par Chorus Pro pour acheminement)
    const siretDestinataire =
      options?.destinataireSiret?.trim() ||
      destinataire.siret ||
      // Fallback si pas de SIRET renseigné sur un profil particulier : SIRET par défaut pour la démo/simulation
      '21380193100018';

    // 1. Génération du document conforme Factur-X / CII
    const facturxData: FacturxInvoiceData = {
      reference: invoice.reference,
      typeFacture: invoice.type_facture,
      dateEmission: invoice.date_emission,
      dateEcheance: invoice.date_echeance,
      montantHtCentimes: invoice.montant_ht_centimes,
      montantTvaCentimes: invoice.montant_tva_centimes,
      montantTtcCentimes: invoice.montant_ttc_centimes,
      tauxTva: 20.0,
      emetteur,
      destinataire: {
        ...destinataire,
        siret: siretDestinataire,
      },
      prestation: {
        description: `Mise à disposition salle/équipement — Réservation ${invoice.reservation_reference}`,
        referenceReservation: invoice.reservation_reference,
        titreEvenement: invoice.reservation_titre_evenement,
      },
    };

    const xmlFacturx = generateFacturxXml(facturxData);

    // 2. Résolution des identifiants internes Chorus Pro (idStructureCPP, idUtilisateurCourant, RIB)
    const resolvedIds = await this.resolveChorusProIdentifiers(config);
    const idFournisseurFinal = resolvedIds.idStructureCpp || emetteur.siret;

    // 3. Préparation du payload de soumission Chorus Pro
    const htEuros = Number((invoice.montant_ht_centimes / 100).toFixed(2));
    const tvaEuros = Number((invoice.montant_tva_centimes / 100).toFixed(2));
    const ttcEuros = Number((invoice.montant_ttc_centimes / 100).toFixed(2));

    const soumettreParams: ChorusProSoumettreParams = {
      modeDepot: 'SAISIE_API',
      idUtilisateurCourant: resolvedIds.idUtilisateurCourant,
      numeroFactureSaisi: invoice.reference,
      dateFacture: invoice.date_emission,
      cadreDeFacturation: {
        codeCadreFacturation: 'A1_FACTURE_FOURNISSEUR',
      },
      destinataire: {
        codeDestinataire: siretDestinataire,
        codeServiceExecutant: options?.codeServiceExecutant?.trim() || undefined,
      },
      fournisseur: {
        idFournisseur: idFournisseurFinal,
        codeCoordonneesBancairesFournisseur: resolvedIds.codeCoordonneesBancairesFournisseur,
      },
      references: {
        deviseFacture: 'EUR',
        typeFacture: invoice.type_facture === 'AVOIR' ? 'AVOIR' : 'FACTURE',
        typeTva: 'TVA_SUR_DEBIT',
        modePaiement: 'VIREMENT',
      },
      lignePoste: [
        {
          lignePosteNumero: 1,
          lignePosteDenomination: `Location municipale — ${invoice.reservation_titre_evenement}`,
          lignePosteQuantite: 1,
          lignePosteUnite: 'C62',
          lignePosteMontantUnitaireHT: htEuros,
          lignePosteTauxTva: 'TVA20',
          lignePosteMontantHT: htEuros,
        },
      ],
      ligneTva: [
        {
          ligneTvaTaux: 'TVA20',
          ligneTvaMontantBaseHtParTaux: htEuros,
          ligneTvaMontantTvaParTaux: tvaEuros,
        },
      ],
      montantTotal: {
        montantHtTotal: htEuros,
        montantTVA: tvaEuros,
        montantTtcTotal: ttcEuros,
        montantAPayer: ttcEuros,
      },
      commentaire:
        options?.commentaire || `Transmission automatique PubliLoc - Facture ${invoice.reference}`,
    };

    logger.info('Dépôt de la facture auprès de Chorus Pro', {
      correlationId: options?.correlationId,
      context: 'ChorusProService.transmitInvoice',
      meta: {
        invoiceId,
        reference: invoice.reference,
        siretDestinataire,
        montantTtc: ttcEuros,
      },
    });

    // 3. Appel de dépôt Chorus Pro via le client PISTE
    const response = await this.client.soumettreFacture(soumettreParams, config);

    const isSuccess = response.codeRetour === 0;
    const statut: ChorusProInvoiceStatus = isSuccess ? 'DEPOSEE' : 'REJETEE';
    const identifiantCpp = response.identifiantFactureCPP
      ? String(response.identifiantFactureCPP)
      : null;
    const motifRejet = !isSuccess
      ? response.libelle ||
        (response.erreurs && response.erreurs[0]?.message) ||
        `Rejet Chorus Pro (Code ${response.codeRetour})`
      : null;

    const dateDepot = isSuccess ? new Date() : null;

    // 4. Enregistrement en base de données
    const transmission = await this.repo.createTransmission({
      invoiceId,
      numeroFacture: invoice.reference,
      identifiantFactureCpp: identifiantCpp,
      statut,
      motifRejet,
      codeRetourChorus: String(response.codeRetour),
      xmlFacturx,
      reponseBrute: response as unknown as Record<string, unknown>,
      transmisParUserId: user.sub,
      dateDepot,
    });

    // Mise à jour de l'état synthétique sur la facture
    await this.repo.updateInvoiceChorusStatus(invoiceId, statut, identifiantCpp, dateDepot);

    return this.mapToDto(transmission);
  }

  /**
   * Synchronisation du statut auprès de Chorus Pro
   */
  async syncInvoiceStatus(
    invoiceId: string,
    user: JwtUserPayload,
    options?: { correlationId?: string },
  ): Promise<ChorusProTransmissionDto> {
    const config = await this.getActiveChorusProConfig();

    const latest = await this.repo.getLatestTransmissionByInvoiceId(invoiceId);
    if (!latest) {
      throw new NotFoundError(
        `Aucune transmission Chorus Pro n'a été trouvée pour la facture [${invoiceId}].`,
      );
    }

    if (!latest.identifiant_facture_cpp) {
      throw new BadRequestError(
        `Impossible de synchroniser le statut : la transmission n'a pas reçu d'identifiant Chorus Pro (statut actuel : ${latest.statut}).`,
      );
    }

    logger.info('Interrogation du statut de la facture sur Chorus Pro', {
      correlationId: options?.correlationId,
      context: 'ChorusProService.syncInvoiceStatus',
      meta: {
        invoiceId,
        identifiantFactureCpp: latest.identifiant_facture_cpp,
      },
    });

    const consultResp = await this.client.consulterFacture(latest.identifiant_facture_cpp, config);

    let newStatus: ChorusProInvoiceStatus = latest.statut;
    let motifRejet = latest.motif_rejet;

    if (consultResp.statutFacture) {
      const sf = consultResp.statutFacture.toUpperCase();
      if (sf.includes('REJET')) newStatus = 'REJETEE';
      else if (sf.includes('REFUS')) newStatus = 'REFUSEE';
      else if (sf.includes('SUSP')) newStatus = 'SUSPENDUE';
      else if (sf.includes('MISE_A_DISPOSITION') || sf.includes('ACHEMINEE'))
        newStatus = 'MISE_A_DISPOSITION';
      else if (sf.includes('VALID') || sf.includes('SERVICE_FAIT')) newStatus = 'VALIDEE';
      else if (sf.includes('MANDAT')) newStatus = 'MANDATEE';
      else if (sf.includes('PAYEE') || sf.includes('PAIEMENT')) newStatus = 'PAYEE';
      else if (sf.includes('DEPOSE')) newStatus = 'DEPOSEE';
    }

    if (consultResp.motifRejet) {
      motifRejet = consultResp.motifRejet;
    }

    const updated = await this.repo.updateTransmission(latest.id, {
      statut: newStatus,
      motifRejet,
      codeRetourChorus: String(consultResp.codeRetour),
      reponseBrute: consultResp as unknown as Record<string, unknown>,
      derniereSynchroAt: new Date(),
    });

    await this.repo.updateInvoiceChorusStatus(
      invoiceId,
      newStatus,
      latest.identifiant_facture_cpp,
      latest.date_depot,
    );

    return this.mapToDto(updated || latest);
  }

  /**
   * Consultation du statut et de l'historique d'une facture
   */
  async getInvoiceChorusStatus(
    invoiceId: string,
    user: JwtUserPayload,
  ): Promise<{
    statutActuel: ChorusProInvoiceStatus | null;
    statutLibelle: string;
    derniereTransmission: ChorusProTransmissionDto | null;
    historique: ChorusProTransmissionDto[];
  }> {
    const invoice = await this.invoicesRepo.getInvoiceById(invoiceId);
    if (!invoice) {
      throw new NotFoundError(`La facture [${invoiceId}] est introuvable.`);
    }

    // Contrôle d'accès RBAC : réservé aux gestionnaires/administrateurs ou usager titulaire
    if (user.role === USER_ROLES.CITOYEN && invoice.reservation_user_id !== user.sub) {
      throw new ForbiddenError(
        "Accès refusé : vous n'êtes pas autorisé à consulter cette facture.",
      );
    }

    const transmissions = await this.repo.getAllTransmissionsByInvoiceId(invoiceId);
    const dtos = transmissions.map(t => this.mapToDto(t));
    const latest = dtos[0] || null;

    const statutActuel =
      (invoice.chorus_pro_statut as ChorusProInvoiceStatus) || (latest ? latest.statut : null);
    const statutLibelle = statutActuel ? CHORUS_PRO_STATUS_LABELS[statutActuel] : 'Non transmise';

    return {
      statutActuel,
      statutLibelle,
      derniereTransmission: latest,
      historique: dtos,
    };
  }

  /**
   * Récupère le XML Factur-X généré pour une facture
   */
  async getInvoiceFacturxXml(
    invoiceId: string,
    user: JwtUserPayload,
  ): Promise<{ reference: string; xml: string }> {
    const invoice = await this.invoicesRepo.getInvoiceById(invoiceId);
    if (!invoice) {
      throw new NotFoundError(`La facture [${invoiceId}] est introuvable.`);
    }

    if (user.role === USER_ROLES.CITOYEN && invoice.reservation_user_id !== user.sub) {
      throw new ForbiddenError('Accès refusé.');
    }

    const latest = await this.repo.getLatestTransmissionByInvoiceId(invoiceId);
    if (latest && latest.xml_facturx) {
      return { reference: invoice.reference, xml: latest.xml_facturx };
    }

    // Si pas encore transmis, générer le XML à la volée pour consultation (champ non secret siret uniquement)
    const configRes = await query<{ siret: string | null }>(
      `SELECT configuration->>'siret' as siret FROM pdp_providers WHERE code = 'CHORUS_PRO';`,
    );
    const config = {
      siret: configRes.rows[0]?.siret || '21380193100018',
    } as ChorusProConfig;

    const emetteur = await this.getEmetteurData(config);
    const destinataire = await this.getDestinataireData(invoice.reservation_user_id);

    const xml = generateFacturxXml({
      reference: invoice.reference,
      typeFacture: invoice.type_facture,
      dateEmission: invoice.date_emission,
      dateEcheance: invoice.date_echeance,
      montantHtCentimes: invoice.montant_ht_centimes,
      montantTvaCentimes: invoice.montant_tva_centimes,
      montantTtcCentimes: invoice.montant_ttc_centimes,
      tauxTva: 20.0,
      emetteur,
      destinataire,
      prestation: {
        description: `Mise à disposition équipement/salle — Réservation ${invoice.reservation_reference}`,
        referenceReservation: invoice.reservation_reference,
        titreEvenement: invoice.reservation_titre_evenement,
      },
    });

    return { reference: invoice.reference, xml };
  }

  private mapToDto(entity: any): ChorusProTransmissionDto {
    const statut = entity.statut as ChorusProInvoiceStatus;
    return {
      id: entity.id,
      invoiceId: entity.invoice_id,
      numeroFacture: entity.numero_facture,
      identifiantFactureCpp: entity.identifiant_facture_cpp || null,
      statut,
      statutLibelle: CHORUS_PRO_STATUS_LABELS[statut] || statut,
      motifRejet: entity.motif_rejet || null,
      codeRetourChorus: entity.code_retour_chorus || null,
      hasXml: Boolean(entity.xml_facturx),
      dateDepot: entity.date_depot ? new Date(entity.date_depot).toISOString() : null,
      derniereSynchroAt: entity.derniere_synchro_at
        ? new Date(entity.derniere_synchro_at).toISOString()
        : null,
      createdAt: new Date(entity.created_at).toISOString(),
      updatedAt: new Date(entity.updated_at).toISOString(),
    };
  }
}

export const chorusProService = new ChorusProService();
