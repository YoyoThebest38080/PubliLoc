/**
 * =============================================================================
 * PubliLoc — Module Chorus Pro / PISTE (Client HTTP API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Authentification PISTE OAuth2 (client_id / client_secret)
 * - Authentification compte technique Chorus Pro (en-tête cpro-account base64)
 * - Endpoints officiels communaute.chorus-pro.gouv.fr :
 *   - /cpro/factures/v1/soumettre
 *   - /cpro/factures/v1/consulter/fournisseur
 *   - /cpro/structures/v1/rechercher
 *   - /cpro/utilisateurs/v1/monCompte/recuperer/rattachements
 *   - /cpro/transverses/v1/recuperer/coordbanc/valides
 *
 * AUCUNE SIMULATION NI COURT-CIRCUIT DANS LE CODE DE PRODUCTION :
 * Tous les flux transitent réellement via fetch() HTTP. Les tests injectent un faux
 * client implémentant IPisteChorusClient ou mockent fetch.
 * =============================================================================
 */

import {
  ChorusProSoumettreParams,
  ChorusProSoumettreResponse,
  ChorusProConsulterResponse,
  ChorusProRechercherStructureResponse,
  ChorusProRattachementsResponse,
  ChorusProCoordBancairesResponse,
} from './chorus-pro.types';
import { ChorusProConfig } from '../pdp-providers/pdp-providers.validation';
import { logger } from '../../utils/logger';

export interface IPisteChorusClient {
  getOAuthToken(config: ChorusProConfig): Promise<string>;
  soumettreFacture(
    params: ChorusProSoumettreParams,
    config: ChorusProConfig
  ): Promise<ChorusProSoumettreResponse>;
  consulterFacture(
    identifiantFactureCPP: string | number,
    config: ChorusProConfig
  ): Promise<ChorusProConsulterResponse>;
  rechercherStructure(
    siret: string,
    config: ChorusProConfig
  ): Promise<ChorusProRechercherStructureResponse>;
  recupererRattachements(
    config: ChorusProConfig
  ): Promise<ChorusProRattachementsResponse>;
  recupererCoordonneesBancaires(
    idStructure: number,
    config: ChorusProConfig
  ): Promise<ChorusProCoordBancairesResponse>;
}

export class PisteChorusClient implements IPisteChorusClient {
  private tokenCache: {
    token: string;
    expiresAt: number;
    clientId: string;
  } | null = null;

  /**
   * Obtention ou réutilisation d'un jeton d'accès OAuth2 PISTE
   */
  async getOAuthToken(config: ChorusProConfig): Promise<string> {
    const now = Date.now();
    if (
      this.tokenCache &&
      this.tokenCache.clientId === config.clientId &&
      this.tokenCache.expiresAt > now + 60000 // 1 min buffer
    ) {
      return this.tokenCache.token;
    }

    const isSandbox = config.environnement === 'sandbox';
    const oauthBase = isSandbox
      ? 'https://sandbox-oauth.piste.gouv.fr/api/oauth/token'
      : 'https://oauth.piste.gouv.fr/api/oauth/token';

    const bodyParams = new URLSearchParams();
    bodyParams.append('grant_type', 'client_credentials');
    bodyParams.append('client_id', config.clientId);
    bodyParams.append('client_secret', config.clientSecret);
    bodyParams.append('scope', 'openid');

    logger.info('Demande de jeton OAuth2 PISTE', {
      context: 'PisteChorusClient.getOAuthToken',
      meta: { environnement: config.environnement },
    });

    const resp = await fetch(oauthBase, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: bodyParams.toString(),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      logger.error('Échec authentification PISTE OAuth2', {
        context: 'PisteChorusClient.getOAuthToken',
        meta: { status: resp.status, body: errText },
      });
      throw new Error(
        `Authentification PISTE échouée (${resp.status}): ${errText || 'Identifiants PISTE invalides'}`
      );
    }

    const data = (await resp.json()) as { access_token: string; expires_in?: number };
    const expiresInMs = (data.expires_in || 3600) * 1000;

    this.tokenCache = {
      token: data.access_token,
      expiresAt: now + expiresInMs,
      clientId: config.clientId,
    };

    return data.access_token;
  }

  /**
   * Construction de l'en-tête technique cpro-account
   */
  public getCproAccountHeader(config: ChorusProConfig): string {
    return Buffer.from(
      `${config.identifiantTechnique}:${config.motDePasseTechnique}`
    ).toString('base64');
  }

