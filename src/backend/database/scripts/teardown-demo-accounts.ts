/**
 * =============================================================================
 * PubliLoc — Script de nettoyage des comptes de démonstration (Teardown)
 *
 * Outil de développement et de qualification.
 * Supprime de façon sûre et transactionnelle les 3 comptes de démonstration
 * et toutes leurs données associées créées pendant les sessions de tests :
 *  - camille.vial@gmail.com (CITOYEN)
 *  - agent.fetes@mairie-ida.fr (GESTIONNAIRE)
 *  - admin.dsi@mairie-ida.fr (ADMINISTRATEUR)
 *
 * Respecte scrupuleusement l'ordre des contraintes de clés étrangères (FK)
 * et n'affecte AUCUNE autre donnée en base.
 * =============================================================================
 */

import { getPool, closePool } from '../pool';

export const TARGET_EMAILS = [
  'camille.vial@gmail.com',
  'agent.fetes@mairie-ida.fr',
  'admin.dsi@mairie-ida.fr',
] as const;

export interface TeardownSummary {
  usersDeleted: number;
  profilesDeleted: number;
  reservationsDeleted: number;
  contractsDeleted: number;
  invoicesDeleted: number;
  paymentsDeleted: number;
  depositsDeleted: number;
  inventoriesDeleted: number;
  technicalTasksDeleted: number;
  signaturesDeleted: number;
}

/**
 * Exécute le teardown complet et sécurisé des comptes de démonstration.
 */
