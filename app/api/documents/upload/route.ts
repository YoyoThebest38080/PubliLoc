import { NextRequest } from 'next/server';
import { documentsController } from '@/src/backend/modules/documents/documents.controller';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return documentsController.uploadDocument(req);
}
