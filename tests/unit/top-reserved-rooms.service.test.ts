/**
 * =============================================================================
 * Tests Unitaires : Top des Salles les Plus Réservées (Étape 15 — Évolution)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : CDC — Synthèse et classement des réservations pour le profil ADMINISTRATEUR
 *
 * Cas testés :
 * 1. Calcul du classement et sélection du Top 5
 * 2. Gestion des égalités (départage déterministe alphabétique par nom de salle)
 * 3. Période vide (aucune réservation enregistrée : counts = 0 sans crash)
 * 4. Présence de salles sans réservation (comptabilisées à 0 et classées après les salles réservées)
 * 5. Respect du paramètre limit (ex: limit = 3)
 * 6. Validation des dates (dateFin <= dateDebut lève ValidationError, format invalide)
 * 7. Période par défaut (mois courant)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'crypto';
import { RoomsService } from '../../src/backend/modules/rooms/rooms.service';
import { IRoomsRepository } from '../../src/backend/modules/rooms/rooms.repository';
import { RoomWithPhotos } from '../../src/backend/modules/rooms/rooms.types';
import { ValidationError } from '../../src/backend/errors/app-error';

describe('RoomsService — Top des Salles les Plus Réservées (Étape 15)', () => {
  const room1Id = randomUUID();
  const room2Id = randomUUID();
  const room3Id = randomUUID();
  const room4Id = randomUUID();
  const room5Id = randomUUID();
  const room6Id = randomUUID();

  const makeMockRoom = (id: string, code: string, nom: string, actif = true): RoomWithPhotos => ({
    id,
    code,
    nom,
    description: null,
    adresse: 'Rue de la Mairie',
    code_postal: '38080',
    ville: "L'Isle-d'Abeau",
    latitude: null,
    longitude: null,
    capacite_debout: 150,
    capacite_assise: 80,
    surface_m2: 120,
    acces_pmr: true,
    cuisine_equipee: true,
    climatisation: false,
    parking: true,
    sono_video: true,
    reglement_interieur_doc_id: null,
    actif,
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-01-01'),
    photos: [],
  });

  it('devrait classer les salles par ordre décroissant du nombre de réservations (Top 5)', async () => {
    const activeRooms = [
      makeMockRoom(room1Id, 'SALLE_A', 'Salle Albert Camus'),
      makeMockRoom(room2Id, 'SALLE_B', 'Salle Boris Vian'),
      makeMockRoom(room3Id, 'SALLE_C', 'Salle Colette'),
      makeMockRoom(room4Id, 'SALLE_D', 'Salle Diderot'),
      makeMockRoom(room5Id, 'SALLE_E', 'Salle Éluard'),
      makeMockRoom(room6Id, 'SALLE_F', 'Salle Flaubert'),
    ];

    const mockReservationCounts = [
      { roomId: room1Id, reservationsCount: 12, creneauxCount: 15 },
      { roomId: room2Id, reservationsCount: 8, creneauxCount: 10 },
      { roomId: room3Id, reservationsCount: 25, creneauxCount: 30 },
      { roomId: room4Id, reservationsCount: 3, creneauxCount: 4 },
      { roomId: room5Id, reservationsCount: 18, creneauxCount: 22 },
      { roomId: room6Id, reservationsCount: 1, creneauxCount: 1 },
    ];

    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => activeRooms,
      getRoomsReservationCounts: async () => mockReservationCounts,
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getTopReservedRooms({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
      limit: 5,
    });

    assert.strictEqual(res.totalSallesActives, 6);
    assert.strictEqual(res.limit, 5);
    assert.strictEqual(res.topSalles.length, 5);

    // 1ère salle : Colette (25)
    assert.strictEqual(res.topSalles[0].roomId, room3Id);
    assert.strictEqual(res.topSalles[0].reservationsCount, 25);

    // 2ème salle : Éluard (18)
    assert.strictEqual(res.topSalles[1].roomId, room5Id);
    assert.strictEqual(res.topSalles[1].reservationsCount, 18);

    // 3ème salle : Albert Camus (12)
    assert.strictEqual(res.topSalles[2].roomId, room1Id);
    assert.strictEqual(res.topSalles[2].reservationsCount, 12);

    // 4ème salle : Boris Vian (8)
    assert.strictEqual(res.topSalles[3].roomId, room2Id);
    assert.strictEqual(res.topSalles[3].reservationsCount, 8);

    // 5ème salle : Diderot (3)
    assert.strictEqual(res.topSalles[4].roomId, room4Id);
    assert.strictEqual(res.topSalles[4].reservationsCount, 3);
  });

  it('devrait gérer les égalités de manière déterministe par ordre alphabétique du nom', async () => {
    const activeRooms = [
      makeMockRoom(room1Id, 'SALLE_Z', 'Salle Zola'),
      makeMockRoom(room2Id, 'SALLE_A', 'Salle Aragon'),
      makeMockRoom(room3Id, 'SALLE_M', 'Salle Molière'),
    ];

    // Les trois salles ont exactement 5 réservations
    const mockReservationCounts = [
      { roomId: room1Id, reservationsCount: 5, creneauxCount: 5 },
      { roomId: room2Id, reservationsCount: 5, creneauxCount: 6 },
      { roomId: room3Id, reservationsCount: 5, creneauxCount: 7 },
    ];

    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => activeRooms,
      getRoomsReservationCounts: async () => mockReservationCounts,
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getTopReservedRooms({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
    });

    assert.strictEqual(res.topSalles.length, 3);
    // Ordre attendu : Aragon, Molière, Zola
    assert.strictEqual(res.topSalles[0].roomNom, 'Salle Aragon');
    assert.strictEqual(res.topSalles[1].roomNom, 'Salle Molière');
    assert.strictEqual(res.topSalles[2].roomNom, 'Salle Zola');
  });

  it('devrait gérer une période vide (aucune réservation) sans erreur et attribuer 0 réservation à chaque salle', async () => {
    const activeRooms = [
      makeMockRoom(room1Id, 'SALLE_A', 'Salle A'),
      makeMockRoom(room2Id, 'SALLE_B', 'Salle B'),
    ];

    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => activeRooms,
      getRoomsReservationCounts: async () => [], // Aucun compte
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getTopReservedRooms({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
    });

    assert.strictEqual(res.topSalles.length, 2);
    assert.strictEqual(res.topSalles[0].reservationsCount, 0);
    assert.strictEqual(res.topSalles[0].creneauxCount, 0);
    assert.strictEqual(res.topSalles[1].reservationsCount, 0);
    assert.strictEqual(res.topSalles[1].creneauxCount, 0);
    // Tri alphabétique
    assert.strictEqual(res.topSalles[0].roomNom, 'Salle A');
    assert.strictEqual(res.topSalles[1].roomNom, 'Salle B');
  });

  it('devrait inclure les salles sans réservation avec un compteur de 0 après les salles réservées', async () => {
    const activeRooms = [
      makeMockRoom(room1Id, 'SALLE_ACTIVE_NON_RESERVEE', 'Salle Non Réservée'),
      makeMockRoom(room2Id, 'SALLE_RESERVEE', 'Salle Très Demandée'),
    ];

    const mockReservationCounts = [
      { roomId: room2Id, reservationsCount: 7, creneauxCount: 9 },
      // room1Id n'a aucune réservation
    ];

    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => activeRooms,
      getRoomsReservationCounts: async () => mockReservationCounts,
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getTopReservedRooms({
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
    });

    assert.strictEqual(res.topSalles.length, 2);
    assert.strictEqual(res.topSalles[0].roomNom, 'Salle Très Demandée');
    assert.strictEqual(res.topSalles[0].reservationsCount, 7);
    assert.strictEqual(res.topSalles[1].roomNom, 'Salle Non Réservée');
    assert.strictEqual(res.topSalles[1].reservationsCount, 0);
  });

  it('devrait lever une ValidationError si dateFin <= dateDebut', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [],
      getRoomsReservationCounts: async () => [],
    };
    const service = new RoomsService(mockRepo as IRoomsRepository);

    await assert.rejects(
      async () => {
        await service.getTopReservedRooms({
          dateDebut: '2026-09-30T00:00:00.000Z',
          dateFin: '2026-09-01T00:00:00.000Z',
        });
      },
      (err: unknown) => {
        assert(err instanceof ValidationError);
        assert.match((err as Error).message, /postérieure/);
        return true;
      },
    );
  });

  it('devrait lever une ValidationError si le format de date est invalide', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [],
      getRoomsReservationCounts: async () => [],
    };
    const service = new RoomsService(mockRepo as IRoomsRepository);

    await assert.rejects(
      async () => {
        await service.getTopReservedRooms({
          dateDebut: 'invalid-date-string',
        });
      },
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      },
    );
  });

  it('devrait calculer par défaut sur le mois courant si aucune date n’est transmise', async () => {
    let capturedStart = '';
    let capturedEnd = '';

    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async () => [makeMockRoom(room1Id, 'SALLE_DEF', 'Salle Défaut')],
      getRoomsReservationCounts: async (s, e) => {
        capturedStart = s;
        capturedEnd = e;
        return [{ roomId: room1Id, reservationsCount: 2, creneauxCount: 2 }];
      },
    };
    const service = new RoomsService(mockRepo as IRoomsRepository);

    const res = await service.getTopReservedRooms();

    assert.ok(capturedStart.length > 0);
    assert.ok(capturedEnd.length > 0);
    assert.ok(new Date(res.dateFin).getTime() > new Date(res.dateDebut).getTime());
    assert.strictEqual(res.topSalles.length, 1);
    assert.strictEqual(res.topSalles[0].reservationsCount, 2);
  });
});
