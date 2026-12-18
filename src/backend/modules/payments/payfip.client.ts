/**
 * =============================================================================
 * PubliLoc — Client Technique PayFiP (DGFiP)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Source officielle : Guide de mise en œuvre PayFiP Régie Web_service /
 *                     Cahier des charges TIPI DGFiP
 *
 * Web service SOAP : PaiementSecuriseService
 * Espace de noms : http://securite.service.tpa.cp.finances.gouv.fr/services/mas_securite/contrat_paiement_securise/PaiementSecuriseService
 *
 * Endpoints officiels DGFiP :
 * - Test / Sandbox : https://tipi.budget.gouv.fr/tpa/services/securite
 * - Production     : https://www.payfip.gouv.fr/tpa/services/securite
 *
 * Portails de redirection usager (GUI) :
 * - Test / Sandbox : https://tipi.budget.gouv.fr/tpa/paiementws.web?idop={idOp}
 * - Production     : https://www.payfip.gouv.fr/tpa/paiementws.web?idop={idOp}
 * =============================================================================
 */

import {
  IPayfipClient,
  PayfipCreerPaiementParams,
  PayfipCreerPaiementResult,
  PayfipDetailPaiementParams,
  PayfipDetailPaiementResult,
} from './payfip.types';

export type { IPayfipClient };
import { PayfipNetworkError, PayfipSoapFaultError, PayfipError } from './payfip.errors';
import { logger } from '../../utils/logger';

