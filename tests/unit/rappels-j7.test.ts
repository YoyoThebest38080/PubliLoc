/**
 * =============================================================================
 * Tests Unitaires : Phase 13 — Rappels Automatiques J-7
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture obligatoire :
 * 1. Sélection des réservations à J-7 (calcul temporel & filtrage)
 * 2. Non-duplication des envois (idempotence & marquage atomique)
 * 3. Rejet de l'appel sans le jeton attendu / sécurité par jeton partagé
 * =============================================================================
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { computeTargetDateJ7, CronService } from '../../src/backend/modules/cron/cron.service';
import {
  CronController,
  extractCronToken,
  isTokenValid,
} from '../../src/backend/modules/cron/cron.controller';
import { ICronRepository, ReservationForRappelJ7 } from '../../src/backend/modules/cron/cron.types';
import {
  INotificationSender,
  NotificationMessage,
  NotificationResult,
} from '../../src/backend/services/notifications/notification.interface';
import { HttpStatus } from '../../src/backend/errors/http-status';

describe('Phase 13 : Rappels automatiques J-7 (Tests Unitaires)', () => {
  const originalEnvCronSecret = process.env.CRON_SECRET;

  afterEach(() => {
    process.env.CRON_SECRET = originalEnvCronSecret;
  });

  describe('1. Calcul de la date cible et sélection des réservations', () => {
    it("calcule exactement J+7 à partir d'une date de référence", () => {
      // 21 septembre 2026 -> 28 septembre 2026
      const refDate = new Date('2026-09-21T10:00:00.000Z');
      const targetDate = computeTargetDateJ7(refDate);
      assert.strictEqual(targetDate, '2026-09-28');
    });

    it('gère correctement les passages de mois pour J+7', () => {
      // 26 février 2026 (année non bissextile) -> 5 mars 2026
      const refDate = new Date('2026-02-26T12:00:00.000Z');
      const targetDate = computeTargetDateJ7(refDate);
      assert.strictEqual(targetDate, '2026-03-05');
    });

    it('utilise la date explicite fournie si elle respecte le format YYYY-MM-DD', () => {
      const explicit = '2026-12-25';
      const targetDate = computeTargetDateJ7(new Date('2026-09-21'), explicit);
      assert.strictEqual(targetDate, '2026-12-25');
    });

    it('sélectionne et notifie les réservations éligibles à la date cible', async () => {
      const sentMessages: NotificationMessage[] = [];
      const mockSender: INotificationSender = {
        providerName: 'test-sender',
        async send(msg: NotificationMessage): Promise<NotificationResult> {
          sentMessages.push(msg);
          return {
            success: true,
            provider: 'test-sender',
            messageId: `msg-${sentMessages.length}`,
            timestamp: new Date().toISOString(),
          };
        },
      };

      const mockReservations: ReservationForRappelJ7[] = [
        {
          id: 'res-uuid-1',
          reference: 'RES-2026-000001',
          titre_evenement: 'Assemblée Générale Club Sportif',
          nature_evenement: 'ASSOCIATION',
          statut: 'VALIDEE',
          montant_total_ttc_centimes: 15000,
          caution_totale_centimes: 50000,
          rappel_j7_envoye_at: null,
          demandeur: {
            id: 'user-1',
            email: 'president@club-sportif.fr',
            prenom: 'Jean',
            nom: 'Dupont',
          },
          rooms: [
            {
              id: 'room-slot-1',
              roomId: 'room-1',
              nom: 'Salle Polyvalente',
              dateDebut: new Date('2026-09-28T09:00:00.000Z'),
              dateFin: new Date('2026-09-28T18:00:00.000Z'),
              statutCreneau: 'CONFIRME',
            },
          ],
        },
      ];

      let queriedDate = '';
      const markedIds: string[] = [];

      const mockRepository: ICronRepository = {
        async findReservationsForRappelJ7(targetDateStr: string) {
          queriedDate = targetDateStr;
          return mockReservations;
        },
        async markRappelJ7Sent(id: string) {
          markedIds.push(id);
          return true;
        },
      };

      const service = new CronService(mockRepository, async () => mockSender);
      const result = await service.processRappelsJ7({
        referenceDate: '2026-09-21',
      });

      assert.strictEqual(queriedDate, '2026-09-28');
      assert.strictEqual(result.targetDate, '2026-09-28');
      assert.strictEqual(result.eligibleReservationsCount, 1);
      assert.strictEqual(result.sentCount, 1);
      assert.strictEqual(result.errorCount, 0);
      assert.strictEqual(markedIds.length, 1);
      assert.strictEqual(markedIds[0], 'res-uuid-1');

      // Vérification du message de rappel
      assert.strictEqual(sentMessages.length, 1);
      assert.strictEqual(sentMessages[0].to, 'president@club-sportif.fr');
      assert.ok(sentMessages[0].subject.includes('RES-2026-000001'));
      assert.ok(sentMessages[0].text.includes('Salle Polyvalente'));
      assert.ok(sentMessages[0].text.includes('Assemblée Générale'));
      assert.ok(sentMessages[0].text.includes('7 jours'));
    });

    it("retourne un résumé vide lorsque aucune réservation n'est à J-7", async () => {
      let sendCalled = false;
      const mockSender: INotificationSender = {
        providerName: 'test-sender',
        async send(): Promise<NotificationResult> {
          sendCalled = true;
          return { success: true, provider: 'test', timestamp: new Date().toISOString() };
        },
      };

      const mockRepository: ICronRepository = {
        async findReservationsForRappelJ7() {
          return [];
        },
        async markRappelJ7Sent() {
          return true;
        },
      };

      const service = new CronService(mockRepository, async () => mockSender);
      const result = await service.processRappelsJ7({ referenceDate: '2026-09-21' });

      assert.strictEqual(result.eligibleReservationsCount, 0);
      assert.strictEqual(result.sentCount, 0);
      assert.strictEqual(result.skippedCount, 0);
      assert.strictEqual(result.errorCount, 0);
      assert.strictEqual(sendCalled, false);
    });
  });

  describe('2. Non-duplication des envois (Idempotence garantie)', () => {
    it('ne renvoie aucun email si la réservation a déjà été marquée comme notifiée', async () => {
      let sendCalls = 0;
      const mockSender: INotificationSender = {
        providerName: 'test-sender',
        async send(): Promise<NotificationResult> {
          sendCalls++;
          return { success: true, provider: 'test', timestamp: new Date().toISOString() };
        },
      };

      const mockReservations: ReservationForRappelJ7[] = [
        {
          id: 'res-already-notified',
          reference: 'RES-2026-000002',
          titre_evenement: 'Concert Philharmonique',
          nature_evenement: 'CULTUREL',
          statut: 'VALIDEE',
          montant_total_ttc_centimes: 20000,
          caution_totale_centimes: 50000,
          rappel_j7_envoye_at: new Date('2026-09-21T07:00:00.000Z'),
          demandeur: {
            id: 'user-2',
            email: 'orchestredeparis@example.com',
            prenom: 'Camille',
            nom: 'Saint-Saëns',
          },
          rooms: [],
        },
      ];

      const mockRepository: ICronRepository = {
        async findReservationsForRappelJ7() {
          return mockReservations;
        },
        // Simule le cas où markRappelJ7Sent renvoie false (car WHERE rappel_j7_envoye_at IS NULL échoue)
        async markRappelJ7Sent() {
          return false;
        },
      };

      const service = new CronService(mockRepository, async () => mockSender);
      const result = await service.processRappelsJ7({ referenceDate: '2026-09-21' });

      assert.strictEqual(result.eligibleReservationsCount, 1);
      assert.strictEqual(result.sentCount, 0);
      assert.strictEqual(result.skippedCount, 1);
      assert.strictEqual(result.reservations[0].status, 'SKIPPED_ALREADY_SENT');
      assert.strictEqual(
        sendCalls,
        0,
        'Aucun email ne doit être envoyé si la réservation a déjà été marquée',
      );
    });

    it("garantit l'idempotence lors de multiples déclenchements successifs le même jour", async () => {
      let sendCalls = 0;
      const mockSender: INotificationSender = {
        providerName: 'test-sender',
        async send(): Promise<NotificationResult> {
          sendCalls++;
          return { success: true, provider: 'test', timestamp: new Date().toISOString() };
        },
      };

      // Simule un état persistant en mémoire
      const dbReservations = [
        {
          id: 'res-idempotence-1',
          reference: 'RES-2026-000003',
          titre_evenement: 'Fête de quartier',
          nature_evenement: 'FESTIF',
          statut: 'VALIDEE',
          montant_total_ttc_centimes: 0,
          caution_totale_centimes: 30000,
          rappel_j7_envoye_at: null as Date | null,
          demandeur: {
            id: 'user-3',
            email: 'asso.fete@example.com',
            prenom: 'Marie',
            nom: 'Curie',
          },
          rooms: [
            {
              id: 'slot-1',
              roomId: 'room-1',
              nom: 'Foyer Municipal',
              dateDebut: new Date('2026-09-28T14:00:00.000Z'),
              dateFin: new Date('2026-09-28T22:00:00.000Z'),
              statutCreneau: 'CONFIRME',
            },
          ],
        },
      ];

      const mockRepository: ICronRepository = {
        async findReservationsForRappelJ7() {
          // Seules les réservations sans rappel_j7_envoye_at sont retournées par la requête SQL
          return dbReservations.filter(r => r.rappel_j7_envoye_at === null);
        },
        async markRappelJ7Sent(id: string) {
          const res = dbReservations.find(r => r.id === id);
          if (!res || res.rappel_j7_envoye_at !== null) {
            return false;
          }
          res.rappel_j7_envoye_at = new Date();
          return true;
        },
      };

      const service = new CronService(mockRepository, async () => mockSender);

      // 1er appel le matin
      const run1 = await service.processRappelsJ7({ referenceDate: '2026-09-21' });
      assert.strictEqual(run1.sentCount, 1);
      assert.strictEqual(sendCalls, 1);

      // 2e appel accidentel 10 minutes plus tard
      const run2 = await service.processRappelsJ7({ referenceDate: '2026-09-21' });
      assert.strictEqual(run2.eligibleReservationsCount, 0);
      assert.strictEqual(run2.sentCount, 0);
      assert.strictEqual(sendCalls, 1, 'Le 2e appel ne doit pas envoyer de second email');

      // 3e appel le lendemain avec un décalage de configuration
      const run3 = await service.processRappelsJ7({ referenceDate: '2026-09-22' });
      assert.strictEqual(run3.sentCount, 0);
      assert.strictEqual(
        sendCalls,
        1,
        'Aucun rappel en doublon ne doit être émis les jours suivants',
      );
    });
  });

  describe("3. Sécurité et Contrôle d'accès (Protection par jeton partagé)", () => {
    const SECRET = 'test-super-secret-cron-token-xyz-12345';

    beforeEach(() => {
      process.env.CRON_SECRET = SECRET;
    });

    it('extrait correctement le jeton depuis Authorization: Bearer <token>', () => {
      const req = new NextRequest('http://localhost:3000/api/cron/rappels-j7', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${SECRET}`,
        },
      });
      const token = extractCronToken(req);
      assert.strictEqual(token, SECRET);
    });

    it("extrait correctement le jeton depuis l'en-tête personnalisé X-Cron-Secret", () => {
      const req = new NextRequest('http://localhost:3000/api/cron/rappels-j7', {
        method: 'POST',
        headers: {
          'x-cron-secret': SECRET,
        },
      });
      const token = extractCronToken(req);
      assert.strictEqual(token, SECRET);
    });

    it('valide un jeton valide et rejette un jeton erroné de manière sécurisée', () => {
      assert.strictEqual(isTokenValid(SECRET, SECRET), true);
      assert.strictEqual(isTokenValid('mauvais-token', SECRET), false);
      assert.strictEqual(isTokenValid('', SECRET), false);
      assert.strictEqual(isTokenValid(null, SECRET), false);
      assert.strictEqual(isTokenValid(SECRET, ''), false);
      assert.strictEqual(isTokenValid(SECRET, undefined), false);
    });

    it("rejette avec 401 UNAUTHORIZED si aucun jeton n'est fourni", async () => {
      const controller = new CronController();
      const req = new NextRequest('http://localhost:3000/api/cron/rappels-j7', {
        method: 'POST',
      });

      const res = await controller.handleRappelsJ7(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.strictEqual(json.error.code, 'UNAUTHORIZED');
      assert.ok(json.error.message.includes('jeton'));
    });

    it('rejette avec 401 UNAUTHORIZED si le jeton fourni est invalide', async () => {
      const controller = new CronController();
      const req = new NextRequest('http://localhost:3000/api/cron/rappels-j7', {
        method: 'POST',
        headers: {
          authorization: 'Bearer jeton-faux-invalide',
        },
      });

      const res = await controller.handleRappelsJ7(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.strictEqual(json.error.code, 'UNAUTHORIZED');
    });

    it("rejette avec 401 UNAUTHORIZED si CRON_SECRET n'est pas configuré sur le serveur", async () => {
      delete process.env.CRON_SECRET;

      const controller = new CronController();
      const req = new NextRequest('http://localhost:3000/api/cron/rappels-j7', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${SECRET}`,
        },
      });

      const res = await controller.handleRappelsJ7(req);
      assert.strictEqual(res.status, HttpStatus.UNAUTHORIZED);
    });

    it('accepte la requête et exécute le traitement quand le jeton Bearer est valide', async () => {
      let serviceExecuted = false;
      const mockService = {
        async processRappelsJ7() {
          serviceExecuted = true;
          return {
            targetDate: '2026-09-28',
            eligibleReservationsCount: 0,
            sentCount: 0,
            skippedCount: 0,
            errorCount: 0,
            reservations: [],
          };
        },
      } as unknown as CronService;

      const controller = new CronController(mockService);
      const req = new NextRequest('http://localhost:3000/api/cron/rappels-j7', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${SECRET}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ referenceDate: '2026-09-21' }),
      });

      const res = await controller.handleRappelsJ7(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      assert.strictEqual(serviceExecuted, true);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.targetDate, '2026-09-28');
    });

    it("accepte la requête et exécute le traitement avec l'en-tête X-Cron-Secret", async () => {
      let serviceExecuted = false;
      const mockService = {
        async processRappelsJ7() {
          serviceExecuted = true;
          return {
            targetDate: '2026-09-28',
            eligibleReservationsCount: 1,
            sentCount: 1,
            skippedCount: 0,
            errorCount: 0,
            reservations: [],
          };
        },
      } as unknown as CronService;

      const controller = new CronController(mockService);
      const req = new NextRequest('http://localhost:3000/api/cron/rappels-j7', {
        method: 'POST',
        headers: {
          'x-cron-secret': SECRET,
        },
      });

      const res = await controller.handleRappelsJ7(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      assert.strictEqual(serviceExecuted, true);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.sentCount, 1);
    });
  });

  describe('4. Tests Repository (Requêtes SQL et mapping)', () => {
    it('construit la requête de sélection avec les filtres VALIDEE, rappel_j7_envoye_at NULL et date cible', async () => {
      const { CronRepository } = await import('../../src/backend/modules/cron/cron.repository');
      const capturedQueries: Array<{ sql: string; params?: unknown[] }> = [];

      const mockDbQuery = async (sql: string, params?: unknown[]) => {
        capturedQueries.push({ sql, params });
        if (sql.includes('FROM reservations r')) {
          return {
            rows: [
              {
                id: 'res-repo-1',
                reference: 'RES-2026-000010',
                titre_evenement: 'Fête communale',
                nature_evenement: 'FESTIF',
                statut: 'VALIDEE',
                montant_total_ttc_centimes: 12000,
                caution_totale_centimes: 20000,
                rappel_j7_envoye_at: null,
                user_id: 'user-repo-1',
                user_email: 'fete@commune.fr',
                user_prenom: 'Maire',
                user_nom: 'Adjoint',
              },
            ],
          } as any;
        }

        if (sql.includes('FROM reservation_rooms rr')) {
          return {
            rows: [
              {
                id: 'slot-repo-1',
                reservation_id: 'res-repo-1',
                room_id: 'room-repo-1',
                date_debut: new Date('2026-09-28T08:00:00.000Z'),
                date_fin: new Date('2026-09-28T20:00:00.000Z'),
                statut_creneau: 'CONFIRME',
                room_nom: 'Salle des Fêtes',
              },
            ],
          } as any;
        }

        return { rows: [] } as any;
      };

      const repo = new CronRepository(mockDbQuery as any);
      const res = await repo.findReservationsForRappelJ7('2026-09-28');

      assert.strictEqual(res.length, 1);
      assert.strictEqual(res[0].reference, 'RES-2026-000010');
      assert.strictEqual(res[0].rooms.length, 1);
      assert.strictEqual(res[0].rooms[0].nom, 'Salle des Fêtes');

      // Vérifie les critères SQL de la première requête
      assert.ok(capturedQueries[0].sql.includes("r.statut = 'VALIDEE'"));
      assert.ok(capturedQueries[0].sql.includes('r.rappel_j7_envoye_at IS NULL'));
      assert.ok(capturedQueries[0].sql.includes("rr.statut_creneau = 'CONFIRME'"));
      assert.strictEqual(capturedQueries[0].params?.[0], '2026-09-28');
    });

    it("ne fait pas de 2nde requête pour les salles si aucune réservation n'est éligible", async () => {
      const { CronRepository } = await import('../../src/backend/modules/cron/cron.repository');
      const capturedQueries: Array<{ sql: string; params?: unknown[] }> = [];

      const mockDbQuery = async (sql: string, params?: unknown[]) => {
        capturedQueries.push({ sql, params });
        return { rows: [] } as any;
      };

      const repo = new CronRepository(mockDbQuery as any);
      const res = await repo.findReservationsForRappelJ7('2026-09-28');

      assert.strictEqual(res.length, 0);
      assert.strictEqual(capturedQueries.length, 1, 'Une seule requête SELECT doit être émise');
    });

    it('met à jour atomiquement rappel_j7_envoye_at sous condition de nullité', async () => {
      const { CronRepository } = await import('../../src/backend/modules/cron/cron.repository');
      let capturedSql = '';
      let capturedParams: unknown[] = [];

      const mockDbQuery = async (sql: string, params?: unknown[]) => {
        capturedSql = sql;
        capturedParams = params ?? [];
        return { rows: [{ id: 'res-repo-1' }] } as any;
      };

      const repo = new CronRepository(mockDbQuery as any);
      const updated = await repo.markRappelJ7Sent('res-repo-1');

      assert.strictEqual(updated, true);
      assert.ok(capturedSql.includes('UPDATE reservations'));
      assert.ok(capturedSql.includes('rappel_j7_envoye_at IS NULL'));
      assert.strictEqual(capturedParams[0], 'res-repo-1');
    });

    it('renvoie false si la réservation avait déjà été marquée par un appel concurrent', async () => {
      const { CronRepository } = await import('../../src/backend/modules/cron/cron.repository');
      const mockDbQuery = async () => {
        return { rows: [] } as any; // 0 ligne mise à jour
      };

      const repo = new CronRepository(mockDbQuery as any);
      const updated = await repo.markRappelJ7Sent('res-repo-concurrent');

      assert.strictEqual(updated, false);
    });
  });
});
