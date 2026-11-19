/**
 * =============================================================================
 * PubliLoc — Endpoint de Déclenchement Externe des Rappels Automatiques J-7
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Phase 13 : Rappels automatiques J-7
 *
 * Méthode : POST /api/cron/rappels-j7
 * Authentification : Jeton partagé CRON_SECRET en en-tête
 * (Authorization: Bearer <token> ou X-Cron-Secret: <token>)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { cronController } from '@/src/backend/modules/cron/cron.controller';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return cronController.handleRappelsJ7(req);
}
