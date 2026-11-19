import { NextRequest } from 'next/server';
import { documentsController } from '@/src/backend/modules/documents/documents.controller';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: Context) {
  return documentsController.getDocumentById(req, context);
}

export async function PATCH(req: NextRequest, context: Context) {
  return documentsController.updateDocumentVerificationStatus(req, context);
}
