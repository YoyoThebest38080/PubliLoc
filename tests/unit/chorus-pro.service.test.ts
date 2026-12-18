/**
 * =============================================================================
 * Tests Unitaires : Module Transmission Chorus Pro (Factur-X / PISTE)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Périmètre de test :
 * 1. Génération du document XML Factur-X / CII conforme EN 16931
 * 2. Contrôle des règles de transmission (configuration PDP, facture annulée)
 * 3. Utilisation d'un faux client IPisteChorusClient pour le service (succès et rejets)
 * 4. Test du vrai client PisteChorusClient avec fetch mocké (URL, en-têtes Authorization,
 *    cpro-account base64(login:password), et traitement des réponses d'erreur)
 * 5. Résolution des identifiants (rechercheStructure, recupererRattachements, coordbanc)
 * 6. Valide la liste des statuts et libellés du cycle de vie Chorus Pro
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { generateFacturxXml } from '../../src/backend/modules/chorus-pro/facturx-generator';
import { ChorusProService } from '../../src/backend/modules/chorus-pro/chorus-pro.service';
import {
  IChorusProRepository,
  ChorusProTransmissionEntity,
} from '../../src/backend/modules/chorus-pro/chorus-pro.repository';
import {
  IPisteChorusClient,
  PisteChorusClient,
} from '../../src/backend/modules/chorus-pro/piste-client';
import {
  IInvoicesRepository,
  InvoiceWithDetails,
} from '../../src/backend/modules/invoices/invoices.types';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import {
  CHORUS_PRO_STATUSES,
  ChorusProSoumettreParams,
  ChorusProSoumettreResponse,
  ChorusProConsulterResponse,
} from '../../src/backend/modules/chorus-pro/chorus-pro.types';
import { ChorusProConfig } from '../../src/backend/modules/pdp-providers/pdp-providers.validation';

// Faux client Chorus Pro pour tests unitaires de service
class FakePisteChorusClient implements IPisteChorusClient {
  public soumettreCalls: ChorusProSoumettreParams[] = [];
  public nextSoumettreResponse: ChorusProSoumettreResponse = {
    codeRetour: 0,
    libelle: 'Facture soumise avec succès sur la plateforme Chorus Pro',
    identifiantFactureCPP: 'CPP-2026-UNIT-001',
    numeroFacture: 'FAC-2026-000042',
    dateDepot: new Date().toISOString(),
  };

  async getOAuthToken(config: ChorusProConfig): Promise<string> {
    return 'fake_oauth_token_piste';
  }

  async soumettreFacture(
    params: ChorusProSoumettreParams,
    config: ChorusProConfig,
  ): Promise<ChorusProSoumettreResponse> {
    this.soumettreCalls.push(params);
    return this.nextSoumettreResponse;
  }

  async consulterFacture(
    identifiantFactureCPP: string | number,
    config: ChorusProConfig,
  ): Promise<ChorusProConsulterResponse> {
    return {
      codeRetour: 0,
      libelle: 'Consultation réussie',
      identifiantFactureCPP,
      statutFacture: 'MISE_A_DISPOSITION',
      datePassageStatut: new Date().toISOString(),
    };
  }

  async rechercherStructure(siret: string, config: ChorusProConfig) {
    return {
      codeRetour: 0,
      libelle: 'Structure trouvée',
      listeStructures: [
        {
          idStructureCPP: 849757,
          identifiantStructure: siret,
          denominationSociale: "Commune de L'Isle-d'Abeau",
        },
      ],
    };
  }

  async recupererRattachements(config: ChorusProConfig) {
    return {
      codeRetour: 0,
      libelle: 'Utilisateur rattaché',
      idUtilisateurCourant: 12345,
      listeRattachements: [
        {
          idStructureCPP: 849757,
          idUtilisateur: 12345,
        },
      ],
    };
  }

  async recupererCoordonneesBancaires(idStructure: number, config: ChorusProConfig) {
    return {
      codeRetour: 0,
      libelle: 'RIB trouvé',
      listeCoordonneesBancaires: [
        {
          codeCoordonneesBancaires: 'RIB-TRESOR-01',
          iban: 'FR7630001007941234567890185',
        },
      ],
    };
  }
}

describe('Chorus Pro & Factur-X Unit Tests', () => {
  const sampleFacturxData = {
    reference: 'FAC-2026-000042',
    typeFacture: 'SOLDE' as const,
    dateEmission: '2026-10-05',
    dateEcheance: '2026-11-05',
    montantHtCentimes: 10000,
    montantTvaCentimes: 2000,
    montantTtcCentimes: 12000,
    tauxTva: 20.0,
    emetteur: {
      nom: "Mairie de L'Isle-d'Abeau",
      siret: '21380193100018',
      adresse: '12 rue de l’Hôtel de Ville',
      codePostal: '38080',
      ville: "L'Isle-d'Abeau",
      paysCode: 'FR',
    },
    destinataire: {
      nom: 'Dupont',
      prenom: 'Jean',
      organisationNom: 'Société Exemple SARL',
      siret: '12345678900012',
      adresse: '5 rue des Lilas',
      codePostal: '38080',
      ville: "L'Isle-d'Abeau",
      email: 'jean.dupont@exemple.fr',
      paysCode: 'FR',
    },
    prestation: {
      description: 'Mise à disposition salle polyvalente',
      referenceReservation: 'RES-2026-001',
      titreEvenement: 'Séminaire annuel 2026',
    },
  };

  it('1. Génère un document XML Factur-X / CII conforme à la norme EN 16931', () => {
    const xml = generateFacturxXml(sampleFacturxData);

    assert.ok(
      xml.includes('<?xml version="1.0" encoding="UTF-8"?>'),
      'Doit contenir la déclaration XML',
    );
    assert.ok(
      xml.includes('rsm:CrossIndustryInvoice'),
      'Doit utiliser la racine CrossIndustryInvoice CII',
    );
    assert.ok(
      xml.includes('urn:cen.eu:en16931:2017'),
      'Doit déclarer la conformité à la norme européenne EN 16931',
    );
    assert.ok(
      xml.includes('<ram:ID>FAC-2026-000042</ram:ID>'),
      'Doit reporter la référence exacte de facture',
    );
    assert.ok(
      xml.includes('<ram:TypeCode>380</ram:TypeCode>'),
      'Le code document doit être 380 pour une facture commerciale',
    );
    assert.ok(xml.includes('21380193100018'), 'Le SIRET émetteur doit être inclus');
    assert.ok(xml.includes('12345678900012'), 'Le SIRET destinataire doit être inclus');
    assert.ok(
      xml.includes('<ram:ChargeAmount>100.00</ram:ChargeAmount>'),
      'Le montant HT unitaire doit être 100.00 €',
    );
    assert.ok(
      xml.includes('<ram:LineTotalAmount>100.00</ram:LineTotalAmount>'),
      'Le montant HT total doit être 100.00 €',
    );
    assert.ok(
      xml.includes('<ram:TaxTotalAmount currencyID="EUR">20.00</ram:TaxTotalAmount>'),
      'La TVA totale doit être 20.00 €',
    );
    assert.ok(
      xml.includes('<ram:GrandTotalAmount>120.00</ram:GrandTotalAmount>'),
      'Le TTC total doit être 120.00 €',
    );
    assert.ok(
      xml.includes('<ram:DuePayableAmount>120.00</ram:DuePayableAmount>'),
      'Le montant net à payer doit être 120.00 €',
    );
  });

  it('2. Génère le TypeCode 381 pour une facture de type AVOIR', () => {
    const xml = generateFacturxXml({
      ...sampleFacturxData,
      typeFacture: 'AVOIR',
      reference: 'AVR-2026-000001',
    });

    assert.ok(
      xml.includes('<ram:TypeCode>381</ram:TypeCode>'),
      'Le code document doit être 381 pour un avoir',
    );
    assert.ok(xml.includes('<ram:ID>AVR-2026-000001</ram:ID>'));
  });

  it('3. Échappe rigoureusement les caractères spéciaux XML (sécurité injection)', () => {
    const xml = generateFacturxXml({
      ...sampleFacturxData,
      destinataire: {
        ...sampleFacturxData.destinataire,
        organisationNom: 'Dupont & Frères <Cie> "Spéciale"',
        nom: 'Dupont',
      },
    });

    assert.ok(
      xml.includes('Dupont &amp; Frères &lt;Cie&gt; &quot;Spéciale&quot;'),
      'Les balises doivent être échappées',
    );
    assert.ok(!xml.includes('<Cie>'), 'Aucune balise brute malveillante ne doit subsister');
  });

  it('4. Rejette la transmission d’une facture dont le statut est ANNULEE', async () => {
    const mockInvoicesRepo: Partial<IInvoicesRepository> = {
      async getInvoiceById() {
        return {
          id: 'inv-annulee-id',
          reference: 'FAC-2026-000099',
          statut: 'ANNULEE',
        } as unknown as InvoiceWithDetails;
      },
    };

    const service = new ChorusProService(
      {} as IChorusProRepository,
      new FakePisteChorusClient(),
      mockInvoicesRepo as IInvoicesRepository,
    );

    (service as any).getActiveChorusProConfig = async () => ({
      environnement: 'sandbox',
      clientId: 'id',
      clientSecret: 'secret',
      identifiantTechnique: 'user',
      motDePasseTechnique: 'pass',
      siret: '21380193100018',
    });

    await assert.rejects(
      async () => {
        await service.transmitInvoice('inv-annulee-id', {
          sub: 'gest-1',
          email: 'gest@publiloc.fr',
          role: USER_ROLES.GESTIONNAIRE,
          statut: 'ACTIF',
        });
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 400);
        assert.ok(err.message.includes('ANNULEE'));
        return true;
      },
    );
  });

  it('5. Valide la liste des statuts et libellés du cycle de vie Chorus Pro', () => {
    assert.strictEqual(CHORUS_PRO_STATUSES.DEPOSEE, 'DEPOSEE');
    assert.strictEqual(CHORUS_PRO_STATUSES.ACHEMINEE, 'ACHEMINEE');
    assert.strictEqual(CHORUS_PRO_STATUSES.MISE_A_DISPOSITION, 'MISE_A_DISPOSITION');
    assert.strictEqual(CHORUS_PRO_STATUSES.REJETEE, 'REJETEE');
    assert.strictEqual(CHORUS_PRO_STATUSES.REFUSEE, 'REFUSEE');
    assert.strictEqual(CHORUS_PRO_STATUSES.VALIDEE, 'VALIDEE');
    assert.strictEqual(CHORUS_PRO_STATUSES.MANDATEE, 'MANDATEE');
    assert.strictEqual(CHORUS_PRO_STATUSES.PAYEE, 'PAYEE');
  });

  it('6. Teste le vrai client PisteChorusClient avec fetch mocké (URL, Authorization, cpro-account base64 et erreurs)', async () => {
    const client = new PisteChorusClient();
    const originalFetch = global.fetch;

    const recordedRequests: Array<{ url: string; headers: Headers; body: string }> = [];

    const dummyConfig: ChorusProConfig = {
      environnement: 'sandbox',
      clientId: 'piste-client-id-test',
      clientSecret: 'piste-client-secret-test',
      identifiantTechnique: 'tech_login',
      motDePasseTechnique: 'tech_password123',
      siret: '21380193100018',
      validationEnConditionsReelles: false,
    };

    // Calcul de l'en-tête cpro-account attendu en base64
    const expectedCproAccount = Buffer.from('tech_login:tech_password123').toString('base64');

    try {
      global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        recordedRequests.push({
          url,
          headers,
          body: String(init?.body || ''),
        });

        // 1. Réponse OAuth token PISTE
        if (url.includes('/api/oauth/token')) {
          return new Response(
            JSON.stringify({
              access_token: 'valid_bearer_token_123',
              expires_in: 3600,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        // 2. Réponse soumission facture
        if (url.includes('/cpro/factures/v1/soumettre')) {
          return new Response(
            JSON.stringify({
              codeRetour: 0,
              libelle: 'Facture soumise avec succès',
              identifiantFactureCPP: 99887766,
              numeroFacture: 'FAC-2026-TEST',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        // 3. Réponse erreur HTTP 500 pour consultation
        if (url.includes('/cpro/factures/v1/consulter')) {
          return new Response(
            JSON.stringify({
              codeRetour: 5001,
              libelle: 'Service indisponible momentanément',
            }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }

        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      };

      // Exécution de l'appel réel au client
      const soumissionRes = await client.soumettreFacture(
        {
          modeDepot: 'SAISIE_API',
          idUtilisateurCourant: 4455,
          numeroFactureSaisi: 'FAC-2026-TEST',
          dateFacture: '2026-10-10',
          cadreDeFacturation: { codeCadreFacturation: 'A1_FACTURE_FOURNISSEUR' },
          destinataire: { codeDestinataire: '12345678900012' },
          fournisseur: { idFournisseur: 849757 },
          references: { deviseFacture: 'EUR', typeFacture: 'FACTURE', typeTva: 'TVA_SUR_DEBIT' },
          lignePoste: [],
          ligneTva: [],
          montantTotal: {
            montantHtTotal: 100,
            montantTVA: 20,
            montantTtcTotal: 120,
            montantAPayer: 120,
          },
        },
        dummyConfig,
      );

      assert.strictEqual(soumissionRes.codeRetour, 0);
      assert.strictEqual(soumissionRes.identifiantFactureCPP, 99887766);

      // Vérification des requêtes capturées
      assert.strictEqual(recordedRequests.length, 2);

      // Requête 1 : Token OAuth2
      assert.ok(recordedRequests[0].url.includes('sandbox-oauth.piste.gouv.fr/api/oauth/token'));
      assert.ok(recordedRequests[0].body.includes('grant_type=client_credentials'));
      assert.ok(recordedRequests[0].body.includes('client_id=piste-client-id-test'));

      // Requête 2 : Soumission Facture
      assert.ok(
        recordedRequests[1].url.includes('sandbox-api.piste.gouv.fr/cpro/factures/v1/soumettre'),
      );
      assert.strictEqual(
        recordedRequests[1].headers.get('authorization'),
        'Bearer valid_bearer_token_123',
      );
      assert.strictEqual(recordedRequests[1].headers.get('cpro-account'), expectedCproAccount);
      assert.ok(recordedRequests[1].body.includes('"idUtilisateurCourant":4455'));
      assert.ok(recordedRequests[1].body.includes('"idFournisseur":849757'));

      // Test de consultation avec gestion d'erreur HTTP/retour
      const consultRes = await client.consulterFacture(99887766, dummyConfig);
      assert.strictEqual(consultRes.codeRetour, 5001);
      assert.ok(consultRes.libelle.includes('Service indisponible'));
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('7. Résout dynamiquement les identifiants techniques Chorus Pro (idStructureCPP, idUtilisateurCourant, RIB)', async () => {
    const fakeClient = new FakePisteChorusClient();
    const service = new ChorusProService(
      {} as IChorusProRepository,
      fakeClient,
      {} as IInvoicesRepository,
    );

    const dummyConfig: ChorusProConfig = {
      environnement: 'sandbox',
      clientId: 'id',
      clientSecret: 'secret',
      identifiantTechnique: 'user',
      motDePasseTechnique: 'pass',
      siret: '21380193100018',
      validationEnConditionsReelles: false,
    };

    const resolved = await service.resolveChorusProIdentifiers(dummyConfig);

    assert.strictEqual(resolved.idStructureCpp, 849757);
    assert.strictEqual(resolved.idUtilisateurCourant, 12345);
    assert.strictEqual(resolved.codeCoordonneesBancairesFournisseur, 'RIB-TRESOR-01');
  });
});
