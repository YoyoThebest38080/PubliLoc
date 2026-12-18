/**
 * =============================================================================
 * PubliLoc — Module Salles (Repository PostgreSQL)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Accès direct PostgreSQL Cloud SQL via src/backend/database/pool.ts
 * =============================================================================
 */

import { query, getPool } from '../../database/pool';
import {
  RoomEntity,
  RoomPhotoEntity,
  RoomWithPhotos,
  RoomFilterOptions,
  CreateRoomInput,
  UpdateRoomInput,
  AddPhotoInput,
  UpdatePhotoInput,
  PhotoOrderInput,
} from './rooms.types';

export interface IRoomsRepository {
  findAll(filters?: RoomFilterOptions): Promise<RoomWithPhotos[]>;
  findById(id: string): Promise<RoomWithPhotos | null>;
  findByCode(code: string): Promise<RoomEntity | null>;
  create(data: CreateRoomInput): Promise<RoomEntity>;
  update(id: string, data: UpdateRoomInput): Promise<RoomEntity | null>;
  deactivate(id: string): Promise<RoomEntity | null>;
  getPhotosByRoomId(roomId: string): Promise<RoomPhotoEntity[]>;
  getPhotoById(roomId: string, photoId: string): Promise<RoomPhotoEntity | null>;
  addPhoto(roomId: string, data: AddPhotoInput): Promise<RoomPhotoEntity>;
  deletePhoto(roomId: string, photoId: string): Promise<boolean>;
  setPrimaryPhoto(roomId: string, photoId: string): Promise<RoomPhotoEntity | null>;
  updatePhoto(
    roomId: string,
    photoId: string,
    data: UpdatePhotoInput,
  ): Promise<RoomPhotoEntity | null>;
  reorderPhotos(roomId: string, orders: PhotoOrderInput[]): Promise<void>;
  getRoomOccupiedSlots(
    roomId: string,
    dateDebut?: string,
    dateFin?: string,
  ): Promise<
    {
      id: string;
      dateDebut: string;
      dateFin: string;
      statutCreneau: string;
    }[]
  >;
  getRoomsReservationCounts(
    dateDebutIso: string,
    dateFinIso: string,
  ): Promise<{ roomId: string; reservationsCount: number; creneauxCount: number }[]>;
}

