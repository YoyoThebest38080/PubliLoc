/**
 * =============================================================================
 * PubliLoc — Module Réservations (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Transactions atomiques (BEGIN ... COMMIT ... ROLLBACK)
 * - Détection et traduction immédiate des conflits GiST (23P01)
 * - Résolution optimisée sans N+1 pour les consultations
 * =============================================================================
 */

import { getPool, query } from '../../database/pool';
import {
  IReservationsRepository,
  CreateReservationData,
  ReservationWithDetails,
  ReservationEntity,
  ReservationRoomWithDetails,
  ReservationEquipmentWithDetails,
  ReservationQueryFilters,
  ReservationStatus,
  PaidReservationRoomRow,
  ReservationSeriesEntity,
  ReservationSeriesWithDetails,
  RecurrenceFrequency,
  AnnulerSerieResult,
  ValiderSerieResult,
  RefuserSerieResult,
} from './reservations.types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../errors/app-error';

export class ReservationsRepository implements IReservationsRepository {
  /**
   * Création transactionnelle d'une réservation, de ses créneaux de salle
   * et de ses équipements associés.
   */
  async createReservation(data: CreateReservationData): Promise<ReservationWithDetails> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Contrôle préventif des créneaux de salles (anti-chevauchement sur créneaux confirmés ou en option temporaire)
      for (const roomSlot of data.rooms) {
        const overlapRes = await client.query<{ id: string }>(
          `
          SELECT id
          FROM reservation_rooms
          WHERE room_id = $1
            AND statut_creneau IN ('CONFIRME', 'OPTION_TEMPORAIRE')
            AND tstzrange(date_debut, date_fin, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)')
          LIMIT 1;
          `,
          [roomSlot.roomId, roomSlot.dateDebut.toISOString(), roomSlot.dateFin.toISOString()],
        );

        if (overlapRes.rows.length > 0) {
          throw new ConflictError(
            `Le créneau demandé pour la salle est déjà réservé ou fait l'objet d'une option temporaire confirmée.`,
          );
        }
      }

      // 2. Génération de la référence unique incrémentale via nextval('reservation_reference_seq')
      let reference = data.reference;
      if (!reference) {
        const seqRes = await client.query<{ nextval: string }>(
          "SELECT nextval('reservation_reference_seq') as nextval;",
        );
        const seqNumber = String(seqRes.rows[0].nextval).padStart(6, '0');
        const currentYear = new Date().getFullYear();
        reference = `RES-${currentYear}-${seqNumber}`;
      }

      // 3. Insertion de la réservation principale (statut initial EN_ATTENTE_INSTRUCTION)
      const resResult = await client.query<ReservationEntity>(
        `
        INSERT INTO reservations (
          reference,
          user_id,
          serie_id,
          occurrence_index,
          titre_evenement,
          nature_evenement,
          nombre_personnes_attendu,
          statut,
          montant_total_ht_centimes,
          montant_total_ttc_centimes,
          caution_totale_centimes,
          statut_paiement,
          statut_caution,
          date_demande
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, 'EN_ATTENTE_INSTRUCTION', $8, $9, $10, 'EN_ATTENTE', 'NON_DEPOSEE', CURRENT_TIMESTAMP
        )
        RETURNING *;
        `,
        [
          reference,
          data.userId,
          data.serieId ?? null,
          data.occurrenceIndex ?? null,
          data.titreEvenement,
          data.natureEvenement,
          data.nombrePersonnesAttendu ?? null,
          data.montantTotalHtCentimes,
          data.montantTotalTtcCentimes,
          data.cautionTotaleCentimes,
        ],
      );

      const createdReservation = resResult.rows[0];

      // 4. Insertion des créneaux de salle
      const insertedRooms: ReservationRoomWithDetails[] = [];
      for (const roomSlot of data.rooms) {
        try {
          const roomRes = await client.query<ReservationRoomWithDetails>(
            `
            INSERT INTO reservation_rooms (
              reservation_id,
              room_id,
              date_debut,
              date_fin,
              tariff_id,
              prix_ttc_centimes,
              caution_centimes,
              statut_creneau
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7, 'EN_ATTENTE'
            )
            RETURNING *;
            `,
            [
              createdReservation.id,
              roomSlot.roomId,
              roomSlot.dateDebut.toISOString(),
              roomSlot.dateFin.toISOString(),
              roomSlot.tariffId ?? null,
              roomSlot.prixTtcCentimes,
              roomSlot.cautionCentimes,
            ],
          );

          insertedRooms.push(roomRes.rows[0]);
        } catch (slotError: any) {
          // Détection et traduction explicite de la contrainte GiST d'exclusion
          if (
            slotError.code === '23P01' ||
            slotError.constraint === 'no_overlapping_confirmed_room_reservations' ||
            slotError.message?.includes('no_overlapping_confirmed_room_reservations') ||
            slotError.message?.includes('exclusion constraint')
          ) {
            throw new ConflictError(
              `Le créneau demandé pour la salle est déjà réservé ou fait l'objet d'une option temporaire confirmée.`,
            );
          }
          throw slotError;
        }
      }

