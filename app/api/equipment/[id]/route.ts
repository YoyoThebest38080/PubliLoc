import { NextRequest } from 'next/server';
import { equipmentController } from '@/src/backend/modules/equipment/equipment.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return equipmentController.getEquipmentById(req, context);
}

export async function PATCH(req: NextRequest, context: Context) {
  return equipmentController.updateEquipment(req, context);
}

export async function DELETE(req: NextRequest, context: Context) {
  return equipmentController.deactivateEquipment(req, context);
}