export class RoomsRepository implements IRoomsRepository {
  /**
   * Récupère la liste des salles selon les filtres (actives uniquement, capacité min, recherche)
   */
  async findAll(filters?: RoomFilterOptions): Promise<RoomWithPhotos[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (filters?.actif !== undefined) {
      conditions.push(`r.actif = $${paramIndex++}`);
      values.push(filters.actif);
    } else if (filters?.actifOnly === true) {
      conditions.push(`r.actif = true`);
    }

    if (filters?.capaciteMin !== undefined && filters.capaciteMin > 0) {
      conditions.push(
        `(r.capacite_assise >= $${paramIndex} OR r.capacite_debout >= $${paramIndex})`,
      );
      values.push(filters.capaciteMin);
      paramIndex++;
    }

    if (filters?.search && filters.search.trim().length > 0) {
      conditions.push(
        `(r.nom ILIKE $${paramIndex} OR r.code ILIKE $${paramIndex} OR r.description ILIKE $${paramIndex})`,
      );
      values.push(`%${filters.search.trim()}%`);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT
        r.id,
        r.code,
        r.nom,
        r.description,
        r.adresse,
        r.code_postal,
        r.ville,
        r.latitude::float AS latitude,
        r.longitude::float AS longitude,
        r.capacite_debout,
        r.capacite_assise,
        r.surface_m2::float AS surface_m2,
        r.acces_pmr,
        r.cuisine_equipee,
        r.climatisation,
        r.parking,
        r.sono_video,
        r.reglement_interieur_doc_id,
        r.actif,
        r.created_at,
        r.updated_at
      FROM rooms r
      ${whereClause}
      ORDER BY r.nom ASC;
    `;

    const res = await query<RoomEntity>(sql, values);
    const rooms = res.rows;

    if (rooms.length === 0) {
      return [];
    }

    // Récupération en bloc des photos pour toutes les salles sélectionnées
    const roomIds = rooms.map(r => r.id);
    const photosRes = await query<RoomPhotoEntity>(
      `
      SELECT
        rp.id,
        rp.room_id,
        rp.document_id,
        rp.ordre,
        rp.legende,
        rp.is_principale,
        rp.created_at,
        d.storage_uri,
        d.nom_fichier,
        d.mime_type,
        d.taille_octets
      FROM room_photos rp
      LEFT JOIN documents d ON d.id = rp.document_id
      WHERE rp.room_id = ANY($1::uuid[])
      ORDER BY rp.is_principale DESC, rp.ordre ASC, rp.created_at ASC;
      `,
      [roomIds],
    );

    const photosByRoomId = new Map<string, RoomPhotoEntity[]>();
    for (const photo of photosRes.rows) {
      const existing = photosByRoomId.get(photo.room_id) || [];
      existing.push(photo);
      photosByRoomId.set(photo.room_id, existing);
    }

    return rooms.map(room => ({
      ...room,
      photos: photosByRoomId.get(room.id) || [],
    }));
  }

  /**
   * Récupère une salle par son identifiant UUID unique avec ses photos
   */
  async findById(id: string): Promise<RoomWithPhotos | null> {
    const res = await query<RoomEntity>(
      `
      SELECT
        r.id,
        r.code,
        r.nom,
        r.description,
        r.adresse,
        r.code_postal,
        r.ville,
        r.latitude::float AS latitude,
        r.longitude::float AS longitude,
        r.capacite_debout,
        r.capacite_assise,
        r.surface_m2::float AS surface_m2,
        r.acces_pmr,
        r.cuisine_equipee,
        r.climatisation,
        r.parking,
        r.sono_video,
        r.reglement_interieur_doc_id,
        r.actif,
        r.created_at,
        r.updated_at
      FROM rooms r
      WHERE r.id = $1
      LIMIT 1;
      `,
      [id],
    );

    if (res.rows.length === 0) {
      return null;
    }

    const room = res.rows[0];
    const photos = await this.getPhotosByRoomId(id);

    return {
      ...room,
      photos,
    };
  }

  /**
   * Recherche une salle par son code unique
   */
  async findByCode(code: string): Promise<RoomEntity | null> {
    const res = await query<RoomEntity>(
      `
      SELECT
        id,
        code,
        nom,
        description,
        adresse,
        code_postal,
        ville,
        latitude::float AS latitude,
        longitude::float AS longitude,
        capacite_debout,
        capacite_assise,
        surface_m2::float AS surface_m2,
        acces_pmr,
        cuisine_equipee,
        climatisation,
        parking,
        sono_video,
        reglement_interieur_doc_id,
        actif,
        created_at,
        updated_at
      FROM rooms
      WHERE code = $1
      LIMIT 1;
      `,
      [code.trim()],
    );

    return res.rows[0] || null;
  }

  /**
   * Crée une nouvelle salle municipale
   */
  async create(data: CreateRoomInput): Promise<RoomEntity> {
    const sql = `
      INSERT INTO rooms (
        code,
        nom,
        description,
        adresse,
        code_postal,
        ville,
        latitude,
        longitude,
        capacite_debout,
        capacite_assise,
        surface_m2,
        acces_pmr,
        cuisine_equipee,
        climatisation,
        parking,
        sono_video,
        reglement_interieur_doc_id,
        actif
      ) VALUES (
        $1,
        $2,
        $3,
        $4,
        COALESCE(NULLIF(TRIM($5), ''), (SELECT code_postal FROM commune_config WHERE id = 1 LIMIT 1), ''),
        COALESCE(NULLIF(TRIM($6), ''), (SELECT nom_commune FROM commune_config WHERE id = 1 LIMIT 1), ''),
        $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
      )
      RETURNING
        id,
        code,
        nom,
        description,
        adresse,
        code_postal,
        ville,
        latitude::float AS latitude,
        longitude::float AS longitude,
        capacite_debout,
        capacite_assise,
        surface_m2::float AS surface_m2,
        acces_pmr,
        cuisine_equipee,
        climatisation,
        parking,
        sono_video,
        reglement_interieur_doc_id,
        actif,
        created_at,
        updated_at;
    `;

    const values = [
      data.code.trim(),
      data.nom.trim(),
      data.description ?? null,
      data.adresse.trim(),
      data.code_postal ?? '',
      data.ville ?? '',
      data.latitude ?? null,
      data.longitude ?? null,
      data.capacite_debout ?? 0,
      data.capacite_assise ?? 0,
      data.surface_m2,
      data.acces_pmr ?? true,
      data.cuisine_equipee ?? false,
      data.climatisation ?? false,
      data.parking ?? true,
      data.sono_video ?? false,
      data.reglement_interieur_doc_id ?? null,
      data.actif ?? true,
    ];

    const res = await query<RoomEntity>(sql, values);
    return res.rows[0];
  }

  /**
   * Met à jour une salle existante
   */
  async update(id: string, data: UpdateRoomInput): Promise<RoomEntity | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    const addField = (col: string, val: unknown) => {
      if (val !== undefined) {
        fields.push(`${col} = $${paramIndex++}`);
        values.push(val);
      }
    };

    addField('code', data.code?.trim());
    addField('nom', data.nom?.trim());
    addField('description', data.description);
    addField('adresse', data.adresse?.trim());
    addField('code_postal', data.code_postal?.trim());
    addField('ville', data.ville?.trim());
    addField('latitude', data.latitude);
    addField('longitude', data.longitude);
    addField('capacite_debout', data.capacite_debout);
    addField('capacite_assise', data.capacite_assise);
    addField('surface_m2', data.surface_m2);
    addField('acces_pmr', data.acces_pmr);
    addField('cuisine_equipee', data.cuisine_equipee);
    addField('climatisation', data.climatisation);
    addField('parking', data.parking);
    addField('sono_video', data.sono_video);
    addField('reglement_interieur_doc_id', data.reglement_interieur_doc_id);
    addField('actif', data.actif);

    if (fields.length === 0) {
      const current = await this.findById(id);
      return current;
    }

    fields.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(id);

    const sql = `
      UPDATE rooms
      SET ${fields.join(', ')}
      WHERE id = $${paramIndex}
      RETURNING
        id,
        code,
        nom,
        description,
        adresse,
        code_postal,
        ville,
        latitude::float AS latitude,
        longitude::float AS longitude,
        capacite_debout,
        capacite_assise,
        surface_m2::float AS surface_m2,
        acces_pmr,
        cuisine_equipee,
        climatisation,
        parking,
        sono_video,
        reglement_interieur_doc_id,
        actif,
        created_at,
        updated_at;
    `;

    const res = await query<RoomEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Désactive une salle municipale (soft delete, pas de suppression physique)
   */
  async deactivate(id: string): Promise<RoomEntity | null> {
    const res = await query<RoomEntity>(
      `
      UPDATE rooms
      SET actif = FALSE, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING
        id,
        code,
        nom,
        description,
        adresse,
        code_postal,
        ville,
        latitude::float AS latitude,
        longitude::float AS longitude,
        capacite_debout,
        capacite_assise,
        surface_m2::float AS surface_m2,
        acces_pmr,
        cuisine_equipee,
        climatisation,
        parking,
        sono_video,
        reglement_interieur_doc_id,
        actif,
        created_at,
        updated_at;
      `,
      [id],
    );

    return res.rows[0] || null;
  }

  /**
   * Récupère toutes les photos associées à une salle
   */
  async getPhotosByRoomId(roomId: string): Promise<RoomPhotoEntity[]> {
    const res = await query<RoomPhotoEntity>(
      `
      SELECT
        rp.id,
        rp.room_id,
        rp.document_id,
        rp.ordre,
        rp.legende,
        rp.is_principale,
        rp.created_at,
        d.storage_uri,
        d.nom_fichier,
        d.mime_type,
        d.taille_octets
      FROM room_photos rp
      LEFT JOIN documents d ON d.id = rp.document_id
      WHERE rp.room_id = $1
      ORDER BY rp.is_principale DESC, rp.ordre ASC, rp.created_at ASC;
      `,
      [roomId],
    );

    return res.rows;
  }

  /**
   * Récupère une photo spécifique par son id et sa salle
   */
  async getPhotoById(roomId: string, photoId: string): Promise<RoomPhotoEntity | null> {
    const res = await query<RoomPhotoEntity>(
      `
      SELECT
        rp.id,
        rp.room_id,
        rp.document_id,
        rp.ordre,
        rp.legende,
        rp.is_principale,
        rp.created_at,
        d.storage_uri,
        d.nom_fichier,
        d.mime_type,
        d.taille_octets
      FROM room_photos rp
      LEFT JOIN documents d ON d.id = rp.document_id
      WHERE rp.room_id = $1 AND rp.id = $2
      LIMIT 1;
      `,
      [roomId, photoId],
    );

    return res.rows[0] || null;
  }

  /**
   * Ajoute une photo à une salle (avec rattachement ou création du document sous-jacent)
   */
  async addPhoto(roomId: string, data: AddPhotoInput): Promise<RoomPhotoEntity> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      let documentId = data.document_id;

      // Création du document PHOTO_SALLE si aucun document_id n'a été pré-créé
      if (!documentId) {
        if (!data.storage_uri) {
          throw new Error('Un document_id ou un storage_uri est requis pour ajouter une photo.');
        }

        const docRes = await client.query<{ id: string }>(
          `
          INSERT INTO documents (
            type,
            nom_fichier,
            mime_type,
            taille_octets,
            storage_uri,
            statut_verification,
            uploader_user_id
          ) VALUES (
            'PHOTO_SALLE',
            $1,
            $2,
            $3,
            $4,
            'VALIDE',
            $5
          )
          RETURNING id;
          `,
          [
            data.nom_fichier || 'photo-salle.jpg',
            data.mime_type || 'image/jpeg',
            data.taille_octets || 1024000,
            data.storage_uri,
            data.uploader_user_id || null,
          ],
        );

        documentId = docRes.rows[0].id;
      }

      // Si la nouvelle photo est déclarée comme principale, on désactive la photo principale précédente
      if (data.is_principale) {
        await client.query(`UPDATE room_photos SET is_principale = FALSE WHERE room_id = $1`, [
          roomId,
        ]);
      }

      // Insertion dans room_photos
      const photoRes = await client.query<RoomPhotoEntity>(
        `
        INSERT INTO room_photos (
          room_id,
          document_id,
          ordre,
          legende,
          is_principale
        ) VALUES (
          $1, $2, $3, $4, $5
        )
        RETURNING
          id,
          room_id,
          document_id,
          ordre,
          legende,
          is_principale,
          created_at;
        `,
        [roomId, documentId, data.ordre ?? 0, data.legende ?? null, data.is_principale ?? false],
      );

      const inserted = photoRes.rows[0];

      // Récupération des infos document jointes
      const docDetails = await client.query<{
        storage_uri: string;
        nom_fichier: string;
        mime_type: string;
        taille_octets: number;
      }>(`SELECT storage_uri, nom_fichier, mime_type, taille_octets FROM documents WHERE id = $1`, [
        documentId,
      ]);

      await client.query('COMMIT');

      return {
        ...inserted,
        storage_uri: docDetails.rows[0]?.storage_uri,
        nom_fichier: docDetails.rows[0]?.nom_fichier,
        mime_type: docDetails.rows[0]?.mime_type,
        taille_octets: docDetails.rows[0]?.taille_octets,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Supprime une photo rattachée à une salle
   */
  async deletePhoto(roomId: string, photoId: string): Promise<boolean> {
    const res = await query(`DELETE FROM room_photos WHERE room_id = $1 AND id = $2`, [
      roomId,
      photoId,
    ]);

    return (res.rowCount ?? 0) > 0;
  }

  /**
   * Définit une photo comme étant la photo principale de la salle (bascule atomique)
   */
  async setPrimaryPhoto(roomId: string, photoId: string): Promise<RoomPhotoEntity | null> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // Vérifie l'existence de la photo pour cette salle
      const checkRes = await client.query(
        `SELECT id FROM room_photos WHERE room_id = $1 AND id = $2`,
        [roomId, photoId],
      );

      if (checkRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      // Remet toutes les photos de la salle en secondaire
      await client.query(`UPDATE room_photos SET is_principale = FALSE WHERE room_id = $1`, [
        roomId,
      ]);

      // Active la photo cible en principale
      const updateRes = await client.query<RoomPhotoEntity>(
        `
        UPDATE room_photos
        SET is_principale = TRUE
        WHERE room_id = $1 AND id = $2
        RETURNING id, room_id, document_id, ordre, legende, is_principale, created_at;
        `,
        [roomId, photoId],
      );

      await client.query('COMMIT');
      return updateRes.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Met à jour les informations d'une photo (ordre, légende, principale)
   */
  async updatePhoto(
    roomId: string,
    photoId: string,
    data: UpdatePhotoInput,
  ): Promise<RoomPhotoEntity | null> {
    if (data.is_principale) {
      return this.setPrimaryPhoto(roomId, photoId);
    }

    const fields: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (data.ordre !== undefined) {
      fields.push(`ordre = $${paramIndex++}`);
      values.push(data.ordre);
    }

    if (data.legende !== undefined) {
      fields.push(`legende = $${paramIndex++}`);
      values.push(data.legende);
    }

    if (fields.length === 0) {
      return this.getPhotoById(roomId, photoId);
    }

    values.push(roomId, photoId);

    const sql = `
      UPDATE room_photos
      SET ${fields.join(', ')}
      WHERE room_id = $${paramIndex++} AND id = $${paramIndex}
      RETURNING id, room_id, document_id, ordre, legende, is_principale, created_at;
    `;

    const res = await query<RoomPhotoEntity>(sql, values);
    return res.rows[0] || null;
  }

  /**
   * Met à jour l'ordre de plusieurs photos d'une même salle en une seule transaction
   */
  async reorderPhotos(roomId: string, orders: PhotoOrderInput[]): Promise<void> {
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      for (const item of orders) {
        await client.query(`UPDATE room_photos SET ordre = $1 WHERE room_id = $2 AND id = $3`, [
          item.ordre,
          roomId,
          item.id,
        ]);
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Récupère la liste des créneaux réservés ou en cours pour une salle donnée
   */
  async getRoomOccupiedSlots(
    roomId: string,
    dateDebut?: string,
    dateFin?: string,
  ): Promise<
    {
      id: string;
      dateDebut: string;
      dateFin: string;
      statutCreneau: string;
    }[]
  > {
    const conditions: string[] = [
      'rr.room_id = $1',
      "r.statut NOT IN ('REFUSEE', 'ANNULEE_USAGER', 'ANNULEE_ADMIN')",
      "rr.statut_creneau NOT IN ('ANNULE')",
    ];
    const values: unknown[] = [roomId];
    let paramIndex = 2;

    if (dateDebut) {
      conditions.push(`rr.date_fin >= $${paramIndex++}`);
      values.push(dateDebut);
    }
    if (dateFin) {
      conditions.push(`rr.date_debut <= $${paramIndex++}`);
      values.push(dateFin);
    }

    const sql = `
      SELECT
        rr.id,
        rr.date_debut,
        rr.date_fin,
        rr.statut_creneau
      FROM reservation_rooms rr
      JOIN reservations r ON r.id = rr.reservation_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY rr.date_debut ASC;
    `;

    const res = await query<{
      id: string;
      date_debut: Date | string;
      date_fin: Date | string;
      statut_creneau: string;
    }>(sql, values);

    return res.rows.map(row => ({
      id: row.id,
      dateDebut: typeof row.date_debut === 'string' ? row.date_debut : row.date_debut.toISOString(),
      dateFin: typeof row.date_fin === 'string' ? row.date_fin : row.date_fin.toISOString(),
      statutCreneau: row.statut_creneau,
    }));
  }

  /**
   * Compte le nombre de réservations et créneaux distincts par salle active sur une période donnée
   */
  async getRoomsReservationCounts(
    dateDebutIso: string,
    dateFinIso: string,
  ): Promise<{ roomId: string; reservationsCount: number; creneauxCount: number }[]> {
    const sql = `
      SELECT
        rr.room_id AS "roomId",
        COUNT(DISTINCT r.id)::int AS "reservationsCount",
        COUNT(DISTINCT rr.id)::int AS "creneauxCount"
      FROM reservation_rooms rr
      JOIN reservations r ON r.id = rr.reservation_id
      WHERE r.statut NOT IN ('REFUSEE', 'ANNULEE_USAGER', 'ANNULEE_ADMIN')
        AND rr.statut_creneau != 'ANNULE'
        AND rr.date_debut <= $2::timestamptz
        AND rr.date_fin >= $1::timestamptz
      GROUP BY rr.room_id;
    `;

    const res = await query<{
      roomId: string;
      reservationsCount: number;
      creneauxCount: number;
    }>(sql, [dateDebutIso, dateFinIso]);

    return res.rows.map(row => ({
      roomId: row.roomId,
      reservationsCount: Number(row.reservationsCount) || 0,
      creneauxCount: Number(row.creneauxCount) || 0,
    }));
  }
}

export const roomsRepository = new RoomsRepository();
