/**
 * =============================================================================
 * Tests Unitaires : DocumentsService
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des règles métier et contrôles RBAC :
 * - Création de métadonnées avec génération/unicité de référence et assignation de l'uploader
 * - Filtrage des documents (accès complet pour gestionnaire/administrateur, restreint pour usager)
 * - Récupération par ID avec contrôle d'accès strict
 * - Mise à jour du statut de vérification réservée aux gestionnaires/administrateurs
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { DocumentsService } from '../../src/backend/modules/documents/documents.service';
import { IDocumentsRepository } from '../../src/backend/modules/documents/documents.repository';
import {
  DocumentEntity,
  CreateDocumentInput,
  DocumentFilterOptions,
} from '../../src/backend/modules/documents/documents.types';
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  ValidationError,
  UnauthorizedError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES, JwtUserPayload } from '../../src/backend/modules/auth/auth.types';
import { IDocumentStorage } from '../../src/backend/services/storage';

describe('DocumentsService Unit Tests', () => {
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

  const createSampleDocument = (overrides?: Partial<DocumentEntity>): DocumentEntity => ({
    id: 'doc-uuid-1',
    reference: 'DOC-CONV-2026-001',
    type: 'CONVENTION',
    nom_fichier: 'convention_salle_fetes.pdf',
    mime_type: 'application/pdf',
    taille_octets: 154200,
    checksum_sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    storage_uri: 'gs://publiloc-documents/conventions/2026/convention_001.pdf',
    statut_verification: 'NON_VERIFIE',
    metadata: {},
    uploader_user_id: 'citoyen-uuid-1',
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  });

  describe('createDocument', () => {
    it('should create a document successfully and set uploader_user_id from user', async () => {
      let capturedInput: CreateDocumentInput | undefined;

      const mockRepo: Partial<IDocumentsRepository> = {
        findByReference: async () => null,
        create: async data => {
          capturedInput = data;
          return createSampleDocument({
            reference: data.reference,
            uploader_user_id: data.uploader_user_id,
          });
        },
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const input: CreateDocumentInput = {
        reference: 'DOC-JUSTIF-001',
        type: 'JUSTIFICATIF_DOMICILE',
        nom_fichier: 'facture_edf.pdf',
        mime_type: 'application/pdf',
        taille_octets: 85400,
        storage_uri: 'https://storage.publiloc.fr/justif/facture_edf.pdf',
      };

      const doc = await service.createDocument(input, dummyCitoyen);

      assert.strictEqual(doc.reference, 'DOC-JUSTIF-001');
      assert.strictEqual(capturedInput?.uploader_user_id, dummyCitoyen.sub);
    });

    it('should throw ConflictError if reference is already in use', async () => {
      const mockRepo: Partial<IDocumentsRepository> = {
        findByReference: async () => createSampleDocument({ reference: 'DOC-EXISTING' }),
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const input: CreateDocumentInput = {
        reference: 'DOC-EXISTING',
        type: 'ATTESTATION_ASSURANCE',
        nom_fichier: 'attestation.pdf',
        mime_type: 'application/pdf',
        taille_octets: 45000,
        storage_uri: 'https://storage.publiloc.fr/attestation.pdf',
      };

      await assert.rejects(
        async () => service.createDocument(input, dummyCitoyen),
        (err: unknown) => {
          assert(err instanceof ConflictError);
          assert(err.message.includes('existe déjà'));
          return true;
        },
      );
    });
  });

  describe('listDocuments', () => {
    it('should throw UnauthorizedError if user is not authenticated', async () => {
      const service = new DocumentsService({} as IDocumentsRepository);

      await assert.rejects(
        async () => service.listDocuments({}),
        (err: unknown) => {
          assert(err instanceof UnauthorizedError);
          return true;
        },
      );
    });

    it('should allow manager to list all documents with optional filters', async () => {
      let capturedFilters: DocumentFilterOptions | undefined;
      const mockRepo: Partial<IDocumentsRepository> = {
        findAll: async filters => {
          capturedFilters = filters;
          return [createSampleDocument(), createSampleDocument({ id: 'doc-uuid-2' })];
        },
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const docs = await service.listDocuments(
        { type: 'CONVENTION', uploader_user_id: 'citoyen-uuid-1' },
        dummyManager,
      );

      assert.strictEqual(docs.length, 2);
      assert.strictEqual(capturedFilters?.type, 'CONVENTION');
      assert.strictEqual(capturedFilters?.uploader_user_id, 'citoyen-uuid-1');
    });

    it('should restrict regular citizen to their own documents', async () => {
      let capturedFilters: DocumentFilterOptions | undefined;
      const mockRepo: Partial<IDocumentsRepository> = {
        findAll: async filters => {
          capturedFilters = filters;
          return [createSampleDocument()];
        },
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const docs = await service.listDocuments({}, dummyCitoyen);

      assert.strictEqual(docs.length, 1);
      assert.strictEqual(capturedFilters?.uploader_user_id, dummyCitoyen.sub);
    });

    it('should throw ForbiddenError if citizen tries to list another user documents', async () => {
      const service = new DocumentsService({} as IDocumentsRepository);

      await assert.rejects(
        async () => service.listDocuments({ uploader_user_id: 'another-user-id' }, dummyCitoyen),
        (err: unknown) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });
  });

  describe('getDocumentById', () => {
    it('should throw NotFoundError if document does not exist', async () => {
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => null,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () => service.getDocumentById('non-existent-uuid', dummyManager),
        (err: unknown) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });

    it('should allow manager to retrieve any document', async () => {
      const sample = createSampleDocument({ uploader_user_id: 'citoyen-uuid-1' });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const doc = await service.getDocumentById(sample.id, dummyManager);

      assert.strictEqual(doc.id, sample.id);
    });

    it('should allow owner citizen to retrieve their own document', async () => {
      const sample = createSampleDocument({ uploader_user_id: dummyCitoyen.sub });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const doc = await service.getDocumentById(sample.id, dummyCitoyen);

      assert.strictEqual(doc.id, sample.id);
    });

    it('should throw ForbiddenError if a citizen tries to retrieve another citizen document', async () => {
      const sample = createSampleDocument({ uploader_user_id: dummyCitoyen.sub });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () => service.getDocumentById(sample.id, otherCitoyen),
        (err: unknown) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });
  });

  describe('updateVerificationStatus', () => {
    it('should throw ForbiddenError if user is not a manager or admin', async () => {
      const service = new DocumentsService({} as IDocumentsRepository);

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            'doc-uuid-1',
            { statut_verification: 'VALIDE' },
            dummyCitoyen,
          ),
        (err: unknown) => {
          assert(err instanceof ForbiddenError);
          return true;
        },
      );
    });

    it('should throw NotFoundError if document does not exist', async () => {
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => null,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            'doc-uuid-1',
            { statut_verification: 'VALIDE' },
            dummyManager,
          ),
        (err: unknown) => {
          assert(err instanceof NotFoundError);
          return true;
        },
      );
    });

    it('should throw ValidationError if document is already PURGE', async () => {
      const sample = createSampleDocument({ statut_verification: 'PURGE' });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            sample.id,
            { statut_verification: 'VALIDE' },
            dummyManager,
          ),
        (err: unknown) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('purgé'));
          return true;
        },
      );
    });

    it('should allow manager to validate document (NON_VERIFIE -> VALIDE)', async () => {
      const initial = createSampleDocument({ statut_verification: 'NON_VERIFIE' });
      const updated = createSampleDocument({ statut_verification: 'VALIDE' });

      let capturedStatut: string | undefined;
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => initial,
        updateVerificationStatus: async (id, statut) => {
          capturedStatut = statut;
          return updated;
        },
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const res = await service.updateVerificationStatus(
        initial.id,
        { statut_verification: 'VALIDE' },
        dummyManager,
      );

      assert.strictEqual(capturedStatut, 'VALIDE');
      assert.strictEqual(res.statut_verification, 'VALIDE');
    });

    it('should allow administrator to reject document (NON_VERIFIE -> REJETE) with reason', async () => {
      const initial = createSampleDocument({ statut_verification: 'NON_VERIFIE' });
      const updated = createSampleDocument({
        statut_verification: 'REJETE',
        metadata: { motif_rejet: 'Document illisible' },
      });

      let capturedStatut: string | undefined;
      let capturedMotif: string | null | undefined;
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => initial,
        updateVerificationStatus: async (id, statut, motif) => {
          capturedStatut = statut;
          capturedMotif = motif;
          return updated;
        },
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);
      const res = await service.updateVerificationStatus(
        initial.id,
        { statut_verification: 'REJETE', motif_rejet: 'Document illisible' },
        dummyAdmin,
      );

      assert.strictEqual(capturedStatut, 'REJETE');
      assert.strictEqual(capturedMotif, 'Document illisible');
      assert.strictEqual(res.statut_verification, 'REJETE');
    });

    it('should throw ForbiddenError if a CITOYEN tries to PURGE a document', async () => {
      const sample = createSampleDocument({ statut_verification: 'NON_VERIFIE' });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            sample.id,
            { statut_verification: 'PURGE', motif_rejet: 'Droit à l effacement' },
            dummyCitoyen,
          ),
        (err: unknown) => {
          assert(err instanceof ForbiddenError);
          assert(err.message.includes('administrateurs'));
          return true;
        },
      );
    });

    it('should throw ForbiddenError if a GESTIONNAIRE tries to PURGE a document (exclusive to ADMINISTRATEUR)', async () => {
      const sample = createSampleDocument({ statut_verification: 'VALIDE' });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            sample.id,
            { statut_verification: 'PURGE', motif_rejet: 'Purge demandée par usager' },
            dummyManager,
          ),
        (err: unknown) => {
          assert(err instanceof ForbiddenError);
          assert(err.message.includes('administrateurs'));
          return true;
        },
      );
    });

    it('should throw ValidationError if an ADMINISTRATEUR tries to PURGE without a motif', async () => {
      const sample = createSampleDocument({ statut_verification: 'NON_VERIFIE' });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            sample.id,
            { statut_verification: 'PURGE', motif_rejet: '   ' },
            dummyAdmin,
          ),
        (err: unknown) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('motif est obligatoire'));
          return true;
        },
      );
    });

    it('should strictly enforce irreversibility: cannot change status of an already PURGE document even as ADMINISTRATEUR', async () => {
      const sample = createSampleDocument({ statut_verification: 'PURGE', storage_uri: '' });
      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => sample,
      };

      const service = new DocumentsService(mockRepo as IDocumentsRepository);

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            sample.id,
            { statut_verification: 'VALIDE' },
            dummyAdmin,
          ),
        (err: unknown) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('purgé'));
          return true;
        },
      );

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            sample.id,
            { statut_verification: 'PURGE', motif_rejet: 'Nouvelle tentative' },
            dummyAdmin,
          ),
        (err: unknown) => {
          assert(err instanceof ValidationError);
          assert(err.message.includes('purgé'));
          return true;
        },
      );
    });

    it('should physically delete the file via storage before updating database to PURGE with cleared storage_uri', async () => {
      const initial = createSampleDocument({
        statut_verification: 'VALIDE',
        storage_uri: 'local://documents/2026/justif_123.pdf',
      });
      const updated = createSampleDocument({
        statut_verification: 'PURGE',
        storage_uri: '',
        metadata: {
          motif_purge: 'Demande effacement RGPD',
          motif_rejet: 'Demande effacement RGPD',
        },
      });

      let deletedUri: string | undefined;
      let dbUpdated = false;

      const mockStorage: Partial<IDocumentStorage> = {
        deleteFile: async (uri: string) => {
          deletedUri = uri;
        },
      };

      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => initial,
        updateVerificationStatus: async (id, statut, motif) => {
          dbUpdated = true;
          assert.strictEqual(
            deletedUri,
            initial.storage_uri,
            'Physical deletion must occur before DB update',
          );
          assert.strictEqual(statut, 'PURGE');
          assert.strictEqual(motif, 'Demande effacement RGPD');
          return updated;
        },
      };

      const service = new DocumentsService(
        mockRepo as IDocumentsRepository,
        () => mockStorage as IDocumentStorage,
      );

      const res = await service.updateVerificationStatus(
        initial.id,
        { statut_verification: 'PURGE', motif_rejet: 'Demande effacement RGPD' },
        dummyAdmin,
      );

      assert.strictEqual(deletedUri, 'local://documents/2026/justif_123.pdf');
      assert.strictEqual(dbUpdated, true);
      assert.strictEqual(res.statut_verification, 'PURGE');
      assert.strictEqual(res.storage_uri, '');
    });

    it('should abort and NOT update database if physical file deletion fails with unexpected error', async () => {
      const initial = createSampleDocument({
        statut_verification: 'VALIDE',
        storage_uri: 'gs://publiloc-documents/important.pdf',
      });

      let dbUpdateCalled = false;
      const storageError = new Error('I/O Error: Permission Denied on disk');

      const mockStorage: Partial<IDocumentStorage> = {
        deleteFile: async () => {
          throw storageError;
        },
      };

      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => initial,
        updateVerificationStatus: async () => {
          dbUpdateCalled = true;
          return initial;
        },
      };

      const service = new DocumentsService(
        mockRepo as IDocumentsRepository,
        () => mockStorage as IDocumentStorage,
      );

      await assert.rejects(
        async () =>
          service.updateVerificationStatus(
            initial.id,
            { statut_verification: 'PURGE', motif_rejet: 'Purge automatique' },
            dummyAdmin,
          ),
        (err: unknown) => {
          assert.strictEqual(err, storageError);
          return true;
        },
      );

      assert.strictEqual(
        dbUpdateCalled,
        false,
        'Database must not be updated if physical deletion failed',
      );
    });

    it('should proceed with database purge if physical file is already absent (ENOENT / 404)', async () => {
      const initial = createSampleDocument({
        statut_verification: 'VALIDE',
        storage_uri: 'local://documents/absent.pdf',
      });
      const updated = createSampleDocument({
        statut_verification: 'PURGE',
        storage_uri: '',
      });

      let dbUpdateCalled = false;
      const enoentError = new Error('ENOENT: no such file or directory');
      (enoentError as any).code = 'ENOENT';

      const mockStorage: Partial<IDocumentStorage> = {
        deleteFile: async () => {
          throw enoentError;
        },
      };

      const mockRepo: Partial<IDocumentsRepository> = {
        findById: async () => initial,
        updateVerificationStatus: async (id, statut, motif) => {
          dbUpdateCalled = true;
          return updated;
        },
      };

      const service = new DocumentsService(
        mockRepo as IDocumentsRepository,
        () => mockStorage as IDocumentStorage,
      );

      const res = await service.updateVerificationStatus(
        initial.id,
        { statut_verification: 'PURGE', motif_rejet: 'Purge fichier orphelin' },
        dummyAdmin,
      );

      assert.strictEqual(
        dbUpdateCalled,
        true,
        'Database must be updated if file is already absent',
      );
      assert.strictEqual(res.statut_verification, 'PURGE');
      assert.strictEqual(res.storage_uri, '');
    });
  });
});
