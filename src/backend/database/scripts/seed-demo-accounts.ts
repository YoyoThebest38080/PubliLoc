/**
 * =============================================================================
 * PubliLoc — Script d'amorçage des comptes de démonstration (Seed)
 *
 * Outil de développement et de qualification.
 * Ce script est idempotent : il crée ou réinitialise les 3 comptes de test :
 *  1. CITOYEN : camille.vial@gmail.com (profil usager complet et certifié résident)
 *  2. GESTIONNAIRE : agent.fetes@mairie-ida.fr (agent communal service fêtes)
 *  3. ADMINISTRATEUR : admin.dsi@mairie-ida.fr (DSI / Super Administrateur)
 *
 * Mot de passe de test (non sensible, convention de qualification) : Demo2026!PubliLoc
 * =============================================================================
 */

import { AuthService } from '../../modules/auth/auth.service';
import { authRepository } from '../../modules/auth/auth.repository';
import { USER_ROLES, UserRole } from '../../modules/auth/auth.types';
import { query, closePool, getPool } from '../pool';
import { seedDemoReservations } from './seed-demo-reservations';

/** Mot de passe conventionnel dédié aux tests et démonstrations PubliLoc */
export const DEMO_PASSWORD = 'Demo2026!PubliLoc';

export const DEMO_ACCOUNTS = {
  CITOYEN: {
    email: 'camille.vial@gmail.com',
    role: USER_ROLES.CITOYEN,
    profileType: 'PARTICULIER_RESIDENT' as const,
    nom: 'Vial',
    prenom: 'Camille',
    telephone: '06 12 34 56 78',
    adresseLigne1: '14 Rue du Bourg',
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
  },
  GESTIONNAIRE: {
    email: 'agent.fetes@mairie-ida.fr',
    role: USER_ROLES.GESTIONNAIRE,
    profileType: 'PARTICULIER_RESIDENT' as const,
    nom: 'Fêtes',
    prenom: 'Agent',
    telephone: '04 74 18 20 00',
    adresseLigne1: 'Hôtel de Ville - Service Événements',
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
  },
  ADMINISTRATEUR: {
    email: 'admin.dsi@mairie-ida.fr',
    role: USER_ROLES.ADMINISTRATEUR,
    profileType: 'PARTICULIER_RESIDENT' as const,
    nom: 'DSI',
    prenom: 'Admin',
    telephone: '04 74 18 20 01',
    adresseLigne1: 'Hôtel de Ville - Direction des Systèmes d’Information',
    codePostal: '38080',
    ville: "L'Isle-d'Abeau",
  },
} as const;

const authService = new AuthService();

/**
 * Amorçage du compte Usager Citoyen via le mécanisme standard `register`
 * Garantit un profil complet dans `user_profiles` pour les réservations.
 */