      // 4. Insertion des équipements associés
      const insertedEquipments: ReservationEquipmentWithDetails[] = [];
      for (const equip of data.equipments) {
        const equipRes = await client.query<ReservationEquipmentWithDetails>(
          `
          INSERT INTO reservation_equipments (
            reservation_id,
            equipment_id,
            quantite,
            date_debut,
            date_fin,
            tariff_id,
            prix_unitaire_ttc_centimes,
            prix_total_ttc_centimes,
            statut_preparation
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, 'A_PREPARER'
          )
          RETURNING *;
          `,
          [
            createdReservation.id,
            equip.equipmentId,
            equip.quantite,
            equip.dateDebut.toISOString(),
            equip.dateFin.toISOString(),
            equip.tariffId ?? null,
            equip.prixUnitaireTtcCentimes,
            equip.prixTotalTtcCentimes,
          ],
        );

        insertedEquipments.push(equipRes.rows[0]);
      }

      await client.query('COMMIT');

      // 5. Récupération des données enrichies après validation transactionnelle
      return (await this.findById(createdReservation.id))!;
    } catch (error: any) {
      await client.query('ROLLBACK');

      if (
        error.code === '23P01' ||
        error.constraint === 'no_overlapping_confirmed_room_reservations' ||
        error.message?.includes('no_overlapping_confirmed_room_reservations') ||
        error.message?.includes('exclusion constraint')
      ) {
        throw new ConflictError(
          `Le créneau demandé pour la salle est déjà réservé ou fait l'objet d'une option temporaire confirmée.`,
        );
      }

      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Lecture complète d'une réservation par identifiant unique
   */
  async findById(id: string): Promise<ReservationWithDetails | null> {
    const res = await query<ReservationEntity>('SELECT * FROM reservations WHERE id = $1 LIMIT 1', [
      id,
    ]);

    if (res.rows.length === 0) {
      return null;
    }

    const reservation = res.rows[0];

    // Récupération des créneaux de salle avec métadonnées de salle
    const roomsRes = await query<ReservationRoomWithDetails>(
      `
      SELECT
        rr.*,
        r.nom as room_nom,
        r.code as room_code,
        r.capacite_assise as room_capacite_assise,
        r.capacite_debout as room_capacite_debout,
        r.adresse as room_adresse,
        r.code_postal as room_code_postal,
        r.ville as room_ville
      FROM reservation_rooms rr
      JOIN rooms r ON r.id = rr.room_id
      WHERE rr.reservation_id = $1
      ORDER BY rr.date_debut ASC;
      `,
      [id],
    );

    // Récupération des équipements associés avec métadonnées matériel
    const equipmentsRes = await query<ReservationEquipmentWithDetails>(
      `
      SELECT
        re.*,
        e.nom as equipment_nom,
        e.code as equipment_code,
        e.categorie as equipment_categorie
      FROM reservation_equipments re
      JOIN equipment e ON e.id = re.equipment_id
      WHERE re.reservation_id = $1
      ORDER BY re.created_at ASC;
      `,
      [id],
    );

    // Récupération des informations demandeur
    const demandeurRes = await query<{
      email: string;
      nom: string;
      prenom: string;
      telephone: string;
      profile_type: any;
      organisation_nom: string | null;
      ville: string;
      code_postal: string;
    }>(
      `
      SELECT
        u.email,
        p.nom,
        p.prenom,
        p.telephone,
        p.profile_type,
        p.organisation_nom,
        p.ville,
        p.code_postal
      FROM users u
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE u.id = $1
      LIMIT 1;
      `,
      [reservation.user_id],
    );

    const demandeur = demandeurRes.rows[0];

    return {
      ...reservation,
      rooms: roomsRes.rows,
      equipments: equipmentsRes.rows,
      demandeur: demandeur
        ? {
            email: demandeur.email,
            nom: demandeur.nom,
            prenom: demandeur.prenom,
            telephone: demandeur.telephone,
            profile_type: demandeur.profile_type,
            organisation_nom: demandeur.organisation_nom,
            ville: demandeur.ville,
            code_postal: demandeur.code_postal,
          }
        : undefined,
    };
  }

  /**
   * Consultation des réservations d'un usager donné
   */
  async findByUserId(
    userId: string,
    filters?: {
      page?: number;
      limit?: number;
      statut?: ReservationStatus;
      dateDebut?: string | Date;
      dateFin?: string | Date;
    },
  ): Promise<{ items: ReservationWithDetails[]; total: number }> {
    return this.findAll({
      userId,
      statut: filters?.statut,
      dateDebut: filters?.dateDebut,
      dateFin: filters?.dateFin,
      page: filters?.page,
      limit: filters?.limit,
    });
  }

  /**
   * Consultation globale des réservations (gestionnaire / administrateur ou citoyen filtré)
   */
  async findAll(
    filters?: ReservationQueryFilters,
  ): Promise<{ items: ReservationWithDetails[]; total: number }> {
    const page = Math.max(1, filters?.page || 1);
    const limit = Math.min(100, Math.max(1, filters?.limit || 20));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters?.userId) {
      conditions.push(`r.user_id = $${paramIndex++}`);
      params.push(filters.userId);
    }

    if (filters?.statut) {
      conditions.push(`r.statut = $${paramIndex++}`);
      params.push(filters.statut);
    }

    // Filtrage par période : au moins un créneau (reservation_rooms) chevauche la période demandée
    const normalizeDateParam = (d: string | Date, isEnd: boolean = false): string => {
      if (d instanceof Date) {
        return d.toISOString();
      }
      if (typeof d === 'string') {
        const trimmed = d.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
          return isEnd ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
        }
        return trimmed;
      }
      return String(d);
    };

    if (filters?.dateDebut && filters?.dateFin) {
      const startStr = normalizeDateParam(filters.dateDebut, false);
      const endStr = normalizeDateParam(filters.dateFin, true);
      conditions.push(
        `EXISTS (
          SELECT 1 FROM reservation_rooms rr
          WHERE rr.reservation_id = r.id
            AND rr.date_debut <= $${paramIndex++}::timestamptz
            AND rr.date_fin >= $${paramIndex++}::timestamptz
        )`,
      );
      params.push(endStr, startStr);
    } else if (filters?.dateDebut) {
      const startStr = normalizeDateParam(filters.dateDebut, false);
      conditions.push(
        `EXISTS (
          SELECT 1 FROM reservation_rooms rr
          WHERE rr.reservation_id = r.id
            AND rr.date_fin >= $${paramIndex++}::timestamptz
        )`,
      );
      params.push(startStr);
    } else if (filters?.dateFin) {
      const endStr = normalizeDateParam(filters.dateFin, true);
      conditions.push(
        `EXISTS (
          SELECT 1 FROM reservation_rooms rr
          WHERE rr.reservation_id = r.id
            AND rr.date_debut <= $${paramIndex++}::timestamptz
        )`,
      );
      params.push(endStr);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // 1. Compte total pour pagination
    const countSql = `SELECT COUNT(*)::int as total FROM reservations r ${whereClause}`;
    const countRes = await query<{ total: number }>(countSql, params);
    const total = countRes.rows[0]?.total || 0;

    if (total === 0) {
      return { items: [], total: 0 };
    }

    // 2. Sélection des réservations paginées
    const listSql = `
      SELECT r.*
      FROM reservations r
      ${whereClause}
      ORDER BY r.date_demande DESC
      LIMIT $${paramIndex++} OFFSET $${paramIndex++}
    `;
    const listParams = [...params, limit, offset];
    const reservationsRes = await query<ReservationEntity>(listSql, listParams);
    const reservations = reservationsRes.rows;

    if (reservations.length === 0) {
      return { items: [], total };
    }

    const reservationIds = reservations.map(r => r.id);
    const userIds = Array.from(new Set(reservations.map(r => r.user_id)));

    // 3. Chargement par lot des créneaux de salle (résolution sans N+1)
    const roomsRes = await query<ReservationRoomWithDetails>(
      `
      SELECT
        rr.*,
        rm.nom as room_nom,
        rm.code as room_code,
        rm.capacite_assise as room_capacite_assise,
        rm.capacite_debout as room_capacite_debout,
        rm.adresse as room_adresse,
        rm.code_postal as room_code_postal,
        rm.ville as room_ville
      FROM reservation_rooms rr
      JOIN rooms rm ON rm.id = rr.room_id
      WHERE rr.reservation_id = ANY($1::uuid[])
      ORDER BY rr.date_debut ASC;
      `,
      [reservationIds],
    );

    // 4. Chargement par lot du matériel associé
    const equipmentsRes = await query<ReservationEquipmentWithDetails>(
      `
      SELECT
        re.*,
        e.nom as equipment_nom,
        e.code as equipment_code,
        e.categorie as equipment_categorie
      FROM reservation_equipments re
      JOIN equipment e ON e.id = re.equipment_id
      WHERE re.reservation_id = ANY($1::uuid[])
      ORDER BY re.created_at ASC;
      `,
      [reservationIds],
    );

    // 5. Chargement par lot des profils demandeurs
    const usersRes = await query<{
      user_id: string;
      email: string;
      nom: string;
      prenom: string;
      telephone: string;
      profile_type: any;
      organisation_nom: string | null;
      ville: string;
      code_postal: string;
    }>(
      `
      SELECT
        u.id as user_id,
        u.email,
        p.nom,
        p.prenom,
        p.telephone,
        p.profile_type,
        p.organisation_nom,
        p.ville,
        p.code_postal
      FROM users u
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE u.id = ANY($1::uuid[]);
      `,
      [userIds],
    );

    // Regroupement par identifiant de réservation
    const roomsByResId = new Map<string, ReservationRoomWithDetails[]>();
    for (const r of roomsRes.rows) {
      const list = roomsByResId.get(r.reservation_id) || [];
      list.push(r);
      roomsByResId.set(r.reservation_id, list);
    }

    const equipmentsByResId = new Map<string, ReservationEquipmentWithDetails[]>();
    for (const eq of equipmentsRes.rows) {
      const list = equipmentsByResId.get(eq.reservation_id) || [];
      list.push(eq);
      equipmentsByResId.set(eq.reservation_id, list);
    }

    const usersByUserId = new Map<string, any>();
    for (const u of usersRes.rows) {
      usersByUserId.set(u.user_id, {
        email: u.email,
        nom: u.nom,
        prenom: u.prenom,
        telephone: u.telephone,
        profile_type: u.profile_type,
        organisation_nom: u.organisation_nom,
        ville: u.ville,
        code_postal: u.code_postal,
      });
    }

    const items: ReservationWithDetails[] = reservations.map(r => ({
      ...r,
      rooms: roomsByResId.get(r.id) || [],
      equipments: equipmentsByResId.get(r.id) || [],
      demandeur: usersByUserId.get(r.user_id),
    }));

    return { items, total };
  }

  /**
   * Validation d'une réservation en attente d'instruction par un gestionnaire.
   * - Vérifie que le statut est EN_ATTENTE_INSTRUCTION
   * - Met à jour le statut vers VALIDEE, renseigne decision_par_user_id et date_decision
   * - Met à jour les créneaux associés dans reservation_rooms vers statut_creneau = 'CONFIRME'
   * - Gère les conflits GiST d'anti-chevauchement (23P01)
   */
  async validerReservation(id: string, gestionnaireId: string): Promise<ReservationWithDetails> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Verrouillage pessimiste et contrôle d'état
      const checkRes = await client.query<ReservationEntity>(
        'SELECT * FROM reservations WHERE id = $1 FOR UPDATE;',
        [id],
      );

      if (checkRes.rows.length === 0) {
        throw new NotFoundError(`La réservation [${id}] n'existe pas.`);
      }

      const reservation = checkRes.rows[0];

      if (reservation.statut !== 'EN_ATTENTE_INSTRUCTION') {
        throw new BadRequestError(
          `Impossible d'instruire cette réservation : son statut actuel est "${reservation.statut}". Seules les réservations au statut EN_ATTENTE_INSTRUCTION peuvent être validées.`,
        );
      }

      // 2. Mise à jour de la réservation
      await client.query(
        `
        UPDATE reservations
        SET
          statut = 'VALIDEE',
          decision_par_user_id = $2,
          date_decision = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $1;
        `,
        [id, gestionnaireId],
      );

      // 3. Confirmation des créneaux de salle associés
      try {
        await client.query(
          `
          UPDATE reservation_rooms
          SET
            statut_creneau = 'CONFIRME'
          WHERE reservation_id = $1;
          `,
          [id],
        );
      } catch (slotError: any) {
        if (
          slotError.code === '23P01' ||
          slotError.constraint === 'no_overlapping_confirmed_room_reservations' ||
          slotError.message?.includes('no_overlapping_confirmed_room_reservations') ||
          slotError.message?.includes('exclusion constraint')
        ) {
          throw new ConflictError(
            `Impossible de valider la réservation : un créneau de salle entre en conflit avec une autre réservation déjà confirmée.`,
          );
        }
        throw slotError;
      }

      await client.query('COMMIT');

      return (await this.findById(id))!;
    } catch (error: any) {
      await client.query('ROLLBACK');

      if (
        error.code === '23P01' ||
        error.constraint === 'no_overlapping_confirmed_room_reservations' ||
        error.message?.includes('no_overlapping_confirmed_room_reservations') ||
        error.message?.includes('exclusion constraint')
      ) {
        throw new ConflictError(
          `Impossible de valider la réservation : un créneau de salle entre en conflit avec une autre réservation déjà confirmée.`,
        );
      }

      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Clôture d'une réservation validée vers le statut TERMINEE par un gestionnaire.
   */
  async cloturerReservation(id: string, gestionnaireId: string): Promise<ReservationWithDetails> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const checkRes = await client.query<ReservationEntity>(
        'SELECT * FROM reservations WHERE id = $1 FOR UPDATE;',
        [id],
      );

      if (checkRes.rows.length === 0) {
        throw new NotFoundError(`La réservation [${id}] n'existe pas.`);
      }

      const reservation = checkRes.rows[0];

      if (reservation.statut !== 'VALIDEE') {
        throw new BadRequestError(
          `Impossible de clôturer cette réservation : son statut actuel est "${reservation.statut}". Seules les réservations au statut VALIDEE peuvent être clôturées.`,
        );
      }

      await client.query(
        `
        UPDATE reservations
        SET
          statut = 'TERMINEE',
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $1;
        `,
        [id],
      );

      await client.query('COMMIT');

      const updatedWithDetails = await this.findById(id);
      if (!updatedWithDetails) {
        throw new NotFoundError(`La réservation [${id}] n'a pas pu être rechargée après clôture.`);
      }

      return updatedWithDetails;
    } catch (error: any) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Refus d'une réservation en attente d'instruction par un gestionnaire.
   * - Vérifie que le statut est EN_ATTENTE_INSTRUCTION
   * - Met à jour le statut vers REFUSEE avec motif_refus obligatoire, decision_par_user_id et date_decision
   * - Libère les créneaux associés dans reservation_rooms vers statut_creneau = 'ANNULE'
   */
  async refuserReservation(
    id: string,
    gestionnaireId: string,
    motifRefus: string,
  ): Promise<ReservationWithDetails> {
    const trimmedMotif = motifRefus?.trim();
    if (!trimmedMotif) {
      throw new BadRequestError('Le motif de refus est obligatoire et ne peut pas être vide.');
    }

    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Verrouillage pessimiste et contrôle d'état
      const checkRes = await client.query<ReservationEntity>(
        'SELECT * FROM reservations WHERE id = $1 FOR UPDATE;',
        [id],
      );

      if (checkRes.rows.length === 0) {
        throw new NotFoundError(`La réservation [${id}] n'existe pas.`);
      }

      const reservation = checkRes.rows[0];

      if (reservation.statut !== 'EN_ATTENTE_INSTRUCTION') {
        throw new BadRequestError(
          `Impossible d'instruire cette réservation : son statut actuel est "${reservation.statut}". Seules les réservations au statut EN_ATTENTE_INSTRUCTION peuvent être refusées.`,
        );
      }

      // 2. Mise à jour de la réservation avec motif de refus
      await client.query(
        `
        UPDATE reservations
        SET
          statut = 'REFUSEE',
          motif_refus = $2,
          decision_par_user_id = $3,
          date_decision = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $1;
        `,
        [id, trimmedMotif, gestionnaireId],
      );

      // 3. Libération des créneaux de salle
      await client.query(
        `
        UPDATE reservation_rooms
        SET
          statut_creneau = 'ANNULE'
        WHERE reservation_id = $1;
        `,
        [id],
      );

      await client.query('COMMIT');

      return (await this.findById(id))!;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Annulation d'une réservation par l'usager propriétaire.
   * - Éligible uniquement si statut est EN_ATTENTE_INSTRUCTION ou VALIDEE
   * - Vérifie l'existence de la réservation avec verrouillage pessimiste FOR UPDATE
   * - Vérifie que l'appelant est bien le propriétaire (reservation.user_id === userId) sinon 403 Forbidden
   * - Met à jour le statut vers ANNULEE_USAGER, motif_annulation optionnel, date_decision = CURRENT_TIMESTAMP
   * - Met à jour les créneaux associés dans reservation_rooms vers statut_creneau = 'ANNULE' pour libérer la salle
   */
  async annulerReservation(
    id: string,
    userId: string,
    motifAnnulation?: string | null,
  ): Promise<ReservationWithDetails> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Verrouillage pessimiste et contrôle d'état
      const checkRes = await client.query<ReservationEntity>(
        'SELECT * FROM reservations WHERE id = $1 FOR UPDATE;',
        [id],
      );

      if (checkRes.rows.length === 0) {
        throw new NotFoundError(`La réservation [${id}] n'existe pas.`);
      }

      const reservation = checkRes.rows[0];

      // Contrôle de propriété stricte : seul le propriétaire peut annuler sa réservation
      if (reservation.user_id !== userId) {
        throw new ForbiddenError(
          "Vous n'êtes pas autorisé à annuler cette réservation car vous n'en êtes pas le propriétaire.",
        );
      }

      // Éligibilité du statut
      if (reservation.statut !== 'EN_ATTENTE_INSTRUCTION' && reservation.statut !== 'VALIDEE') {
        throw new BadRequestError(
          `Impossible d'annuler cette réservation : son statut actuel est "${reservation.statut}". Seules les réservations au statut EN_ATTENTE_INSTRUCTION ou VALIDEE peuvent être annulées.`,
        );
      }

      const cleanMotif =
        motifAnnulation && motifAnnulation.trim().length > 0 ? motifAnnulation.trim() : null;

      // 2. Mise à jour de la réservation
      await client.query(
        `
        UPDATE reservations
        SET
          statut = 'ANNULEE_USAGER',
          motif_annulation = $2,
          date_decision = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $1;
        `,
        [id, cleanMotif],
      );

      // 3. Libération des créneaux de salle associés
      await client.query(
        `
        UPDATE reservation_rooms
        SET
          statut_creneau = 'ANNULE'
        WHERE reservation_id = $1;
        `,
        [id],
      );

      await client.query('COMMIT');

      return (await this.findById(id))!;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Récupère les réservations effectivement payées dont au moins un créneau chevauche la période demandée,
   * jointes aux salles associées pour la ventilation des recettes.
   * Ne retient STRICTEMENT que les réservations au statut_paiement indiquant un encaissement effectif
   * (ACOMPTE_REGLE ou SOLDE_REGLE) et exclut les statuts d'annulation/refus.
   */
  async getPaidReservationsByPeriod(
    dateDebutIso: string,
    dateFinIso: string,
  ): Promise<PaidReservationRoomRow[]> {
    const sql = `
      SELECT DISTINCT ON (r.id, rm.id)
        r.id AS reservation_id,
        r.statut_paiement,
        r.montant_total_ttc_centimes,
        rm.id AS room_id,
        rm.nom AS room_nom,
        rm.code AS room_code
      FROM reservations r
      JOIN reservation_rooms rr ON rr.reservation_id = r.id
      JOIN rooms rm ON rm.id = rr.room_id
      WHERE r.statut_paiement IN ('ACOMPTE_REGLE', 'SOLDE_REGLE')
        AND r.statut NOT IN ('REFUSEE', 'ANNULEE_USAGER', 'ANNULEE_ADMIN')
        AND rr.statut_creneau != 'ANNULE'
        AND rr.date_debut <= $2::timestamptz
        AND rr.date_fin >= $1::timestamptz
      ORDER BY r.id, rm.id;
    `;

    const res = await query<PaidReservationRoomRow>(sql, [dateDebutIso, dateFinIso]);
    return res.rows;
  }

  /**
   * Création d'une nouvelle série de réservations dans reservation_series
   */
  async createReservationSeries(data: {
    userId: string;
    titre: string;
    natureEvenement: string;
    nombrePersonnesAttendu?: number | null;
    frequence: RecurrenceFrequency;
    intervalle: number;
    dateDebutSerie: Date;
    dateFinSerie?: Date | null;
    occurrencesDemandees?: number | null;
  }): Promise<ReservationSeriesEntity> {
    const seqRes = await query<{ nextval: string }>(
      "SELECT nextval('reservation_series_reference_seq') as nextval;",
    );
    const seqNumber = String(seqRes.rows[0].nextval).padStart(6, '0');
    const currentYear = new Date().getFullYear();
    const reference = `SER-${currentYear}-${seqNumber}`;

    const sql = `
      INSERT INTO reservation_series (
        reference,
        user_id,
        titre,
        nature_evenement,
        nombre_personnes_attendu,
        frequence,
        intervalle,
        date_debut_serie,
        date_fin_serie,
        occurrences_demandees,
        occurrences_creees,
        statut_serie
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 'EN_ATTENTE_INSTRUCTION'
      )
      RETURNING *;
    `;
    const res = await query<ReservationSeriesEntity>(sql, [
      reference,
      data.userId,
      data.titre,
      data.natureEvenement,
      data.nombrePersonnesAttendu ?? null,
      data.frequence,
      data.intervalle || 1,
      data.dateDebutSerie.toISOString(),
      data.dateFinSerie ? data.dateFinSerie.toISOString() : null,
      data.occurrencesDemandees ?? null,
    ]);

    return res.rows[0];
  }

  /**
   * Recherche une série avec l'ensemble de ses occurrences
   */
  async findSeriesById(id: string): Promise<ReservationSeriesWithDetails | null> {
    const res = await query<ReservationSeriesEntity>(
      'SELECT * FROM reservation_series WHERE id = $1;',
      [id],
    );
    if (res.rows.length === 0) return null;
    const serie = res.rows[0];

    const occRes = await query<{ id: string }>(
      'SELECT id FROM reservations WHERE serie_id = $1 ORDER BY occurrence_index ASC, created_at ASC;',
      [id],
    );
    const occurrences: ReservationWithDetails[] = [];
    for (const row of occRes.rows) {
      const occ = await this.findById(row.id);
      if (occ) occurrences.push(occ);
    }
    return { ...serie, occurrences };
  }

  /**
   * Recherche toutes les séries d'un usager
   */
  async findSeriesByUserId(userId: string): Promise<ReservationSeriesWithDetails[]> {
    const res = await query<ReservationSeriesEntity>(
      'SELECT * FROM reservation_series WHERE user_id = $1 ORDER BY created_at DESC;',
      [userId],
    );
    const seriesList: ReservationSeriesWithDetails[] = [];
    for (const serie of res.rows) {
      const occRes = await query<{ id: string }>(
        'SELECT id FROM reservations WHERE serie_id = $1 ORDER BY occurrence_index ASC, created_at ASC;',
        [serie.id],
      );
      const occurrences: ReservationWithDetails[] = [];
      for (const row of occRes.rows) {
        const occ = await this.findById(row.id);
        if (occ) occurrences.push(occ);
      }
      seriesList.push({ ...serie, occurrences });
    }
    return seriesList;
  }

  /**
   * Met à jour le compteur d'occurrences effectivement créées pour une série
   */
  async updateSeriesOccurrencesCount(seriesId: string, count: number): Promise<void> {
    await query(
      'UPDATE reservation_series SET occurrences_creees = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2;',
      [count, seriesId],
    );
  }

  /**
   * Annule une série et l'ensemble de ses occurrences futures non terminées
   */
  async annulerSerie(
    seriesId: string,
    userId: string,
    motifAnnulation?: string | null,
    aPartirDeDate?: Date | null,
  ): Promise<AnnulerSerieResult> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const sRes = await client.query<ReservationSeriesEntity>(
        'SELECT * FROM reservation_series WHERE id = $1 FOR UPDATE;',
        [seriesId],
      );
      if (sRes.rows.length === 0) {
        throw new NotFoundError(`La série [${seriesId}] n'existe pas.`);
      }

      const pivotDate = aPartirDeDate || new Date();

      const occRes = await client.query<{
        id: string;
        statut: string;
        date_debut: string;
      }>(
        `
        SELECT r.id, r.statut, MIN(rr.date_debut) as date_debut
        FROM reservations r
        JOIN reservation_rooms rr ON rr.reservation_id = r.id
        WHERE r.serie_id = $1
        GROUP BY r.id, r.statut;
        `,
        [seriesId],
      );

      const annulees: string[] = [];
      const conservees: string[] = [];

      for (const occ of occRes.rows) {
        const occDate = new Date(occ.date_debut);
        if (
          occDate.getTime() >= pivotDate.getTime() &&
          !['ANNULEE_USAGER', 'ANNULEE_ADMIN', 'REFUSEE', 'TERMINEE', 'CLOTUREE'].includes(
            occ.statut,
          )
        ) {
          await client.query(
            `
            UPDATE reservations
            SET statut = 'ANNULEE_USAGER',
                motif_annulation = $1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $2;
            `,
            [motifAnnulation || 'Annulation de la série par l’usager', occ.id],
          );

          await client.query(
            `
            UPDATE reservation_rooms
            SET statut_creneau = 'ANNULE'
            WHERE reservation_id = $1;
            `,
            [occ.id],
          );

          annulees.push(occ.id);
        } else {
          conservees.push(occ.id);
        }
      }

      await client.query(
        `
        UPDATE reservation_series
        SET statut_serie = 'ANNULEE',
            motif_annulation = $1,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $2;
        `,
        [motifAnnulation || 'Annulation de la série', seriesId],
      );

      await client.query('COMMIT');

      return {
        serieId: seriesId,
        statutSerie: 'ANNULEE',
        occurrencesAnnuleesCount: annulees.length,
        occurrencesConserveesCount: conservees.length,
        details: { annulees, conservees },
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Valide atomiquement une série et ses occurrences en attente
   */
  async validerSerie(seriesId: string, gestionnaireId: string): Promise<ValiderSerieResult> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const sRes = await client.query<ReservationSeriesEntity>(
        'SELECT * FROM reservation_series WHERE id = $1 FOR UPDATE;',
        [seriesId],
      );
      if (sRes.rows.length === 0) {
        throw new NotFoundError(`La série [${seriesId}] n'existe pas.`);
      }

      const occRes = await client.query<{
        id: string;
        reference: string;
        statut: string;
        date_debut: string;
      }>(
        `
        SELECT r.id, r.reference, r.statut, MIN(rr.date_debut) as date_debut
        FROM reservations r
        JOIN reservation_rooms rr ON rr.reservation_id = r.id
        WHERE r.serie_id = $1
        GROUP BY r.id, r.reference, r.statut, r.occurrence_index
        ORDER BY r.occurrence_index ASC;
        `,
        [seriesId],
      );

      const validees: Array<{ id: string; reference: string }> = [];
      const conflits: Array<{ reservationId: string; reference: string; motif: string }> = [];
      const now = new Date();

      for (const occ of occRes.rows) {
        if (occ.statut !== 'EN_ATTENTE_INSTRUCTION') {
          continue;
        }

        // Ne valider que les occurrences futures
        if (occ.date_debut && new Date(occ.date_debut).getTime() < now.getTime()) {
          continue;
        }

        try {
          await client.query(
            `
            UPDATE reservation_rooms
            SET statut_creneau = 'CONFIRME'
            WHERE reservation_id = $1;
            `,
            [occ.id],
          );

          await client.query(
            `
            UPDATE reservations
            SET statut = 'VALIDEE',
                decision_par_user_id = $1,
                date_decision = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $2;
            `,
            [gestionnaireId, occ.id],
          );

          validees.push({ id: occ.id, reference: occ.reference });
        } catch (e: any) {
          conflits.push({
            reservationId: occ.id,
            reference: occ.reference,
            motif: e.message || 'Conflit de créneau détecté lors de la validation',
          });
        }
      }

      await client.query(
        `
        UPDATE reservation_series
        SET statut_serie = 'VALIDEE',
            decision_par_user_id = $1,
            date_decision = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $2;
        `,
        [gestionnaireId, seriesId],
      );

      await client.query('COMMIT');

      return {
        serieId: seriesId,
        statutSerie: 'VALIDEE',
        occurrencesValideesCount: validees.length,
        occurrencesEnConflitCount: conflits.length,
        occurrencesValidees: validees,
        occurrencesEnConflit: conflits,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Refuse l'ensemble des occurrences en attente d'une série
   */
  async refuserSerie(
    seriesId: string,
    gestionnaireId: string,
    motifRefus: string,
  ): Promise<RefuserSerieResult> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const sRes = await client.query<ReservationSeriesEntity>(
        'SELECT * FROM reservation_series WHERE id = $1 FOR UPDATE;',
        [seriesId],
      );
      if (sRes.rows.length === 0) {
        throw new NotFoundError(`La série [${seriesId}] n'existe pas.`);
      }

      const resUpdate = await client.query(
        `
        UPDATE reservations
        SET statut = 'REFUSEE',
            motif_refus = $1,
            decision_par_user_id = $2,
            date_decision = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE serie_id = $3
          AND statut = 'EN_ATTENTE_INSTRUCTION';
        `,
        [motifRefus, gestionnaireId, seriesId],
      );

      await client.query(
        `
        UPDATE reservation_rooms
        SET statut_creneau = 'ANNULE'
        WHERE reservation_id IN (
          SELECT id FROM reservations WHERE serie_id = $1 AND statut = 'REFUSEE'
        );
        `,
        [seriesId],
      );

      await client.query(
        `
        UPDATE reservation_series
        SET statut_serie = 'REFUSEE',
            motif_refus = $1,
            decision_par_user_id = $2,
            date_decision = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $3;
        `,
        [motifRefus, gestionnaireId, seriesId],
      );

      await client.query('COMMIT');

      return {
        serieId: seriesId,
        statutSerie: 'REFUSEE',
        occurrencesRefuseesCount: resUpdate.rowCount ?? 0,
        motifRefus,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

export const reservationsRepository = new ReservationsRepository();
