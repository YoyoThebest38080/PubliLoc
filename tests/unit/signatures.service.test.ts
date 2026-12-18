/**
 * =============================================================================
 * Tests Unitaires : SignaturesService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier et contrôles d'accès :
 * - Correspondance stricte rôles réels <-> role_signataire (CITOYEN -> USAGER, GESTIONNAIRE -> GESTIONNAIRE, ADMIN -> ELU_MAIRE/GESTIONNAIRE)
 * - Interdiction d'usurpation d'identité lors de l'acquittement
 * - Unicité de l'acquittement par document et utilisateur (ConflictError)
 * - Contrôle de propriété du document pour les usagers (CITOYEN)
 * - Consultation de la liste des signatures restreinte au propriétaire et gestionnaires/administrateurs
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { SignaturesService } from '../../src/backend/modules/signatures/signatures.service';
import { ISignaturesRepository } from '../../src/backend/modules/signatures/signatures.repository';
import { IDocumentsRepository } from '../../src/backend/modules/documents/documents.repository';
import {
  SignatureEntity,
  CreateFormalSignatureInput,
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

describe('SignaturesService Unit Tests', () => {
  const dummyCitoyen: JwtUserPayload = {
    sub: 'citoyen-uuid-1',
    email: 'citoyen@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const otherCitoyen: JwtUserPayload = {
    sub: 'citoyen-uuid-2',
    email: 'autre@publiloc.fr',
    role: USER_ROLES.CITOYEN,
    statut: 'ACTIF',
  };

  const dummyManager: JwtUserPayload = {
    sub: 'manager-uuid-1',
    email: 'gestionnaire@publiloc.fr',
    role: USER_ROLES.GESTIONNAIRE,
    statut: 'ACTIF',
  };

  const dummyAdmin: JwtUserPayload = {
    sub: 'admin-uuid-1',
    email: 'admin@publiloc.fr',
    role: USER_ROLES.ADMINISTRATEUR,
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

  const dummySignature: SignatureEntity = {
    id: 'sig-uuid-1',
    document_id: 'doc-uuid-1',
    signed_by_user_id: 'citoyen-uuid-1',
    role_signataire: 'USAGER',
    date_signature: new Date('2026-01-02'),
    ip_signataire: '192.168.1.1',
    user_agent: 'NodeTest',
    methode_signature: 'VALIDATION_FORMELLE',
    signature_hash: 'hash123',
    certificat_reference: null,
    created_at: new Date('2026-01-02'),
  };

  const createMockDocsRepo = (
    doc: DocumentEntity | null = dummyDocument,
  ): IDocumentsRepository => ({
    create: async () => dummyDocument,
    findById: async (id: string) => (id === doc?.id ? doc : null),
    findByReference: async () => null,
    findByStorageUri: async (uri: string) => (uri === doc?.storage_uri ? doc : null),
    findAll: async () => (doc ? [doc] : []),
    updateVerificationStatus: async () => doc,
  });

  const createMockSignaturesRepo = (
    overrides?: Partial<ISignaturesRepository>,
  ): ISignaturesRepository => ({
    create: async (data: CreateFormalSignatureInput) => ({
      ...dummySignature,
      document_id: data.document_id,
      signed_by_user_id: data.signed_by_user_id,
      role_signataire: data.role_signataire,
      ip_signataire: data.ip_signataire,
      user_agent: data.user_agent || null,
      methode_signature: 'VALIDATION_FORMELLE',
    }),
    findById: async () => dummySignature,
    findByDocumentId: async () => [dummySignature],
    findBySignedByUserId: async () => [dummySignature],
    findByDocumentAndUser: async () => null,
    countByDocumentId: async () => 1,
    ...overrides,
  });

  describe('createFormalAcquittement', () => {
    it('should successfully record formal acquittement for CITOYEN with USAGER role', async () => {
      let createdData: CreateFormalSignatureInput | null = null;
      const sigRepo = createMockSignaturesRepo({
        create: async (data: CreateFormalSignatureInput) => {
          createdData = data;
          return {
            ...dummySignature,
            ...data,
            id: 'new-sig-id',
            date_signature: new Date(),
            created_at: new Date(),
            signature_hash: 'mockhash',
            methode_signature: 'VALIDATION_FORMELLE',
          };
        },
      });

      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));
      const result = await service.createFormalAcquittement(
        {
          documentId: 'doc-uuid-1',
          ip: '10.0.0.1',
          userAgent: 'TestBrowser',
        },
        dummyCitoyen,
      );

      assert.strictEqual(result.role_signataire, 'USAGER');
      assert.strictEqual(result.signed_by_user_id, dummyCitoyen.sub);
      assert.strictEqual(result.methode_signature, 'VALIDATION_FORMELLE');
      assert.strictEqual(
        (createdData as CreateFormalSignatureInput | null)?.role_signataire,
        'USAGER',
      );
    });

    it('should map GESTIONNAIRE to GESTIONNAIRE role_signataire', async () => {
      let createdRole: string | null = null;
      const sigRepo = createMockSignaturesRepo({
        create: async data => {
          createdRole = data.role_signataire;
          return {
            ...dummySignature,
            ...data,
            id: 'new-sig-id',
            date_signature: new Date(),
            created_at: new Date(),
            signature_hash: 'mockhash',
            methode_signature: 'VALIDATION_FORMELLE',
          };
        },
      });

      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));
      const result = await service.createFormalAcquittement(
        {
          documentId: 'doc-uuid-1',
          ip: '10.0.0.2',
        },
        dummyManager,
      );

      assert.strictEqual(result.role_signataire, 'GESTIONNAIRE');
      assert.strictEqual(createdRole, 'GESTIONNAIRE');
    });

    it('should default ADMINISTRATEUR to ELU_MAIRE role_signataire', async () => {
      let createdRole: string | null = null;
      const sigRepo = createMockSignaturesRepo({
        create: async data => {
          createdRole = data.role_signataire;
          return {
            ...dummySignature,
            ...data,
            id: 'new-sig-id',
            date_signature: new Date(),
            created_at: new Date(),
            signature_hash: 'mockhash',
            methode_signature: 'VALIDATION_FORMELLE',
          };
        },
      });

      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));
      const result = await service.createFormalAcquittement(
        {
          documentId: 'doc-uuid-1',
          ip: '10.0.0.3',
        },
        dummyAdmin,
      );

      assert.strictEqual(result.role_signataire, 'ELU_MAIRE');
      assert.strictEqual(createdRole, 'ELU_MAIRE');
    });

    it('should allow ADMINISTRATEUR to sign as GESTIONNAIRE when explicitly requested', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));
      const result = await service.createFormalAcquittement(
        {
          documentId: 'doc-uuid-1',
          ip: '10.0.0.3',
          roleSignataireRequested: 'GESTIONNAIRE',
        },
        dummyAdmin,
      );

      assert.strictEqual(result.role_signataire, 'GESTIONNAIRE');
    });

    it('should reject ADMINISTRATEUR attempting to sign as USAGER with ValidationError', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      await assert.rejects(
        async () => {
          await service.createFormalAcquittement(
            {
              documentId: 'doc-uuid-1',
              ip: '10.0.0.3',
              roleSignataireRequested: 'USAGER',
            },
            dummyAdmin,
          );
        },
        (err: Error) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes("qualité 'USAGER'"));
          return true;
        },
      );
    });

    it('should reject CITOYEN attempting to sign as GESTIONNAIRE with ForbiddenError', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      await assert.rejects(
        async () => {
          await service.createFormalAcquittement(
            {
              documentId: 'doc-uuid-1',
              ip: '10.0.0.1',
              roleSignataireRequested: 'GESTIONNAIRE',
            },
            dummyCitoyen,
          );
        },
        (err: Error) => {
          assert(err instanceof ForbiddenError);
          assert(err.message.includes('CITOYEN'));
          return true;
        },
      );
    });

    it('should throw NotFoundError if document does not exist', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(null));

      await assert.rejects(
        async () => {
          await service.createFormalAcquittement(
            {
              documentId: 'unknown-doc',
              ip: '10.0.0.1',
            },
            dummyCitoyen,
          );
        },
        (err: Error) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });

    it('should throw ForbiddenError when user tries to sign for another user id', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      await assert.rejects(
        async () => {
          await service.createFormalAcquittement(
            {
              documentId: 'doc-uuid-1',
              ip: '10.0.0.1',
              signedByUserIdRequested: 'other-user-uuid',
            },
            dummyCitoyen,
          );
        },
        (err: Error) => {
          assert(err instanceof ForbiddenError);
          assert(err.message.includes('votre propre compte'));
          return true;
        },
      );
    });

    it('should throw ForbiddenError when a CITOYEN tries to sign another user document', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      await assert.rejects(
        async () => {
          await service.createFormalAcquittement(
            {
              documentId: 'doc-uuid-1',
              ip: '10.0.0.1',
            },
            otherCitoyen,
          );
        },
        (err: Error) => {
          assert(err instanceof ForbiddenError);
          assert(err.message.includes('propriétaire'));
          return true;
        },
      );
    });

    it('should throw ConflictError if document was already signed by this user', async () => {
      const sigRepo = createMockSignaturesRepo({
        findByDocumentAndUser: async () => dummySignature,
      });
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      await assert.rejects(
        async () => {
          await service.createFormalAcquittement(
            {
              documentId: 'doc-uuid-1',
              ip: '10.0.0.1',
            },
            dummyCitoyen,
          );
        },
        (err: Error) => {
          assert(err instanceof ConflictError);
          assert(err.message.includes('déjà été acquitté'));
          return true;
        },
      );
    });

    it('should throw UnauthorizedError when user is missing', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      await assert.rejects(
        async () => {
          await service.createFormalAcquittement(
            {
              documentId: 'doc-uuid-1',
              ip: '10.0.0.1',
            },
            null as any,
          );
        },
        (err: Error) => {
          assert(err instanceof UnauthorizedError);
          return true;
        },
      );
    });
  });

  describe('listDocumentSignatures', () => {
    it('should allow document owner to list signatures', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      const list = await service.listDocumentSignatures('doc-uuid-1', dummyCitoyen);
      assert.strictEqual(list.length, 1);
      assert.strictEqual(list[0].id, dummySignature.id);
    });

    it('should allow GESTIONNAIRE to list signatures of any document', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      const list = await service.listDocumentSignatures('doc-uuid-1', dummyManager);
      assert.strictEqual(list.length, 1);
    });

    it('should allow ADMINISTRATEUR to list signatures of any document', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      const list = await service.listDocumentSignatures('doc-uuid-1', dummyAdmin);
      assert.strictEqual(list.length, 1);
    });

    it('should deny non-owner CITOYEN from listing signatures', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(dummyDocument));

      await assert.rejects(
        async () => {
          await service.listDocumentSignatures('doc-uuid-1', otherCitoyen);
        },
        (err: Error) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });

    it('should throw NotFoundError if document does not exist when listing signatures', async () => {
      const sigRepo = createMockSignaturesRepo();
      const service = new SignaturesService(sigRepo, createMockDocsRepo(null));

      await assert.rejects(
        async () => {
          await service.listDocumentSignatures('unknown-doc', dummyManager);
        },
        (err: Error) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });
  });
});
