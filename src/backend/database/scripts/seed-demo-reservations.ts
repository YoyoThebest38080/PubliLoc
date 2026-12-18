/**
 * =============================================================================
 * PubliLoc — Amorçage des réservations et grilles tarifaires de démonstration
 *
 * Ce script insère de manière idempotente :
 * 1. Les comptes usagers demandeurs associés aux réservations
 * 2. Les saisons et grilles tarifaires (salles et équipements)
 * 3. Les 8 dossiers de réservation réalistes de la collectivité,
 *    dont exactement 2 en attente d'instruction (RES-2026-0043 et RES-2026-0040)
 * =============================================================================
 */

import { query, closePool } from '../pool';
import {
  MOCK_TARIFF_SEASONS,
  MOCK_ROOM_TARIFFS,
  MOCK_EQUIPMENT_TARIFFS,
  MOCK_USERS,
  MOCK_USER_PROFILES,
  MOCK_RESERVATIONS,
} from './seed-mock-data';
import bcrypt from 'bcryptjs';

const DEMO_PASSWORD_HASH = bcrypt.hashSync('Demo2026!PubliLoc', 10);

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function toUuid(id: string | null | undefined): string | null {
  if (!id) return null;
  if (uuidRegex.test(id)) return id.toLowerCase();
  const transformed = id
    .replace(/^rc/, '3c')
    .replace(/^re/, '3e')
    .replace(/^et/, 'e2')
    .replace(/^s0/, '10')
    .replace(/^t0/, '20')
    .replace(/^r0/, '30')
    .replace(/^u0/, '40')
    .replace(/[^0-9a-fA-F-]/g, '0')
    .toLowerCase();

  if (transformed.length !== 36 || !uuidRegex.test(transformed)) {
    throw new Error(`Invalid transformed uuid: ${id} -> ${transformed}`);
  }
  return transformed;
}

