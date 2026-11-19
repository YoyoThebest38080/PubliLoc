/**
 * =============================================================================
 * PubliLoc — Module Chorus Pro / PISTE (Générateur Factur-X / CII)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Norme européenne sémantique EN 16931-1:2017
 * - Syntaxe UN/CEFACT Cross Industry Invoice (CII) 16931 D16B / Factur-X profil BASIC
 * - Réutilisation exacte des montants HT/TVA/TTC de la facture PubliLoc sans dérive de calcul
 * - Spécifications officielles communaute.chorus-pro.gouv.fr pour le dépôt électronique
 * =============================================================================
 */

import { FacturxInvoiceData } from './chorus-pro.types';

function escapeXml(unsafe: string | null | undefined): string {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatDate102(dateStr: string): string {
  // Input: YYYY-MM-DD -> Output: YYYYMMDD
  return dateStr.replace(/[^0-9]/g, '').slice(0, 8);
}

function centimesToEurosString(centimes: number): string {
  return (centimes / 100).toFixed(2);
}

/**
 * Génère le document XML Factur-X / CII conforme à la norme EN 16931
 */
export function generateFacturxXml(data: FacturxInvoiceData): string {
  const isAvoir = data.typeFacture === 'AVOIR';
  const typeCode = isAvoir ? '381' : '380'; // 380 = Facture commerciale, 381 = Avoir (Note de crédit)

  const issueDate102 = formatDate102(data.dateEmission);
  const dueDate102 = formatDate102(data.dateEcheance);

  const htEuros = centimesToEurosString(data.montantHtCentimes);
  const tvaEuros = centimesToEurosString(data.montantTvaCentimes);
  const ttcEuros = centimesToEurosString(data.montantTtcCentimes);
  const tauxTva = (data.tauxTva || 20).toFixed(2);

  const buyerName =
    data.destinataire.organisationNom ||
    `${data.destinataire.prenom || ''} ${data.destinataire.nom}`.trim() ||
    data.destinataire.nom;

  const buyerSiretBlock = data.destinataire.siret
    ? `
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">${escapeXml(data.destinataire.siret)}</ram:ID>
        </ram:SpecifiedLegalOrganization>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
  xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"
  xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
  xmlns:xs="http://www.w3.org/2001/XMLSchema"
  xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${escapeXml(data.reference)}</ram:ID>
    <ram:TypeCode>${typeCode}</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">${issueDate102}</udt:DateTimeString>
    </ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>1</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>${escapeXml(data.prestation.description || 'Prestation mise à disposition équipement / salle municipale')}</ram:Name>
        <ram:Description>${escapeXml(`${data.prestation.titreEvenement} (Réf. Réservation ${data.prestation.referenceReservation})`)}</ram:Description>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${htEuros}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="C62">1.0000</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>S</ram:CategoryCode>
          <ram:RateApplicablePercent>${tauxTva}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${htEuros}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>
    <ram:ApplicableHeaderTradeAgreement>
      <ram:SellerTradeParty>
        <ram:Name>${escapeXml(data.emetteur.nom)}</ram:Name>
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">${escapeXml(data.emetteur.siret)}</ram:ID>
        </ram:SpecifiedLegalOrganization>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${escapeXml(data.emetteur.codePostal)}</ram:PostcodeCode>
          <ram:LineOne>${escapeXml(data.emetteur.adresse)}</ram:LineOne>
          <ram:CityName>${escapeXml(data.emetteur.ville)}</ram:CityName>
          <ram:CountryID>${escapeXml(data.emetteur.paysCode || 'FR')}</ram:CountryID>
        </ram:PostalTradeAddress>
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${escapeXml(buyerName)}</ram:Name>${buyerSiretBlock}
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${escapeXml(data.destinataire.codePostal)}</ram:PostcodeCode>
          <ram:LineOne>${escapeXml(data.destinataire.adresse)}</ram:LineOne>
          <ram:CityName>${escapeXml(data.destinataire.ville)}</ram:CityName>
          <ram:CountryID>${escapeXml(data.destinataire.paysCode || 'FR')}</ram:CountryID>
        </ram:PostalTradeAddress>
        <ram:DefinedTradeContact>
          <ram:EmailURIUniversalCommunication>
            <ram:URIID>${escapeXml(data.destinataire.email)}</ram:URIID>
          </ram:EmailURIUniversalCommunication>
        </ram:DefinedTradeContact>
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>
      <ram:ActualDeliverySupplyChainEvent>
        <ram:OccurrenceDateTime>
          <udt:DateTimeString format="102">${issueDate102}</udt:DateTimeString>
        </ram:OccurrenceDateTime>
      </ram:ActualDeliverySupplyChainEvent>
    </ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${tvaEuros}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:BasisAmount>${htEuros}</ram:BasisAmount>
        <ram:CategoryCode>S</ram:CategoryCode>
        <ram:RateApplicablePercent>${tauxTva}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      <ram:SpecifiedTradePaymentTerms>
        <ram:DueDateDateTime>
          <udt:DateTimeString format="102">${dueDate102}</udt:DateTimeString>
        </ram:DueDateDateTime>
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${htEuros}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${htEuros}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${tvaEuros}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${ttcEuros}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${ttcEuros}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`.trim();
}
