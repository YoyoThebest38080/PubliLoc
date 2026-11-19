import { NextRequest } from 'next/server';
import { etatsDesLieuxController } from '@/src/backend/modules/etats-des-lieux/etats-des-lieux.controller';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return etatsDesLieuxController.attachPhotos(req, context);
}