export async function seedDemoReservations(): Promise<void> {
  console.log('--- Amorçage des utilisateurs démo et profils demandeurs ---');

  // Map to resolve mock user IDs to real database UUIDs
  const userIdMap = new Map<string, string>();

  // 1. Ingestion / Résolution des utilisateurs
  for (const mockUser of MOCK_USERS) {
    const existing = await query<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
      [mockUser.email],
    );

    let dbUserId: string;

    if (existing.rows.length > 0) {
      dbUserId = existing.rows[0].id;
    } else {
      const inserted = await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, role_id, statut, consent_rgpd_at, consent_rgpd_version)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, 'v1.0')
         RETURNING id`,
        [mockUser.email.toLowerCase().trim(), DEMO_PASSWORD_HASH, mockUser.roleId, 'ACTIF'],
      );
      dbUserId = inserted.rows[0].id;
    }

    userIdMap.set(mockUser.id, dbUserId);

    // Profil demandeur
    const mockProfile = MOCK_USER_PROFILES.find(p => p.userId === mockUser.id);
    if (mockProfile) {
      await query(
        `INSERT INTO user_profiles (
          user_id, profile_type, nom, prenom, organisation_nom,
          numero_siret, telephone, adresse_ligne1, adresse_ligne2,
          code_postal, ville, justificatif_domicile_valide
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (user_id) DO UPDATE SET
          profile_type = EXCLUDED.profile_type,
          nom = EXCLUDED.nom,
          prenom = EXCLUDED.prenom,
          organisation_nom = EXCLUDED.organisation_nom,
          numero_siret = EXCLUDED.numero_siret,
          telephone = EXCLUDED.telephone,
          adresse_ligne1 = EXCLUDED.adresse_ligne1,
          adresse_ligne2 = EXCLUDED.adresse_ligne2,
          code_postal = EXCLUDED.code_postal,
          ville = EXCLUDED.ville,
          justificatif_domicile_valide = EXCLUDED.justificatif_domicile_valide`,
        [
          dbUserId,
          mockProfile.profileType,
          mockProfile.nom,
          mockProfile.prenom,
          mockProfile.organisationNom,
          mockProfile.numeroSiret,
          mockProfile.telephone,
          mockProfile.adresseLigne1,
          mockProfile.adresseLigne2,
          mockProfile.codePostal,
          mockProfile.ville,
          mockProfile.justificatifDomicileValide,
        ],
      );
    }
  }

  console.log('--- Amorçage des saisons et grilles tarifaires ---');

  // 2. Saisons tarifaires
  for (const season of MOCK_TARIFF_SEASONS) {
    const seasonId = toUuid(season.id);
    await query(
      `INSERT INTO tariff_seasons (id, code, libelle, date_debut, date_fin, actif)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (code) DO UPDATE SET
         libelle = EXCLUDED.libelle,
         date_debut = EXCLUDED.date_debut,
         date_fin = EXCLUDED.date_fin,
         actif = EXCLUDED.actif`,
      [seasonId, season.code, season.libelle, season.dateDebut, season.dateFin, season.actif],
    );
  }

  // 3. Tarifs salles
  for (const rt of MOCK_ROOM_TARIFFS) {
    const tariffId = toUuid(rt.id);
    const roomId = toUuid(rt.roomId);
    const seasonId = toUuid(rt.seasonId);
    await query(
      `INSERT INTO room_tariffs (
        id, room_id, user_profile_type, season_id, unite_tarification,
        prix_ht_centimes, taux_tva, prix_ttc_centimes, caution_centimes,
        date_effet, actif
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (id) DO NOTHING`,
      [
        tariffId,
        roomId,
        rt.userProfileType,
        seasonId,
        rt.uniteTarification,
        rt.prixHtCentimes,
        rt.tauxTva,
        rt.prixTtcCentimes,
        rt.cautionCentimes,
        rt.dateEffet,
        rt.actif,
      ],
    );
  }

  // 4. Tarifs équipements
  for (const et of MOCK_EQUIPMENT_TARIFFS) {
    const tariffId = toUuid(et.id);
    const equipId = toUuid(et.equipmentId);
    const seasonId = toUuid(et.seasonId);
    await query(
      `INSERT INTO equipment_tariffs (
        id, equipment_id, user_profile_type, season_id, unite_tarification,
        prix_ht_centimes, taux_tva, prix_ttc_centimes, caution_unitaire_centimes,
        date_effet, actif
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (id) DO NOTHING`,
      [
        tariffId,
        equipId,
        et.userProfileType,
        seasonId,
        et.uniteTarification,
        et.prixHtCentimes,
        et.tauxTva,
        et.prixTtcCentimes,
        et.cautionUnitaireCentimes,
        et.dateEffet,
        et.actif,
      ],
    );
  }

  console.log('--- Amorçage des 8 dossiers de réservation démo ---');

  // Agent municipal pour les décisions validées
  const agentId = userIdMap.get('u0100000-0000-4000-a000-000000000007') || null;

  for (const r of MOCK_RESERVATIONS) {
    const dbUserId = userIdMap.get(r.userId);
    if (!dbUserId) {
      console.warn(`Utilisateur non trouvé pour la réservation ${r.reference} (${r.userId})`);
      continue;
    }

    const reservationId = toUuid(r.id);
    const decisionUserId = r.decisionParUserId ? agentId : null;

    // Insertion ou mise à jour de la réservation
    const resResult = await query<{ id: string }>(
      `INSERT INTO reservations (
        id, reference, user_id, titre_evenement, nature_evenement,
        nombre_personnes_attendu, statut, date_expiration_option,
        motif_refus, motif_annulation, montant_total_ht_centimes,
        montant_total_ttc_centimes, caution_totale_centimes,
        statut_paiement, statut_caution, attestation_assurance_doc_id,
        date_demande, date_decision, decision_par_user_id
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8,
        $9, $10, $11,
        $12, $13,
        $14, $15, NULL,
        $16, $17, $18
      )
      ON CONFLICT (reference) DO UPDATE SET
        titre_evenement = EXCLUDED.titre_evenement,
        nature_evenement = EXCLUDED.nature_evenement,
        nombre_personnes_attendu = EXCLUDED.nombre_personnes_attendu,
        statut = EXCLUDED.statut,
        date_expiration_option = EXCLUDED.date_expiration_option,
        motif_refus = EXCLUDED.motif_refus,
        montant_total_ht_centimes = EXCLUDED.montant_total_ht_centimes,
        montant_total_ttc_centimes = EXCLUDED.montant_total_ttc_centimes,
        caution_totale_centimes = EXCLUDED.caution_totale_centimes,
        statut_paiement = EXCLUDED.statut_paiement,
        statut_caution = EXCLUDED.statut_caution,
        date_demande = EXCLUDED.date_demande,
        date_decision = EXCLUDED.date_decision
      RETURNING id`,
      [
        reservationId,
        r.reference,
        dbUserId,
        r.titreEvenement,
        r.natureEvenement,
        r.nombrePersonnesAttendu,
        r.statut,
        r.dateExpirationOption,
        r.motifRefus,
        r.motifAnnulation,
        r.montantTotalHtCentimes,
        r.montantTotalTtcCentimes,
        r.cautionTotaleCentimes,
        r.statutPaiement,
        r.statutCaution,
        r.dateDemande,
        r.dateDecision,
        decisionUserId,
      ],
    );

    const actualReservationId = resResult.rows[0].id;

    // Créneaux de salle
    for (const roomSlot of r.reservationRooms) {
      const roomSlotId = toUuid(roomSlot.id);
      const roomId = toUuid(roomSlot.roomId);
      const tariffId = toUuid(roomSlot.tariffId);

      await query(
        `INSERT INTO reservation_rooms (
          id, reservation_id, room_id, date_debut, date_fin,
          tariff_id, prix_ttc_centimes, caution_centimes, statut_creneau
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (id) DO UPDATE SET
          date_debut = EXCLUDED.date_debut,
          date_fin = EXCLUDED.date_fin,
          prix_ttc_centimes = EXCLUDED.prix_ttc_centimes,
          caution_centimes = EXCLUDED.caution_centimes,
          statut_creneau = EXCLUDED.statut_creneau`,
        [
          roomSlotId,
          actualReservationId,
          roomId,
          roomSlot.dateDebut,
          roomSlot.dateFin,
          tariffId,
          roomSlot.prixTtcCentimes,
          roomSlot.cautionCentimes,
          roomSlot.statutCreneau,
        ],
      );
    }

    // Équipements associés
    for (const eqSlot of r.reservationEquipments) {
      const eqSlotId = toUuid(eqSlot.id);
      const equipId = toUuid(eqSlot.equipmentId);
      const tariffId = toUuid(eqSlot.tariffId);

      await query(
        `INSERT INTO reservation_equipments (
          id, reservation_id, equipment_id, quantite, date_debut, date_fin,
          tariff_id, prix_unitaire_ttc_centimes, prix_total_ttc_centimes, statut_preparation
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          quantite = EXCLUDED.quantite,
          date_debut = EXCLUDED.date_debut,
          date_fin = EXCLUDED.date_fin,
          prix_unitaire_ttc_centimes = EXCLUDED.prix_unitaire_ttc_centimes,
          prix_total_ttc_centimes = EXCLUDED.prix_total_ttc_centimes,
          statut_preparation = EXCLUDED.statut_preparation`,
        [
          eqSlotId,
          actualReservationId,
          equipId,
          eqSlot.quantite,
          eqSlot.dateDebut,
          eqSlot.dateFin,
          tariffId,
          eqSlot.prixUnitaireTtcCentimes,
          eqSlot.prixTotalTtcCentimes,
          eqSlot.statutPreparation,
        ],
      );
    }
  }

  const check = await query<{ statut: string; count: number }>(
    `SELECT statut, COUNT(*)::int as count FROM reservations GROUP BY statut ORDER BY statut`,
  );
  console.log('Réservations insérées avec succès par statut :', check.rows);
}

// Exécution directe si appelé en CLI
if (require.main === module) {
  seedDemoReservations()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async err => {
      console.error('Erreur lors du seed des réservations :', err);
      await closePool();
      process.exit(1);
    });
}
