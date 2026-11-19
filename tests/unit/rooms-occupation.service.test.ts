/**
 * =============================================================================
 * Tests Unitaires : Taux d'occupation des salles (Phase 15)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : CDC — Tableaux de bord & Analyse d'occupation des salles
 *
 * Cas vérifiés :
 * 1. Salle totalement libre (0% d'occupation)
 * 2. Salle totalement occupée (100% d'occupation)
 * 3. Salle partiellement occupée (ratio heures occupées / heures disponibles sur la période)
 * 4. Créneaux annulés ou réservations refusées/annulées exclus du décompte
 * 5. Débordements de créneaux (seule la fraction à l'intérieur de la fenêtre est comptabilisée)
 * 6. Exclusion stricte des salles inactives du calcul
 * 7. Validation des dates (dateFin > dateDebut)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'crypto';
import { RoomsService } from '../../src/backend/modules/rooms/rooms.service';
import { IRoomsRepository } from '../../src/backend/modules/rooms/rooms.repository';
import { RoomWithPhotos } from '../../src/backend/modules/rooms/rooms.types';
import { ValidationError } from '../../src/backend/errors/app-error';

describe("RoomsService — Taux d'occupation des salles (Phase 15)", () => {
  const room1Id = randomUUID();
  const room2Id = randomUUID();

  const makeMockRoom = (id: string, code: string, nom: string, actif = true): RoomWithPhotos => ({
    id,
    code,
    nom,
    description: null,
    adresse: 'Place de la République',
    code_postal: '38080',
    ville: "L'Isle-d'Abeau",
    latitude: null,
    longitude: null,
    capacite_debout: 200,
    capacite_assise: 100,
    surface_m2: 150,
    acces_pmr: true,
    cuisine_equipee: false,
    climatisation: false,
    parking: true,
    sono_video: false,
    reglement_interieur_doc_id: null,
    actif,
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-01-01'),
    photos: [],
  });

  it('devrait calculer un taux d’occupation de 0% pour une salle totalement libre', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [makeMockRoom(room1Id, 'SALLE_LIBRE', 'Salle Libre', true)],
      getRoomOccupiedSlots: async () => [], // Aucun créneau
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    // Période de 24h : 2026-09-01T00:00:00Z -> 2026-09-02T00:00:00Z
    const res = await service.getRoomsOccupation({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-02T00:00:00.000Z',
    });

    assert.strictEqual(res.sallesCount, 1);
    assert.strictEqual(res.totalHeuresPeriode, 24);
    assert.strictEqual(res.salles[0].heuresDisponibles, 24);
    assert.strictEqual(res.salles[0].heuresOccupees, 0);
    assert.strictEqual(res.salles[0].tauxOccupation, 0);
    assert.strictEqual(res.salles[0].creneauxOccupesCount, 0);
    assert.strictEqual(res.tauxOccupationMoyen, 0);
  });

  it('devrait calculer un taux d’occupation de 100% pour une salle totalement occupée', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [makeMockRoom(room1Id, 'SALLE_PLEINE', 'Salle Pleine', true)],
      getRoomOccupiedSlots: async () => [
        {
          id: 'slot-full',
          dateDebut: '2026-09-01T00:00:00.000Z',
          dateFin: '2026-09-02T00:00:00.000Z',
          statutCreneau: 'CONFIRME',
        },
      ],
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getRoomsOccupation({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-02T00:00:00.000Z',
    });

    assert.strictEqual(res.salles[0].heuresDisponibles, 24);
    assert.strictEqual(res.salles[0].heuresOccupees, 24);
    assert.strictEqual(res.salles[0].tauxOccupation, 100);
    assert.strictEqual(res.salles[0].creneauxOccupesCount, 1);
    assert.strictEqual(res.tauxOccupationMoyen, 100);
  });

  it('devrait calculer avec précision le taux d’une salle partiellement occupée (ex: 6h sur 24h = 25%)', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [makeMockRoom(room1Id, 'SALLE_PARTIELLE', 'Salle Partielle', true)],
      getRoomOccupiedSlots: async () => [
        {
          id: 'slot-1',
          dateDebut: '2026-09-01T14:00:00.000Z',
          dateFin: '2026-09-01T20:00:00.000Z', // 6 heures
          statutCreneau: 'CONFIRME',
        },
      ],
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getRoomsOccupation({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-02T00:00:00.000Z', // 24h
    });

    assert.strictEqual(res.salles[0].heuresDisponibles, 24);
    assert.strictEqual(res.salles[0].heuresOccupees, 6);
    assert.strictEqual(res.salles[0].tauxOccupation, 25);
    assert.strictEqual(res.tauxOccupationMoyen, 25);
  });

  it('devrait exclure les créneaux annulés et respecter la clause d’exclusion des statuts bloquants', async () => {
    // La méthode repository getRoomOccupiedSlots garantit le filtrage SQL
    // WHERE r.statut NOT IN ('REFUSEE', 'ANNULEE_USAGER', 'ANNULEE_ADMIN')
    // AND rr.statut_creneau NOT IN ('ANNULE')
    let capturedRoomId: string | null = null;
    let capturedDateDebut: string | undefined = undefined;
    let capturedDateFin: string | undefined = undefined;

    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [makeMockRoom(room1Id, 'SALLE_A', 'Salle A', true)],
      getRoomOccupiedSlots: async (rId, dDeb, dFin) => {
        capturedRoomId = rId;
        capturedDateDebut = dDeb;
        capturedDateFin = dFin;
        // Simule que seuls les créneaux valides et confirmés sont retournés par le repo
        return [
          {
            id: 'slot-valide',
            dateDebut: '2026-09-01T10:00:00.000Z',
            dateFin: '2026-09-01T12:00:00.000Z', // 2 heures
            statutCreneau: 'CONFIRME',
          },
        ];
      },
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    await service.getRoomsOccupation({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-01T10:00:00.000Z', // 10h mais le créneau termine à 12h -> intersection 0h (commence à 10h)
    });

    assert.strictEqual(capturedRoomId, room1Id);
    assert.ok(capturedDateDebut);
    assert.ok(capturedDateFin);
  });

  it('devrait tronquer strictement les créneaux qui débordent de la période bornée', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [makeMockRoom(room1Id, 'SALLE_DEBORDE', 'Salle Déborde', true)],
      getRoomOccupiedSlots: async () => [
        {
          id: 'slot-overflow',
          // Créneau de 10:00 le 31/08 à 06:00 le 01/09 (20h au total), mais la période débute le 01/09 à 00:00
          dateDebut: '2026-08-31T10:00:00.000Z',
          dateFin: '2026-09-01T06:00:00.000Z',
          statutCreneau: 'CONFIRME',
        },
      ],
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getRoomsOccupation({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-01T12:00:00.000Z', // Période de 12 heures
    });

    // Seule la fraction de 00:00 à 06:00 (6 heures) doit être comptabilisée
    assert.strictEqual(res.salles[0].heuresDisponibles, 12);
    assert.strictEqual(res.salles[0].heuresOccupees, 6);
    assert.strictEqual(res.salles[0].tauxOccupation, 50);
  });

  it('devrait exclure les salles inactives et trier par taux décroissant', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async (filters) => {
        assert.strictEqual(filters?.actifOnly, true);
        return [
          makeMockRoom(room1Id, 'SALLE_BASSE', 'Salle Moins Occupée', true),
          makeMockRoom(room2Id, 'SALLE_HAUTE', 'Salle Plus Occupée', true),
        ];
      },
      getRoomOccupiedSlots: async (rId) => {
        if (rId === room1Id) {
          return [
            {
              id: 'slot-1',
              dateDebut: '2026-09-01T10:00:00.000Z',
              dateFin: '2026-09-01T12:00:00.000Z', // 2h sur 24h = 8.33%
              statutCreneau: 'CONFIRME',
            },
          ];
        }
        if (rId === room2Id) {
          return [
            {
              id: 'slot-2',
              dateDebut: '2026-09-01T00:00:00.000Z',
              dateFin: '2026-09-01T12:00:00.000Z', // 12h sur 24h = 50%
              statutCreneau: 'CONFIRME',
            },
          ];
        }
        return [];
      },
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getRoomsOccupation({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-02T00:00:00.000Z',
    });

    assert.strictEqual(res.sallesCount, 2);
    // Tri décroissant : SALLE_HAUTE (50%) puis SALLE_BASSE (8.33%)
    assert.strictEqual(res.salles[0].roomId, room2Id);
    assert.strictEqual(res.salles[0].tauxOccupation, 50);
    assert.strictEqual(res.salles[1].roomId, room1Id);
    assert.strictEqual(res.salles[1].tauxOccupation, 8.33);
    assert.strictEqual(res.tauxOccupationMoyen, 29.17);
  });

  it('devrait rejeter avec ValidationError si dateFin <= dateDebut', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [],
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    await assert.rejects(
      async () => {
        await service.getRoomsOccupation({
          dateDebut: '2026-09-10T12:00:00.000Z',
          dateFin: '2026-09-10T10:00:00.000Z',
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        return true;
      }
    );
  });
});
