/**
 * =============================================================================
 * PubliLoc — Middleware d'Authentification & Contrôle d'Accès par Rôle (RBAC)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Cahier des Charges (CDC) — Section 9
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { authService } from '../modules/auth/auth.service';
import { JwtUserPayload, UserRole, USER_ROLES } from '../modules/auth/auth.types';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';

export const AUTH_COOKIE_NAME = 'publiloc_token';

export interface AuthenticateOptions {
  allowLimitedScope?: boolean;
}

/**
 * Extrait le token JWT depuis les en-têtes HTTP ou les cookies
 */
export function extractToken(req: Request | NextRequest): string | null {
  // 1. En-tête Authorization: Bearer <token>
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (token) return token;
  }

  // 2. Cookie HTTP-Only NextRequest ou en-tête cookie Request
  if ('cookies' in req && typeof (req as NextRequest).cookies?.get === 'function') {
    const cookie = (req as NextRequest).cookies.get(AUTH_COOKIE_NAME);
    if (cookie?.value) return cookie.value;
  }

  // 3. Extraction standard depuis le header Cookie brut
  const rawCookieHeader = req.headers.get('cookie');
  if (rawCookieHeader) {
    const cookies = rawCookieHeader.split(';').map(c => c.trim());
    for (const c of cookies) {
      if (c.startsWith(`${AUTH_COOKIE_NAME}=`)) {
        return decodeURIComponent(c.substring(AUTH_COOKIE_NAME.length + 1));
      }
    }
  }

  return null;
}

/**
 * Récupère et valide l'identité de l'utilisateur effectuant la requête.
 * Lève UnauthorizedError si aucun token valide n'est fourni.
 * Lève ForbiddenError (403) si le compte est inactif ou si le jeton est à portée limitée
 * (PASSWORD_CHANGE_ONLY / must_change_password = true) sur une route autre que change-password.
 */
export function authenticate(
  req: Request | NextRequest,
  options?: AuthenticateOptions
): JwtUserPayload {
  const token = extractToken(req);

  if (!token) {
    throw new UnauthorizedError('Authentification requise : jeton de session manquant');
  }

  const payload = authService.verifyToken(token);

  if (payload.statut !== 'ACTIF') {
    throw new ForbiddenError('Ce compte utilisateur est inactif ou suspendu');
  }

  // Contrôle strict de la portée du jeton (Scope restriction)
  if (
    (payload.scope === 'PASSWORD_CHANGE_ONLY' || payload.mustChangePassword) &&
    !options?.allowLimitedScope
  ) {
    throw new ForbiddenError(
      'Changement de mot de passe obligatoire : votre session est restreinte à la mise à jour de votre mot de passe temporaire via /api/auth/change-password'
    );
  }

  return payload;
}

/**
 * Vérifie que l'utilisateur possède l'un des rôles autorisés.
 * Lève ForbiddenError si le rôle n'est pas autorisé.
 */
export function verifyRole(user: JwtUserPayload, allowedRoles: UserRole[]): void {
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError(
      `Accès refusé : votre rôle [${user.role}] n'est pas autorisé à accéder à cette ressource. Rôles requis : [${allowedRoles.join(', ')}]`
    );
  }
}

/**
 * Fonction tout-en-un pour sécuriser les routes API :
 * - Authentifie l'utilisateur (avec contrôle de portée limitée)
 * - Valide son rôle si des rôles spécifiques sont demandés
 * - Retourne le payload de l'utilisateur authentifié
 */
export function authorize(
  req: Request | NextRequest,
  allowedRoles?: UserRole[],
  options?: AuthenticateOptions
): JwtUserPayload {
  const user = authenticate(req, options);

  if (allowedRoles && allowedRoles.length > 0) {
    verifyRole(user, allowedRoles);
  }

  return user;
}

/**
 * Raccourcis et helpers RBAC pour les routes API
 */
export const requireAuth = (
  req: Request | NextRequest,
  options?: AuthenticateOptions
): JwtUserPayload => authenticate(req, options);

export const requireRole = (
  req: Request | NextRequest,
  allowedRoles: UserRole[],
  options?: AuthenticateOptions
): JwtUserPayload => authorize(req, allowedRoles, options);

export const requireCitoyen = (req: Request | NextRequest): JwtUserPayload =>
  authorize(req, [USER_ROLES.CITOYEN, USER_ROLES.GESTIONNAIRE, USER_ROLES.ADMINISTRATEUR]);

export const requireGestionnaire = (req: Request | NextRequest): JwtUserPayload =>
  authorize(req, [USER_ROLES.GESTIONNAIRE, USER_ROLES.ADMINISTRATEUR]);

export const requireAdministrateur = (req: Request | NextRequest): JwtUserPayload =>
  authorize(req, [USER_ROLES.ADMINISTRATEUR]);

