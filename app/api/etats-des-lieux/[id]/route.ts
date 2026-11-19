import { NextRequest } from 'next/server';
import { etatsDesLieuxController } from '@/src/backend/modules/etats-des-lieux/etats-des-lieux.controller';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return etatsDesLieuxController.getEtatDesLieuxById(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return etatsDesLieuxController.updateEtatDesLieux(req, context);
}
