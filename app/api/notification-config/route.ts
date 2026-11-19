/**
 * =============================================================================
 * PubliLoc — Route API : Configuration Notifications (/api/notification-config)
 *
 * GET   /api/notification-config : Consultation (requireAdministrateur)
 * PATCH /api/notification-config : Mise à jour partielle (requireAdministrateur)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { notificationConfigController } from '@/src/backend/modules/notification-config/notification-config.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return notificationConfigController.getConfig(req);
}

export async function PATCH(req: NextRequest) {
  return notificationConfigController.updateConfig(req);
}
