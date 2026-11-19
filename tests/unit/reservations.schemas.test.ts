/**
 * =============================================================================
 * Tests Unitaires : Schémas Zod du Module Réservations
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des contraintes de validation :
 * - Validation stricte des données requises (titre, nature, créneaux)
 * - Validation temporelle (dateFin > dateDebut)
 * - Support de la nomenclature camelCase et snake_case
 * - Validation du matériel associé (quantité positive, UUID)
 * - Filtrage et pagination des requêtes de consultation
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  createReservationSchema,
  createReservationRoomSchema,
  createReservationEquipmentSchema,
  reservationQuerySchema,
  refuserReservationSchema,
  annulerReservationSchema,
} from '../../src/backend/modules/reservations/reservations.schemas';

describe('Reservations Schemas Unit Tests', () => {
  const validRoomId = '11111111-1111-4111-8111-111111111111';
  const validEquipmentId = '22222222-2222-4222-8222-222222222222';

  describe('createReservationRoomSchema', () => {
    it('valide un créneau de salle conforme', () => {
      const parsed = createReservationRoomSchema.parse({
        roomId: validRoomId,
        dateDebut: '2026-06-15T09:00:00Z',
        dateFin: '2026-06-15T18:00:00Z',
        uniteTarification: 'JOURNEE',
      });

      assert.strictEqual(parsed.roomId, validRoomId);
      assert.strictEqual(parsed.uniteTarification, 'JOURNEE');
    });

    it('accepte les champs en snake_case', () => {
      const parsed = createReservationRoomSchema.parse({
        room_id: validRoomId,
        date_debut: '2026-06-15T09:00:00Z',
        date_fin: '2026-06-15T18:00:00Z',
        unite_tarification: 'DEMI_JOURNEE',
      });

      assert.strictEqual(parsed.roomId, validRoomId);
      assert.strictEqual(parsed.uniteTarification, 'DEMI_JOURNEE');
    });

    it('rejette si dateFin <= dateDebut', () => {
      assert.throws(
        () => {
          createReservationRoomSchema.parse({
            roomId: validRoomId,
            dateDebut: '2026-06-15T18:00:00Z',
            dateFin: '2026-06-15T09:00:00Z',
          });
        },
        (err: any) => {
          return err.issues.some((i: any) =>
            i.message.includes('postérieure à la date de début')
          );
        }
      );
    });

    it('rejette un UUID de salle invalide', () => {
      assert.throws(() => {
        createReservationRoomSchema.parse({
          roomId: 'not-a-uuid',
          dateDebut: '2026-06-15T09:00:00Z',
          dateFin: '2026-06-15T18:00:00Z',
        });
      });
    });
  });

  describe('createReservationEquipmentSchema', () => {
    it('valide un équipement conforme', () => {
      const parsed = createReservationEquipmentSchema.parse({
        equipmentId: validEquipmentId,
        quantite: 5,
        uniteTarification: 'UNITE_JOUR',
      });

      assert.strictEqual(parsed.equipmentId, validEquipmentId);
      assert.strictEqual(parsed.quantite, 5);
      assert.strictEqual(parsed.uniteTarification, 'UNITE_JOUR');
    });

    it('rejette une quantité nulle ou négative', () => {
      assert.throws(() => {
        createReservationEquipmentSchema.parse({
          equipmentId: validEquipmentId,
          quantite: 0,
        });
      });

      assert.throws(() => {
        createReservationEquipmentSchema.parse({
          equipmentId: validEquipmentId,
          quantite: -2,
        });
      });
    });
  });

  describe('createReservationSchema', () => {
    it('valide une réservation complète avec créneau et matériel', () => {
      const payload = {
        titreEvenement: 'Assemblée Générale Annuelle',
        natureEvenement: 'REUNION',
        nombrePersonnesAttendu: 45,
        creneaux: [
          {
            roomId: validRoomId,
            dateDebut: '2026-09-20T08:00:00Z',
            dateFin: '2026-09-20T19:00:00Z',
            uniteTarification: 'JOURNEE',
          },
        ],
        equipements: [
          {
            equipmentId: validEquipmentId,
            quantite: 2,
          },
        ],
      };

      const parsed = createReservationSchema.parse(payload);
      assert.strictEqual(parsed.titreEvenement, 'Assemblée Générale Annuelle');
      assert.strictEqual(parsed.natureEvenement, 'REUNION');
      assert.strictEqual(parsed.nombrePersonnesAttendu, 45);
      assert.strictEqual(parsed.creneaux.length, 1);
      assert.strictEqual(parsed.equipements?.length, 1);
    });

    it('rejette une réservation sans créneau de salle', () => {
      assert.throws(() => {
        createReservationSchema.parse({
          titreEvenement: 'Fête de quartier',
          natureEvenement: 'FESTIVITE',
          creneaux: [],
        });
      });
    });

    it("rejette un titre d'événement trop court (< 3 caractères)", () => {
      assert.throws(() => {
        createReservationSchema.parse({
          titreEvenement: 'AG',
          natureEvenement: 'REUNION',
          creneaux: [
            {
              roomId: validRoomId,
              dateDebut: '2026-09-20T08:00:00Z',
              dateFin: '2026-09-20T19:00:00Z',
            },
          ],
        });
      });
    });

    it("rejette une nature d'événement inexistante", () => {
      assert.throws(() => {
        createReservationSchema.parse({
          titreEvenement: 'Événement Inconnu',
          natureEvenement: 'RAVE_PARTY',
          creneaux: [
            {
              roomId: validRoomId,
              dateDebut: '2026-09-20T08:00:00Z',
              dateFin: '2026-09-20T19:00:00Z',
            },
          ],
        });
      });
    });
  });

  describe('reservationQuerySchema', () => {
    it('applique les valeurs par défaut de pagination', () => {
      const parsed = reservationQuerySchema.parse({});
      assert.strictEqual(parsed.page, 1);
      assert.strictEqual(parsed.limit, 20);
    });

    it('parse correctement les filtres valides', () => {
      const parsed = reservationQuerySchema.parse({
        statut: 'EN_ATTENTE_INSTRUCTION',
        page: '2',
        limit: '10',
      });
      assert.strictEqual(parsed.statut, 'EN_ATTENTE_INSTRUCTION');
      assert.strictEqual(parsed.page, 2);
      assert.strictEqual(parsed.limit, 10);
    });

    it('valide les filtres de période dateDebut et dateFin en camelCase et snake_case', () => {
      const parsedCamel = reservationQuerySchema.parse({
        dateDebut: '2026-09-01T00:00:00.000Z',
        dateFin: '2026-09-30T23:59:59.999Z',
      });
      assert.strictEqual(parsedCamel.dateDebut, '2026-09-01T00:00:00.000Z');
      assert.strictEqual(parsedCamel.dateFin, '2026-09-30T23:59:59.999Z');
      assert.strictEqual(parsedCamel.limit, 100);

      const parsedSnake = reservationQuerySchema.parse({
        date_debut: '2026-10-01',
        date_fin: '2026-10-31',
      });
      assert.strictEqual(parsedSnake.dateDebut, '2026-10-01');
      assert.strictEqual(parsedSnake.dateFin, '2026-10-31');
      assert.strictEqual(parsedSnake.limit, 100);
    });

    it('rejette si dateFin est strictement antérieure à dateDebut', () => {
      assert.throws(
        () => {
          reservationQuerySchema.parse({
            dateDebut: '2026-09-30T00:00:00.000Z',
            dateFin: '2026-09-01T00:00:00.000Z',
          });
        },
        (err: any) => {
          return err.issues.some((i: any) =>
            i.message.includes('postérieure ou égale à la date de début')
          );
        }
      );
    });
  });

  describe('refuserReservationSchema', () => {
    it('valide un motif de refus valide en camelCase', () => {
      const parsed = refuserReservationSchema.parse({
        motifRefus: 'Capacité de la salle dépassée pour cet événement.',
      });
      assert.strictEqual(parsed.motifRefus, 'Capacité de la salle dépassée pour cet événement.');
    });

    it('valide un motif de refus valide en snake_case', () => {
      const parsed = refuserReservationSchema.parse({
        motif_refus: 'Créneau indisponible suite à des travaux municipaux.',
      });
      assert.strictEqual(parsed.motifRefus, 'Créneau indisponible suite à des travaux municipaux.');
    });

    it('rejette si motifRefus est absent ou vide', () => {
      assert.throws(() => {
        refuserReservationSchema.parse({});
      });

      assert.throws(() => {
        refuserReservationSchema.parse({ motifRefus: '   ' });
      });
    });
  });

  describe('annulerReservationSchema', () => {
    it('accepte sans motif d’annulation (objet vide ou non fourni)', () => {
      const parsedEmpty = annulerReservationSchema.parse({});
      assert.strictEqual(parsedEmpty.motifAnnulation, undefined);

      const parsedNull = annulerReservationSchema.parse(null);
      assert.strictEqual(parsedNull.motifAnnulation, undefined);
    });

    it('accepte un motif d’annulation valide en camelCase', () => {
      const parsed = annulerReservationSchema.parse({
        motifAnnulation: 'Imprévu familial, report de la fête.',
      });
      assert.strictEqual(parsed.motifAnnulation, 'Imprévu familial, report de la fête.');
    });

    it('accepte un motif d’annulation valide en snake_case', () => {
      const parsed = annulerReservationSchema.parse({
        motif_annulation: 'Annulation demandée par l’association.',
      });
      assert.strictEqual(parsed.motifAnnulation, 'Annulation demandée par l’association.');
    });

    it('rejette un motif d’annulation dépassant 1000 caractères', () => {
      assert.throws(() => {
        annulerReservationSchema.parse({
          motifAnnulation: 'A'.repeat(1001),
        });
      });
    });
  });
});
