/**
 * =============================================================================
 * PubliLoc — Module Administration (Types & Interfaces)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * =============================================================================
 */

import { UserRole, UserStatus } from '../auth/auth.types';

export interface AdminCreatedUserDto {
  id: string;
  email: string;
  roleId: UserRole;
  statut: UserStatus;
  mustChangePassword: boolean;
  nom: string;
  prenom: string;
  service: string;
  createdAt: string;
}

export interface AdminCreateUserResult {
  user: AdminCreatedUserDto;
  temporaryPassword: string; // Retourné uniquement à la création, jamais persisté en clair ni loggé
  instructions: string;
}

export interface AuditLogRecord {
  id: string;
  correlation_id: string | null;
  user_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  action: string;
  entite_type: string;
  entite_id: string | null;
  details: Record<string, unknown>;
  created_at: Date;
}
