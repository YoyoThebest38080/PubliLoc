/**
 * =============================================================================
 * Tests Unitaires : SignaturesService — Méthode ELECTRONIQUE_OTP
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification complète du flux de signature OTP :
 * - Génération d'un code numérique à 6 chiffres
 * - Envoi d'email via le service de notification (sans loguer le code en clair)
 * - Durée de validité de 10 minutes
 * - Limite stricte de 3 tentatives avec décompte des essais restants
 * - Consommation à usage unique du code valide
 * - Invalidation des codes antérieurs lors d'une nouvelle demande
 * - Enregistrement final avec methode_signature = 'ELECTRONIQUE_OTP' et hash SHA-256
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  SignaturesService,
  hashOtpCode,
  obfuscateEmail,
  OTP_VALIDITY_MINUTES,
  OTP_MAX_ATTEMPTS,
} from '../../src/backend/modules/signatures/signatures.service';
import {
  ISignaturesRepository,
  computeSignatureHash,
} from '../../src/backend/modules/signatures/signatures.repository';
import { IDocumentsRepository } from '../../src/backend/modules/documents/documents.repository';
import {
  ISignatureOtpRepository,
  CreateSignatureOtpSessionInput,
} from '../../src/backend/modules/signatures/signature-otp.repository';
import { IAuthRepository } from '../../src/backend/modules/auth/auth.repository';
import {
  INotificationSender,
  NotificationMessage,
  NotificationResult,
} from '../../src/backend/services/notifications';
import {
  SignatureEntity,
  SignatureOtpSessionEntity,
  CreateSignatureInput,
} from '../../src/backend/modules/signatures/signatures.types';
import { DocumentEntity } from '../../src/backend/modules/documents/documents.types';
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  ValidationError,
  UnauthorizedError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES, JwtUserPayload } from '../../src/backend/modules/auth/auth.types';

describe('SignaturesService ELECTRONIQUE_OTP Unit Tests', () => {
  const dummyCitoyen: JwtUserPayload = {
    sub: 'citoyen-uuid-1',
    email: 'citoyen@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const dummyManager: JwtUserPayload = {
    sub: 'manager-uuid-1',
    email: 'gestionnaire@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF',
  };

  const dummyDocument: DocumentEntity = {
    id: 'doc-uuid-1',
    reference: 'CONV-2026-001',
    type: 'CONVENTION',
    nom_fichier: 'convention.pdf',
    mime_type: 'application/pdf',
    taille_octets: 50000,
    checksum_sha256: 'sha256demo',
    storage_uri: 'https://storage.publiloc.fr/docs/conv.pdf',
    statut_verification: 'NON_VERIFIE',
    metadata: {},
    uploader_user_id: 'citoyen-uuid-1',
    created_at: new Date('2026-01-01'),
    updated_at: new Date('2026-01-01'),
  };

  const createMockDocsRepo = (
    doc: DocumentEntity | null = dummyDocument,
  ): IDocumentsRepository => ({
    create: async () => dummyDocument,
    findById: async (id: string) => (id === doc?.id ? doc : null),
    findByReference: async () => null,
    findByStorageUri: async () => null,
    findAll: async () => (doc ? [doc] : []),
    updateVerificationStatus: async () => doc,
  });

  const createMockSignaturesRepo = (
    existingSig: SignatureEntity | null = null,
  ): {
    repo: ISignaturesRepository;
    createdSignatures: CreateSignatureInput[];
  } => {
    const createdSignatures: CreateSignatureInput[] = [];
    return {
      createdSignatures,
      repo: {
        create: async (data: CreateSignatureInput): Promise<SignatureEntity> => {
          createdSignatures.push(data);
          const now = new Date();
          return {
            id: 'sig-created-uuid',
            document_id: data.document_id,
            signed_by_user_id: data.signed_by_user_id,
            role_signataire: data.role_signataire,
            date_signature: now,
            ip_signataire: data.ip_signataire,
            user_agent: data.user_agent || null,
            methode_signature: data.methode_signature || 'ELECTRONIQUE_OTP',
            signature_hash: computeSignatureHash({
              documentId: data.document_id,
              userId: data.signed_by_user_id,
              roleSignataire: data.role_signataire,
              dateSignature: now,
              ipSignataire: data.ip_signataire,
              methodeSignature: data.methode_signature,
            }),
            certificat_reference: data.certificat_reference || null,
            created_at: now,
          };
        },
        findById: async () => null,
        findByDocumentId: async () => [],
        findBySignedByUserId: async () => [],
        findByDocumentAndUser: async (docId: string, userId: string) =>
          existingSig?.document_id === docId && existingSig?.signed_by_user_id === userId
            ? existingSig
            : null,
        countByDocumentId: async () => 0,
      },
    };
  };

  const createMockOtpRepo = (initialSessions: SignatureOtpSessionEntity[] = []) => {
    const sessions = [...initialSessions];
    const invalidations: { documentId: string; userId: string }[] = [];
    const consumedSessions: string[] = [];

    const repo: ISignatureOtpRepository = {
      createSession: async (
        input: CreateSignatureOtpSessionInput,
      ): Promise<SignatureOtpSessionEntity> => {
        const session: SignatureOtpSessionEntity = {
          id: `session-${sessions.length + 1}`,
          document_id: input.documentId,
          user_id: input.userId,
          role_signataire: input.roleSignataire,
          otp_hash: input.otpHash,
          attempts_count: 0,
          max_attempts: input.maxAttempts,
          expires_at: input.expiresAt,
          consumed_at: null,
          created_at: new Date(),
        };
        sessions.push(session);
        return session;
      },
      findActiveSession: async (
        documentId: string,
        userId: string,
      ): Promise<SignatureOtpSessionEntity | null> => {
        const found = sessions
          .filter(s => s.document_id === documentId && s.user_id === userId && !s.consumed_at)
          .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
        return found[0] || null;
      },
      incrementAttempts: async (sessionId: string): Promise<number> => {
        const session = sessions.find(s => s.id === sessionId);
        if (session) {
          session.attempts_count += 1;
          return session.attempts_count;
        }
        return 1;
      },
      consumeSession: async (sessionId: string): Promise<void> => {
        const session = sessions.find(s => s.id === sessionId);
        if (session) {
          session.consumed_at = new Date();
          consumedSessions.push(sessionId);
        }
      },
      invalidatePreviousSessions: async (documentId: string, userId: string): Promise<void> => {
        invalidations.push({ documentId, userId });
        sessions.forEach(s => {
          if (s.document_id === documentId && s.user_id === userId && !s.consumed_at) {
            s.consumed_at = new Date();
          }
        });
      },
    };

    return { repo, sessions, invalidations, consumedSessions };
  };

  const createMockAuthRepo = (): IAuthRepository => ({
    findByEmail: async () => null,
    findById: async (id: string) => ({
      user: {
        id,
        email: 'citoyen.dupont@publiloc.fr',
        password_hash: 'hash',
        role_id: 'CITOYEN',
        statut: 'ACTIF',
        must_change_password: false,
        last_login_at: null,
        franceconnect_sub: null,
        consent_rgpd_at: new Date('2026-01-01'),
        consent_rgpd_version: '1.0',
        anonymized_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
      profile: {
        user_id: id,
        profile_type: 'PARTICULIER_RESIDENT',
        nom: 'Dupont',
        prenom: 'Jean',
        organisation_nom: null,
        numero_siret: null,
        telephone: '0601020304',
        adresse_ligne1: '1 rue de la Mairie',
        adresse_ligne2: null,
        code_postal: '38090',
        ville: 'Villefontaine',
        justificatif_domicile_valide: false,
        justificatif_domicile_doc_id: null,
        justificatif_domicile_date: null,
        created_at: new Date(),
        updated_at: new Date(),
      },
    }),
    createUser: async () => {
      throw new Error('Not implemented');
    },
    updateLastLogin: async () => {},
    updatePassword: async () => {
      throw new Error('Not implemented');
    },
    roleExists: async () => true,
  });

  const createMockNotificationSender = () => {
    const sentEmails: NotificationMessage[] = [];
    const sender: INotificationSender = {
      providerName: 'MOCK_SENDER',
      send: async (payload: NotificationMessage): Promise<NotificationResult> => {
        sentEmails.push(payload);
        return {
          success: true,
          messageId: 'msg-mock-123',
          provider: 'MOCK_SENDER',
          timestamp: new Date().toISOString(),
        };
      },
    };
    return { sender, sentEmails };
  };

  describe('obfuscateEmail helper', () => {
    it('should correctly mask local part while keeping first and last characters', () => {
      assert.strictEqual(obfuscateEmail('jean.dupont@publiloc.fr'), 'j*********t@publiloc.fr');
      assert.strictEqual(obfuscateEmail('me@test.com'), 'm***@test.com');
      assert.strictEqual(obfuscateEmail('a@b.com'), 'a***@b.com');
    });
  });

  describe('requestOtp', () => {
    it('should generate a 6-digit code, store session with 10 min validity, and send email', async () => {
      const mockDocs = createMockDocsRepo();
      const mockSignatures = createMockSignaturesRepo();
      const mockOtp = createMockOtpRepo();
      const mockAuth = createMockAuthRepo();
      const mockNotifier = createMockNotificationSender();

      const service = new SignaturesService(
        mockSignatures.repo,
        mockDocs,
        mockOtp.repo,
        mockAuth,
        async () => mockNotifier.sender,
      );

      const result = await service.requestOtp({ documentId: 'doc-uuid-1' }, dummyCitoyen);

      assert.strictEqual(result.documentId, 'doc-uuid-1');
      assert.strictEqual(result.maxAttempts, 3);
      assert.strictEqual(
        result.recipientEmailObfuscated,
        obfuscateEmail('citoyen.dupont@publiloc.fr'),
      );
      assert(result.message.includes('code de confirmation'));

      // Check session in repository
      assert.strictEqual(mockOtp.sessions.length, 1);
      const session = mockOtp.sessions[0];
      assert.strictEqual(session.document_id, 'doc-uuid-1');
      assert.strictEqual(session.user_id, dummyCitoyen.sub);
      assert.strictEqual(session.role_signataire, 'USAGER');
      assert.strictEqual(session.max_attempts, 3);
      assert.strictEqual(session.attempts_count, 0);

      // Check expiration is approx 10 minutes in the future
      const diffMinutes = (session.expires_at.getTime() - Date.now()) / (60 * 1000);
      assert(diffMinutes > 9.9 && diffMinutes <= 10.1);

      // Check email sent
      assert.strictEqual(mockNotifier.sentEmails.length, 1);
      const email = mockNotifier.sentEmails[0];
      assert.strictEqual(email.to, 'citoyen.dupont@publiloc.fr');
      assert(email.subject.includes('convention.pdf'));
      // Email text should contain the 6-digit code
      const codeMatch = email.text.match(/\b\d{6}\b/);
      assert(codeMatch !== null, 'Email text must contain the 6-digit code');
      const generatedCode = codeMatch![0];

      // Session otp_hash must match hashOtpCode
      const expectedHash = hashOtpCode('doc-uuid-1', dummyCitoyen.sub, generatedCode);
      assert.strictEqual(session.otp_hash, expectedHash);
    });

    it('should invalidate previous sessions when requesting a new code', async () => {
      const mockDocs = createMockDocsRepo();
      const mockSignatures = createMockSignaturesRepo();
      const mockOtp = createMockOtpRepo();
      const mockAuth = createMockAuthRepo();
      const mockNotifier = createMockNotificationSender();

      const service = new SignaturesService(
        mockSignatures.repo,
        mockDocs,
        mockOtp.repo,
        mockAuth,
        async () => mockNotifier.sender,
      );

      await service.requestOtp({ documentId: 'doc-uuid-1' }, dummyCitoyen);
      assert.strictEqual(mockOtp.sessions.length, 1);

      // Request second code
      await service.requestOtp({ documentId: 'doc-uuid-1' }, dummyCitoyen);
      assert.strictEqual(mockOtp.sessions.length, 2);
      assert.strictEqual(mockOtp.invalidations.length, 2);
      // First session must be consumed/invalidated
      assert(mockOtp.sessions[0].consumed_at !== null);
      // Second session is active
      assert.strictEqual(mockOtp.sessions[1].consumed_at, null);
    });

    it('should throw ConflictError if document is already signed by this user', async () => {
      const existingSig: SignatureEntity = {
        id: 'sig-1',
        document_id: 'doc-uuid-1',
        signed_by_user_id: dummyCitoyen.sub,
        role_signataire: 'USAGER',
        date_signature: new Date(),
        ip_signataire: '1.2.3.4',
        user_agent: null,
        methode_signature: 'ELECTRONIQUE_OTP',
        signature_hash: 'hash',
        certificat_reference: null,
        created_at: new Date(),
      };

      const mockDocs = createMockDocsRepo();
      const mockSignatures = createMockSignaturesRepo(existingSig);
      const mockOtp = createMockOtpRepo();
      const mockAuth = createMockAuthRepo();
      const mockNotifier = createMockNotificationSender();

      const service = new SignaturesService(
        mockSignatures.repo,
        mockDocs,
        mockOtp.repo,
        mockAuth,
        async () => mockNotifier.sender,
      );

      await assert.rejects(
        async () => service.requestOtp({ documentId: 'doc-uuid-1' }, dummyCitoyen),
        (err: any) => err instanceof ConflictError,
      );
    });
  });

  describe('verifyOtpAndSign', () => {
    it('should verify code, consume session, and record signature with ELECTRONIQUE_OTP', async () => {
      const code = '654321';
      const otpHash = hashOtpCode('doc-uuid-1', dummyCitoyen.sub, code);
      const activeSession: SignatureOtpSessionEntity = {
        id: 'session-valid',
        document_id: 'doc-uuid-1',
        user_id: dummyCitoyen.sub,
        role_signataire: 'USAGER',
        otp_hash: otpHash,
        attempts_count: 0,
        max_attempts: 3,
        expires_at: new Date(Date.now() + 10 * 60 * 1000),
        consumed_at: null,
        created_at: new Date(),
      };

      const mockDocs = createMockDocsRepo();
      const mockSignatures = createMockSignaturesRepo();
      const mockOtp = createMockOtpRepo([activeSession]);
      const mockAuth = createMockAuthRepo();
      const mockNotifier = createMockNotificationSender();

      const service = new SignaturesService(
        mockSignatures.repo,
        mockDocs,
        mockOtp.repo,
        mockAuth,
        async () => mockNotifier.sender,
      );

      const sig = await service.verifyOtpAndSign(
        {
          documentId: 'doc-uuid-1',
          code,
          ip: '192.168.1.50',
          userAgent: 'Mozilla/5.0 TestBrowser',
        },
        dummyCitoyen,
      );

      assert.strictEqual(sig.methode_signature, 'ELECTRONIQUE_OTP');
      assert.strictEqual(sig.role_signataire, 'USAGER');
      assert.strictEqual(sig.ip_signataire, '192.168.1.50');
      assert.strictEqual(sig.user_agent, 'Mozilla/5.0 TestBrowser');
      assert(sig.signature_hash.length === 64, 'SHA-256 hash must be 64 hex characters');

      // Session must be consumed
      assert(mockOtp.consumedSessions.includes('session-valid'));
      assert(activeSession.consumed_at !== null);

      // Verify created signature repository call
      assert.strictEqual(mockSignatures.createdSignatures.length, 1);
      assert.strictEqual(mockSignatures.createdSignatures[0].methode_signature, 'ELECTRONIQUE_OTP');
    });

    it('should throw ValidationError if no active OTP session exists', async () => {
      const mockDocs = createMockDocsRepo();
      const mockSignatures = createMockSignaturesRepo();
      const mockOtp = createMockOtpRepo([]); // No session
      const mockAuth = createMockAuthRepo();
      const mockNotifier = createMockNotificationSender();

      const service = new SignaturesService(
        mockSignatures.repo,
        mockDocs,
        mockOtp.repo,
        mockAuth,
        async () => mockNotifier.sender,
      );

      await assert.rejects(
        async () =>
          service.verifyOtpAndSign(
            { documentId: 'doc-uuid-1', code: '123456', ip: '1.2.3.4' },
            dummyCitoyen,
          ),
        (err: any) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('Aucun code OTP actif'));
          return true;
        },
      );
    });

    it('should throw ValidationError if code is expired', async () => {
      const code = '654321';
      const otpHash = hashOtpCode('doc-uuid-1', dummyCitoyen.sub, code);
      const expiredSession: SignatureOtpSessionEntity = {
        id: 'session-expired',
        document_id: 'doc-uuid-1',
        user_id: dummyCitoyen.sub,
        role_signataire: 'USAGER',
        otp_hash: otpHash,
        attempts_count: 0,
        max_attempts: 3,
        expires_at: new Date(Date.now() - 1000), // Expired 1 sec ago
        consumed_at: null,
        created_at: new Date(Date.now() - 11 * 60 * 1000),
      };

      const mockDocs = createMockDocsRepo();
      const mockSignatures = createMockSignaturesRepo();
      const mockOtp = createMockOtpRepo([expiredSession]);
      const mockAuth = createMockAuthRepo();
      const mockNotifier = createMockNotificationSender();

      const service = new SignaturesService(
        mockSignatures.repo,
        mockDocs,
        mockOtp.repo,
        mockAuth,
        async () => mockNotifier.sender,
      );

      await assert.rejects(
        async () =>
          service.verifyOtpAndSign({ documentId: 'doc-uuid-1', code, ip: '1.2.3.4' }, dummyCitoyen),
        (err: any) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('expiré'));
          return true;
        },
      );

      // Expired session should be consumed to avoid replay
      assert(mockOtp.consumedSessions.includes('session-expired'));
    });

    it('should increment attempts and reject incorrect code with remaining attempts count', async () => {
      const code = '654321';
      const otpHash = hashOtpCode('doc-uuid-1', dummyCitoyen.sub, code);
      const session: SignatureOtpSessionEntity = {
        id: 'session-attempt-test',
        document_id: 'doc-uuid-1',
        user_id: dummyCitoyen.sub,
        role_signataire: 'USAGER',
        otp_hash: otpHash,
        attempts_count: 0,
        max_attempts: 3,
        expires_at: new Date(Date.now() + 10 * 60 * 1000),
        consumed_at: null,
        created_at: new Date(),
      };

      const mockDocs = createMockDocsRepo();
      const mockSignatures = createMockSignaturesRepo();
      const mockOtp = createMockOtpRepo([session]);
      const mockAuth = createMockAuthRepo();
      const mockNotifier = createMockNotificationSender();

      const service = new SignaturesService(
        mockSignatures.repo,
        mockDocs,
        mockOtp.repo,
        mockAuth,
        async () => mockNotifier.sender,
      );

      // 1st wrong attempt -> 2 attempts remaining
      await assert.rejects(
        async () =>
          service.verifyOtpAndSign(
            { documentId: 'doc-uuid-1', code: '000000', ip: '1.2.3.4' },
            dummyCitoyen,
          ),
        (err: any) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('2 tentative(s)'));
          return true;
        },
      );
      assert.strictEqual(session.attempts_count, 1);

      // 2nd wrong attempt -> 1 attempt remaining
      await assert.rejects(
        async () =>
          service.verifyOtpAndSign(
            { documentId: 'doc-uuid-1', code: '111111', ip: '1.2.3.4' },
            dummyCitoyen,
          ),
        (err: any) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('1 tentative(s)'));
          return true;
        },
      );
      assert.strictEqual(session.attempts_count, 2);

      // 3rd wrong attempt -> locked and consumed
      await assert.rejects(
        async () =>
          service.verifyOtpAndSign(
            { documentId: 'doc-uuid-1', code: '222222', ip: '1.2.3.4' },
            dummyCitoyen,
          ),
        (err: any) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('Le nombre maximal de 3 tentatives est atteint'));
          return true;
        },
      );
      assert.strictEqual(session.attempts_count, 3);
      assert(mockOtp.consumedSessions.includes('session-attempt-test'));
    });
  });
});