export async function teardownDemoAccounts(): Promise<TeardownSummary> {
  console.log('================================================================');
  console.log('  PUBLILOC — NETTOYAGE DES COMPTES DE DÉMONSTRATION (TEARDOWN)');
  console.log('================================================================\n');

  const pool = getPool();
  const client = await pool.connect();

  const summary: TeardownSummary = {
    usersDeleted: 0,
    profilesDeleted: 0,
    reservationsDeleted: 0,
    contractsDeleted: 0,
    invoicesDeleted: 0,
    paymentsDeleted: 0,
    depositsDeleted: 0,
    inventoriesDeleted: 0,
    technicalTasksDeleted: 0,
    signaturesDeleted: 0,
  };

  try {
    await client.query('BEGIN');

    // 1. Identifier les comptes de démonstration
    const usersRes = await client.query<{ id: string; email: string; role_id: string }>(
      'SELECT id, email, role_id FROM users WHERE email = ANY($1)',
      [TARGET_EMAILS],
    );

    if (usersRes.rows.length === 0) {
      console.log('Aucun compte de démonstration présent en base de données. Rien à supprimer.');
      await client.query('COMMIT');
      return summary;
    }

    const userIds = usersRes.rows.map(r => r.id);
    console.log(
      `Comptes cibles trouvés (${userIds.length}) :`,
      usersRes.rows.map(r => `${r.email} (${r.role_id})`).join(', '),
    );

    // 2. Identifier les réservations créées par ces comptes
    const resReservations = await client.query<{ id: string }>(
      'SELECT id FROM reservations WHERE user_id = ANY($1)',
      [userIds],
    );
    const reservationIds = resReservations.rows.map(r => r.id);

    if (reservationIds.length > 0) {
      console.log(`Nettoyage de ${reservationIds.length} réservation(s) de test et dépendances...`);

      // 2.1 Tâches techniques liées aux réservations de démo
      const tasksRes = await client.query(
        'DELETE FROM technical_tasks WHERE reservation_id = ANY($1)',
        [reservationIds],
      );
      summary.technicalTasksDeleted = tasksRes.rowCount || 0;

      // 2.2 Notifications liées aux réservations
      await client.query('DELETE FROM notifications WHERE reservation_id = ANY($1)', [
        reservationIds,
      ]);

      // 2.3 Contrats / conventions
      const convRes = await client.query('DELETE FROM contracts WHERE reservation_id = ANY($1)', [
        reservationIds,
      ]);
      summary.contractsDeleted = convRes.rowCount || 0;

      // 2.4 Cautions (deposits)
      const depRes = await client.query('DELETE FROM deposits WHERE reservation_id = ANY($1)', [
        reservationIds,
      ]);
      summary.depositsDeleted = depRes.rowCount || 0;

      // 2.5 États des lieux et constats de dégradations
      await client.query(
        `DELETE FROM damage_photos
         WHERE damage_id IN (
           SELECT d.id FROM damages d
           JOIN inventories i ON d.inventory_id = i.id
           WHERE i.reservation_id = ANY($1)
         )`,
        [reservationIds],
      );

      await client.query(
        `DELETE FROM damages
         WHERE inventory_id IN (
           SELECT id FROM inventories WHERE reservation_id = ANY($1)
         )`,
        [reservationIds],
      );

      await client.query(
        `DELETE FROM inventory_items
         WHERE inventory_id IN (
           SELECT id FROM inventories WHERE reservation_id = ANY($1)
         )`,
        [reservationIds],
      );

      const invRes = await client.query('DELETE FROM inventories WHERE reservation_id = ANY($1)', [
        reservationIds,
      ]);
      summary.inventoriesDeleted = invRes.rowCount || 0;

      // 2.6 Règlements (payments) associés aux factures de ces réservations
      const payRes = await client.query(
        `DELETE FROM payments
         WHERE invoice_id IN (
           SELECT id FROM invoices WHERE reservation_id = ANY($1)
         )`,
        [reservationIds],
      );
      summary.paymentsDeleted = payRes.rowCount || 0;

      // 2.7 Factures (invoices)
      const invcRes = await client.query('DELETE FROM invoices WHERE reservation_id = ANY($1)', [
        reservationIds,
      ]);
      summary.invoicesDeleted = invcRes.rowCount || 0;

      // 2.8 Salles et matériels réservés
      await client.query('DELETE FROM reservation_rooms WHERE reservation_id = ANY($1)', [
        reservationIds,
      ]);
      await client.query('DELETE FROM reservation_equipments WHERE reservation_id = ANY($1)', [
        reservationIds,
      ]);

      // 2.9 Réservations
      const resDel = await client.query('DELETE FROM reservations WHERE id = ANY($1)', [
        reservationIds,
      ]);
      summary.reservationsDeleted = resDel.rowCount || 0;
    }

    // 3. Nettoyer les signatures associées aux agents ou usagers de démo
    const sigRes = await client.query('DELETE FROM signatures WHERE signed_by_user_id = ANY($1)', [
      userIds,
    ]);
    summary.signaturesDeleted = sigRes.rowCount || 0;

    // 4. Nettoyer les états des lieux éventuellement réalisés par un agent de démo
    await client.query(
      `DELETE FROM damage_photos
       WHERE damage_id IN (
         SELECT d.id FROM damages d
         JOIN inventories i ON d.inventory_id = i.id
         WHERE i.agent_user_id = ANY($1)
       )`,
      [userIds],
    );
    await client.query(
      `DELETE FROM damages
       WHERE inventory_id IN (
         SELECT id FROM inventories WHERE agent_user_id = ANY($1)
       )`,
      [userIds],
    );
    await client.query(
      `DELETE FROM inventory_items
       WHERE inventory_id IN (
         SELECT id FROM inventories WHERE agent_user_id = ANY($1)
       )`,
      [userIds],
    );
    await client.query('DELETE FROM inventories WHERE agent_user_id = ANY($1)', [userIds]);

    // 5. Dissocier les références administratives vers ces agents (foreign keys ON DELETE SET NULL)
    await client.query(
      'UPDATE reservations SET decision_par_user_id = NULL WHERE decision_par_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE contracts SET validation_par_user_id = NULL WHERE validation_par_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE payments SET enregistre_par_user_id = NULL WHERE enregistre_par_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE deposits SET recu_par_user_id = NULL WHERE recu_par_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE deposits SET restitue_par_user_id = NULL WHERE restitue_par_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE equipment_maintenances SET enregistre_par_user_id = NULL WHERE enregistre_par_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE technical_tasks SET assigne_a_user_id = NULL WHERE assigne_a_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE commune_config SET updated_by_user_id = NULL WHERE updated_by_user_id = ANY($1)',
      [userIds],
    );
    await client.query(
      'UPDATE documents SET uploader_user_id = NULL WHERE uploader_user_id = ANY($1)',
      [userIds],
    );

    // 6. Supprimer les notifications destinées à ces utilisateurs
    await client.query('DELETE FROM notifications WHERE user_id = ANY($1)', [userIds]);

    // 7. Supprimer les journaux d'audit générés pour ces comptes
    await client.query('DELETE FROM audit_logs WHERE user_id = ANY($1)', [userIds]);

    // 8. Supprimer les profils utilisateurs
    const profRes = await client.query('DELETE FROM user_profiles WHERE user_id = ANY($1)', [
      userIds,
    ]);
    summary.profilesDeleted = profRes.rowCount || 0;

    // 9. Supprimer les utilisateurs
    const userDelRes = await client.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
    summary.usersDeleted = userDelRes.rowCount || 0;

    await client.query('COMMIT');

    console.log('\n----------------------------------------------------------------');
    console.log('BILAN DE L’OPÉRATION DE TEARDOWN :');
    console.log(` - Comptes utilisateurs supprimés : ${summary.usersDeleted}`);
    console.log(` - Profils usagers supprimés      : ${summary.profilesDeleted}`);
    console.log(` - Réservations supprimées        : ${summary.reservationsDeleted}`);
    console.log(` - Contrats supprimés             : ${summary.contractsDeleted}`);
    console.log(` - Factures supprimées            : ${summary.invoicesDeleted}`);
    console.log(` - Paiements supprimés            : ${summary.paymentsDeleted}`);
    console.log(` - Cautions supprimées            : ${summary.depositsDeleted}`);
    console.log(` - États des lieux supprimés      : ${summary.inventoriesDeleted}`);
    console.log(` - Tâches techniques supprimées   : ${summary.technicalTasksDeleted}`);
    console.log(` - Signatures supprimées          : ${summary.signaturesDeleted}`);
    console.log('----------------------------------------------------------------\n');
    console.log(
      'SUCCESS : Tous les comptes de démo et leurs dépendances ont été purgés sans résidu.',
    );

    return summary;
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('ERREUR : Échec du teardown, rollback effectué :', error);
    throw error;
  } finally {
    client.release();
  }
}

// Exécution directe via CLI
if (require.main === module) {
  teardownDemoAccounts()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async error => {
      console.error('Erreur fatale lors du teardown :', error);
      await closePool();
      process.exit(1);
    });
}
