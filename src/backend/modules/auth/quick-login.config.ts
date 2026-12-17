/**
 * =============================================================================
 * PubliLoc — Configuration de la connexion rapide hors production
 *
 * Double verrou de sécurité :
 * 1. Strictement désactivée en production (NODE_ENV ou APP_ENV = production/prod),
 *    quelles que soient les autres variables configurées.
 * 2. Activation explicite requise via la variable serveur ENABLE_QUICK_LOGIN="true".
 *
 * Aucun mot de passe ni identifiant sensible n'est exposé au navigateur :
 * seuls les libellés de profils publics sont transmis à l'écran de connexion.
 * =============================================================================
 */

import { USER_ROLES, UserRole } from './auth.types';

export interface QuickLoginProfileOption {
  role_id: UserRole;
  label: string;
  description: string;
}

interface QuickLoginAccountMapping extends QuickLoginProfileOption {
  email: string;
}

const PRODUCTION_ENV_VALUES = new Set(['production', 'prod']);

const QUICK_LOGIN_ACCOUNT_LIST: readonly QuickLoginAccountMapping[] = [
  {
    role_id: USER_ROLES.CITOYEN,
    label: 'Usager Résident',
    description: 'Réservations, dossiers & conventions',
    email: 'camille.vial@gmail.com',
  },
  {
    role_id: USER_ROLES.GESTIONNAIRE,
    label: 'Gestionnaire Mairie',
    description: 'Instruction, plannings & états des lieux',
    email: 'agent.fetes@mairie-ida.fr',
  },
  {
    role_id: USER_ROLES.ADMINISTRATEUR,
    label: 'Administrateur',
    description: 'Administration, tarifs & paramétrage',
    email: 'admin.dsi@mairie-ida.fr',
  },
] as const;

const QUICK_LOGIN_ACCOUNT_BY_ROLE: Record<UserRole, QuickLoginAccountMapping> = {
  [USER_ROLES.CITOYEN]: QUICK_LOGIN_ACCOUNT_LIST[0],
  [USER_ROLES.GESTIONNAIRE]: QUICK_LOGIN_ACCOUNT_LIST[1],
  [USER_ROLES.ADMINISTRATEUR]: QUICK_LOGIN_ACCOUNT_LIST[2],
};

/**
 * Détermine côté serveur si la connexion rapide de test est autorisée.
 * Retourne toujours `false` en production ou si NODE_ENV est vide.
 */
export function isQuickLoginEnabled(
  envMap: Record<string, string | undefined> = process.env
): boolean {
  const nodeEnv = (envMap.NODE_ENV || '').trim().toLowerCase();
  const appEnv = (envMap.APP_ENV || '').trim().toLowerCase();

  // Verrou absolu : strictement inexistante en production ou sans environnement explicite
  if (
    !nodeEnv ||
    PRODUCTION_ENV_VALUES.has(nodeEnv) ||
    PRODUCTION_ENV_VALUES.has(appEnv)
  ) {
    return false;
  }

  return (envMap.ENABLE_QUICK_LOGIN || '').trim().toLowerCase() === 'true';
}

/**
 * Retourne la liste des profils affichables côté client (sans email ni mot de passe).
 * Retourne un tableau vide dès que la fonctionnalité n'est pas activée.
 */
export function getQuickLoginProfiles(
  envMap: Record<string, string | undefined> = process.env
): QuickLoginProfileOption[] {
  if (!isQuickLoginEnabled(envMap)) {
    return [];
  }

  return QUICK_LOGIN_ACCOUNT_LIST.map(({ role_id, label, description }) => ({
    role_id,
    label,
    description,
  }));
}

/**
 * Résout côté serveur l'adresse email du compte de démonstration autorisé pour un rôle donné.
 */
export function getQuickLoginAccountEmail(roleId: UserRole): string {
  return QUICK_LOGIN_ACCOUNT_BY_ROLE[roleId].email;
}
