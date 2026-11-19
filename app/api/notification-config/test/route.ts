/**
 * =============================================================================
 * PubliLoc — Route API : Test Envoi Notification (/api/notification-config/test)
 *
 * POST /api/notification-config/test : Envoi d'un courriel test (requireAdministrateur)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { notificationConfigController } from '@/src/backend/modules/notification-config/notification-config.controller';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return notificationConfigController.testConfig(req);
}
