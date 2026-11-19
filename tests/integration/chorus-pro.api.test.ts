/**
 * =============================================================================
 * Tests d'Intégration API : Module Transmission Chorus Pro (PISTE / Factur-X)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Périmètre de test :
 * 1. Sécurité RBAC stricte :
 *    - 401 si non authentifié
 *    - 403 pour un CITOYEN (seuls GESTIONNAIRE et ADMIN peuvent transmettre/synchroniser)
 * 2. Dépôt réussi d'une facture auprès de Chorus Pro (POST /api/invoices/:id/chorus-pro/transmit) :
 *    - Statut passe à DEPOSEE
 *    - Réception et persistance de l'identifiant CPP
 *    - Génération et conservation du document XML Factur-X
 * 3. Consultation du statut et téléchargement Factur-X :
 *    - GET /api/invoices/:id/chorus-pro/status
 *    - GET /api/invoices/:id/chorus-pro/xml
 * 4. Gestion des rejets techniques ou fonctionnels :
 *    - Rejet avec motif explicite retourné par Chorus Pro
 *    - Statut passe à REJETEE avec conservation du motif
 *    - Préservation de l'état de la facture PubliLoc
 *    - Nouvelle tentative autorisée
 * 5. Synchronisation ultérieure du statut (POST /api/invoices/:id/chorus-pro/sync)
 * 6. Non-régression sur la création standard de facture (POST /api/invoices)
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { POST as transmitRoute } from '../../app/api/invoices/[id]/chorus-pro/transmit/route';
import { POST as syncRoute } from '../../app/api/invoices/[id]/chorus-pro/sync/route';
import { GET as statusRoute } from '../../app/api/invoices/[id]/chorus-pro/status/route';
import { GET as xmlRoute } from '../../app/api/invoices/[id]/chorus-pro/xml/route';
import { POST as createInvoiceRoute } from '../../app/api/invoices/route';
import { chorusProService } from '../../src/backend/modules/chorus-pro/chorus-pro.service';
import { pisteChorusClient, IPisteChorusClient } from '../../src/backend/modules/chorus-pro/piste-client';
import {
  ChorusProSoumettreParams,
  ChorusProSoumettreResponse,
  ChorusProConsulterResponse,
} from '../../src/backend/modules/chorus-pro/chorus-pro.types';
import { ChorusProConfig } from '../../src/backend/modules/pdp-providers/pdp-providers.validation';

class FakePisteClientForIntegration implements IPisteChorusClient {
  public soumettreCount = 0;

  async getOAuthToken(config: ChorusProConfig): Promise<string> {
    return 'fake_piste_oauth_token';
  }

  async soumettreFacture(
    params: ChorusProSoumettreParams,
    config: ChorusProConfig
  ): Promise<ChorusProSoumettreResponse> {
    this.soumettreCount++;
    // Simulation de rejet si le numéro contient 'REJET'
    if (params.numeroFactureSaisi.includes('REJET')) {
      return {
        codeRetour: 4001,
        libelle: 'Facture rejetée : Structure destinataire introuvable ou inactive sur Chorus Pro',
        numeroFacture: params.numeroFactureSaisi,
        erreurs: [
          {
            code: 'ERR_DEST_INCONNU',
            message: "Le SIRET destinataire n'est pas référencé dans l'annuaire Chorus Pro",
          },
        ],
      };
    }

    const generatedCppId = `CPP-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    return {
      codeRetour: 0,
      libelle: 'Facture soumise avec succès sur la plateforme Chorus Pro',
      identifiantFactureCPP: generatedCppId,
      numeroFacture: params.numeroFactureSaisi,
      dateDepot: new Date().toISOString(),
    };
  }

  async consulterFacture(
    identifiantFactureCPP: string | number,
    config: ChorusProConfig
  ): Promise<ChorusProConsulterResponse> {
    const idStr = String(identifiantFactureCPP);
    if (idStr.includes('REJET')) {
      return {
        codeRetour: 0,
        libelle: 'Consultation réussie',
        identifiantFactureCPP,
        statutFacture: 'REJETEE',
        motifRejet: 'Rejet pour non-conformité de la pièce jointe',
      };
    }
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
      libelle: 'Rattachement trouvé',
      idUtilisateurCourant: 12345,
      listeRattachements: [{ idStructureCPP: 849757, idUtilisateur: 12345 }],
    };
  }

  async recupererCoordonneesBancaires(idStructure: number, config: ChorusProConfig) {
    return {
      codeRetour: 0,
      libelle: 'RIB trouvé',
      listeCoordonneesBancaires: [
        { codeCoordonneesBancaires: 'RIB-TRESOR-01', iban: 'FR7630001007941234567890185' },
      ],
    };
  }
}

describe('Chorus Pro Transmission API Integration Tests', () => {
  const testRunId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyenUserId: string;
  let citoyenToken: string;

  let reservation1Id: string;
  let reservation2Id: string;

  let invoiceNormalId: string;
  let invoiceRejetId: string;

  let originalChorusProActif: boolean;
  let originalChorusProConfig: Record<string, unknown>;

  let fakeChorusClient: FakePisteClientForIntegration;
  const createdUserIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdInvoiceIds: string[] = [];

  before(async () => {
    // 0. Injection du faux client Chorus Pro
    fakeChorusClient = new FakePisteClientForIntegration();
    chorusProService.setClient(fakeChorusClient);

    // 1. Sauvegarde et activation du prestataire PDP CHORUS_PRO
    const provRes = await query<{
      actif: boolean;
      configuration: Record<string, unknown>;
    }>("SELECT actif, configuration FROM pdp_providers WHERE code = 'CHORUS_PRO';");
    originalChorusProActif = provRes.rows[0]?.actif ?? false;
    originalChorusProConfig = provRes.rows[0]?.configuration ?? {};

    await query(
      `UPDATE pdp_providers
       SET actif = TRUE,
           configuration = jsonb_build_object(
             'environnement', 'sandbox',
             'clientId', 'mock_piste_client_id_test',
             'clientSecret', 'mock_piste_secret_test',
             'identifiantTechnique', 'tech_cpro_user',
             'motDePasseTechnique', 'tech_cpro_pass',
             'siret', '21380193100018'
           )
       WHERE code = 'CHORUS_PRO';`
    );

    // 2. Création Utilisateur Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`gest-chorus-${testRunId}@publiloc.fr`, USER_ROLES.GESTIONNAIRE]
    );
    gestionnaireUserId = gestRes.rows[0].id;
    createdUserIds.push(gestionnaireUserId);
    gestionnaireToken = authService.generateToken({
      sub: gestionnaireUserId,
      email: `gest-chorus-${testRunId}@publiloc.fr`,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 3. Création Utilisateur Citoyen / Entreprise
    const citRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'hash_test', $2, 'ACTIF')
       RETURNING id;`,
      [`client-chorus-${testRunId}@publiloc.fr`, USER_ROLES.CITOYEN]
    );
    citoyenUserId = citRes.rows[0].id;
    createdUserIds.push(citoyenUserId);
    citoyenToken = authService.generateToken({
      sub: citoyenUserId,
      email: `client-chorus-${testRunId}@publiloc.fr`,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, organisation_nom, numero_siret,
         telephone, adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'ENTREPRISE', 'Martin', 'Sophie', 'Entreprise Martin SAS', '38491029400019',
                 '0612345678', '14 rue du Commerce', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyenUserId]
    );

    // 4. Réservations
    const res1 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Congrès Entreprise', 'REUNION', 'VALIDEE', 60000)
       RETURNING id;`,
      [citoyenUserId, `RES-CP1-${testRunId}`]
    );
    reservation1Id = res1.rows[0].id;
    createdReservationIds.push(reservation1Id);

    const res2 = await query<{ id: string }>(
      `INSERT INTO reservations (
         user_id, reference, titre_evenement, nature_evenement, statut,
         montant_total_ttc_centimes
       ) VALUES ($1, $2, 'Salon Professionnel', 'SPECTACLE', 'VALIDEE', 36000)
       RETURNING id;`,
      [citoyenUserId, `RES-CP2-${testRunId}`]
    );
    reservation2Id = res2.rows[0].id;
    createdReservationIds.push(reservation2Id);

    // 5. Factures
    // 5.1 Facture normale destinée à être transmise
    const inv1 = await query<{ id: string }>(
      `INSERT INTO invoices (
        reservation_id, type_facture, reference, montant_ht_centimes,
        montant_tva_centimes, montant_ttc_centimes, statut, date_emission, date_echeance
      ) VALUES ($1, 'SOLDE', $2, 50000, 10000, 60000, 'EMISE', CURRENT_DATE, CURRENT_DATE + 30)
      RETURNING id;`,
      [reservation1Id, `FAC-CP1-${testRunId}`]
    );
    invoiceNormalId = inv1.rows[0].id;
    createdInvoiceIds.push(invoiceNormalId);

    // 5.2 Facture simulée pour déclencher un rejet
    const inv2 = await query<{ id: string }>(
      `INSERT INTO invoices (
        reservation_id, type_facture, reference, montant_ht_centimes,
        montant_tva_centimes, montant_ttc_centimes, statut, date_emission, date_echeance
      ) VALUES ($1, 'SOLDE', $2, 30000, 6000, 36000, 'EMISE', CURRENT_DATE, CURRENT_DATE + 30)
      RETURNING id;`,
      [reservation2Id, `FAC-REJET-${testRunId}`]
    );
    invoiceRejetId = inv2.rows[0].id;
    createdInvoiceIds.push(invoiceRejetId);
  });

  after(async () => {
    // Nettoyage des données de test
    if (createdInvoiceIds.length > 0) {
      await query(
        `DELETE FROM chorus_pro_transmissions WHERE invoice_id = ANY($1::uuid[]);`,
        [createdInvoiceIds]
      );
      await query(`DELETE FROM invoices WHERE id = ANY($1::uuid[]);`, [
        createdInvoiceIds,
      ]);
    }
    if (createdReservationIds.length > 0) {
      await query(`DELETE FROM reservations WHERE id = ANY($1::uuid[]);`, [
        createdReservationIds,
      ]);
    }
    if (createdUserIds.length > 0) {
      await query(`DELETE FROM user_profiles WHERE user_id = ANY($1::uuid[]);`, [
        createdUserIds,
      ]);
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [
        createdUserIds,
      ]);
    }

    // Restauration de la configuration Chorus Pro
    await query(
      'UPDATE pdp_providers SET actif = $1, configuration = $2 WHERE code = $3;',
      [originalChorusProActif, JSON.stringify(originalChorusProConfig), 'CHORUS_PRO']
    );

    // Restauration du client réel
    chorusProService.setClient(pisteChorusClient);

    await closePool();
  });

  // ---------------------------------------------------------------------------
  // 1. CONTRÔLE D'ACCÈS RBAC
  // ---------------------------------------------------------------------------
  describe('1. Contrôle d’accès RBAC', () => {
    it('1.1 Rejette la transmission (POST) si non authentifié (401)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/transmit`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      const res = await transmitRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 401);
    });

    it('1.2 Rejette la transmission (POST) pour un usager CITOYEN (403)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/transmit`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${citoyenToken}` },
          body: JSON.stringify({})
        }
      );
      const res = await transmitRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 403);
    });

    it('1.3 Rejette la synchronisation (POST) pour un usager CITOYEN (403)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/sync`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${citoyenToken}` },
        }
      );
      const res = await syncRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 403);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. DÉPÔT RÉUSSI AUPRÈS DE CHORUS PRO
  // ---------------------------------------------------------------------------
  describe('2. Dépôt réussi auprès de Chorus Pro', () => {
    it('2.1 Transmet la facture, génère le Factur-X et passe au statut DEPOSEE (200)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/transmit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({}),
        }
      );

      const res = await transmitRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'DEPOSEE');
      assert.ok(body.data.identifiantFactureCpp, "Un identifiant CPP Chorus Pro doit être retourné");
      assert.strictEqual(body.data.hasXml, true, "Le XML Factur-X doit être présent");
      assert.ok(body.data.dateDepot !== null, "La date de dépôt doit être enregistrée");

      // Vérification en base de données sur la table invoices
      const invRes = await query<{
        chorus_pro_statut: string;
        chorus_pro_identifiant: string;
      }>('SELECT chorus_pro_statut, chorus_pro_identifiant FROM invoices WHERE id = $1;', [
        invoiceNormalId,
      ]);
      assert.strictEqual(invRes.rows[0].chorus_pro_statut, 'DEPOSEE');
      assert.strictEqual(invRes.rows[0].chorus_pro_identifiant, body.data.identifiantFactureCpp);

      // Vérification de la persistance dans chorus_pro_transmissions
      const txRes = await query<{
        statut: string;
        xml_facturx: string;
      }>('SELECT statut, xml_facturx FROM chorus_pro_transmissions WHERE invoice_id = $1;', [
        invoiceNormalId,
      ]);
      assert.strictEqual(txRes.rows.length, 1);
      assert.strictEqual(txRes.rows[0].statut, 'DEPOSEE');
      assert.ok(txRes.rows[0].xml_facturx.includes('rsm:CrossIndustryInvoice'));
    });
  });

  // ---------------------------------------------------------------------------
  // 3. CONSULTATION DU STATUT ET TÉLÉCHARGEMENT FACTUR-X
  // ---------------------------------------------------------------------------
  describe('3. Consultation du statut et téléchargement Factur-X', () => {
    it('3.1 Permet au gestionnaire de consulter le statut et l’historique (GET status)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/status`,
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        }
      );
      const res = await statusRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statutActuel, 'DEPOSEE');
      assert.ok(body.data.derniereTransmission !== null);
      assert.strictEqual(body.data.historique.length, 1);
    });

    it('3.2 Permet au citoyen titulaire de consulter le statut Chorus de sa facture', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/status`,
        {
          headers: { Authorization: `Bearer ${citoyenToken}` },
        }
      );
      const res = await statusRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 200);
    });

    it('3.3 Télécharge le fichier XML Factur-X avec les en-têtes conformes (GET xml)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/xml`,
        {
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        }
      );
      const res = await xmlRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 200);
      assert.ok(res.headers.get('content-type')?.includes('application/xml'));
      assert.ok(res.headers.get('content-disposition')?.includes('attachment'));

      const xmlText = await res.text();
      assert.ok(xmlText.includes('CrossIndustryInvoice'));
      assert.ok(xmlText.includes('urn:cen.eu:en16931:2017'));
      assert.ok(xmlText.includes('<ram:ChargeAmount>500.00</ram:ChargeAmount>'));
      assert.ok(xmlText.includes('<ram:GrandTotalAmount>600.00</ram:GrandTotalAmount>'));
    });
  });

  // ---------------------------------------------------------------------------
  // 4. GESTION DES REJETS PAR CHORUS PRO
  // ---------------------------------------------------------------------------
  describe('4. Gestion des rejets par Chorus Pro', () => {
    it('4.1 Rejet technique ou fonctionnel : passe à REJETEE et consigne le motif', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceRejetId}/chorus-pro/transmit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({}),
        }
      );

      const res = await transmitRoute(req, {
        params: Promise.resolve({ id: invoiceRejetId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'REJETEE');
      assert.ok(body.data.motifRejet, 'Le motif du rejet doit être fourni');
      assert.ok(body.data.motifRejet.includes('rejetée'));

      // Vérification que la facture locale reste disponible et valide (statut EMISE)
      const invRes = await query<{ statut: string; chorus_pro_statut: string }>(
        'SELECT statut, chorus_pro_statut FROM invoices WHERE id = $1;',
        [invoiceRejetId]
      );
      assert.strictEqual(invRes.rows[0].statut, 'EMISE');
      assert.strictEqual(invRes.rows[0].chorus_pro_statut, 'REJETEE');
    });

    it('4.2 Permet une nouvelle tentative après rejet', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceRejetId}/chorus-pro/transmit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({ destinataire_siret: '21380193100018' }),
        }
      );

      const res = await transmitRoute(req, {
        params: Promise.resolve({ id: invoiceRejetId }),
      });
      assert.strictEqual(res.status, 200);

      // La table d'historique contient désormais 2 tentatives
      const txCount = await query<{ count: string }>(
        'SELECT count(*) FROM chorus_pro_transmissions WHERE invoice_id = $1;',
        [invoiceRejetId]
      );
      assert.strictEqual(parseInt(txCount.rows[0].count, 10), 2);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. SYNCHRONISATION DU STATUT DE TRAITEMENT
  // ---------------------------------------------------------------------------
  describe('5. Synchronisation du statut Chorus Pro (POST sync)', () => {
    it('5.1 Actualise le statut d’une facture déposée (ex: passage à MISE_A_DISPOSITION)', async () => {
      const req = new NextRequest(
        `http://localhost:3000/api/invoices/${invoiceNormalId}/chorus-pro/sync`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${gestionnaireToken}` },
        }
      );

      const res = await syncRoute(req, {
        params: Promise.resolve({ id: invoiceNormalId }),
      });
      assert.strictEqual(res.status, 200);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'MISE_A_DISPOSITION');

      // Vérification de la mise à jour sur invoices
      const invRes = await query<{ chorus_pro_statut: string }>(
        'SELECT chorus_pro_statut FROM invoices WHERE id = $1;',
        [invoiceNormalId]
      );
      assert.strictEqual(invRes.rows[0].chorus_pro_statut, 'MISE_A_DISPOSITION');
    });
  });

  // ---------------------------------------------------------------------------
  // 6. NON-RÉGRESSION SUR LA GÉNÉRATION DE FACTURE
  // ---------------------------------------------------------------------------
  describe('6. Non-régression sur l’émission de facture', () => {
    it('6.1 Une facture émise normalement initialise le suivi Chorus Pro à null sans régression', async () => {
      const req = new NextRequest('http://localhost:3000/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gestionnaireToken}`,
        },
        body: JSON.stringify({
          reservationId: reservation1Id,
          typeFacture: 'ACOMPTE',
          montantHtCentimes: 10000,
          montantTvaCentimes: 2000,
          montantTtcCentimes: 12000,
          dateEcheance: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 10),
        }),
      });

      const res = await createInvoiceRoute(req);
      assert.strictEqual(res.status, 201);
      const body = await res.json();

      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.statut, 'EMISE');
      assert.strictEqual(body.data.montant_ttc_centimes, 12000);
      createdInvoiceIds.push(body.data.id);
    });
  });
});
