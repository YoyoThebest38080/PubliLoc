import { NextRequest } from 'next/server';
import { equipmentController } from '@/src/backend/modules/equipment/equipment.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; maintenanceId: string }> };

export async function PATCH(req: NextRequest, context: Context) {
  return equipmentController.updateMaintenance(req, context);
}
