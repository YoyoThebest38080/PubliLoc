import { NextRequest } from 'next/server';
import { signaturesController } from '@/src/backend/modules/signatures/signatures.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return signaturesController.getSignatures(req, context);
}

export async function POST(req: NextRequest, context: Context) {
  return signaturesController.createSignature(req, context);
}
