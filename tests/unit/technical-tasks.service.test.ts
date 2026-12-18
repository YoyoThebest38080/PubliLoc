/**
 * =============================================================================
 * PubliLoc — Tests Unitaires du Service des Tâches Techniques
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 12 : Validation du cycle de vie et de l'automatisation des tâches techniques
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TechnicalTasksService } from '../../src/backend/modules/technical-tasks/technical-tasks.service';
import { ITechnicalTasksRepository } from '../../src/backend/modules/technical-tasks/technical-tasks.repository';
import {
  TechnicalTaskEntity,
  TechnicalTaskWithDetails,
  CreateTechnicalTaskInput,
  UpdateTechnicalTaskInput,
  TechnicalTaskFilterOptions,
  TECHNICAL_TASK_TYPES,
  TECHNICAL_TASK_PRIORITIES,
  TECHNICAL_TASK_STATUSES,
} from '../../src/backend/modules/technical-tasks/technical-tasks.types';
import { NotFoundError, ValidationError } from '../../src/backend/errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('TechnicalTasksService Unit Tests', () => {
  const managerUser: JwtUserPayload = {
    sub: '11111111-1111-4111-8111-111111111111',
    email: 'gestionnaire@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF',
  };

  const sampleTask: TechnicalTaskEntity = {
    id: '33333333-3333-4333-8333-333333333333',
    titre: 'Nettoyage Grande Salle',
    description: 'Nettoyage des sols et sanitaires',
    type: TECHNICAL_TASK_TYPES.NETTOYAGE,
    priorite: TECHNICAL_TASK_PRIORITIES.NORMALE,
    statut: TECHNICAL_TASK_STATUSES.A_FAIRE,
    reservation_id: '44444444-4444-4444-8444-444444444444',
    room_id: '55555555-5555-4555-8555-555555555555',
    damage_id: null,
    assigne_a_user_id: null,
    date_echeance: new Date('2026-10-15T18:00:00Z'),
    date_cloture: null,
    rapport: null,
    created_at: new Date('2026-10-01T10:00:00Z'),
    updated_at: new Date('2026-10-01T10:00:00Z'),
  };

  function createMockRepo(
    overrides: Partial<ITechnicalTasksRepository> = {},
  ): ITechnicalTasksRepository {
    const tasks = new Map<string, TechnicalTaskEntity>([[sampleTask.id, { ...sampleTask }]]);

    return {
      create: async (data: CreateTechnicalTaskInput) => {
        const newTask: TechnicalTaskEntity = {
          id: `new-task-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          titre: data.titre,
          description: data.description ?? null,
          type: data.type,
          priorite: data.priorite || TECHNICAL_TASK_PRIORITIES.NORMALE,
          statut: data.statut || TECHNICAL_TASK_STATUSES.A_FAIRE,
          reservation_id: data.reservation_id ?? null,
          room_id: data.room_id ?? null,
          damage_id: data.damage_id ?? null,
          assigne_a_user_id: data.assigne_a_user_id ?? null,
          date_echeance: data.date_echeance ? new Date(data.date_echeance) : null,
          date_cloture: null,
          rapport: data.rapport ?? null,
          created_at: new Date(),
          updated_at: new Date(),
        };
        tasks.set(newTask.id, newTask);
        return newTask;
      },
      findById: async (id: string) => {
        const t = tasks.get(id);
        if (!t) return null;
        return {
          ...t,
          reservation: t.reservation_id
            ? {
                id: t.reservation_id,
                reference: 'RES-2026-0001',
                titre_evenement: 'Gala',
                statut: 'VALIDEE',
              }
            : null,
          room: t.room_id ? { id: t.room_id, nom: 'Salle des Fêtes', code: 'SALLE-FETES' } : null,
          assigne_a: t.assigne_a_user_id
            ? { id: t.assigne_a_user_id, nom: 'Agent', prenom: 'Paul', email: 'paul@publiloc.fr' }
            : null,
        } as TechnicalTaskWithDetails;
      },
      findAll: async (options?: TechnicalTaskFilterOptions) => {
        let list = Array.from(tasks.values());
        if (options?.statut) {
          list = list.filter(t => t.statut === options.statut);
        }
        if (options?.type) {
          list = list.filter(t => t.type === options.type);
        }
        return {
          tasks: list.map(t => ({ ...t })) as TechnicalTaskWithDetails[],
          total: list.length,
        };
      },
      update: async (id: string, data: UpdateTechnicalTaskInput) => {
        const t = tasks.get(id);
        if (!t) return null;
        const updated = {
          ...t,
          ...data,
          date_echeance: data.date_echeance ? new Date(data.date_echeance) : t.date_echeance,
          date_cloture:
            data.date_cloture !== undefined
              ? data.date_cloture
                ? new Date(data.date_cloture)
                : null
              : t.date_cloture,
          updated_at: new Date(),
        };
        tasks.set(id, updated);
        return updated;
      },
      delete: async (id: string) => {
        return tasks.delete(id);
      },
      findExistingTask: async criteria => {
        for (const t of tasks.values()) {
          if (t.type !== criteria.type) continue;
          if (criteria.reservation_id && t.reservation_id !== criteria.reservation_id) continue;
          if (criteria.room_id && t.room_id !== criteria.room_id) continue;
          if (criteria.damage_id && t.damage_id !== criteria.damage_id) continue;
          return t;
        }
        return null;
      },
      ...overrides,
    };
  }

  describe('createTask', () => {
    it('devrait créer une tâche technique avec succès et appliquer les valeurs par défaut', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      const task = await service.createTask(
        {
          titre: 'Installation estrade',
          type: TECHNICAL_TASK_TYPES.PREPARATION_SALLE,
        },
        managerUser,
      );

      assert.ok(task.id);
      assert.strictEqual(task.titre, 'Installation estrade');
      assert.strictEqual(task.type, TECHNICAL_TASK_TYPES.PREPARATION_SALLE);
      assert.strictEqual(task.priorite, TECHNICAL_TASK_PRIORITIES.NORMALE);
      assert.strictEqual(task.statut, TECHNICAL_TASK_STATUSES.A_FAIRE);
    });

    it('devrait rejeter la création si le titre est absent (ValidationError)', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      await assert.rejects(
        async () => {
          await service.createTask(
            {
              titre: '',
              type: TECHNICAL_TASK_TYPES.NETTOYAGE,
            },
            managerUser,
          );
        },
        (err: any) => err instanceof ValidationError,
      );
    });

    it('devrait rejeter la création si le type est invalide (ValidationError)', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      await assert.rejects(
        async () => {
          await service.createTask(
            {
              titre: 'Tâche invalide',
              type: 'TYPE_INCONNU' as any,
            },
            managerUser,
          );
        },
        (err: any) => err instanceof ValidationError,
      );
    });
  });

  describe('getTaskById', () => {
    it('devrait renvoyer les détails complets de la tâche si elle existe', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      const task = await service.getTaskById(sampleTask.id);
      assert.strictEqual(task.id, sampleTask.id);
      assert.strictEqual(task.titre, sampleTask.titre);
      assert.ok(task.reservation);
      assert.strictEqual(task.reservation.reference, 'RES-2026-0001');
    });

    it('devrait lever NotFoundError si la tâche n’existe pas', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      await assert.rejects(
        async () => {
          await service.getTaskById('00000000-0000-0000-0000-000000000000');
        },
        (err: any) => err instanceof NotFoundError,
      );
    });
  });

  describe('getAllTasks', () => {
    it('devrait filtrer les tâches par statut', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      const res = await service.getAllTasks({ statut: TECHNICAL_TASK_STATUSES.A_FAIRE });
      assert.strictEqual(res.total, 1);
      assert.strictEqual(res.tasks[0].statut, TECHNICAL_TASK_STATUSES.A_FAIRE);

      const resEmpty = await service.getAllTasks({ statut: TECHNICAL_TASK_STATUSES.TERMINEE });
      assert.strictEqual(resEmpty.total, 0);
    });
  });

  describe('updateTask & changeTaskStatus', () => {
    it('devrait mettre à jour le statut et renseigner automatiquement la date de clôture lors du passage à TERMINEE', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      const updated = await service.changeTaskStatus(
        sampleTask.id,
        TECHNICAL_TASK_STATUSES.TERMINEE,
        'Nettoyage terminé, locaux impeccables',
        managerUser,
      );

      assert.strictEqual(updated.statut, TECHNICAL_TASK_STATUSES.TERMINEE);
      assert.ok(updated.date_cloture);
      assert.strictEqual(updated.rapport, 'Nettoyage terminé, locaux impeccables');
    });

    it('devrait réinitialiser la date de clôture si la tâche est rouverte en cours', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      // Clôture
      await service.changeTaskStatus(
        sampleTask.id,
        TECHNICAL_TASK_STATUSES.TERMINEE,
        'Fait',
        managerUser,
      );

      // Réouverture
      const reopened = await service.changeTaskStatus(
        sampleTask.id,
        TECHNICAL_TASK_STATUSES.EN_COURS,
        undefined,
        managerUser,
      );

      assert.strictEqual(reopened.statut, TECHNICAL_TASK_STATUSES.EN_COURS);
      assert.strictEqual(reopened.date_cloture, null);
    });
  });

  describe('deleteTask', () => {
    it('devrait supprimer une tâche existante avec succès', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      await service.deleteTask(sampleTask.id, managerUser);
      await assert.rejects(
        async () => {
          await service.getTaskById(sampleTask.id);
        },
        (err: any) => err instanceof NotFoundError,
      );
    });
  });

  describe('Déclencheurs automatiques', () => {
    it('generatePreparationTasksForReservation : génère une tâche PREPARATION_SALLE avec échéance calculée', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      const reservation = {
        id: '99999999-9999-4999-8999-999999999999',
        reference: 'RES-2026-AUTO1',
        titre_evenement: 'Concert municipal',
        rooms: [
          {
            room_id: '88888888-8888-4888-8888-888888888888',
            room_nom: 'Salle Polyvalente',
            date_debut: new Date('2026-11-20T14:00:00Z'),
          },
        ],
      };

      const tasks = await service.generatePreparationTasksForReservation(reservation);
      assert.strictEqual(tasks.length, 1);
      assert.strictEqual(tasks[0].type, TECHNICAL_TASK_TYPES.PREPARATION_SALLE);
      assert.strictEqual(tasks[0].reservation_id, reservation.id);
      assert.strictEqual(tasks[0].room_id, reservation.rooms[0].room_id);
      assert.ok(tasks[0].titre.includes('Préparation'));
      assert.ok(tasks[0].date_echeance);

      // Vérification que l'échéance est 2 heures avant le début
      const expectedDue = new Date(reservation.rooms[0].date_debut.getTime() - 2 * 60 * 60 * 1000);
      assert.strictEqual(tasks[0].date_echeance?.toISOString(), expectedDue.toISOString());

      // Idempotence : un second appel immédiat ne recrée pas de tâche en doublon
      const secondCall = await service.generatePreparationTasksForReservation(reservation);
      assert.strictEqual(secondCall.length, 0);
    });

    it('generateCleaningTasksForReservation : génère une tâche NETTOYAGE avec échéance après la fin', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      const reservation = {
        id: '77777777-7777-4777-8777-777777777777',
        reference: 'RES-2026-AUTO2',
        titre_evenement: 'Assemblée générale',
        rooms: [
          {
            room_id: '66666666-6666-4666-8666-666666666666',
            room_nom: 'Salle du Conseil',
            date_fin: new Date('2026-11-22T22:00:00Z'),
          },
        ],
      };

      const tasks = await service.generateCleaningTasksForReservation(reservation);
      assert.strictEqual(tasks.length, 1);
      assert.strictEqual(tasks[0].type, TECHNICAL_TASK_TYPES.NETTOYAGE);
      assert.strictEqual(tasks[0].reservation_id, reservation.id);
      assert.ok(tasks[0].titre.includes('Nettoyage'));

      // Vérification de l'échéance : 24h après la fin
      const expectedDue = new Date(reservation.rooms[0].date_fin.getTime() + 24 * 60 * 60 * 1000);
      assert.strictEqual(tasks[0].date_echeance?.toISOString(), expectedDue.toISOString());

      // Idempotence
      const secondCall = await service.generateCleaningTasksForReservation(reservation);
      assert.strictEqual(secondCall.length, 0);
    });

    it('generateDamageTask : génère une tâche REPARATION_DOMMAGE avec priorité adaptée à la gravité', async () => {
      const repo = createMockRepo();
      const service = new TechnicalTasksService(repo);

      const damageId = '55555555-1111-4111-8111-555555555555';
      const task = await service.generateDamageTask({
        degradation: {
          id: damageId,
          element: 'Vitre brisée',
          description: 'Impact sur la baie vitrée nord',
          gravite: 'CRITIQUE',
          cout_estime_centimes: 45000,
        },
        reservationId: '44444444-2222-4222-8222-444444444444',
      });

      assert.ok(task);
      assert.strictEqual(task.type, TECHNICAL_TASK_TYPES.REPARATION_DOMMAGE);
      assert.strictEqual(task.priorite, TECHNICAL_TASK_PRIORITIES.URGENTE); // Gravité CRITIQUE -> URGENTE
      assert.strictEqual(task.damage_id, damageId);
      assert.ok(task.titre.includes('Réparation dommage : Vitre brisée'));
      assert.ok(task.description?.includes('450.00 €'));

      // Idempotence
      const duplicate = await service.generateDamageTask({
        degradation: {
          id: damageId,
          element: 'Vitre brisée',
          description: 'Impact sur la baie vitrée nord',
          gravite: 'CRITIQUE',
        },
        reservationId: '44444444-2222-4222-8222-444444444444',
      });
      assert.strictEqual(duplicate?.id, task.id);
    });
  });
});