  /**
   * Base URL pour les API Chorus Pro
   */
  private getApiBaseUrl(config: ChorusProConfig): string {
    return config.environnement === 'sandbox'
      ? 'https://sandbox-api.piste.gouv.fr/cpro'
      : 'https://api.piste.gouv.fr/cpro';
  }

  /**
   * Soumission d'une facture à Chorus Pro
   */
  async soumettreFacture(
    params: ChorusProSoumettreParams,
    config: ChorusProConfig
  ): Promise<ChorusProSoumettreResponse> {
    const url = `${this.getApiBaseUrl(config)}/factures/v1/soumettre`;
    const token = await this.getOAuthToken(config);
    const cproHeader = this.getCproAccountHeader(config);

    logger.info('Appel réel HTTP PISTE soumettreFacture', {
      context: 'PisteChorusClient.soumettreFacture',
      meta: {
        numeroFacture: params.numeroFactureSaisi,
        environnement: config.environnement,
        destinataire: params.destinataire.codeDestinataire,
        idFournisseur: params.fournisseur.idFournisseur,
        idUtilisateurCourant: params.idUtilisateurCourant,
      },
    });

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'cpro-account': cproHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });

    const resJson = (await resp.json().catch(() => ({}))) as ChorusProSoumettreResponse;

    if (!resp.ok && resJson.codeRetour === undefined) {
      return {
        codeRetour: resp.status,
        libelle: `Erreur HTTP PISTE/Chorus Pro (${resp.status})`,
      };
    }

    return resJson;
  }

  /**
   * Consultation du statut d'une facture sur Chorus Pro
   */
  async consulterFacture(
    identifiantFactureCPP: string | number,
    config: ChorusProConfig
  ): Promise<ChorusProConsulterResponse> {
    const url = `${this.getApiBaseUrl(config)}/factures/v1/consulter/fournisseur`;
    const token = await this.getOAuthToken(config);
    const cproHeader = this.getCproAccountHeader(config);

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'cpro-account': cproHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        identifiantFactureCPP: Number(identifiantFactureCPP) || identifiantFactureCPP,
      }),
    });

    return (await resp.json().catch(() => ({
      codeRetour: resp.status,
      libelle: `Erreur HTTP ${resp.status}`,
    }))) as ChorusProConsulterResponse;
  }

  /**
   * Recherche d'une structure par SIRET pour obtenir idStructureCPP
   */
  async rechercherStructure(
    siret: string,
    config: ChorusProConfig
  ): Promise<ChorusProRechercherStructureResponse> {
    const url = `${this.getApiBaseUrl(config)}/structures/v1/rechercher`;
    const token = await this.getOAuthToken(config);
    const cproHeader = this.getCproAccountHeader(config);

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'cpro-account': cproHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structure: {
          identifiantStructure: siret.trim(),
          typeIdentifiantStructure: 'SIRET',
        },
      }),
    });

    return (await resp.json().catch(() => ({
      codeRetour: resp.status,
      libelle: `Erreur HTTP ${resp.status}`,
    }))) as ChorusProRechercherStructureResponse;
  }

  /**
   * Récupération des rattachements de l'utilisateur technique pour obtenir idUtilisateurCourant
   */
  async recupererRattachements(
    config: ChorusProConfig
  ): Promise<ChorusProRattachementsResponse> {
    const url = `${this.getApiBaseUrl(config)}/utilisateurs/v1/monCompte/recuperer/rattachements`;
    const token = await this.getOAuthToken(config);
    const cproHeader = this.getCproAccountHeader(config);

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'cpro-account': cproHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    return (await resp.json().catch(() => ({
      codeRetour: resp.status,
      libelle: `Erreur HTTP ${resp.status}`,
    }))) as ChorusProRattachementsResponse;
  }

  /**
   * Récupération des coordonnées bancaires valides d'une structure
   */
  async recupererCoordonneesBancaires(
    idStructure: number,
    config: ChorusProConfig
  ): Promise<ChorusProCoordBancairesResponse> {
    const url = `${this.getApiBaseUrl(config)}/transverses/v1/recuperer/coordbanc/valides`;
    const token = await this.getOAuthToken(config);
    const cproHeader = this.getCproAccountHeader(config);

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'cpro-account': cproHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        idStructure,
      }),
    });

    return (await resp.json().catch(() => ({
      codeRetour: resp.status,
      libelle: `Erreur HTTP ${resp.status}`,
    }))) as ChorusProCoordBancairesResponse;
  }
}

export const pisteChorusClient = new PisteChorusClient();
