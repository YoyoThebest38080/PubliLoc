/**
 * =============================================================================
 * PubliLoc — Module Signatures & Acquittements (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - GET /api/documents/:id/signatures : liste les signatures d'un document
 * - POST /api/documents/:id/signatures : acquittement formel ou signature OTP
 * - POST /api/documents/:id/signatures/otp : demande et envoi de code OTP
 * - POST /api/documents/:id/signatures/otp/verify : vérification du code OTP et signature
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { SignaturesService, signaturesService } from './signatures.service';
import {
  createSignaturePayloadSchema,
  requestOtpPayloadSchema,
  verifyOtpPayloadSchema,
  documentIdParamSchema,
} from './signatures.schemas';
import { requireAuth } from '../../middlewares/auth.middleware';
import {
  validateRequestBody,
  validateInput,
} from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { HttpStatus } from '../../errors/http-status';

type RouteContext = {
  params: Promise<{ id?: string }> | { id?: string };
};

export function extractClientIp(req: NextRequest): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0].trim();
    if (firstIp) return firstIp.slice(0, 45);
  }
  const realIp = req.headers.get('x-real-ip');
  if (realIp && realIp.trim()) {
    return realIp.trim().slice(0, 45);
  }
  return '127.0.0.1';
}

export function extractUserAgent(req: NextRequest): string | null {
  return req.headers.get('user-agent') || null;
}

export class SignaturesController {
  constructor(private service: SignaturesService = signaturesService) {}

  /**
   * GET /api/documents/:id/signatures
   * Consultation des signatures d'un document donné
   */
  async getSignatures(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const { id } = validateInput(documentIdParamSchema, { id: resolvedParams?.id });

      const signatures = await this.service.listDocumentSignatures(id, user, {
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: signatures,
        meta: {
          total: signatures.length,
        },
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'SignaturesController.getSignatures'
      );
    }
  }

  /**
   * POST /api/documents/:id/signatures
   * Enregistrement d'un acquittement formel ou routage vers ELECTRONIQUE_OTP
   */
  async createSignature(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const { id } = validateInput(documentIdParamSchema, { id: resolvedParams?.id });

      const body = await validateRequestBody(req, createSignaturePayloadSchema);
      const ip = extractClientIp(req);
      const userAgent = extractUserAgent(req);

      if (body.methode_signature === 'ELECTRONIQUE_OTP') {
        if (body.code_otp) {
          // Soumission directe du code OTP pour finalisation
          const signature = await this.service.verifyOtpAndSign(
            {
              documentId: id,
              code: body.code_otp,
              ip,
              userAgent,
              roleSignataireRequested: body.role_signataire,
              signedByUserIdRequested: body.signed_by_user_id,
              certificatReference: body.certificat_reference,
            },
            user,
            { correlationId }
          );

          const response = NextResponse.json(
            {
              success: true,
              data: signature,
            },
            { status: HttpStatus.CREATED }
          );

          return withCorrelationHeader(response, correlationId);
        } else {
          // Demande de code OTP
          const otpResult = await this.service.requestOtp(
            {
              documentId: id,
              roleSignataireRequested: body.role_signataire,
              signedByUserIdRequested: body.signed_by_user_id,
            },
            user,
            { correlationId }
          );

          const response = NextResponse.json(
            {
              success: true,
              message: otpResult.message,
              data: otpResult,
            },
            { status: HttpStatus.OK }
          );

          return withCorrelationHeader(response, correlationId);
        }
      }

      if (body.methode_signature === 'TRACE_MANUSCRIT') {
        const signature = await this.service.createTraceSignature(
          {
            documentId: id,
            traceImage: body.trace_image!,
            ip,
            userAgent,
            roleSignataireRequested: body.role_signataire,
            signedByUserIdRequested: body.signed_by_user_id,
            certificatReference: body.certificat_reference,
          },
          user,
          { correlationId }
        );

        const response = NextResponse.json(
          {
            success: true,
            data: signature,
          },
          { status: HttpStatus.CREATED }
        );

        return withCorrelationHeader(response, correlationId);
      }

      // Par défaut : VALIDATION_FORMELLE
      const signature = await this.service.createFormalAcquittement(
        {
          documentId: id,
          ip,
          userAgent,
          roleSignataireRequested: body.role_signataire,
          signedByUserIdRequested: body.signed_by_user_id,
          certificatReference: body.certificat_reference,
        },
        user,
        { correlationId }
      );

      const response = NextResponse.json(
        {
          success: true,
          data: signature,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'SignaturesController.createSignature'
      );
    }
  }

  /**
   * POST /api/documents/:id/signatures/otp
   * Demande de génération et d'envoi par email d'un code OTP
   */
  async requestOtp(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const { id } = validateInput(documentIdParamSchema, { id: resolvedParams?.id });

      const body = await validateRequestBody(req, requestOtpPayloadSchema);

      const otpResult = await this.service.requestOtp(
        {
          documentId: id,
          roleSignataireRequested: body.role_signataire,
          signedByUserIdRequested: body.signed_by_user_id,
        },
        user,
        { correlationId }
      );

      const response = NextResponse.json(
        {
          success: true,
          message: otpResult.message,
          data: otpResult,
        },
        { status: HttpStatus.OK }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'SignaturesController.requestOtp'
      );
    }
  }

  /**
   * POST /api/documents/:id/signatures/otp/verify
   * Soumission du code reçu, vérification et finalisation de la signature
   */
  async verifyOtp(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const { id } = validateInput(documentIdParamSchema, { id: resolvedParams?.id });

      const body = await validateRequestBody(req, verifyOtpPayloadSchema);
      const ip = extractClientIp(req);
      const userAgent = extractUserAgent(req);

      const signature = await this.service.verifyOtpAndSign(
        {
          documentId: id,
          code: body.code,
          ip,
          userAgent,
          roleSignataireRequested: body.role_signataire,
          signedByUserIdRequested: body.signed_by_user_id,
        },
        user,
        { correlationId }
      );

      const response = NextResponse.json(
        {
          success: true,
          data: signature,
        },
        { status: HttpStatus.CREATED }
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'SignaturesController.verifyOtp'
      );
    }
  }
}

export const signaturesController = new SignaturesController();
