/**
 * =============================================================================
 * PubliLoc — Module Signatures & Acquittements (Schémas de validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Source de vérité : 001_initial_schema.sql & 006_add_validation_formelle_method.sql
 *
 * Règles et contraintes :
 * - Rôles de signature autorisés en base : USAGER, ELU_MAIRE, GESTIONNAIRE
 * - Méthodes de signature définies : VALIDATION_FORMELLE, ELECTRONIQUE_OTP, TRACE_MANUSCRIT, CERTIFICAT
 * - Pour ce prompt : seule la méthode VALIDATION_FORMELLE est outillée et autorisée à la création
 * - Support souple snake_case et camelCase pour les intégrations API
 * =============================================================================
 */

import { z } from 'zod';
import { RoleSignataire, MethodeSignature } from './signatures.types';

export const ROLE_SIGNATAIRES = [
  'USAGER',
  'ELU_MAIRE',
  'GESTIONNAIRE',
] as const satisfies readonly RoleSignataire[];

export const SUPPORTED_SIGNATURE_METHODS = [
  'VALIDATION_FORMELLE',
  'ELECTRONIQUE_OTP',
  'TRACE_MANUSCRIT',
] as const;

export const ALL_SIGNATURE_METHODS = [
  'VALIDATION_FORMELLE',
  'ELECTRONIQUE_OTP',
  'TRACE_MANUSCRIT',
  'CERTIFICAT',
] as const satisfies readonly MethodeSignature[];

export const createSignaturePayloadSchema = z
  .object({
    role_signataire: z.enum(ROLE_SIGNATAIRES).optional(),
    roleSignataire: z.enum(ROLE_SIGNATAIRES).optional(),
    methode_signature: z.string().optional(),
    methodeSignature: z.string().optional(),
    code_otp: z.string().optional(),
    codeOtp: z.string().optional(),
    code: z.string().optional(),
    trace_image: z.string().optional(),
    traceImage: z.string().optional(),
    signed_by_user_id: z
      .string()
      .uuid("L'identifiant du signataire doit être un UUID valide")
      .optional(),
    signedByUserId: z
      .string()
      .uuid("L'identifiant du signataire doit être un UUID valide")
      .optional(),
    certificat_reference: z
      .string()
      .max(100, 'La référence du certificat ne peut excéder 100 caractères')
      .trim()
      .optional()
      .nullable(),
    certificatReference: z
      .string()
      .max(100, 'La référence du certificat ne peut excéder 100 caractères')
      .trim()
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    const rawMethod = data.methode_signature ?? data.methodeSignature;
    if (
      rawMethod !== undefined &&
      rawMethod !== 'VALIDATION_FORMELLE' &&
      rawMethod !== 'ELECTRONIQUE_OTP' &&
      rawMethod !== 'TRACE_MANUSCRIT'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['methode_signature'],
        message:
          "La méthode de signature 'CERTIFICAT' n'est pas outillée. Seules 'VALIDATION_FORMELLE', 'ELECTRONIQUE_OTP' et 'TRACE_MANUSCRIT' sont autorisées.",
      });
      return;
    }

    if (rawMethod === 'TRACE_MANUSCRIT') {
      const rawTrace = data.trace_image ?? data.traceImage;
      if (!rawTrace || rawTrace.trim() === '') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['trace_image'],
          message: "L'image du tracé manuscrit est obligatoire pour la méthode 'TRACE_MANUSCRIT'.",
        });
      }
    }
  })
  .transform((data) => {
    const rawMethod = data.methode_signature ?? data.methodeSignature;
    const hasTrace = Boolean(data.trace_image || data.traceImage);
    const hasOtp = Boolean(data.code_otp || data.codeOtp || data.code);

    let effectiveMethod: 'VALIDATION_FORMELLE' | 'ELECTRONIQUE_OTP' | 'TRACE_MANUSCRIT';
    if (rawMethod === 'ELECTRONIQUE_OTP') {
      effectiveMethod = 'ELECTRONIQUE_OTP';
    } else if (rawMethod === 'TRACE_MANUSCRIT' || (!rawMethod && hasTrace)) {
      effectiveMethod = 'TRACE_MANUSCRIT';
    } else if (!rawMethod && hasOtp) {
      effectiveMethod = 'ELECTRONIQUE_OTP';
    } else {
      effectiveMethod = 'VALIDATION_FORMELLE';
    }

    const rawCode = data.code_otp ?? data.codeOtp ?? data.code;
    const trimmedCode = rawCode ? rawCode.trim() : undefined;
    const rawTrace = data.trace_image ?? data.traceImage;
    const trimmedTrace = rawTrace ? rawTrace.trim() : undefined;

    return {
      role_signataire: data.role_signataire ?? data.roleSignataire,
      methode_signature: effectiveMethod,
      code_otp: trimmedCode,
      trace_image: trimmedTrace,
      signed_by_user_id: data.signed_by_user_id ?? data.signedByUserId,
      certificat_reference: data.certificat_reference ?? data.certificatReference ?? null,
    };
  });

export const requestOtpPayloadSchema = z
  .object({
    role_signataire: z.enum(ROLE_SIGNATAIRES).optional(),
    roleSignataire: z.enum(ROLE_SIGNATAIRES).optional(),
    signed_by_user_id: z
      .string()
      .uuid("L'identifiant du signataire doit être un UUID valide")
      .optional(),
    signedByUserId: z
      .string()
      .uuid("L'identifiant du signataire doit être un UUID valide")
      .optional(),
  })
  .transform((data) => ({
    role_signataire: data.role_signataire ?? data.roleSignataire,
    signed_by_user_id: data.signed_by_user_id ?? data.signedByUserId,
  }));

export const verifyOtpPayloadSchema = z
  .object({
    code: z.string().optional(),
    code_otp: z.string().optional(),
    codeOtp: z.string().optional(),
    role_signataire: z.enum(ROLE_SIGNATAIRES).optional(),
    roleSignataire: z.enum(ROLE_SIGNATAIRES).optional(),
    signed_by_user_id: z
      .string()
      .uuid("L'identifiant du signataire doit être un UUID valide")
      .optional(),
    signedByUserId: z
      .string()
      .uuid("L'identifiant du signataire doit être un UUID valide")
      .optional(),
  })
  .superRefine((data, ctx) => {
    const rawCode = data.code ?? data.code_otp ?? data.codeOtp ?? '';
    const trimmed = rawCode.trim();

    if (!trimmed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['code'],
        message: 'Le code OTP est obligatoire.',
      });
      return;
    }

    if (!/^\d{6}$/.test(trimmed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['code'],
        message: 'Le code OTP doit être composé exactement de 6 chiffres.',
      });
    }
  })
  .transform((data) => {
    const rawCode = data.code ?? data.code_otp ?? data.codeOtp ?? '';
    const trimmed = rawCode.trim();

    return {
      code: trimmed,
      role_signataire: data.role_signataire ?? data.roleSignataire,
      signed_by_user_id: data.signed_by_user_id ?? data.signedByUserId,
    };
  });

export const documentIdParamSchema = z.object({
  id: z.string().uuid("L'identifiant du document doit être un UUID valide"),
});
