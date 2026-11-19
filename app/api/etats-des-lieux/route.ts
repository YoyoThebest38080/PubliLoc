import { NextRequest } from 'next/server';
import { etatsDesLieuxController } from '@/src/backend/modules/etats-des-lieux/etats-des-lieux.controller';

export async function POST(req: NextRequest) {
  return etatsDesLieuxController.createEtatDesLieux(req);
}

export async function GET(req: NextRequest) {
  return etatsDesLieuxController.getEtatsDesLieux(req);
}
