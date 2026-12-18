/**
 * =============================================================================
 * Tests Unitaires : Signatures Schemas Zod
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des validations Zod pour les schémas de signatures :
 * - Autorisation de VALIDATION_FORMELLE et ELECTRONIQUE_OTP
 * - Rejet des méthodes non outillées (TRACE_MANUSCRIT, CERTIFICAT)
 * - Validation des rôles signataires autorisés (USAGER, ELU_MAIRE, GESTIONNAIRE)
 * - Validation de l'UUID pour le document ID
 * - Validation des schémas OTP (requestOtpPayloadSchema, verifyOtpPayloadSchema)
 * - Support souple snake_case et camelCase
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  createSignaturePayloadSchema,
  requestOtpPayloadSchema,
  verifyOtpPayloadSchema,
  documentIdParamSchema,
  ROLE_SIGNATAIRES,
  SUPPORTED_SIGNATURE_METHODS,
  ALL_SIGNATURE_METHODS,
} from '../../src/backend/modules/signatures/signatures.schemas';

describe('Signatures Zod Schemas Unit Tests', () => {
  describe('createSignaturePayloadSchema', () => {
    it('should accept empty payload and default to VALIDATION_FORMELLE', () => {
      const parsed = createSignaturePayloadSchema.parse({});
      assert.strictEqual(parsed.methode_signature, 'VALIDATION_FORMELLE');
      assert.strictEqual(parsed.role_signataire, undefined);
      assert.strictEqual(parsed.signed_by_user_id, undefined);
      assert.strictEqual(parsed.certificat_reference, null);
    });

    it('should accept snake_case payload with valid role', () => {
      const parsed = createSignaturePayloadSchema.parse({
        role_signataire: 'USAGER',
        methode_signature: 'VALIDATION_FORMELLE',
        signed_by_user_id: 'a12bc34d-58cc-4372-a567-0e02b2c3d479',
        certificat_reference: 'CERT-001',
      });

      assert.strictEqual(parsed.role_signataire, 'USAGER');
      assert.strictEqual(parsed.methode_signature, 'VALIDATION_FORMELLE');
      assert.strictEqual(parsed.signed_by_user_id, 'a12bc34d-58cc-4372-a567-0e02b2c3d479');
      assert.strictEqual(parsed.certificat_reference, 'CERT-001');
    });

    it('should accept camelCase payload', () => {
      const parsed = createSignaturePayloadSchema.parse({
        roleSignataire: 'GESTIONNAIRE',
        methodeSignature: 'VALIDATION_FORMELLE',
        signedByUserId: 'a12bc34d-58cc-4372-a567-0e02b2c3d479',
        certificatReference: 'CERT-CAMEL-002',
      });

      assert.strictEqual(parsed.role_signataire, 'GESTIONNAIRE');
      assert.strictEqual(parsed.methode_signature, 'VALIDATION_FORMELLE');
      assert.strictEqual(parsed.signed_by_user_id, 'a12bc34d-58cc-4372-a567-0e02b2c3d479');
      assert.strictEqual(parsed.certificat_reference, 'CERT-CAMEL-002');
    });

    it('should accept ELECTRONIQUE_OTP as a valid method', () => {
      const parsed = createSignaturePayloadSchema.parse({
        role_signataire: 'USAGER',
        methode_signature: 'ELECTRONIQUE_OTP',
        code_otp: '123456',
      });

      assert.strictEqual(parsed.methode_signature, 'ELECTRONIQUE_OTP');
      assert.strictEqual(parsed.role_signataire, 'USAGER');
      assert.strictEqual(parsed.code_otp, '123456');
    });

    it('should accept TRACE_MANUSCRIT with a valid trace_image', () => {
      const parsed = createSignaturePayloadSchema.parse({
        role_signataire: 'USAGER',
        methode_signature: 'TRACE_MANUSCRIT',
        trace_image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAAAyCAYAAAC...',
      });

      assert.strictEqual(parsed.methode_signature, 'TRACE_MANUSCRIT');
      assert.strictEqual(parsed.role_signataire, 'USAGER');
      assert(parsed.trace_image?.startsWith('data:image/png;base64'));
    });

    it('should infer TRACE_MANUSCRIT if trace_image is present without explicit method', () => {
      const parsed = createSignaturePayloadSchema.parse({
        role_signataire: 'GESTIONNAIRE',
        traceImage: 'data:image/png;base64,dummy_signature_trace',
      });

      assert.strictEqual(parsed.methode_signature, 'TRACE_MANUSCRIT');
      assert.strictEqual(parsed.role_signataire, 'GESTIONNAIRE');
      assert.strictEqual(parsed.trace_image, 'data:image/png;base64,dummy_signature_trace');
    });

    it('should reject TRACE_MANUSCRIT if trace_image is missing or empty', () => {
      assert.throws(
        () => {
          createSignaturePayloadSchema.parse({
            methode_signature: 'TRACE_MANUSCRIT',
          });
        },
        (err: any) => {
          assert(err.message.includes('tracé'));
          return true;
        },
      );

      assert.throws(
        () => {
          createSignaturePayloadSchema.parse({
            methode_signature: 'TRACE_MANUSCRIT',
            trace_image: '   ',
          });
        },
        (err: any) => {
          assert(err.message.includes('tracé'));
          return true;
        },
      );
    });

    it('should reject non-tooled method CERTIFICAT', () => {
      assert.throws(
        () => {
          createSignaturePayloadSchema.parse({
            methode_signature: 'CERTIFICAT',
          });
        },
        (err: any) => {
          assert(err.message.includes('CERTIFICAT'));
          return true;
        },
      );
    });

    it('should reject invalid role_signataire', () => {
      assert.throws(
        () => {
          createSignaturePayloadSchema.parse({
            role_signataire: 'INVALID_ROLE',
          });
        },
        (err: any) => {
          return true;
        },
      );
    });

    it('should reject invalid UUID for signed_by_user_id', () => {
      assert.throws(
        () => {
          createSignaturePayloadSchema.parse({
            signed_by_user_id: 'not-a-uuid',
          });
        },
        (err: any) => {
          return true;
        },
      );
    });
  });

  describe('requestOtpPayloadSchema', () => {
    it('should parse valid request payload in snake_case and camelCase', () => {
      const p1 = requestOtpPayloadSchema.parse({
        role_signataire: 'USAGER',
        signed_by_user_id: 'a12bc34d-58cc-4372-a567-0e02b2c3d479',
      });
      assert.strictEqual(p1.role_signataire, 'USAGER');
      assert.strictEqual(p1.signed_by_user_id, 'a12bc34d-58cc-4372-a567-0e02b2c3d479');

      const p2 = requestOtpPayloadSchema.parse({
        roleSignataire: 'GESTIONNAIRE',
        signedByUserId: 'a12bc34d-58cc-4372-a567-0e02b2c3d479',
      });
      assert.strictEqual(p2.role_signataire, 'GESTIONNAIRE');
      assert.strictEqual(p2.signed_by_user_id, 'a12bc34d-58cc-4372-a567-0e02b2c3d479');
    });

    it('should accept empty request payload', () => {
      const p = requestOtpPayloadSchema.parse({});
      assert.strictEqual(p.role_signataire, undefined);
      assert.strictEqual(p.signed_by_user_id, undefined);
    });
  });

  describe('verifyOtpPayloadSchema', () => {
    it('should accept valid 6-digit numeric code', () => {
      const p = verifyOtpPayloadSchema.parse({
        code: '123456',
        role_signataire: 'USAGER',
      });
      assert.strictEqual(p.code, '123456');
      assert.strictEqual(p.role_signataire, 'USAGER');
    });

    it('should reject empty or missing code', () => {
      assert.throws(
        () => {
          verifyOtpPayloadSchema.parse({});
        },
        (err: any) => {
          assert(err.message.includes('obligatoire'));
          return true;
        },
      );
    });

    it('should reject code that is not 6 digits', () => {
      assert.throws(
        () => {
          verifyOtpPayloadSchema.parse({ code: '123' });
        },
        (err: any) => {
          assert(err.message.includes('6 chiffres'));
          return true;
        },
      );

      assert.throws(
        () => {
          verifyOtpPayloadSchema.parse({ code: '1234567' });
        },
        (err: any) => {
          assert(err.message.includes('6 chiffres'));
          return true;
        },
      );

      assert.throws(
        () => {
          verifyOtpPayloadSchema.parse({ code: 'abcdef' });
        },
        (err: any) => {
          assert(err.message.includes('6 chiffres'));
          return true;
        },
      );
    });
  });

  describe('documentIdParamSchema', () => {
    it('should accept valid UUID', () => {
      const parsed = documentIdParamSchema.parse({
        id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      });
      assert.strictEqual(parsed.id, 'f47ac10b-58cc-4372-a567-0e02b2c3d479');
    });

    it('should reject invalid UUID', () => {
      assert.throws(() => {
        documentIdParamSchema.parse({ id: 'invalid-id' });
      });
    });
  });

  describe('Constants', () => {
    it('should export expected roles and methods', () => {
      assert.deepStrictEqual([...ROLE_SIGNATAIRES], ['USAGER', 'ELU_MAIRE', 'GESTIONNAIRE']);
      assert.deepStrictEqual(
        [...SUPPORTED_SIGNATURE_METHODS],
        ['VALIDATION_FORMELLE', 'ELECTRONIQUE_OTP', 'TRACE_MANUSCRIT'],
      );
      assert.deepStrictEqual(
        [...ALL_SIGNATURE_METHODS],
        ['VALIDATION_FORMELLE', 'ELECTRONIQUE_OTP', 'TRACE_MANUSCRIT', 'CERTIFICAT'],
      );
    });
  });
});
