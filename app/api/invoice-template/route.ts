/**
 * =============================================================================
 * PubliLoc — Route API : Gabarit de Facturation
 *
 * GET   /api/invoice-template : Consultation (requireGestionnaire)
 * PATCH /api/invoice-template : Mise à jour légale (requireAdministrateur)
 * =============================================================================
 */

import { NextRequest } from 'next/server';
import { invoiceTemplateController } from '@/src/backend/modules/invoice-template/invoice-template.controller';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return invoiceTemplateController.getTemplate(req);
}

export async function PATCH(req: NextRequest) {
  return invoiceTemplateController.updateTemplate(req);
}
