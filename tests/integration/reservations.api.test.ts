/**
 * =============================================================================
 * Tests d'Intégration API : Module Réservations (PostgreSQL Cloud SQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité aux exigences strictes du prompt :
 * - Création réussie avec calcul certifié du montant total (salle + matériel)
 * - Rejet explicite si le profil usager est incomplet (400 Bad Request)
 * - Conflit propre (409 Conflict) en cas de chevauchement avec un créneau confirmé
 * - Isolation stricte des accès : un citoyen ne consulte que ses réservations (403 sinon)
 * - Accès complet pour un gestionnaire / administrateur
 * - Nettoyage garanti de toutes les données de test
 * =============================================================================
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';

import {
  GET as getReservationsRoute,
  POST as postReservationsRoute,
} from '../../app/api/reservations/route';
import { GET as getReservationByIdRoute } from '../../app/api/reservations/[id]/route';
import { PATCH as patchValiderRoute } from '../../app/api/reservations/[id]/valider/route';
import { PATCH as patchRefuserRoute } from '../../app/api/reservations/[id]/refuser/route';
import {
  PATCH as patchAnnulerRoute,
  POST as postAnnulerRoute,
} from '../../app/api/reservations/[id]/annuler/route';
import {
  POST as postSeriesRoute,
  GET as getSeriesRoute,
} from '../../app/api/reservations/series/route';
import { GET as getSeriesByIdRoute } from '../../app/api/reservations/series/[id]/route';
import { POST as postValiderSerieRoute } from '../../app/api/reservations/series/[id]/valider/route';
import { POST as postRefuserSerieRoute } from '../../app/api/reservations/series/[id]/refuser/route';
import { POST as postAnnulerSerieRoute } from '../../app/api/reservations/series/[id]/annuler/route';

import { query, closePool } from '../../src/backend/database/pool';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('Reservations API Integration Tests (PostgreSQL Cloud SQL)', () => {
  const testRunId = Math.random().toString(36).substring(2, 8);
  const gestEmail = `gest.res.${testRunId}@publiloc.fr`;
  const citoyen1Email = `citoyen1.res.${testRunId}@publiloc.fr`;
  const citoyen2Email = `citoyen2.res.${testRunId}@publiloc.fr`;
  const citoyenIncompletEmail = `incomplet.res.${testRunId}@publiloc.fr`;

  let gestionnaireUserId: string;
  let gestionnaireToken: string;

  let citoyen1UserId: string;
  let citoyen1Token: string;

  let citoyen2UserId: string;
  let citoyen2Token: string;

  let citoyenIncompletUserId: string;
  let citoyenIncompletToken: string;

  let testRoomId: string;
  let testRoomTariffId: string;
  let testEquipmentId: string;
  let testEquipmentTariffId: string;

  const createdReservationIds: string[] = [];
  const createdRoomTariffIds: string[] = [];
  const createdEquipmentTariffIds: string[] = [];
  const createdRoomIds: string[] = [];
  const createdEquipmentIds: string[] = [];
  const createdUserIds: string[] = [];

  before(async () => {
    // 1. Utilisateur Gestionnaire
    const gestRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
       RETURNING id;`,
      [gestEmail, USER_ROLES.GESTIONNAIRE],
    );
    gestionnaireUserId = gestRes.rows[0].id;
    createdUserIds.push(gestionnaireUserId);
    gestionnaireToken = authService.generateToken({
      sub: gestionnaireUserId,
      email: gestEmail,
      role: USER_ROLES.GESTIONNAIRE,
      statut: 'ACTIF',
    }).token;

    // 2. Utilisateur Citoyen 1 (profil complet)
    const cit1Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
       RETURNING id;`,
      [citoyen1Email, USER_ROLES.CITOYEN],
    );
    citoyen1UserId = cit1Res.rows[0].id;
    createdUserIds.push(citoyen1UserId);
    citoyen1Token = authService.generateToken({
      sub: citoyen1UserId,
      email: citoyen1Email,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'Martin', 'Claire', '0601020304', '15 rue des Lilas', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyen1UserId],
    );

    // 3. Utilisateur Citoyen 2 (profil complet)
    const cit2Res = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
       RETURNING id;`,
      [citoyen2Email, USER_ROLES.CITOYEN],
    );
    citoyen2UserId = cit2Res.rows[0].id;
    createdUserIds.push(citoyen2UserId);
    citoyen2Token = authService.generateToken({
      sub: citoyen2UserId,
      email: citoyen2Email,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'Dubois', 'Thomas', '0605060708', '20 avenue de la Gare', '38080', 'L''Isle-d''Abeau', TRUE);`,
      [citoyen2UserId],
    );

    // 4. Utilisateur Citoyen Incomplet (SANS profil dans user_profiles)
    const incRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, role_id, statut)
       VALUES ($1, 'dummy_hash', $2, 'ACTIF')
       RETURNING id;`,
      [citoyenIncompletEmail, USER_ROLES.CITOYEN],
    );
    citoyenIncompletUserId = incRes.rows[0].id;
    createdUserIds.push(citoyenIncompletUserId);
    citoyenIncompletToken = authService.generateToken({
      sub: citoyenIncompletUserId,
      email: citoyenIncompletEmail,
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    // 5. Salle municipale de test
    const roomRes = await query<{ id: string }>(
      `INSERT INTO rooms (
        code, nom, description, adresse, code_postal, ville,
        capacite_debout, capacite_assise, surface_m2, actif
       ) VALUES ($1, $2, 'Salle pour tests réservations', 'Place de la Mairie', '38080', 'L''Isle-d''Abeau', 150, 100, 180, TRUE)
       RETURNING id;`,
      [`ROOM_RES_${testRunId}`, `Salle Polyvalente ${testRunId}`],
    );
    testRoomId = roomRes.rows[0].id;
    createdRoomIds.push(testRoomId);

    // Tarif actif pour la salle
    const rTariffRes = await query<{ id: string }>(
      `INSERT INTO room_tariffs (
        room_id, user_profile_type, unite_tarification,
        prix_ht_centimes, taux_tva, prix_ttc_centimes, caution_centimes,
        date_effet, actif
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'JOURNEE', 20000, 20.0, 24000, 80000, '2026-01-01', TRUE)
       RETURNING id;`,
      [testRoomId],
    );
    testRoomTariffId = rTariffRes.rows[0].id;
    createdRoomTariffIds.push(testRoomTariffId);

    // 6. Matériel de test
    const equipRes = await query<{ id: string }>(
      `INSERT INTO equipment (
        code, nom, description, categorie, quantite_stock, caution_unitaire_centimes, actif
       ) VALUES ($1, $2, 'Matériel de projection', 'AUDIOVISUEL', 5, 15000, TRUE)
       RETURNING id;`,
      [`EQ_RES_${testRunId}`, `Vidéoprojecteur HD ${testRunId}`],
    );
    testEquipmentId = equipRes.rows[0].id;
    createdEquipmentIds.push(testEquipmentId);

    // Tarif actif pour le matériel
    const eqTariffRes = await query<{ id: string }>(
      `INSERT INTO equipment_tariffs (
        equipment_id, user_profile_type, unite_tarification,
        prix_ht_centimes, taux_tva, prix_ttc_centimes, caution_unitaire_centimes,
        date_effet, actif
       ) VALUES ($1, 'PARTICULIER_RESIDENT', 'UNITE_JOUR', 3000, 20.0, 3600, 15000, '2026-01-01', TRUE)
       RETURNING id;`,
      [testEquipmentId],
    );
    testEquipmentTariffId = eqTariffRes.rows[0].id;
    createdEquipmentTariffIds.push(testEquipmentTariffId);
  });

  after(async () => {
    // Nettoyage complet
    if (createdReservationIds.length > 0) {
      await query(`DELETE FROM reservation_equipments WHERE reservation_id = ANY($1::uuid[]);`, [
        createdReservationIds,
      ]);
      await query(`DELETE FROM reservation_rooms WHERE reservation_id = ANY($1::uuid[]);`, [
        createdReservationIds,
      ]);
      await query(`DELETE FROM reservations WHERE id = ANY($1::uuid[]);`, [createdReservationIds]);
    }
    if (createdRoomTariffIds.length > 0) {
      await query(`DELETE FROM room_tariffs WHERE id = ANY($1::uuid[]);`, [createdRoomTariffIds]);
    }
    if (createdEquipmentTariffIds.length > 0) {
      await query(`DELETE FROM equipment_tariffs WHERE id = ANY($1::uuid[]);`, [
        createdEquipmentTariffIds,
      ]);
    }
    if (createdRoomIds.length > 0) {
      await query(`DELETE FROM reservation_rooms WHERE room_id = ANY($1::uuid[]);`, [
        createdRoomIds,
      ]);
      await query(`DELETE FROM rooms WHERE id = ANY($1::uuid[]);`, [createdRoomIds]);
    }
    if (createdEquipmentIds.length > 0) {
      await query(`DELETE FROM reservation_equipments WHERE equipment_id = ANY($1::uuid[]);`, [
        createdEquipmentIds,
      ]);
      await query(`DELETE FROM equipment WHERE id = ANY($1::uuid[]);`, [createdEquipmentIds]);
    }
    if (createdUserIds.length > 0) {
      await query(
        `DELETE FROM reservation_equipments WHERE reservation_id IN (SELECT id FROM reservations WHERE user_id = ANY($1::uuid[]));`,
        [createdUserIds],
      );
      await query(
        `DELETE FROM reservation_rooms WHERE reservation_id IN (SELECT id FROM reservations WHERE user_id = ANY($1::uuid[]));`,
        [createdUserIds],
      );
      await query(`DELETE FROM reservations WHERE user_id = ANY($1::uuid[]);`, [createdUserIds]);
      await query(`DELETE FROM reservation_series WHERE user_id = ANY($1::uuid[]);`, [
        createdUserIds,
      ]);
      await query(`DELETE FROM user_profiles WHERE user_id = ANY($1::uuid[]);`, [createdUserIds]);
      await query(`DELETE FROM users WHERE id = ANY($1::uuid[]);`, [createdUserIds]);
    }
    await closePool();
  });

  describe('1. Création de réservation (POST /api/reservations)', () => {
    it('rejette un appel sans authentification (401 Unauthorized)', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          titreEvenement: 'Soirée dansante',
          natureEvenement: 'FESTIVITE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-11-10T08:00:00Z',
              dateFin: '2026-11-10T20:00:00Z',
            },
          ],
        }),
      });

      const res = await postReservationsRoute(req);
      assert.strictEqual(res.status, 401);
    });

    it('rejette la réservation si le profil utilisateur est incomplet (400 Bad Request)', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyenIncompletToken}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Soirée privée',
          natureEvenement: 'ANNIVERSAIRE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-11-12T08:00:00Z',
              dateFin: '2026-11-12T20:00:00Z',
            },
          ],
        }),
      });

      const res = await postReservationsRoute(req);
      assert.strictEqual(res.status, 400);

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.ok(
        json.error.message.includes('incomplet') || json.error.message.includes('compléter'),
        `Message attendu sur profil incomplet, obtenu : ${json.error.message}`,
      );
    });

    it('crée avec succès une réservation avec salle et matériel, calculant correctement les totaux (201 Created)', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Mariage de Sophie et Marc',
          natureEvenement: 'MARIAGE',
          nombrePersonnesAttendu: 90,
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-11-14T08:00:00Z',
              dateFin: '2026-11-14T22:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
          equipements: [
            {
              equipmentId: testEquipmentId,
              quantite: 2,
              uniteTarification: 'UNITE_JOUR',
            },
          ],
        }),
      });

      const res = await postReservationsRoute(req);
      assert.strictEqual(res.status, 201);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data);

      const created = json.data;
      createdReservationIds.push(created.id);

      assert.strictEqual(created.statut, 'EN_ATTENTE_INSTRUCTION');
      assert.match(created.reference, /^RES-\d{4}-\d{6}$/);

      // Salle: 24 000 TTC, Caution: 80 000
      // Matériel: 2 * 3 600 = 7 200 TTC, Caution: 2 * 15 000 = 30 000
      // Total TTC = 24 000 + 7 200 = 31 200
      // Caution Totale = 80 000 + 30 000 = 110 000
      assert.strictEqual(created.montant_total_ttc_centimes, 31200);
      assert.strictEqual(created.caution_totale_centimes, 110000);
      assert.strictEqual(created.rooms.length, 1);
      assert.strictEqual(created.rooms[0].statut_creneau, 'EN_ATTENTE');
      assert.strictEqual(created.equipments.length, 1);
      assert.strictEqual(created.equipments[0].quantite, 2);
    });

    it('rejette avec un 409 Conflit si un créneau chevauche un créneau déjà confirmé', async () => {
      // 1. On insère d'abord directement un créneau confirmé sur la salle
      const confirmedRes = await query<{ id: string }>(
        `INSERT INTO reservations (
          reference, user_id, titre_evenement, nature_evenement, statut,
          montant_total_ht_centimes, montant_total_ttc_centimes, caution_totale_centimes
         ) VALUES ($1, $2, 'Événement Officiel Déjà Validé', 'REUNION', 'VALIDEE', 10000, 12000, 50000)
         RETURNING id;`,
        [`RES-CONF-${testRunId}`, gestionnaireUserId],
      );
      createdReservationIds.push(confirmedRes.rows[0].id);

      await query(
        `INSERT INTO reservation_rooms (
          reservation_id, room_id, date_debut, date_fin, statut_creneau, prix_ttc_centimes
         ) VALUES ($1, $2, '2026-12-01 10:00:00+00', '2026-12-01 18:00:00+00', 'CONFIRME', 12000);`,
        [confirmedRes.rows[0].id, testRoomId],
      );

      // 2. On tente de créer une nouvelle réservation chevauchant ce créneau confirmé (ex: 14:00 à 20:00)
      const req = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Événement en conflit',
          natureEvenement: 'SPECTACLE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-12-01T14:00:00Z',
              dateFin: '2026-12-01T20:00:00Z',
            },
          ],
        }),
      });

      const res = await postReservationsRoute(req);
      assert.strictEqual(
        res.status,
        409,
        `Statut attendu 409 pour chevauchement, obtenu : ${res.status}`,
      );

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.ok(
        json.error.message.includes('déjà réservé') || json.error.message.includes('créneau'),
        `Message d'erreur attendu sur conflit de créneau, obtenu : ${json.error.message}`,
      );
    });
  });

  describe('2. Consultation et isolation des accès (GET /api/reservations & GET /api/reservations/:id)', () => {
    let citoyen1ResId: string;
    let citoyen2ResId: string;

    before(async () => {
      // Création d'une réservation pour Citoyen 1
      const req1 = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Réservation Citoyen 1',
          natureEvenement: 'ANNIVERSAIRE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-12-10T08:00:00Z',
              dateFin: '2026-12-10T18:00:00Z',
            },
          ],
        }),
      });
      const res1 = await postReservationsRoute(req1);
      const json1 = await res1.json();
      citoyen1ResId = json1.data.id;
      createdReservationIds.push(citoyen1ResId);

      // Création d'une réservation pour Citoyen 2
      const req2 = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen2Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Réservation Citoyen 2',
          natureEvenement: 'REUNION',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-12-15T08:00:00Z',
              dateFin: '2026-12-15T18:00:00Z',
            },
          ],
        }),
      });
      const res2 = await postReservationsRoute(req2);
      const json2 = await res2.json();
      citoyen2ResId = json2.data.id;
      createdReservationIds.push(citoyen2ResId);
    });

    it('GET /api/reservations : un citoyen ne voit que ses propres réservations', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations', {
        headers: { authorization: `Bearer ${citoyen1Token}` },
      });

      const res = await getReservationsRoute(req);
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));

      // Toutes les réservations retournées doivent appartenir à Citoyen 1
      for (const item of json.data) {
        assert.strictEqual(
          item.user_id,
          citoyen1UserId,
          `La réservation ${item.id} n'appartient pas à Citoyen 1`,
        );
      }

      const hasCitoyen2Res = json.data.some((item: any) => item.id === citoyen2ResId);
      assert.strictEqual(
        hasCitoyen2Res,
        false,
        'Citoyen 1 ne doit pas voir la réservation de Citoyen 2',
      );
    });

    it('GET /api/reservations : un gestionnaire voit les réservations de tous les usagers', async () => {
      const req = new NextRequest('http://localhost:3000/api/reservations', {
        headers: { authorization: `Bearer ${gestionnaireToken}` },
      });

      const res = await getReservationsRoute(req);
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));

      const hasCitoyen1 = json.data.some((item: any) => item.id === citoyen1ResId);
      const hasCitoyen2 = json.data.some((item: any) => item.id === citoyen2ResId);

      assert.strictEqual(
        hasCitoyen1,
        true,
        'Le gestionnaire doit voir la réservation de Citoyen 1',
      );
      assert.strictEqual(
        hasCitoyen2,
        true,
        'Le gestionnaire doit voir la réservation de Citoyen 2',
      );
    });

    it('GET /api/reservations/:id : le citoyen accède à sa propre réservation (200 OK)', async () => {
      const req = new NextRequest(`http://localhost:3000/api/reservations/${citoyen1ResId}`, {
        headers: { authorization: `Bearer ${citoyen1Token}` },
      });

      const res = await getReservationByIdRoute(req, {
        params: Promise.resolve({ id: citoyen1ResId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.id, citoyen1ResId);
      assert.strictEqual(json.data.rooms.length, 1);
    });

    it('GET /api/reservations/:id : un citoyen tentant d’accéder à la réservation d’un autre citoyen est rejeté (403 Forbidden)', async () => {
      const req = new NextRequest(`http://localhost:3000/api/reservations/${citoyen2ResId}`, {
        headers: { authorization: `Bearer ${citoyen1Token}` },
      });

      const res = await getReservationByIdRoute(req, {
        params: Promise.resolve({ id: citoyen2ResId }),
      });
      assert.strictEqual(
        res.status,
        403,
        `Statut attendu 403 pour accès non autorisé, obtenu : ${res.status}`,
      );

      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.ok(
        json.error.message.includes('autorisé') || json.error.message.includes('interdit'),
        `Message d'erreur attendu sur interdiction, obtenu : ${json.error.message}`,
      );
    });

    it('GET /api/reservations/:id : le gestionnaire peut consulter n’importe quelle réservation (200 OK)', async () => {
      const req = new NextRequest(`http://localhost:3000/api/reservations/${citoyen1ResId}`, {
        headers: { authorization: `Bearer ${gestionnaireToken}` },
      });

      const res = await getReservationByIdRoute(req, {
        params: Promise.resolve({ id: citoyen1ResId }),
      });
      assert.strictEqual(res.status, 200);

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.id, citoyen1ResId);
      assert.ok(json.data.demandeur);
      assert.strictEqual(json.data.demandeur.email, citoyen1Email);
    });
  });

  describe('Partie A : Références incrémentales et concurrence', () => {
    it('génère des références strictement croissantes sans aucune collision lors de créations concurrentes', async () => {
      const dates = [
        { debut: '2026-11-20T08:00:00Z', fin: '2026-11-20T12:00:00Z' },
        { debut: '2026-11-21T08:00:00Z', fin: '2026-11-21T12:00:00Z' },
        { debut: '2026-11-22T08:00:00Z', fin: '2026-11-22T12:00:00Z' },
      ];

      const createRequests = dates.map((d, idx) =>
        postReservationsRoute(
          new NextRequest('http://localhost:3000/api/reservations', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({
              titreEvenement: `Événement test concurrent ${idx + 1}`,
              natureEvenement: 'REUNION',
              creneaux: [
                {
                  roomId: testRoomId,
                  dateDebut: d.debut,
                  dateFin: d.fin,
                  uniteTarification: 'JOURNEE',
                },
              ],
            }),
          }),
        ),
      );

      const responses = await Promise.all(createRequests);
      const references: string[] = [];

      for (const res of responses) {
        assert.strictEqual(res.status, 201);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        createdReservationIds.push(json.data.id);
        references.push(json.data.reference);
        assert.match(json.data.reference, /^RES-\d{4}-\d{6}$/);
      }

      // Unicité absolue
      const uniqueRefs = new Set(references);
      assert.strictEqual(
        uniqueRefs.size,
        references.length,
        'Toutes les références doivent être uniques',
      );

      // Extraction des numéros de séquence (triés car Promise.all peut résoudre hors ordre) et vérification de la stricte croissance
      const sequenceNumbers = references
        .map(ref => parseInt(ref.split('-')[2], 10))
        .sort((a, b) => a - b);
      for (let i = 1; i < sequenceNumbers.length; i++) {
        assert.ok(
          sequenceNumbers[i] > sequenceNumbers[i - 1],
          `Les numéros de séquence doivent être strictement croissants: ${sequenceNumbers[i - 1]} -> ${sequenceNumbers[i]}`,
        );
      }
    });
  });

  describe('Partie B : Instruction des réservations (Validation & Refus)', () => {
    let reservationToValidateId: string;
    let reservationToRefuseId: string;
    let overlappingPendingResId: string;

    before(async () => {
      // Création de 2 réservations en attente d'instruction sur des créneaux distincts
      const req1 = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Fête municipale citoyenne',
          natureEvenement: 'SPECTACLE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-11-25T08:00:00Z',
              dateFin: '2026-11-25T18:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
        }),
      });
      const res1 = await postReservationsRoute(req1);
      const json1 = await res1.json();
      reservationToValidateId = json1.data.id;
      createdReservationIds.push(reservationToValidateId);

      // Réservation concurrente sur le MÊME créneau que reservationToValidateId (permis tant qu'en attente)
      const reqOverlap = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen2Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Assemblée générale concurrente',
          natureEvenement: 'REUNION',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-11-25T10:00:00Z',
              dateFin: '2026-11-25T14:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
        }),
      });
      const resOverlap = await postReservationsRoute(reqOverlap);
      const jsonOverlap = await resOverlap.json();
      overlappingPendingResId = jsonOverlap.data.id;
      createdReservationIds.push(overlappingPendingResId);

      // Réservation à refuser
      const req2 = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Répétition musicale',
          natureEvenement: 'AUTRE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2026-11-26T14:00:00Z',
              dateFin: '2026-11-26T18:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
        }),
      });
      const res2 = await postReservationsRoute(req2);
      const json2 = await res2.json();
      reservationToRefuseId = json2.data.id;
      createdReservationIds.push(reservationToRefuseId);
    });

    describe('PATCH /api/reservations/:id/valider', () => {
      it('rejette sans authentification (401 Unauthorized)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToValidateId}/valider`,
          { method: 'PATCH' },
        );
        const res = await patchValiderRoute(req, {
          params: Promise.resolve({ id: reservationToValidateId }),
        });
        assert.strictEqual(res.status, 401);
      });

      it('rejette un usager Citoyen avec 403 Forbidden (requireGestionnaire)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToValidateId}/valider`,
          {
            method: 'PATCH',
            headers: { authorization: `Bearer ${citoyen1Token}` },
          },
        );
        const res = await patchValiderRoute(req, {
          params: Promise.resolve({ id: reservationToValidateId }),
        });
        assert.strictEqual(res.status, 403);
      });

      it('valide avec succès la réservation par un gestionnaire (200 OK, statut VALIDEE, créneau CONFIRME)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToValidateId}/valider`,
          {
            method: 'PATCH',
            headers: { authorization: `Bearer ${gestionnaireToken}` },
          },
        );
        const res = await patchValiderRoute(req, {
          params: Promise.resolve({ id: reservationToValidateId }),
        });
        assert.strictEqual(res.status, 200);

        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.statut, 'VALIDEE');
        assert.strictEqual(json.data.decision_par_user_id, gestionnaireUserId);
        assert.ok(json.data.date_decision);
        assert.strictEqual(json.data.rooms[0].statut_creneau, 'CONFIRME');
      });

      it('rejette la ré-instruction d’une réservation déjà validée (400 Bad Request)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToValidateId}/valider`,
          {
            method: 'PATCH',
            headers: { authorization: `Bearer ${gestionnaireToken}` },
          },
        );
        const res = await patchValiderRoute(req, {
          params: Promise.resolve({ id: reservationToValidateId }),
        });
        assert.strictEqual(res.status, 400);

        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(json.error.message.includes('VALIDEE'));
      });

      it('rejette la validation d’une réservation concurrente chevauchant un créneau désormais confirmé (409 Conflict via GiST)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${overlappingPendingResId}/valider`,
          {
            method: 'PATCH',
            headers: { authorization: `Bearer ${gestionnaireToken}` },
          },
        );
        const res = await patchValiderRoute(req, {
          params: Promise.resolve({ id: overlappingPendingResId }),
        });
        assert.strictEqual(
          res.status,
          409,
          `Statut attendu 409 pour conflit de créneau confirmé, obtenu: ${res.status}`,
        );

        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(
          json.error.message.includes('conflit') || json.error.message.includes('chevauche'),
          `Message d'erreur attendu sur conflit de créneau, obtenu: ${json.error.message}`,
        );
      });
    });

    describe('PATCH /api/reservations/:id/refuser', () => {
      it('rejette sans authentification (401 Unauthorized)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToRefuseId}/refuser`,
          {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ motifRefus: 'Refus' }),
          },
        );
        const res = await patchRefuserRoute(req, {
          params: Promise.resolve({ id: reservationToRefuseId }),
        });
        assert.strictEqual(res.status, 401);
      });

      it('rejette un usager Citoyen avec 403 Forbidden', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToRefuseId}/refuser`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({ motifRefus: 'Refus' }),
          },
        );
        const res = await patchRefuserRoute(req, {
          params: Promise.resolve({ id: reservationToRefuseId }),
        });
        assert.strictEqual(res.status, 403);
      });

      it('rejette un gestionnaire si motifRefus est absent ou vide (400 / 422)', async () => {
        const reqWithoutMotif = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToRefuseId}/refuser`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${gestionnaireToken}`,
            },
            body: JSON.stringify({}),
          },
        );
        const resWithoutMotif = await patchRefuserRoute(reqWithoutMotif, {
          params: Promise.resolve({ id: reservationToRefuseId }),
        });
        assert.ok(
          resWithoutMotif.status === 400 || resWithoutMotif.status === 422,
          `Statut attendu 400 ou 422, obtenu: ${resWithoutMotif.status}`,
        );

        const reqEmptyMotif = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToRefuseId}/refuser`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${gestionnaireToken}`,
            },
            body: JSON.stringify({ motifRefus: '   ' }),
          },
        );
        const resEmptyMotif = await patchRefuserRoute(reqEmptyMotif, {
          params: Promise.resolve({ id: reservationToRefuseId }),
        });
        assert.ok(
          resEmptyMotif.status === 400 || resEmptyMotif.status === 422,
          `Statut attendu 400 ou 422, obtenu: ${resEmptyMotif.status}`,
        );
      });

      it('refuse avec succès la réservation avec motif (200 OK, statut REFUSEE, créneau ANNULE)', async () => {
        const motif =
          'La capacité de sécurité de la salle ne permet pas d’accueillir cet événement.';
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToRefuseId}/refuser`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${gestionnaireToken}`,
            },
            body: JSON.stringify({ motifRefus: motif }),
          },
        );
        const res = await patchRefuserRoute(req, {
          params: Promise.resolve({ id: reservationToRefuseId }),
        });
        assert.strictEqual(res.status, 200);

        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.statut, 'REFUSEE');
        assert.strictEqual(json.data.motif_refus, motif);
        assert.strictEqual(json.data.decision_par_user_id, gestionnaireUserId);
        assert.ok(json.data.date_decision);
        assert.strictEqual(json.data.rooms[0].statut_creneau, 'ANNULE');
      });

      it('rejette la ré-instruction d’une réservation déjà refusée (400 Bad Request)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${reservationToRefuseId}/refuser`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${gestionnaireToken}`,
            },
            body: JSON.stringify({ motifRefus: 'Autre motif' }),
          },
        );
        const res = await patchRefuserRoute(req, {
          params: Promise.resolve({ id: reservationToRefuseId }),
        });
        assert.strictEqual(res.status, 400);

        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(json.error.message.includes('REFUSEE'));
      });
    });
  });

  describe('Partie C : Annulation d’une réservation par l’usager', () => {
    let resEnAttenteCitoyen1Id: string;
    let resValideeCitoyen1Id: string;
    let resOverlappingCitoyen2Id: string;
    let resRefuseeCitoyen1Id: string;

    before(async () => {
      // 1. Réservation en attente pour citoyen 1
      const req1 = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Séance photo associative',
          natureEvenement: 'REUNION',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2027-04-10T08:00:00Z',
              dateFin: '2027-04-10T18:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
        }),
      });
      const res1 = await postReservationsRoute(req1);
      const json1 = await res1.json();
      resEnAttenteCitoyen1Id = json1.data.id;
      createdReservationIds.push(resEnAttenteCitoyen1Id);

      // 2. Réservation qui sera validée pour citoyen 1
      const req2 = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Concert de gala municipal',
          natureEvenement: 'SPECTACLE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2027-04-11T08:00:00Z',
              dateFin: '2027-04-11T18:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
        }),
      });
      const res2 = await postReservationsRoute(req2);
      const json2 = await res2.json();
      resValideeCitoyen1Id = json2.data.id;
      createdReservationIds.push(resValideeCitoyen1Id);

      // 3. Réservation concurrente de citoyen 2 chevauchant la réservation 2 (créée pendant qu'elle est en attente)
      const reqOverlap = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen2Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Répétition théâtre concurrente',
          natureEvenement: 'REUNION',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2027-04-11T10:00:00Z',
              dateFin: '2027-04-11T14:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
        }),
      });
      const resOverlap = await postReservationsRoute(reqOverlap);
      const jsonOverlap = await resOverlap.json();
      resOverlappingCitoyen2Id = jsonOverlap.data.id;
      createdReservationIds.push(resOverlappingCitoyen2Id);

      // Validation de la réservation 2 par le gestionnaire (confirme son créneau)
      const reqVal2 = new NextRequest(
        `http://localhost:3000/api/reservations/${resValideeCitoyen1Id}/valider`,
        {
          method: 'PATCH',
          headers: {
            authorization: `Bearer ${gestionnaireToken}`,
          },
        },
      );
      await patchValiderRoute(reqVal2, {
        params: Promise.resolve({ id: resValideeCitoyen1Id }),
      });

      // 4. Réservation refusée pour citoyen 1
      const reqRefusee = new NextRequest('http://localhost:3000/api/reservations', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${citoyen1Token}`,
        },
        body: JSON.stringify({
          titreEvenement: 'Événement qui sera refusé',
          natureEvenement: 'FESTIVITE',
          creneaux: [
            {
              roomId: testRoomId,
              dateDebut: '2027-04-12T08:00:00Z',
              dateFin: '2027-04-12T18:00:00Z',
              uniteTarification: 'JOURNEE',
            },
          ],
        }),
      });
      const resRef = await postReservationsRoute(reqRefusee);
      const jsonRef = await resRef.json();
      resRefuseeCitoyen1Id = jsonRef.data.id;
      createdReservationIds.push(resRefuseeCitoyen1Id);

      const reqRefAction = new NextRequest(
        `http://localhost:3000/api/reservations/${resRefuseeCitoyen1Id}/refuser`,
        {
          method: 'PATCH',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${gestionnaireToken}`,
          },
          body: JSON.stringify({ motifRefus: 'Salle non adaptée à cette festivité' }),
        },
      );
      await patchRefuserRoute(reqRefAction, {
        params: Promise.resolve({ id: resRefuseeCitoyen1Id }),
      });
    });

    describe('Sécurité & Contrôle d’accès (RBAC et Propriété)', () => {
      it('rejette une requête sans authentification (401 Unauthorized)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${resEnAttenteCitoyen1Id}/annuler`,
          {
            method: 'PATCH',
          },
        );
        const res = await patchAnnulerRoute(req, {
          params: Promise.resolve({ id: resEnAttenteCitoyen1Id }),
        });
        assert.strictEqual(res.status, 401);
        const json = await res.json();
        assert.strictEqual(json.success, false);
      });

      it('rejette avec 403 Forbidden si un citoyen tiers tente d’annuler la réservation', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${resEnAttenteCitoyen1Id}/annuler`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen2Token}`,
            },
            body: JSON.stringify({ motifAnnulation: 'Tentative illégitime' }),
          },
        );
        const res = await patchAnnulerRoute(req, {
          params: Promise.resolve({ id: resEnAttenteCitoyen1Id }),
        });
        assert.strictEqual(res.status, 403);
        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(json.error.message.includes('propriétaire'));
      });

      it('rejette avec 403 Forbidden si un gestionnaire tente d’annuler via la route usager', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${resEnAttenteCitoyen1Id}/annuler`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${gestionnaireToken}`,
            },
            body: JSON.stringify({ motifAnnulation: 'Annulation gestionnaire non autorisée ici' }),
          },
        );
        const res = await patchAnnulerRoute(req, {
          params: Promise.resolve({ id: resEnAttenteCitoyen1Id }),
        });
        assert.strictEqual(res.status, 403);
        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(json.error.message.includes('propriétaire'));
      });
    });

    describe('Annulation nominale et libération des créneaux', () => {
      it('annule avec succès depuis EN_ATTENTE_INSTRUCTION avec motif (200 OK, ANNULEE_USAGER, créneaux ANNULE)', async () => {
        const motif = 'Imprévu familial : annulation de l’événement.';
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${resEnAttenteCitoyen1Id}/annuler`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({ motifAnnulation: motif }),
          },
        );
        const res = await patchAnnulerRoute(req, {
          params: Promise.resolve({ id: resEnAttenteCitoyen1Id }),
        });
        assert.strictEqual(res.status, 200);

        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.statut, 'ANNULEE_USAGER');
        assert.strictEqual(json.data.motif_annulation, motif);
        assert.ok(json.data.date_decision);
        assert.strictEqual(json.data.rooms[0].statut_creneau, 'ANNULE');
      });

      it('annule avec succès depuis VALIDEE sans motif (200 OK, ANNULEE_USAGER, libération effective du créneau)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${resValideeCitoyen1Id}/annuler`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({}),
          },
        );
        const res = await patchAnnulerRoute(req, {
          params: Promise.resolve({ id: resValideeCitoyen1Id }),
        });
        assert.strictEqual(res.status, 200);

        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.statut, 'ANNULEE_USAGER');
        assert.strictEqual(json.data.motif_annulation, null);
        assert.ok(json.data.date_decision);
        assert.strictEqual(json.data.rooms[0].statut_creneau, 'ANNULE');

        // Vérification de la libération effective du créneau :
        // La réservation concurrente resOverlappingCitoyen2Id peut désormais être validée sans conflit 409 !
        const reqValOverlap = new NextRequest(
          `http://localhost:3000/api/reservations/${resOverlappingCitoyen2Id}/valider`,
          {
            method: 'PATCH',
            headers: {
              authorization: `Bearer ${gestionnaireToken}`,
            },
          },
        );
        const resValOverlap = await patchValiderRoute(reqValOverlap, {
          params: Promise.resolve({ id: resOverlappingCitoyen2Id }),
        });
        assert.strictEqual(resValOverlap.status, 200);
        const jsonValOverlap = await resValOverlap.json();
        assert.strictEqual(jsonValOverlap.success, true);
        assert.strictEqual(jsonValOverlap.data.statut, 'VALIDEE');
        assert.strictEqual(jsonValOverlap.data.rooms[0].statut_creneau, 'CONFIRME');
      });

      it('rejette la tentative d’annulation d’une réservation déjà annulée (400 Bad Request)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${resEnAttenteCitoyen1Id}/annuler`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({ motifAnnulation: 'Deuxième annulation' }),
          },
        );
        const res = await patchAnnulerRoute(req, {
          params: Promise.resolve({ id: resEnAttenteCitoyen1Id }),
        });
        assert.strictEqual(res.status, 400);
        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(json.error.message.includes('ANNULEE_USAGER'));
      });

      it('rejette la tentative d’annulation d’une réservation au statut REFUSEE (400 Bad Request)', async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/reservations/${resRefuseeCitoyen1Id}/annuler`,
          {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({ motifAnnulation: 'Tentative sur refusée' }),
          },
        );
        const res = await patchAnnulerRoute(req, {
          params: Promise.resolve({ id: resRefuseeCitoyen1Id }),
        });
        assert.strictEqual(res.status, 400);
        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(json.error.message.includes('REFUSEE'));
      });
    });

    describe('6. Séries récurrentes et gestion fine des occurrences (POST /api/reservations)', () => {
      it('génère avec succès une série sans conflit rattachée à une entité reservation_series (201 Created)', async () => {
        const req = new NextRequest('http://localhost:3000/api/reservations', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${citoyen1Token}`,
          },
          body: JSON.stringify({
            titreEvenement: 'Entraînements hebdomadaires de yoga',
            natureEvenement: 'REUNION',
            nombrePersonnesAttendu: 20,
            creneaux: [
              {
                roomId: testRoomId,
                dateDebut: '2026-11-03T18:00:00Z',
                dateFin: '2026-11-03T20:00:00Z',
                uniteTarification: 'JOURNEE',
              },
            ],
            recurrence: {
              frequence: 'HEBDOMADAIRE',
              intervalle: 1,
              nombreOccurrences: 3,
              modeConflit: 'IGNORER_CONFLITS',
            },
          }),
        });

        const res = await postReservationsRoute(req);
        assert.strictEqual(res.status, 201);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.isSeries, true);
        assert.strictEqual(json.data.totalDemandees, 3);
        assert.strictEqual(json.data.occurrencesCreees.length, 3);
        assert.strictEqual(json.data.occurrencesEnConflit.length, 0);

        for (const occ of json.data.occurrencesCreees) {
          createdReservationIds.push(occ.id);
        }

        // Vérification en base de données de la série
        const serieDb = await query<{
          id: string;
          reference: string;
          occurrences_creees: number;
          frequence: string;
        }>(
          'SELECT id, reference, occurrences_creees, frequence FROM reservation_series WHERE id = $1;',
          [json.data.serie.id],
        );
        assert.strictEqual(serieDb.rows.length, 1);
        assert.strictEqual(serieDb.rows[0].occurrences_creees, 3);
        assert.strictEqual(serieDb.rows[0].frequence, 'HEBDOMADAIRE');
      });

      it('gère les occurrences en conflit partiel en créant les occurrences libres et en signalant le conflit', async () => {
        // Poser d'abord une réservation confirmée pour générer un conflit sur la 2ème semaine (10 Nov 2026)
        const conflictRes = await query<{ id: string }>(
          `INSERT INTO reservations (
            reference, user_id, titre_evenement, nature_evenement, statut,
            montant_total_ht_centimes, montant_total_ttc_centimes, caution_totale_centimes,
            statut_paiement, statut_caution, date_demande
          ) VALUES ('RES-CONFLICT-SER', $1, 'Événement bloquant', 'REUNION', 'VALIDEE', 1000, 1200, 5000, 'EN_ATTENTE', 'NON_DEPOSEE', CURRENT_TIMESTAMP)
          RETURNING id;`,
          [citoyen2UserId],
        );
        createdReservationIds.push(conflictRes.rows[0].id);

        await query(
          `INSERT INTO reservation_rooms (
            reservation_id, room_id, date_debut, date_fin, statut_creneau
          ) VALUES ($1, $2, '2026-11-10T17:00:00Z', '2026-11-10T21:00:00Z', 'CONFIRME');`,
          [conflictRes.rows[0].id, testRoomId],
        );

        const req = new NextRequest('http://localhost:3000/api/reservations', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${citoyen1Token}`,
          },
          body: JSON.stringify({
            titreEvenement: 'Série avec conflit partiel',
            natureEvenement: 'REUNION',
            creneaux: [
              {
                roomId: testRoomId,
                dateDebut: '2026-11-03T18:00:00Z', // Semaine 1 libre
                dateFin: '2026-11-03T20:00:00Z',
              },
            ],
            recurrence: {
              frequence: 'HEBDOMADAIRE',
              intervalle: 1,
              nombreOccurrences: 3, // Semaine 2 (10 Nov) en conflit, Semaine 3 (17 Nov) libre
              modeConflit: 'IGNORER_CONFLITS',
            },
          }),
        });

        const res = await postReservationsRoute(req);
        assert.strictEqual(res.status, 201);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.isSeries, true);
        assert.strictEqual(json.data.occurrencesCreees.length, 2); // 1 et 3 créées
        assert.strictEqual(json.data.occurrencesEnConflit.length, 1); // 2 en conflit
        assert.strictEqual(json.data.occurrencesEnConflit[0].occurrenceIndex, 2);

        for (const occ of json.data.occurrencesCreees) {
          createdReservationIds.push(occ.id);
        }
      });

      it('interrompt la série et renvoie 409 Conflict en mode TOUT_OU_RIEN si un créneau est occupé', async () => {
        const req = new NextRequest('http://localhost:3000/api/reservations', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${citoyen1Token}`,
          },
          body: JSON.stringify({
            titreEvenement: 'Série tout ou rien bloquée',
            natureEvenement: 'REUNION',
            creneaux: [
              {
                roomId: testRoomId,
                dateDebut: '2026-11-03T18:00:00Z',
                dateFin: '2026-11-03T20:00:00Z',
                uniteTarification: 'JOURNEE',
              },
            ],
            recurrence: {
              frequence: 'HEBDOMADAIRE',
              intervalle: 1,
              nombreOccurrences: 3, // Semaine 2 toujours occupée
              modeConflit: 'TOUT_OU_RIEN',
            },
          }),
        });

        const res = await postReservationsRoute(req);
        assert.strictEqual(res.status, 409);
        const json = await res.json();
        assert.strictEqual(json.success, false);
        assert.ok(json.error.message.includes('tout-ou-rien'));
      });

      it('permet la création dédiée, la consultation, la validation et l’annulation au niveau série', async () => {
        // Dates futures dynamiques (+60 jours) pour garantir la validation des occurrences futures
        const futureStart = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
        futureStart.setUTCHours(9, 0, 0, 0);
        const futureEnd = new Date(futureStart.getTime() + 3 * 60 * 60 * 1000);

        // 1. Création via la route dédiée POST /api/reservations/series
        const createReq = new NextRequest('http://localhost:3000/api/reservations/series', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${citoyen1Token}`,
          },
          body: JSON.stringify({
            titreEvenement: 'Cycle trimestriel de formation',
            natureEvenement: 'CONGRES',
            nombrePersonnesAttendu: 15,
            creneaux: [
              {
                roomId: testRoomId,
                dateDebut: futureStart.toISOString(),
                dateFin: futureEnd.toISOString(),
                uniteTarification: 'JOURNEE',
              },
            ],
            recurrence: {
              frequence: 'HEBDOMADAIRE',
              intervalle: 1,
              nombreOccurrences: 3,
              modeConflit: 'IGNORER_CONFLITS',
            },
          }),
        });

        const createRes = await postSeriesRoute(createReq);
        assert.strictEqual(createRes.status, 201);
        const createJson = await createRes.json();
        assert.strictEqual(createJson.success, true);
        const seriesId = createJson.data.serie.id;
        assert.ok(seriesId);
        assert.strictEqual(createJson.data.occurrencesCreees.length, 3);

        for (const occ of createJson.data.occurrencesCreees) {
          createdReservationIds.push(occ.id);
        }

        // 2. Consultation du détail de la série GET /api/reservations/series/:id
        const getReq = new NextRequest(
          `http://localhost:3000/api/reservations/series/${seriesId}`,
          {
            method: 'GET',
            headers: { authorization: `Bearer ${citoyen1Token}` },
          },
        );
        const getRes = await getSeriesByIdRoute(getReq, {
          params: Promise.resolve({ id: seriesId }),
        });
        assert.strictEqual(getRes.status, 200);
        const getJson = await getRes.json();
        assert.strictEqual(getJson.data.id, seriesId);
        assert.strictEqual(getJson.data.occurrences.length, 3);

        // 3. Validation de la série entière par le gestionnaire POST /api/reservations/series/:id/valider
        const validerReq = new NextRequest(
          `http://localhost:3000/api/reservations/series/${seriesId}/valider`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${gestionnaireToken}` },
          },
        );
        const validerRes = await postValiderSerieRoute(validerReq, {
          params: Promise.resolve({ id: seriesId }),
        });
        assert.strictEqual(validerRes.status, 200);
        const validerJson = await validerRes.json();
        assert.strictEqual(validerJson.data.statutSerie, 'VALIDEE');
        assert.strictEqual(validerJson.data.occurrencesValideesCount, 3);

        // 4. Annulation d'une occurrence isolée POST /api/reservations/:id/annuler
        const occToCancel = createJson.data.occurrencesCreees[0].id;
        const annulerOccReq = new NextRequest(
          `http://localhost:3000/api/reservations/${occToCancel}/annuler`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({ motifAnnulation: 'Séance 1 annulée exceptionnellement' }),
          },
        );
        const annulerOccRes = await postAnnulerRoute(annulerOccReq, {
          params: Promise.resolve({ id: occToCancel }),
        });
        assert.strictEqual(annulerOccRes.status, 200);
        const annulerOccJson = await annulerOccRes.json();
        assert.strictEqual(annulerOccJson.data.statut, 'ANNULEE_USAGER');

        // Les deux autres occurrences restent intactes
        const occ2Db = await query<{ statut: string }>(
          'SELECT statut FROM reservations WHERE id = $1;',
          [createJson.data.occurrencesCreees[1].id],
        );
        assert.strictEqual(occ2Db.rows[0].statut, 'VALIDEE');

        // 5. Annulation de la série complète POST /api/reservations/series/:id/annuler
        const annulerSerieReq = new NextRequest(
          `http://localhost:3000/api/reservations/series/${seriesId}/annuler`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${citoyen1Token}`,
            },
            body: JSON.stringify({ motifAnnulation: 'Interruption du cycle complet' }),
          },
        );
        const annulerSerieRes = await postAnnulerSerieRoute(annulerSerieReq, {
          params: Promise.resolve({ id: seriesId }),
        });
        assert.strictEqual(annulerSerieRes.status, 200);
        const annulerSerieJson = await annulerSerieRes.json();
        assert.strictEqual(annulerSerieJson.data.statutSerie, 'ANNULEE');
        assert.ok(annulerSerieJson.data.occurrencesAnnuleesCount >= 1);
      });

      it('permet le refus motivé d’une série entière par le gestionnaire (POST /api/reservations/series/:id/refuser)', async () => {
        const refuseStart = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
        refuseStart.setUTCHours(14, 0, 0, 0);
        const refuseEnd = new Date(refuseStart.getTime() + 2 * 60 * 60 * 1000);

        // Création d'une série à refuser
        const createReq = new NextRequest('http://localhost:3000/api/reservations/series', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${citoyen1Token}`,
          },
          body: JSON.stringify({
            titreEvenement: 'Série rejetée',
            natureEvenement: 'AUTRE',
            nombrePersonnesAttendu: 10,
            creneaux: [
              {
                roomId: testRoomId,
                dateDebut: refuseStart.toISOString(),
                dateFin: refuseEnd.toISOString(),
                uniteTarification: 'JOURNEE',
              },
            ],
            recurrence: {
              frequence: 'HEBDOMADAIRE',
              nombreOccurrences: 2,
            },
          }),
        });
        const createRes = await postSeriesRoute(createReq);
        const createJson = await createRes.json();
        const seriesId = createJson.data.serie.id;
        for (const occ of createJson.data.occurrencesCreees) {
          createdReservationIds.push(occ.id);
        }

        // Refus par le gestionnaire
        const refuseReq = new NextRequest(
          `http://localhost:3000/api/reservations/series/${seriesId}/refuser`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${gestionnaireToken}`,
            },
            body: JSON.stringify({ motifRefus: 'Travaux de rénovation programmés dans la salle' }),
          },
        );
        const refuseRes = await postRefuserSerieRoute(refuseReq, {
          params: Promise.resolve({ id: seriesId }),
        });
        assert.strictEqual(refuseRes.status, 200);
        const refuseJson = await refuseRes.json();
        assert.strictEqual(refuseJson.data.statutSerie, 'REFUSEE');
        assert.strictEqual(refuseJson.data.occurrencesRefuseesCount, 2);
      });
    });
  });
});
