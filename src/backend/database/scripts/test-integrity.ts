import { getPool } from '../pool';
import { logger } from '../../utils/logger';

export interface IntegrityTestResult {
  name: string;
  passed: boolean;
  expectedBehavior: string;
  observedResult: string;
}

/**
 * Runs integrity checks within an isolated transaction that is systematically ROLLED BACK.
 * No test data is persisted.
 */
export async function runPostgreSqlIntegrityTests(): Promise<IntegrityTestResult[]> {
  const pool = getPool();
  const client = await pool.connect();
  const results: IntegrityTestResult[] = [];

  try {
    await client.query('BEGIN');

    // Setup temporary test entities inside transaction
    const userRes = await client.query<{ id: string }>(`
      INSERT INTO users (email, role_id)
      VALUES ('test_integrity_user@publiloc.local', 'CITOYEN')
      RETURNING id;
    `);
    const userId = userRes.rows[0].id;

    const agentRes = await client.query<{ id: string }>(`
      INSERT INTO users (email, role_id)
      VALUES ('test_integrity_agent@publiloc.local', 'GESTIONNAIRE')
      RETURNING id;
    `);
    const agentId = agentRes.rows[0].id;

    const roomRes = await client.query<{ id: string }>(`
      INSERT INTO rooms (nom, code, adresse, code_postal, ville, capacite_debout, capacite_assise, surface_m2)
      VALUES ('Salle Test Audit', 'TEST_AUDIT', '12 rue de la Mairie', '38080', 'L''Isle-d''Abeau', 100, 80, 150)
      RETURNING id;
    `);
    const roomId = roomRes.rows[0].id;

    const equipRes = await client.query<{ id: string }>(`
      INSERT INTO equipment (nom, code, categorie, quantite_stock, caution_unitaire_centimes)
      VALUES ('Vidéoprojecteur Test Audit', 'VP_AUDIT', 'AUDIOVISUEL', 2, 20000)
      RETURNING id;
    `);
    const equipId = equipRes.rows[0].id;

    const res1 = await client.query<{ id: string }>(
      `
      INSERT INTO reservations (user_id, reference, titre_evenement, nature_evenement, statut)
      VALUES ($1, 'RES-AUDIT-001', 'Réservation Audit 1', 'REUNION', 'VALIDEE')
      RETURNING id;
    `,
      [userId],
    );
    const resId1 = res1.rows[0].id;

    const res2 = await client.query<{ id: string }>(
      `
      INSERT INTO reservations (user_id, reference, titre_evenement, nature_evenement, statut)
      VALUES ($1, 'RES-AUDIT-002', 'Réservation Audit 2', 'REUNION', 'EN_ATTENTE_INSTRUCTION')
      RETURNING id;
    `,
      [userId],
    );
    const resId2 = res2.rows[0].id;

    // TEST 1: impossible d'insérer une réservation de salle avec date_fin <= date_debut
    await client.query('SAVEPOINT sp_test1');
    try {
      await client.query(
        `
        INSERT INTO reservation_rooms (reservation_id, room_id, date_debut, date_fin, statut_creneau, prix_ttc_centimes)
        VALUES ($1, $2, '2026-10-10 14:00:00+02', '2026-10-10 12:00:00+02', 'CONFIRME', 10000)
      `,
        [resId1, roomId],
      );
      await client.query('RELEASE SAVEPOINT sp_test1');
      results.push({
        name: 'Date fin > Date début',
        passed: false,
        expectedBehavior: 'Rejet par check_reservation_room_dates',
        observedResult: 'Insertion erronée acceptée',
      });
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_test1');
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name: 'Date fin > Date début',
        passed: msg.includes('check_reservation_room_dates') || msg.includes('check'),
        expectedBehavior: 'Rejet par contrainte CHECK',
        observedResult: `Rejeté avec succès: ${msg.split('\n')[0]}`,
      });
    }

    // Insert valid confirmed slot 10:00 to 18:00
    await client.query(
      `
      INSERT INTO reservation_rooms (reservation_id, room_id, date_debut, date_fin, statut_creneau, prix_ttc_centimes)
      VALUES ($1, $2, '2026-10-10 10:00:00+02', '2026-10-10 18:00:00+02', 'CONFIRME', 10000)
    `,
      [resId1, roomId],
    );

    // TEST 2: impossible d'avoir deux réservations CONFIRME chevauchantes pour une même salle (GiST)
    await client.query('SAVEPOINT sp_test2');
    try {
      await client.query(
        `
        INSERT INTO reservation_rooms (reservation_id, room_id, date_debut, date_fin, statut_creneau, prix_ttc_centimes)
        VALUES ($1, $2, '2026-10-10 14:00:00+02', '2026-10-10 20:00:00+02', 'CONFIRME', 10000)
      `,
        [resId2, roomId],
      );
      await client.query('RELEASE SAVEPOINT sp_test2');
      results.push({
        name: 'Anti-chevauchement GiST (CONFIRME)',
        passed: false,
        expectedBehavior: 'Rejet par no_overlapping_confirmed_room_reservations',
        observedResult: 'Insertion en conflit acceptée',
      });
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_test2');
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name: 'Anti-chevauchement GiST (CONFIRME)',
        passed: msg.includes('no_overlapping_confirmed_room_reservations'),
        expectedBehavior: 'Rejet par contrainte GiST d exclusion',
        observedResult: `Rejeté avec succès: ${msg.split('\n')[0]}`,
      });
    }

    // TEST 3: possible d'avoir deux demandes EN_ATTENTE sur le même créneau
    try {
      await client.query(
        `
        INSERT INTO reservation_rooms (reservation_id, room_id, date_debut, date_fin, statut_creneau, prix_ttc_centimes)
        VALUES ($1, $2, '2026-10-10 14:00:00+02', '2026-10-10 16:00:00+02', 'EN_ATTENTE', 10000)
      `,
        [resId2, roomId],
      );
      results.push({
        name: 'Multi-demandes EN_ATTENTE concurrentes',
        passed: true,
        expectedBehavior: 'Autorisé pour statut EN_ATTENTE',
        observedResult: 'Autorisé conformément au cycle d instruction',
      });
    } catch (err: unknown) {
      results.push({
        name: 'Multi-demandes EN_ATTENTE concurrentes',
        passed: false,
        expectedBehavior: 'Autorisé pour statut EN_ATTENTE',
        observedResult: `Erreur inattendue: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    // TEST 4: impossible de retenir une caution supérieure au montant déposé
    await client.query('SAVEPOINT sp_test4');
    try {
      await client.query(
        `
        INSERT INTO deposits (reservation_id, reference, type_caution, type_depot, montant_exige_centimes, montant_depose_centimes, montant_retenu_centimes, statut)
        VALUES ($1, 'DEP-AUDIT-001', 'GLOBALE', 'CHEQUE_CAUTION', 50000, 50000, 60000, 'RETENU_TOTALEMENT')
      `,
        [resId1],
      );
      await client.query('RELEASE SAVEPOINT sp_test4');
      results.push({
        name: 'Plafond retenue caution',
        passed: false,
        expectedBehavior: 'Rejet par check_deposit_retention_limit',
        observedResult: 'Retenue excessive acceptée',
      });
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_test4');
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name: 'Plafond retenue caution',
        passed: msg.includes('check_deposit_retention_limit'),
        expectedBehavior: 'Rejet par contrainte CHECK montant_retenu <= montant_depose',
        observedResult: `Rejeté avec succès: ${msg.split('\n')[0]}`,
      });
    }

    // TEST 5: impossible d'immobiliser plus de matériel que le stock (Trigger maintenance)
    await client.query('SAVEPOINT sp_test5');
    try {
      await client.query(
        `
        INSERT INTO equipment_maintenances (equipment_id, quantite, motif, date_debut)
        VALUES ($1, 5, 'Révision test', CURRENT_TIMESTAMP)
      `,
        [equipId],
      );
      await client.query('RELEASE SAVEPOINT sp_test5');
      results.push({
        name: 'Plafond stock maintenance matériel',
        passed: false,
        expectedBehavior: 'Rejet par trigger trg_check_equip_maint_limit',
        observedResult: 'Immobilisation supérieure au stock acceptée',
      });
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_test5');
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name: 'Plafond stock maintenance matériel',
        passed: msg.includes('le stock physique total est de') || msg.includes('stock'),
        expectedBehavior: 'Rejet par trigger de maintenance',
        observedResult: `Rejeté avec succès: ${msg.split('\n')[0]}`,
      });
    }

    // TEST 6: impossible d'avoir deux états des lieux entrants pour la même réservation
    await client.query(
      `
      INSERT INTO inventories (reservation_id, type, statut, agent_user_id, usager_present_nom)
      VALUES ($1, 'ENTRANT', 'BROUILLON', $2, 'Jean Dupont')
    `,
      [resId1, agentId],
    );

    await client.query('SAVEPOINT sp_test6');
    try {
      await client.query(
        `
        INSERT INTO inventories (reservation_id, type, statut, agent_user_id, usager_present_nom)
        VALUES ($1, 'ENTRANT', 'BROUILLON', $2, 'Jean Dupont')
      `,
        [resId1, agentId],
      );
      await client.query('RELEASE SAVEPOINT sp_test6');
      results.push({
        name: 'Unicité état des lieux entrant',
        passed: false,
        expectedBehavior: 'Rejet par contrainte uq_reservation_inventory_type',
        observedResult: 'Doublon état des lieux entrant accepté',
      });
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_test6');
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name: 'Unicité état des lieux entrant',
        passed: msg.includes('uq_reservation_inventory_type'),
        expectedBehavior: 'Rejet par contrainte d unicité UNIQUE (reservation_id, type)',
        observedResult: `Rejeté avec succès: ${msg.split('\n')[0]}`,
      });
    }

    // TEST 7: impossible d'avoir deux états des lieux sortants pour la même réservation
    await client.query(
      `
      INSERT INTO inventories (reservation_id, type, statut, agent_user_id, usager_present_nom)
      VALUES ($1, 'SORTANT', 'BROUILLON', $2, 'Jean Dupont')
    `,
      [resId1, agentId],
    );

    await client.query('SAVEPOINT sp_test7');
    try {
      await client.query(
        `
        INSERT INTO inventories (reservation_id, type, statut, agent_user_id, usager_present_nom)
        VALUES ($1, 'SORTANT', 'BROUILLON', $2, 'Jean Dupont')
      `,
        [resId1, agentId],
      );
      await client.query('RELEASE SAVEPOINT sp_test7');
      results.push({
        name: 'Unicité état des lieux sortant',
        passed: false,
        expectedBehavior: 'Rejet par contrainte uq_reservation_inventory_type',
        observedResult: 'Doublon état des lieux sortant accepté',
      });
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_test7');
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name: 'Unicité état des lieux sortant',
        passed: msg.includes('uq_reservation_inventory_type'),
        expectedBehavior: 'Rejet par contrainte d unicité UNIQUE (reservation_id, type)',
        observedResult: `Rejeté avec succès: ${msg.split('\n')[0]}`,
      });
    }

    // TEST 8: impossibilité de supprimer un thème institutionnel protégé
    await client.query('SAVEPOINT sp_test8');
    try {
      await client.query("DELETE FROM themes WHERE id = 'lisledabeau'");
      await client.query('RELEASE SAVEPOINT sp_test8');
      results.push({
        name: 'Protection des thèmes institutionnels',
        passed: false,
        expectedBehavior: 'Rejet par trigger trg_no_delete_themes ou FK commune_config',
        observedResult: 'Suppression du thème institutionnel acceptée',
      });
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_test8');
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name: 'Protection des thèmes institutionnels',
        passed:
          msg.includes('thèmes institutionnels') ||
          msg.includes('protégés') ||
          msg.includes('violates foreign key'),
        expectedBehavior: 'Rejet par trigger / contrainte de protection',
        observedResult: `Rejeté avec succès: ${msg.split('\n')[0]}`,
      });
    }
  } catch (globalErr) {
    logger.error('Unexpected error during integrity tests execution', {
      context: 'DatabaseIntegrityTests',
      error: globalErr instanceof Error ? globalErr : new Error(String(globalErr)),
    });
  } finally {
    // SYSTEMATIC ROLLBACK: NEVER PERSIST TEST ARTIFACTS
    await client.query('ROLLBACK');
    client.release();
  }

  return results;
}