async function seedCitoyen(): Promise<{ id: string; email: string; isNew: boolean }> {
  const config = DEMO_ACCOUNTS.CITOYEN;
  const normalizedEmail = config.email.toLowerCase().trim();
  const existing = await authRepository.findByEmail(normalizedEmail);

  if (!existing) {
    // 1. Inscription via authService.register (mécanisme standard public)
    const result = await authService.register({
      email: normalizedEmail,
      password: DEMO_PASSWORD,
      consentRgpd: true,
      profile: {
        profileType: config.profileType,
        nom: config.nom,
        prenom: config.prenom,
        telephone: config.telephone,
        adresseLigne1: config.adresseLigne1,
        codePostal: config.codePostal,
        ville: config.ville,
      },
    });

    // 2. Validation immédiate du justificatif de domicile pour éligibilité aux tarifs résidents
    await query(
      `UPDATE user_profiles
       SET justificatif_domicile_valide = TRUE,
           justificatif_domicile_date = CURRENT_TIMESTAMP
       WHERE user_id = $1;`,
      [result.user!.id],
    );

    return { id: result.user!.id, email: normalizedEmail, isNew: true };
  } else {
    // Réinitialisation idempotente du compte existant
    const passwordHash = await authService.hashPassword(DEMO_PASSWORD);
    await query(
      `UPDATE users
       SET password_hash = $1,
           statut = 'ACTIF',
           must_change_password = FALSE
       WHERE id = $2;`,
      [passwordHash, existing.user.id],
    );

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide, justificatif_domicile_date
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET
         profile_type = EXCLUDED.profile_type,
         nom = EXCLUDED.nom,
         prenom = EXCLUDED.prenom,
         telephone = EXCLUDED.telephone,
         adresse_ligne1 = EXCLUDED.adresse_ligne1,
         code_postal = EXCLUDED.code_postal,
         ville = EXCLUDED.ville,
         justificatif_domicile_valide = TRUE,
         justificatif_domicile_date = CURRENT_TIMESTAMP;`,
      [
        existing.user.id,
        config.profileType,
        config.nom,
        config.prenom,
        config.telephone,
        config.adresseLigne1,
        config.codePostal,
        config.ville,
      ],
    );

    return { id: existing.user.id, email: normalizedEmail, isNew: false };
  }
}

/**
 * Amorçage d'un compte agent (GESTIONNAIRE / ADMINISTRATEUR)
 * Équivalent direct au repository utilisé par POST /api/admin/users
 */
async function seedAgent(
  config: typeof DEMO_ACCOUNTS.GESTIONNAIRE | typeof DEMO_ACCOUNTS.ADMINISTRATEUR,
): Promise<{ id: string; email: string; isNew: boolean }> {
  const normalizedEmail = config.email.toLowerCase().trim();
  const existing = await authRepository.findByEmail(normalizedEmail);
  const passwordHash = await authService.hashPassword(DEMO_PASSWORD);

  if (!existing) {
    // Création directe sur le repository
    const { user } = await authRepository.createUser({
      email: normalizedEmail,
      passwordHash,
      roleId: config.role as UserRole,
      statut: 'ACTIF',
      mustChangePassword: false, // Accès direct autorisé pour les sessions de qualification
      profile: {
        profileType: config.profileType,
        nom: config.nom,
        prenom: config.prenom,
        telephone: config.telephone,
        adresseLigne1: config.adresseLigne1,
        codePostal: config.codePostal,
        ville: config.ville,
      },
    });

    // Enregistrement d'audit pour conformité réglementaire
    await query(
      `INSERT INTO audit_logs (
         action, entite_type, entite_id, user_id, details, ip_address, user_agent
       ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
      [
        'ACTION_ADMIN',
        'UTILISATEUR',
        user.id,
        user.id,
        JSON.stringify({ email: normalizedEmail, role: config.role, action: 'SEED_DEMO_ACCOUNT' }),
        '127.0.0.1',
        'PubliLoc Demo Seeder',
      ],
    );

    return { id: user.id, email: normalizedEmail, isNew: true };
  } else {
    // Réinitialisation idempotente
    await query(
      `UPDATE users
       SET password_hash = $1,
           role_id = $2,
           statut = 'ACTIF',
           must_change_password = FALSE
       WHERE id = $3;`,
      [passwordHash, config.role, existing.user.id],
    );

    await query(
      `INSERT INTO user_profiles (
         user_id, profile_type, nom, prenom, telephone,
         adresse_ligne1, code_postal, ville, justificatif_domicile_valide
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
       ON CONFLICT (user_id) DO UPDATE SET
         profile_type = EXCLUDED.profile_type,
         nom = EXCLUDED.nom,
         prenom = EXCLUDED.prenom,
         telephone = EXCLUDED.telephone,
         adresse_ligne1 = EXCLUDED.adresse_ligne1,
         code_postal = EXCLUDED.code_postal,
         ville = EXCLUDED.ville;`,
      [
        existing.user.id,
        config.profileType,
        config.nom,
        config.prenom,
        config.telephone,
        config.adresseLigne1,
        config.codePostal,
        config.ville,
      ],
    );

    return { id: existing.user.id, email: normalizedEmail, isNew: false };
  }
}

/**
 * Point d'entrée principal du script d'amorçage
 */
export async function seedDemoAccounts(): Promise<void> {
  console.log('================================================================');
  console.log('  PUBLILOC — AMORÇAGE DES COMPTES DE DÉMONSTRATION (SEED)');
  console.log('================================================================\n');

  // Test de connexion pool
  const pool = getPool();
  await pool.query('SELECT 1');

  console.log(`Mot de passe fixe configuré : "${DEMO_PASSWORD}"\n`);

  // 1. Usager Résident (CITOYEN)
  const citoyen = await seedCitoyen();
  console.log(
    `[1/3] Usager Citoyen : ${citoyen.email} (ID: ${citoyen.id}) -> ${citoyen.isNew ? 'CRÉÉ' : 'RÉINITIALISÉ'}`,
  );

  // 2. Gestionnaire Municipal (GESTIONNAIRE)
  const gestionnaire = await seedAgent(DEMO_ACCOUNTS.GESTIONNAIRE);
  console.log(
    `[2/3] Gestionnaire   : ${gestionnaire.email} (ID: ${gestionnaire.id}) -> ${gestionnaire.isNew ? 'CRÉÉ' : 'RÉINITIALISÉ'}`,
  );

  // 3. Administrateur Système (ADMINISTRATEUR)
  const admin = await seedAgent(DEMO_ACCOUNTS.ADMINISTRATEUR);
  console.log(
    `[3/3] Administrateur : ${admin.email} (ID: ${admin.id}) -> ${admin.isNew ? 'CRÉÉ' : 'RÉINITIALISÉ'}`,
  );

  // 4. Amorçage des grilles tarifaires et dossiers de réservation démo
  await seedDemoReservations();

  console.log('\n----------------------------------------------------------------');
  console.log('RÉCAPITULATIF DES IDENTIFIANTS DE TEST :');
  console.log(` - Citoyen Résident  : ${DEMO_ACCOUNTS.CITOYEN.email} / ${DEMO_PASSWORD}`);
  console.log(` - Gestionnaire Fêtes: ${DEMO_ACCOUNTS.GESTIONNAIRE.email} / ${DEMO_PASSWORD}`);
  console.log(` - Administrateur DSI: ${DEMO_ACCOUNTS.ADMINISTRATEUR.email} / ${DEMO_PASSWORD}`);
  console.log('----------------------------------------------------------------\n');
}

// Exécution directe via CLI
if (require.main === module) {
  seedDemoAccounts()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async error => {
      console.error('ERREUR lors de l’amorçage des comptes :', error);
      await closePool();
      process.exit(1);
    });
}
