/**
 * =============================================================================
 * Tests Unitaires : RoomsService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier strictes :
 * - Les salles désactivées ne doivent JAMAIS fuiter dans les résultats publics
 * - getPublicRoomById renvoie NotFoundError (404) si la salle est inactive
 * - Validations de cohérence métier (surface > 0, capacités >= 0, au moins une > 0)
 * - Gestion atomique des photos
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { RoomsService } from '../../src/backend/modules/rooms/rooms.service';
import { IRoomsRepository } from '../../src/backend/modules/rooms/rooms.repository';
import {
  RoomEntity,
  RoomWithPhotos,
  RoomPhotoEntity,
  CreateRoomInput,
} from '../../src/backend/modules/rooms/rooms.types';
import { NotFoundError, ConflictError, ValidationError } from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('RoomsService Unit Tests', () => {
  const dummyManager = {
    sub: 'manager-uuid-1',
    email: 'gest@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF' as const,
  };

  const createSampleRoom = (overrides?: Partial<RoomEntity>): RoomWithPhotos => ({
    id: 'room-uuid-1',
    code: 'SALLE_FEST',
    nom: 'Salle des Fêtes',
    description: 'Grande salle communale',
    adresse: 'Place de la Mairie',
    code_postal: '38080',
    ville: "L'Isle-d'Abeau",
    capacite_debout: 250,
    capacite_assise: 180,
    surface_m2: 300,
    acces_pmr: true,
    cuisine_equipee: true,
    climatisation: false,
    parking: true,
    sono_video: true,
    reglement_interieur_doc_id: null,
    actif: true,
    created_at: new Date(),
    updated_at: new Date(),
    photos: [],
    ...overrides,
    latitude: overrides?.latitude !== undefined ? overrides.latitude : null,
    longitude: overrides?.longitude !== undefined ? overrides.longitude : null,
  });

  it('should only query active rooms when listPublicRooms is invoked', async () => {
    let capturedFilters: unknown;
    const mockRepo: Partial<IRoomsRepository> = {
      findAll: async filters => {
        capturedFilters = filters;
        return [createSampleRoom()];
      },
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);
    const result = await service.listPublicRooms({ capaciteMin: 50 });

    assert.deepStrictEqual(capturedFilters, {
      actifOnly: true,
      capaciteMin: 50,
      search: undefined,
    });
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].actif, true);
  });

  it('should throw NotFoundError if public user requests a deactivated room', async () => {
    const inactiveRoom = createSampleRoom({ actif: false });
    const mockRepo: Partial<IRoomsRepository> = {
      findById: async () => inactiveRoom,
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    await assert.rejects(
      async () => service.getPublicRoomById('room-uuid-1'),
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        assert.match((err as NotFoundError).message, /inactive/i);
        return true;
      },
    );
  });

  it('should throw NotFoundError if public user requests a non-existent room', async () => {
    const mockRepo: Partial<IRoomsRepository> = {
      findById: async () => null,
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    await assert.rejects(async () => service.getPublicRoomById('unknown-uuid'), NotFoundError);
  });

  it('should return active room successfully when getPublicRoomById is called', async () => {
    const activeRoom = createSampleRoom({ actif: true });
    const mockRepo: Partial<IRoomsRepository> = {
      findById: async () => activeRoom,
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);
    const room = await service.getPublicRoomById('room-uuid-1');

    assert.strictEqual(room.id, 'room-uuid-1');
    assert.strictEqual(room.actif, true);
  });

  it('should allow manager to view an inactive room with getRoomById', async () => {
    const inactiveRoom = createSampleRoom({ actif: false });
    const mockRepo: Partial<IRoomsRepository> = {
      findById: async () => inactiveRoom,
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);
    const room = await service.getRoomById('room-uuid-1');

    assert.strictEqual(room.id, 'room-uuid-1');
    assert.strictEqual(room.actif, false);
  });

  it('should reject creation if surface_m2 <= 0', async () => {
    const mockRepo: Partial<IRoomsRepository> = {};
    const service = new RoomsService(mockRepo as IRoomsRepository);

    const invalidInput: CreateRoomInput = {
      code: 'TEST',
      nom: 'Test',
      adresse: 'Rue test',
      surface_m2: 0,
      capacite_assise: 50,
      capacite_debout: 50,
    };

    await assert.rejects(
      async () => service.createRoom(invalidInput, { user: dummyManager }),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /surface/i);
        return true;
      },
    );
  });

  it('should reject creation if both capacite_assise and capacite_debout are 0', async () => {
    const mockRepo: Partial<IRoomsRepository> = {};
    const service = new RoomsService(mockRepo as IRoomsRepository);

    const invalidInput: CreateRoomInput = {
      code: 'TEST',
      nom: 'Test',
      adresse: 'Rue test',
      surface_m2: 100,
      capacite_assise: 0,
      capacite_debout: 0,
    };

    await assert.rejects(
      async () => service.createRoom(invalidInput, { user: dummyManager }),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /capacité/i);
        return true;
      },
    );
  });

  it('should reject creation with ConflictError if room code already exists', async () => {
    const existingRoom = createSampleRoom({ code: 'DUPLICATE_CODE' });
    const mockRepo: Partial<IRoomsRepository> = {
      findByCode: async code => (code === 'DUPLICATE_CODE' ? existingRoom : null),
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const input: CreateRoomInput = {
      code: 'DUPLICATE_CODE',
      nom: 'Salle Doublon',
      adresse: 'Rue Test',
      surface_m2: 80,
      capacite_assise: 40,
    };

    await assert.rejects(
      async () => service.createRoom(input, { user: dummyManager }),
      (err: unknown) => {
        assert.ok(err instanceof ConflictError);
        assert.match((err as ConflictError).message, /existe déjà/i);
        return true;
      },
    );
  });

  it('should create room successfully when valid data is provided', async () => {
    const input: CreateRoomInput = {
      code: 'NOUVELLE_SALLE',
      nom: 'Nouvelle Salle',
      adresse: '10 avenue Jean Jaurès',
      surface_m2: 150,
      capacite_assise: 80,
      capacite_debout: 120,
    };

    let createdData: unknown;
    const mockRepo: Partial<IRoomsRepository> = {
      findByCode: async () => null,
      create: async data => {
        createdData = data;
        return {
          id: 'new-uuid',
          ...data,
          code_postal: data.code_postal ?? '38080',
          ville: data.ville ?? "L'Isle-d'Abeau",
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          capacite_debout: data.capacite_debout ?? 0,
          capacite_assise: data.capacite_assise ?? 0,
          description: data.description ?? null,
          acces_pmr: data.acces_pmr ?? true,
          cuisine_equipee: data.cuisine_equipee ?? false,
          climatisation: data.climatisation ?? false,
          parking: data.parking ?? true,
          sono_video: data.sono_video ?? false,
          reglement_interieur_doc_id: data.reglement_interieur_doc_id ?? null,
          actif: data.actif ?? true,
          created_at: new Date(),
          updated_at: new Date(),
        };
      },
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);
    const room = await service.createRoom(input, { user: dummyManager });

    assert.strictEqual(room.id, 'new-uuid');
    assert.strictEqual(room.code, 'NOUVELLE_SALLE');
    assert.deepStrictEqual(createdData, input);
  });

  it('should deactivate a room (soft delete) and return it with actif = false', async () => {
    const existing = createSampleRoom({ actif: true });
    let deactivatedId: string | null = null;

    const mockRepo: Partial<IRoomsRepository> = {
      findById: async id => (id === existing.id ? existing : null),
      deactivate: async id => {
        deactivatedId = id;
        return { ...existing, actif: false };
      },
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);
    const result = await service.deactivateRoom(existing.id, { user: dummyManager });

    assert.strictEqual(deactivatedId, existing.id);
    assert.strictEqual(result.actif, false);
  });

  it('should manage photo operations and set primary photo atomically', async () => {
    const existingRoom = createSampleRoom();
    const photo1: RoomPhotoEntity = {
      id: 'photo-1',
      room_id: existingRoom.id,
      document_id: 'doc-1',
      ordre: 0,
      legende: 'Vue 1',
      is_principale: true,
      created_at: new Date(),
    };
    const photo2: RoomPhotoEntity = {
      id: 'photo-2',
      room_id: existingRoom.id,
      document_id: 'doc-2',
      ordre: 1,
      legende: 'Vue 2',
      is_principale: false,
      created_at: new Date(),
    };

    let primaryUpdatedTo: string | null = null;

    const mockRepo: Partial<IRoomsRepository> = {
      findById: async () => existingRoom,
      getPhotosByRoomId: async () => [photo1, photo2],
      setPrimaryPhoto: async (_roomId, photoId) => {
        primaryUpdatedTo = photoId;
        return { ...photo2, is_principale: true };
      },
    };

    const service = new RoomsService(mockRepo as IRoomsRepository);

    const photos = await service.getPhotos(existingRoom.id);
    assert.strictEqual(photos.length, 2);

    const updatedPrimary = await service.setPrimaryPhoto(existingRoom.id, 'photo-2', {
      user: dummyManager,
    });
    assert.strictEqual(primaryUpdatedTo, 'photo-2');
    assert.strictEqual(updatedPrimary.is_principale, true);
  });

  describe('getRoomAvailability', () => {
    it('devrait retourner les créneaux occupés et calculer les dates indisponibles format YYYY-MM-DD', async () => {
      const roomId = 'b0100000-0000-4000-a000-000000000001';
      const mockRepo: Partial<IRoomsRepository> = {
        findById: async () =>
          ({
            id: roomId,
            code: 'NYMPHEAS',
            nom: 'Salle des Nymphéas',
            description: null,
            surface_m2: 250,
            capacite_assise: 120,
            capacite_debout: 200,
            cuisine_equipee: true,
            sono_video: true,
            acces_pmr: true,
            climatisation: false,
            parking_places: 50,
            caution_defaut_centimes: 50000,
            actif: true,
            adresse: '1 rue des Fleurs',
            code_postal: '38080',
            ville: "L'Isle-d'Abeau",
            parking: true,
            reglement_interieur_doc_id: null,
            created_at: new Date(),
            updated_at: new Date(),
            photos: [],
          }) as any,
        getRoomOccupiedSlots: async () => [
          {
            id: 'slot-1',
            dateDebut: '2026-10-10T10:00:00.000Z',
            dateFin: '2026-10-10T18:00:00.000Z',
            statutCreneau: 'CONFIRME',
          },
          {
            id: 'slot-2',
            dateDebut: '2026-10-14T08:00:00.000Z',
            dateFin: '2026-10-15T12:00:00.000Z',
            statutCreneau: 'OPTION_TEMPORAIRE',
          },
        ],
      };

      const service = new RoomsService(mockRepo as IRoomsRepository);
      const result = await service.getRoomAvailability(roomId);

      assert.strictEqual(result.roomId, roomId);
      assert.strictEqual(result.roomNom, 'Salle des Nymphéas');
      assert.strictEqual(result.actif, true);
      assert.strictEqual(result.occupiedSlots.length, 2);
      assert.ok(result.unavailableDates.includes('2026-10-10'));
      assert.ok(result.unavailableDates.includes('2026-10-14'));
      assert.ok(result.unavailableDates.includes('2026-10-15'));
    });

    it('devrait lever NotFoundError si la salle est introuvable', async () => {
      const mockRepo: Partial<IRoomsRepository> = {
        findById: async () => null,
        findByCode: async () => null,
      };

      const service = new RoomsService(mockRepo as IRoomsRepository);

      await assert.rejects(
        async () => {
          await service.getRoomAvailability('00000000-0000-0000-0000-000000000000');
        },
        {
          message: 'Salle municipale introuvable',
        },
      );
    });
  });
});
