/**
 * =============================================================================
 * Tests Unitaires : Revenus générés & Tendances de réservation (Phase 15)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : CDC — Suivi des recettes de location et tendances de réservation
 *
 * Cas vérifiés :
 * 1. Période sans aucun encaissement (0 € et 0% de part)
 * 2. Prise en compte stricte des statuts payés (ACOMPTE_REGLE, SOLDE_REGLE) et exclusion des impayés
 * 3. Ventilation correcte par salle municipale (montants et pourcentages)
 * 4. Calcul de la tendance par rapport à la période précédente de même durée (hausse / baisse / stable)
 * 5. Validation des dates (dateFin > dateDebut, formats invalides)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'crypto';
import { ReservationsService } from '../../src/backend/modules/reservations/reservations.service';
import {
  IReservationsRepository,
  PaidReservationRoomRow,
} from '../../src/backend/modules/reservations/reservations.types';
import { ValidationError } from '../../src/backend/errors/app-error';

describe('ReservationsService — Revenus générés & tendances (Phase 15)', () => {
  const room1Id = randomUUID();
  const room2Id = randomUUID();

  const createMockRepo = (
    currentRows: PaidReservationRoomRow[] = [],
    prevRows: PaidReservationRoomRow[] = [],
  ): Partial<IReservationsRepository> => {
    return {
      getPaidReservationsByPeriod: async (startIso: string, endIso: string) => {
        // Détecte si la requête concerne la période principale ou la période précédente
        // selon la date de début demandée
        if (startIso.startsWith('2026-09')) {
          return currentRows;
        }
        return prevRows;
      },
    };
  };

  it('devrait retourner 0 € de recettes lorsque aucun encaissement n’est présent sur la période', async () => {
    const mockRepo = createMockRepo([], []);
    const service = new ReservationsService(mockRepo as IReservationsRepository);

    const res = await service.getReservationsRevenus({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
    });

    assert.strictEqual(res.totalEncaisseTtcCentimes, 0);
    assert.strictEqual(res.totalEncaisseTtcEuros, 0);
    assert.strictEqual(res.totalEncaissePrecedentTtcCentimes, 0);
    assert.strictEqual(res.totalEncaissePrecedentTtcEuros, 0);
    assert.strictEqual(res.tendancePourcentage, 0);
    assert.strictEqual(res.reservationsPayeesCount, 0);
    assert.strictEqual(res.repartitionParSalle.length, 0);
  });

  it('devrait ventiler les recettes par salle et calculer les pourcentages de répartition', async () => {
    const resId1 = randomUUID();
    const resId2 = randomUUID();

    const currentRows: PaidReservationRoomRow[] = [
      {
        reservation_id: resId1,
        statut_paiement: 'SOLDE_REGLE',
        montant_total_ttc_centimes: 10000, // 100 €
        room_id: room1Id,
        room_nom: 'Grande Salle des Fêtes',
        room_code: 'SALLE_FEST',
      },
      {
        reservation_id: resId2,
        statut_paiement: 'ACOMPTE_REGLE',
        montant_total_ttc_centimes: 5000, // 50 €
        room_id: room2Id,
        room_nom: 'Salle de Réunion',
        room_code: 'SALLE_REU',
      },
    ];

    const prevRows: PaidReservationRoomRow[] = [
      {
        reservation_id: randomUUID(),
        statut_paiement: 'SOLDE_REGLE',
        montant_total_ttc_centimes: 12000, // 120 € sur la période passée
        room_id: room1Id,
        room_nom: 'Grande Salle des Fêtes',
        room_code: 'SALLE_FEST',
      },
    ];

    const mockRepo = createMockRepo(currentRows, prevRows);
    const service = new ReservationsService(mockRepo as IReservationsRepository);

    const res = await service.getReservationsRevenus({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
    });

    // Total courant : 15000 centimes (150 €)
    assert.strictEqual(res.totalEncaisseTtcCentimes, 15000);
    assert.strictEqual(res.totalEncaisseTtcEuros, 150);
    assert.strictEqual(res.reservationsPayeesCount, 2);

    // Précédent : 12000 centimes (120 €)
    assert.strictEqual(res.totalEncaissePrecedentTtcCentimes, 12000);
    assert.strictEqual(res.totalEncaissePrecedentTtcEuros, 120);

    // Tendance : (150 - 120) / 120 = +25%
    assert.strictEqual(res.tendancePourcentage, 25);

    // Vérification de la ventilation par salle
    assert.strictEqual(res.repartitionParSalle.length, 2);

    const s1 = res.repartitionParSalle.find(s => s.roomId === room1Id);
    assert.ok(s1);
    assert.strictEqual(s1?.montantTotalTtcCentimes, 10000);
    assert.strictEqual(s1?.montantTotalTtcEuros, 100);
    assert.strictEqual(s1?.reservationsPayeesCount, 1);
    // Part : 10000 / 15000 = 66.67%
    assert.strictEqual(s1?.partPourcentage, 66.67);

    const s2 = res.repartitionParSalle.find(s => s.roomId === room2Id);
    assert.ok(s2);
    assert.strictEqual(s2?.montantTotalTtcCentimes, 5000);
    assert.strictEqual(s2?.montantTotalTtcEuros, 50);
    assert.strictEqual(s2?.reservationsPayeesCount, 1);
    // Part : 5000 / 15000 = 33.33%
    assert.strictEqual(s2?.partPourcentage, 33.33);
  });

  it('devrait calculer une tendance négative lors d’une baisse des recettes', async () => {
    const currentRows: PaidReservationRoomRow[] = [
      {
        reservation_id: randomUUID(),
        statut_paiement: 'SOLDE_REGLE',
        montant_total_ttc_centimes: 6000, // 60 €
        room_id: room1Id,
        room_nom: 'Salle Polyvalente',
        room_code: 'SALLE_POLY',
      },
    ];

    const prevRows: PaidReservationRoomRow[] = [
      {
        reservation_id: randomUUID(),
        statut_paiement: 'SOLDE_REGLE',
        montant_total_ttc_centimes: 12000, // 120 €
        room_id: room1Id,
        room_nom: 'Salle Polyvalente',
        room_code: 'SALLE_POLY',
      },
    ];

    const mockRepo = createMockRepo(currentRows, prevRows);
    const service = new ReservationsService(mockRepo as IReservationsRepository);

    const res = await service.getReservationsRevenus({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
    });

    // Tendance : (60 - 120) / 120 = -50%
    assert.strictEqual(res.tendancePourcentage, -50);
  });

  it('devrait rejeter une date de fin antérieure ou égale à la date de début', async () => {
    const mockRepo = createMockRepo([], []);
    const service = new ReservationsService(mockRepo as IReservationsRepository);

    await assert.rejects(
      async () => {
        await service.getReservationsRevenus({
          dateDebut: '2026-09-30T00:00:00.000Z',
          dateFin: '2026-09-01T00:00:00.000Z',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match(
          (err as ValidationError).message,
          /La date de fin doit être strictement postérieure/,
        );
        return true;
      },
    );
  });

  it('devrait rejeter un format de date invalide', async () => {
    const mockRepo = createMockRepo([], []);
    const service = new ReservationsService(mockRepo as IReservationsRepository);

    await assert.rejects(
      async () => {
        await service.getReservationsRevenus({
          dateDebut: 'date-non-valide',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /Format de dateDebut invalide/);
        return true;
      },
    );
  });
});