function escapeXml(unsafe: string | number | undefined | null): string {
  if (unsafe === undefined || unsafe === null) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractXmlTag(xml: string, tagName: string): string | null {
  const regex = new RegExp(
    `<(?:[\\w-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tagName}>`,
    'i',
  );
  const match = xml.match(regex);
  return match ? match[1].trim() : null;
}

export class PayfipClient implements IPayfipClient {
  // Endpoints SOAP Web Service DGFiP
  public readonly endpointTest = 'https://tipi.budget.gouv.fr/tpa/services/securite';
  public readonly endpointProd = 'https://www.payfip.gouv.fr/tpa/services/securite';

  // Portails de redirection usager
  public readonly redirectBaseTest = 'https://tipi.budget.gouv.fr/tpa/paiementws.web';
  public readonly redirectBaseProd = 'https://www.payfip.gouv.fr/tpa/paiementws.web';

  public readonly targetNamespace =
    'http://securite.service.tpa.cp.finances.gouv.fr/services/mas_securite/contrat_paiement_securise/PaiementSecuriseService';

  /**
   * Envoi d'une requête SOAP 1.1 au serveur DGFiP
   */
  private async sendSoapRequest(
    endpoint: string,
    soapAction: string,
    soapBodyXml: string,
  ): Promise<string> {
    const envelope = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="${this.targetNamespace}">
  <soapenv:Header/>
  <soapenv:Body>
    ${soapBodyXml}
  </soapenv:Body>
</soapenv:Envelope>`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: `"${soapAction}"`,
        },
        body: envelope,
      });
    } catch (err: any) {
      throw new PayfipNetworkError(err?.message || 'Erreur réseau inconnue', err);
    }

    const responseText = await response.text();

    // Gestion des fautes SOAP
    const faultString = extractXmlTag(responseText, 'faultstring');
    const faultCode = extractXmlTag(responseText, 'faultcode');
    if (faultString) {
      const codeFonctionnel =
        extractXmlTag(responseText, 'code') ||
        extractXmlTag(responseText, 'codeErreur') ||
        faultCode ||
        undefined;

      logger.warn('Faute SOAP retournée par PayFiP', {
        context: 'PayfipClient.sendSoapRequest',
        meta: { faultCode, faultString, codeFonctionnel },
      });

      throw new PayfipSoapFaultError(faultString, codeFonctionnel, {
        faultCode,
        responseXml: responseText,
      });
    }

    if (!response.ok) {
      throw new PayfipError(
        `Réponse HTTP ${response.status} de PayFiP : ${responseText.slice(0, 300)}`,
        response.status as any,
        'PAYFIP_HTTP_ERROR',
        undefined,
        { status: response.status, responseText },
      );
    }

    return responseText;
  }

  /**
   * 1. Appel SOAP creerPaiementSecurise
   * Délivre l'idOp officiel retourné par la DGFiP
   */
  async creerPaiementSecurise(
    params: PayfipCreerPaiementParams,
  ): Promise<PayfipCreerPaiementResult> {
    const isProd = params.mode === 'PRODUCTION';
    const endpoint = isProd ? this.endpointProd : this.endpointTest;
    const redirectBase = isProd ? this.redirectBaseProd : this.redirectBaseTest;

    logger.info('Appel SOAP PayFiP creerPaiementSecurise', {
      context: 'PayfipClient.creerPaiementSecurise',
      meta: {
        endpoint,
        numcli: params.numcli,
        exer: params.exer,
        refdet: params.refdet,
        montantCentimes: params.montant,
        mode: params.mode,
        saisie: params.saisie,
      },
    });

    const urlRedirect = params.urlredirect || params.urlcli || '';
    const objet = params.objet || `Facture ${params.refdet}`;

    const bodyXml = `<tns:creerPaiementSecurise>
      <numcli>${escapeXml(params.numcli)}</numcli>
      <exer>${escapeXml(params.exer)}</exer>
      <refdet>${escapeXml(params.refdet)}</refdet>
      <objet>${escapeXml(objet)}</objet>
      <montant>${escapeXml(params.montant)}</montant>
      <mel>${escapeXml(params.mel)}</mel>
      <urlnotif>${escapeXml(params.urlnotif)}</urlnotif>
      <urlredirect>${escapeXml(urlRedirect)}</urlredirect>
      <saisie>${escapeXml(params.saisie)}</saisie>
    </tns:creerPaiementSecurise>`;

    const responseXml = await this.sendSoapRequest(endpoint, '', bodyXml);

    // Extraction de l'idOp dans la réponse SOAP
    const idOp =
      extractXmlTag(responseXml, 'idop') ||
      extractXmlTag(responseXml, 'idOp') ||
      extractXmlTag(responseXml, 'IdOp');

    if (!idOp) {
      throw new PayfipError(
        "La réponse PayFiP ne contient aucun identifiant d'opération (idOp).",
        undefined,
        'PAYFIP_MISSING_IDOP',
        undefined,
        { responseXml },
      );
    }

    const redirectUrl = `${redirectBase}?idop=${encodeURIComponent(idOp)}`;

    return {
      idOp,
      redirectUrl,
    };
  }

  /**
   * 2. Appel SOAP recupererDetailPaiementSecurise
   * Interroge PayFiP pour obtenir le résultat certifié de la transaction
   */
  async recupererDetailPaiementSecurise(
    params: PayfipDetailPaiementParams,
  ): Promise<PayfipDetailPaiementResult> {
    const isProd = params.mode === 'PRODUCTION';
    const endpoint = isProd ? this.endpointProd : this.endpointTest;

    logger.info('Appel SOAP PayFiP recupererDetailPaiementSecurise', {
      context: 'PayfipClient.recupererDetailPaiementSecurise',
      meta: {
        idOp: params.idOp,
        numcli: params.numcli,
        mode: params.mode,
      },
    });

    const numcliTag = params.numcli ? `<numcli>${escapeXml(params.numcli)}</numcli>` : '';

    const bodyXml = `<tns:recupererDetailPaiementSecurise>
      <idOp>${escapeXml(params.idOp)}</idOp>
      ${numcliTag}
    </tns:recupererDetailPaiementSecurise>`;

    const responseXml = await this.sendSoapRequest(endpoint, '', bodyXml);

    // Extraction des champs de résultat
    const resultat =
      extractXmlTag(responseXml, 'resultrans') ||
      extractXmlTag(responseXml, 'resultat') ||
      extractXmlTag(responseXml, 'res') ||
      '';

    const montantStr = extractXmlTag(responseXml, 'montant');
    const montant = montantStr ? parseInt(montantStr, 10) : undefined;
    const refdet = extractXmlTag(responseXml, 'refdet') || undefined;
    const numcli = extractXmlTag(responseXml, 'numcli') || undefined;

    return {
      idOp: params.idOp,
      resultat: resultat.toUpperCase(),
      montant,
      refdet,
      numcli,
      rawResponse: responseXml,
    };
  }
}

export const payfipClient = new PayfipClient();
