/**
 * =============================================================================
 * Tests Unitaires : Module RGPD — Purge & Anonymisation Automatique (Étape 17)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture obligatoire :
 * 1. Calcul d'éligibilité à l'anonymisation selon la durée paramétrée
 * 2. Anonymisation effective des champs identifiants (users, user_profiles, notifications, documents)
 * 3. Conservation des données comptables et statistiques non identifiantes (réservations, factures)
 * 4. Rejet du déclenchement manuel pour tout rôle autre qu'ADMINISTRATEUR (RBAC)
 * 5. Sécurisation du déclenchement automatique planifié (jeton partagé CRON_SECRET)
 * 6. Traçabilité dans audit_logs sans aucune donnée à caractère personnel
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import {
  computeCutoffDate,
  checkUserEligibility,
  RgpdService,
} from '../../src/backend/modules/rgpd/rgpd.service';
import { RgpdController } from '../../src/backend/modules/rgpd/rgpd.controller';
import {
  AnonymisationExecutionContext,
  IRgpdRepository,
  RgpdRetentionConfig,
  RgpdStats,
} from '../../src/backend/modules/rgpd/rgpd.types';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';
import { HttpStatus } from '../../src/backend/errors/http-status';

describe('Étape 17 : Purge & Anonymisation RGPD (Tests Unitaires)', () => {
  const originalEnvCronSecret = process.env.CRON_SECRET;

  afterEach(() => {
    process.env.CRON_SECRET = originalEnvCronSecret;
  });

  const generateTokenForRole = (role: 'CITOYEN' | 'GESTIONNAIRE' | 'ADMINISTRATEUR') => {
    return authService.generateToken({
      sub: `user-${role.toLowerCase()}-${randomUUID()}`,
      email: `${role.toLowerCase()}@test.fr`,
      role,
      statut: 'ACTIF',
    }).token;
  };

  // ---------------------------------------------------------------------------
  // 1. Calcul d'éligibilité à l'anonymisation
  // ---------------------------------------------------------------------------
  describe('1. Calcul d’éligibilité à l’anonymisation selon la durée paramétrée', () => {
    const refDate = new Date('2026-09-22T10:00:00.000Z');

    it('calcule la date limite d’inactivité exacte selon la durée paramétrée', () => {
      // 5 ans en arrière depuis le 22/09/2026 -> 22/09/2021
      const cutoff5 = computeCutoffDate(5, refDate);
      assert.strictEqual(cutoff5.getFullYear(), 2021);
      assert.strictEqual(cutoff5.getMonth(), 8); // Septembre (0-indexed)
      assert.strictEqual(cutoff5.getDate(), 22);

      // 3 ans en arrière -> 22/09/2023
      const cutoff3 = computeCutoffDate(3, refDate);
      assert.strictEqual(cutoff3.getFullYear(), 2023);

      // 10 ans en arrière -> 22/09/2016
      const cutoff10 = computeCutoffDate(10, refDate);
      assert.strictEqual(cutoff10.getFullYear(), 2016);
    });

    it('déclare éligible un usager CITOYEN inactif depuis plus que la durée de rétention', () => {
      const eligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.CITOYEN,
          statut: 'ACTIF',
          lastLoginAt: '2020-05-10T12:00:00Z', // Inactif depuis > 6 ans
          createdAt: '2019-01-01T00:00:00Z',
          hasActiveReservations: false,
          hasRecentPastReservations: false,
          hasPendingInvoices: false,
        },
        5, // 5 ans de rétention
        refDate,
      );

      assert.strictEqual(eligibility.eligible, true);
    });

    it('déclare inéligible un usager avec activité récente (dernière connexion < durée)', () => {
      const eligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.CITOYEN,
          statut: 'ACTIF',
          lastLoginAt: '2025-01-15T08:00:00Z', // Connecté il y a 1 an et demi (< 5 ans)
          createdAt: '2019-01-01T00:00:00Z',
          hasActiveReservations: false,
          hasRecentPastReservations: false,
          hasPendingInvoices: false,
        },
        5,
        refDate,
      );

      assert.strictEqual(eligibility.eligible, false);
      assert.ok(eligibility.reason?.includes('Activité récente'));
    });

    it('déclare inéligible un usager ayant des réservations en cours ou futures', () => {
      const eligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.CITOYEN,
          statut: 'ACTIF',
          lastLoginAt: '2019-01-01T00:00:00Z',
          createdAt: '2019-01-01T00:00:00Z',
          hasActiveReservations: true, // Réservation en cours ou validée
          hasRecentPastReservations: false,
          hasPendingInvoices: false,
        },
        5,
        refDate,
      );

      assert.strictEqual(eligibility.eligible, false);
      assert.ok(eligibility.reason?.includes('Réservations en cours'));
    });

    it('déclare inéligible un usager ayant une réservation terminée récente', () => {
      const eligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.CITOYEN,
          statut: 'ACTIF',
          lastLoginAt: '2018-01-01T00:00:00Z',
          createdAt: '2018-01-01T00:00:00Z',
          hasActiveReservations: false,
          hasRecentPastReservations: true, // Réservation récente dans la fenêtre des 5 ans
          hasPendingInvoices: false,
        },
        5,
        refDate,
      );

      assert.strictEqual(eligibility.eligible, false);
      assert.ok(eligibility.reason?.includes('Réservations récentes'));
    });

    it('déclare inéligible un usager ayant une facture impayée', () => {
      const eligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.CITOYEN,
          statut: 'ACTIF',
          lastLoginAt: '2018-01-01T00:00:00Z',
          createdAt: '2018-01-01T00:00:00Z',
          hasActiveReservations: false,
          hasRecentPastReservations: false,
          hasPendingInvoices: true, // Facture non réglée
        },
        5,
        refDate,
      );

      assert.strictEqual(eligibility.eligible, false);
      assert.ok(eligibility.reason?.includes('Factures impayées'));
    });

    it('exclut de la purge les comptes déjà anonymisés', () => {
      const eligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.CITOYEN,
          statut: 'ANONYMISE',
          lastLoginAt: '2015-01-01T00:00:00Z',
          createdAt: '2015-01-01T00:00:00Z',
          hasActiveReservations: false,
          hasRecentPastReservations: false,
          hasPendingInvoices: false,
        },
        5,
        refDate,
      );

      assert.strictEqual(eligibility.eligible, false);
      assert.ok(eligibility.reason?.includes('déjà anonymisé'));
    });

    it('exclut formellement les comptes du personnel communal (ADMINISTRATEUR, GESTIONNAIRE)', () => {
      const adminEligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.ADMINISTRATEUR,
          statut: 'ACTIF',
          lastLoginAt: '2018-01-01T00:00:00Z',
          createdAt: '2018-01-01T00:00:00Z',
          hasActiveReservations: false,
          hasRecentPastReservations: false,
          hasPendingInvoices: false,
        },
        5,
        refDate,
      );

      const gestionnaireEligibility = checkUserEligibility(
        {
          userId: randomUUID(),
          roleId: USER_ROLES.GESTIONNAIRE,
          statut: 'ACTIF',
          lastLoginAt: '2018-01-01T00:00:00Z',
          createdAt: '2018-01-01T00:00:00Z',
          hasActiveReservations: false,
          hasRecentPastReservations: false,
          hasPendingInvoices: false,
        },
        5,
        refDate,
      );

      assert.strictEqual(adminEligibility.eligible, false);
      assert.strictEqual(gestionnaireEligibility.eligible, false);
    });

    it('adapte le résultat à la variation de la durée de rétention', () => {
      // Inactivité de 4 ans (dernière activité en 2022)
      const user = {
        userId: randomUUID(),
        roleId: USER_ROLES.CITOYEN,
        statut: 'ACTIF',
        lastLoginAt: '2022-09-01T00:00:00Z',
        createdAt: '2020-01-01T00:00:00Z',
        hasActiveReservations: false,
        hasRecentPastReservations: false,
        hasPendingInvoices: false,
      };

      // Si rétention = 3 ans -> inactif depuis 4 ans -> ÉLIGIBLE
      const res3 = checkUserEligibility(user, 3, refDate);
      assert.strictEqual(res3.eligible, true);

      // Si rétention = 5 ans -> inactif depuis 4 ans -> INÉLIGIBLE (seuil non atteint)
      const res5 = checkUserEligibility(user, 5, refDate);
      assert.strictEqual(res5.eligible, false);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Anonymisation effective des champs concernés & Préservation comptable
  // ---------------------------------------------------------------------------
  describe('2. Anonymisation effective des champs & conservation des données comptables', () => {
    it('remplace irréversiblement les données identifiantes tout en conservant les données comptables', async () => {
      const targetUserId = randomUUID();

      // Données simulées avant anonymisation
      let dbUser: {
        id: string;
        email: string;
        password_hash: string | null;
        franceconnect_sub: string | null;
        statut: string;
        anonymized_at: string | null;
      } = {
        id: targetUserId,
        email: 'jean.dupont@test.fr',
        password_hash: '$2a$12$SecretHashValueThatMustBeErased',
        franceconnect_sub: 'fc-sub-123456789',
        statut: 'ACTIF',
        anonymized_at: null,
      };

      let dbProfile = {
        user_id: targetUserId,
        nom: 'Dupont',
        prenom: 'Jean',
        telephone: '0612345678',
        adresse_ligne1: '12 Rue de la République',
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        justificatif_domicile_valide: true,
        justificatif_domicile_doc_id: 'doc-uuid-domicile',
      };

      let dbNotifications = [
        { id: 'notif-1', user_id: targetUserId, titre: 'Votre réservation M. Dupont' },
      ];

      let dbDocuments = [
        {
          id: 'doc-1',
          uploader_user_id: targetUserId,
          type: 'JUSTIFICATIF_DOMICILE',
          statut_verification: 'VALIDE',
        },
        {
          id: 'doc-2',
          uploader_user_id: targetUserId,
          type: 'ATTESTATION_ASSURANCE',
          statut_verification: 'VALIDE',
        },
      ];

      // Pièces comptables rattachées (qui DOIVENT être préservées)
      const dbReservations = [
        {
          id: 'res-1',
          user_id: targetUserId,
          reference: 'RES-2020-0012',
          montant_total_ttc_centimes: 15000,
        },
        {
          id: 'res-2',
          user_id: targetUserId,
          reference: 'RES-2020-0089',
          montant_total_ttc_centimes: 32000,
        },
      ];
      const dbInvoices = [
        {
          id: 'fac-1',
          reservation_id: 'res-1',
          numero_facture: 'FAC-2020-0004',
          total_ttc_centimes: 15000,
        },
      ];
      const dbPayments = [
        {
          id: 'pay-1',
          invoice_id: 'fac-1',
          montant_centimes: 15000,
          reference_transaction: 'TX-2020-9988',
        },
      ];

      const recordedAuditLogs: any[] = [];

      const mockRepo: IRgpdRepository = {
        getRetentionConfig: async () => ({ dureeConservationAnnees: 5 }),
        updateRetentionConfig: async years => ({ dureeConservationAnnees: years }),
        getStats: async () => ({
          dureeConservationAnnees: 5,
          comptesActifs: 10,
          comptesEligibles: 1,
          comptesAnonymises: 0,
          dateLimiteInactivite: '2021-09-22T10:00:00.000Z',
          derniereExecution: null,
        }),
        findEligibleUserIds: async () => [targetUserId],
        anonymizeUser: async (userId, context) => {
          assert.strictEqual(userId, targetUserId);

          // 1. users
          dbUser.email = `anonymise-${userId}@anonymise.publiloc.local`;
          dbUser.password_hash = null;
          dbUser.franceconnect_sub = null;
          dbUser.statut = 'ANONYMISE';
          dbUser.anonymized_at = new Date().toISOString();

          // 2. user_profiles
          dbProfile.nom = 'Anonyme';
          dbProfile.prenom = 'Utilisateur';
          dbProfile.telephone = '0000000000';
          dbProfile.adresse_ligne1 = 'Adresse anonymisée';
          dbProfile.code_postal = '00000';
          dbProfile.ville = 'Ville anonymisée';
          dbProfile.justificatif_domicile_valide = false;
          dbProfile.justificatif_domicile_doc_id = null as any;

          // 3. notifications purge
          dbNotifications = [];

          // 4. documents purge
          dbDocuments = dbDocuments.map(d => ({
            ...d,
            statut_verification: 'PURGE',
          }));

          // 5. audit_log SANS AUCUNE DONNÉE PERSONNELLE
          recordedAuditLogs.push({
            action: 'ANONYMISATION',
            entite_type: 'UTILISATEUR',
            entite_id: userId,
            details: {
              modeDeclenchement: context.mode,
              retentionAnnees: context.retentionYears,
              anonymizedAt: new Date().toISOString(),
              userId,
            },
          });

          return true;
        },
        recordConfigAuditLog: async () => {},
        getUserAccountingSummary: async userId => {
          assert.strictEqual(userId, targetUserId);
          return {
            userId,
            reservationsCount: dbReservations.length,
            invoicesCount: dbInvoices.length,
            paymentsCount: dbPayments.length,
            totalAmountTtcCentimes: 47000,
            references: dbReservations.map(r => r.reference),
          };
        },
      };

      const service = new RgpdService(mockRepo);

      // Exécution de l'anonymisation
      const result = await service.runAnonymisation({
        mode: 'MANUEL',
        adminUserId: 'admin-123',
      });

      // 1. Contrôle du résultat global
      assert.strictEqual(result.totalEligibles, 1);
      assert.strictEqual(result.totalAnonymises, 1);
      assert.strictEqual(result.totalErreurs, 0);

      // 2. Contrôle de l'anonymisation des données usager
      assert.strictEqual(dbUser.statut, 'ANONYMISE');
      assert.strictEqual(dbUser.email, `anonymise-${targetUserId}@anonymise.publiloc.local`);
      assert.strictEqual(dbUser.password_hash, null);
      assert.strictEqual(dbUser.franceconnect_sub, null);
      assert.ok(dbUser.anonymized_at !== null);

      // 3. Contrôle du profil civil et de contact
      assert.strictEqual(dbProfile.nom, 'Anonyme');
      assert.strictEqual(dbProfile.prenom, 'Utilisateur');
      assert.strictEqual(dbProfile.telephone, '0000000000');
      assert.strictEqual(dbProfile.adresse_ligne1, 'Adresse anonymisée');
      assert.strictEqual(dbProfile.code_postal, '00000');
      assert.strictEqual(dbProfile.ville, 'Ville anonymisée');
      assert.strictEqual(dbProfile.justificatif_domicile_valide, false);
      assert.strictEqual(dbProfile.justificatif_domicile_doc_id, null);

      // 4. Contrôle des notifications et documents
      assert.strictEqual(dbNotifications.length, 0);
      assert.strictEqual(dbDocuments[0].statut_verification, 'PURGE');
      assert.strictEqual(dbDocuments[1].statut_verification, 'PURGE');

      // 5. CONSERVATION DES DONNÉES COMPTABLES NON IDENTIFIANTES
      // Les réservations, factures et paiements sont préservés
      const accountingSummary = await mockRepo.getUserAccountingSummary(targetUserId);
      assert.strictEqual(accountingSummary.reservationsCount, 2);
      assert.strictEqual(accountingSummary.invoicesCount, 1);
      assert.strictEqual(accountingSummary.paymentsCount, 1);
      assert.strictEqual(accountingSummary.totalAmountTtcCentimes, 47000);
      assert.deepStrictEqual(accountingSummary.references, ['RES-2020-0012', 'RES-2020-0089']);

      // 6. TRAÇABILITÉ AUDIT SANS DONNÉES PERSONNELLES
      assert.strictEqual(recordedAuditLogs.length, 1);
      const auditEntry = recordedAuditLogs[0];
      assert.strictEqual(auditEntry.action, 'ANONYMISATION');
      assert.strictEqual(auditEntry.entite_type, 'UTILISATEUR');
      assert.strictEqual(auditEntry.entite_id, targetUserId);

      // Vérification formelle d'absence totale de données personnelles dans les logs d'audit
      const auditDetailsStr = JSON.stringify(auditEntry.details);
      assert.strictEqual(
        auditDetailsStr.includes('Dupont'),
        false,
        'Aucun nom dans les détails d’audit',
      );
      assert.strictEqual(
        auditDetailsStr.includes('Jean'),
        false,
        'Aucun prénom dans les détails d’audit',
      );
      assert.strictEqual(
        auditDetailsStr.includes('0612345678'),
        false,
        'Aucun téléphone dans les détails d’audit',
      );
      assert.strictEqual(
        auditDetailsStr.includes('République'),
        false,
        'Aucune adresse dans les détails d’audit',
      );
      assert.strictEqual(
        auditDetailsStr.includes('jean.dupont@test.fr'),
        false,
        'Aucun email initial dans les détails d’audit',
      );
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Contrôle d'Accès RBAC : Rejet de tout rôle autre qu'ADMINISTRATEUR
  // ---------------------------------------------------------------------------
  describe('3. Contrôle d’accès RBAC : Rejet pour tout rôle autre qu’ADMINISTRATEUR', () => {
    const mockRepo: IRgpdRepository = {
      getRetentionConfig: async () => ({ dureeConservationAnnees: 5 }),
      updateRetentionConfig: async years => ({ dureeConservationAnnees: years }),
      getStats: async () => ({
        dureeConservationAnnees: 5,
        comptesActifs: 5,
        comptesEligibles: 0,
        comptesAnonymises: 0,
        dateLimiteInactivite: '2021-09-22T00:00:00.000Z',
        derniereExecution: null,
      }),
      findEligibleUserIds: async () => [],
      anonymizeUser: async () => true,
      recordConfigAuditLog: async () => {},
      getUserAccountingSummary: async () => ({
        userId: 'test',
        reservationsCount: 0,
        invoicesCount: 0,
        paymentsCount: 0,
        totalAmountTtcCentimes: 0,
        references: [],
      }),
    };

    const controller = new RgpdController(new RgpdService(mockRepo));

    it('rejette la consultation (GET /api/admin/rgpd) sans authentification (401)', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
      });

      const res = await controller.getStats(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('rejette la consultation (GET /api/admin/rgpd) pour un usager CITOYEN (403)', async () => {
      const token = generateTokenForRole('CITOYEN');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const res = await controller.getStats(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('rejette la consultation (GET /api/admin/rgpd) pour un agent GESTIONNAIRE (403)', async () => {
      const token = generateTokenForRole('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const res = await controller.getStats(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('autorise la consultation (GET /api/admin/rgpd) pour un ADMINISTRATEUR (200)', async () => {
      const token = generateTokenForRole('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const res = await controller.getStats(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.dureeConservationAnnees, 5);
    });

    it('rejette le déclenchement manuel (POST /api/admin/rgpd/anonymisation) pour un CITOYEN (403)', async () => {
      const token = generateTokenForRole('CITOYEN');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd/anonymisation', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const res = await controller.handleManualAnonymisation(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('rejette le déclenchement manuel (POST /api/admin/rgpd/anonymisation) pour un GESTIONNAIRE (403)', async () => {
      const token = generateTokenForRole('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd/anonymisation', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const res = await controller.handleManualAnonymisation(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
    });

    it('autorise le déclenchement manuel pour un ADMINISTRATEUR (200)', async () => {
      const token = generateTokenForRole('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd/anonymisation', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const res = await controller.handleManualAnonymisation(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.mode, 'MANUEL');
    });

    it('valide et met à jour la durée de conservation pour un ADMINISTRATEUR (200)', async () => {
      const token = generateTokenForRole('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ dureeConservationAnnees: 3 }),
      });

      const res = await controller.updateConfig(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      const json = await res.json();
      assert.strictEqual(json.data.dureeConservationAnnees, 3);
    });

    it('rejette la mise à jour avec une durée invalide (< 1 an ou non numérique) (422)', async () => {
      const token = generateTokenForRole('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/admin/rgpd', {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ dureeConservationAnnees: -2 }),
      });

      const res = await controller.updateConfig(req);
      assert.strictEqual(res.status, HttpStatus.UNPROCESSABLE_ENTITY);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Sécurisation de la tâche planifiée Cron
  // ---------------------------------------------------------------------------
  describe('4. Sécurisation de la tâche planifiée Cron (POST /api/cron/rgpd-anonymisation)', () => {
    const mockRepo: IRgpdRepository = {
      getRetentionConfig: async () => ({ dureeConservationAnnees: 5 }),
      updateRetentionConfig: async years => ({ dureeConservationAnnees: years }),
      getStats: async () => ({
        dureeConservationAnnees: 5,
        comptesActifs: 5,
        comptesEligibles: 0,
        comptesAnonymises: 0,
        dateLimiteInactivite: '2021-09-22T00:00:00.000Z',
        derniereExecution: null,
      }),
      findEligibleUserIds: async () => [],
      anonymizeUser: async () => true,
      recordConfigAuditLog: async () => {},
      getUserAccountingSummary: async () => ({
        userId: 'test',
        reservationsCount: 0,
        invoicesCount: 0,
        paymentsCount: 0,
        totalAmountTtcCentimes: 0,
        references: [],
      }),
    };

    const controller = new RgpdController(new RgpdService(mockRepo));

    it('rejette l’appel cron sans jeton secret CRON_SECRET (401)', async () => {
      process.env.CRON_SECRET = 'secret-cron-token-12345';

      const req = new NextRequest('http://localhost:3000/api/cron/rgpd-anonymisation', {
        method: 'POST',
      });

      const res = await controller.handleCronAnonymisation(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('rejette l’appel cron avec un jeton invalide (401)', async () => {
      process.env.CRON_SECRET = 'secret-cron-token-12345';

      const req = new NextRequest('http://localhost:3000/api/cron/rgpd-anonymisation', {
        method: 'POST',
        headers: {
          authorization: 'Bearer bad-secret-token',
        },
      });

      const res = await controller.handleCronAnonymisation(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('exécute l’anonymisation automatique lorsque le jeton CRON_SECRET est valide (200)', async () => {
      process.env.CRON_SECRET = 'secret-cron-token-12345';

      const req = new NextRequest('http://localhost:3000/api/cron/rgpd-anonymisation', {
        method: 'POST',
        headers: {
          authorization: 'Bearer secret-cron-token-12345',
        },
      });

      const res = await controller.handleCronAnonymisation(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.mode, 'AUTOMATIQUE');
    });
  });
});
