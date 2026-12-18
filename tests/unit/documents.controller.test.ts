/**
 * =============================================================================
 * Tests Unitaires : DocumentsController (Upload & Download)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérification des endpoints d'upload et de download sécurisés :
 * - Téléversement multipart/form-data via l'abstraction de stockage
 * - Redirection HTTP 307 quand le mode est 'redirect'
 * - Restitution binaire par l'application quand le mode est 'proxy'
 * - Contrôles de validation et de sécurité d'accès (RBAC)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { randomUUID, createHash } from 'crypto';
import sharp from 'sharp';
import { NextRequest } from 'next/server';
import { DocumentsController } from '../../src/backend/modules/documents/documents.controller';
import { DocumentsService } from '../../src/backend/modules/documents/documents.service';
import {
  IDocumentStorage,
  UploadResult,
  UploadFileMetadata,
  DownloadUrlResult,
} from '../../src/backend/services/storage';
import { HttpStatus } from '../../src/backend/errors/http-status';
import { ConflictError, ForbiddenError, ValidationError } from '../../src/backend/errors/app-error';
import { authService } from '../../src/backend/modules/auth/auth.service';
import {
  setAntiVirusScannerInstance,
  IAntiVirusScanner,
  AntiVirusUnavailableError,
} from '../../src/backend/services/antivirus';

const defaultCleanScanner: IAntiVirusScanner = {
  scan: async () => ({ isClean: true, scanner: 'TestMockScanner' }),
};
setAntiVirusScannerInstance(defaultCleanScanner);

const validUserId = randomUUID();

const mockUser = {
  sub: validUserId,
  email: 'citoyen@publiloc.fr',
  role: 'CITOYEN' as const,
  statut: 'ACTIF' as const,
  profileType: 'PARTICULIER_RESIDENT' as const,
};

function createAuthHeader(user = mockUser): string {
  const { token } = authService.generateToken(user);
  return `Bearer ${token}`;
}

describe('DocumentsController Unit Tests', () => {
  const validDocId = randomUUID();

  describe('uploadDocument', () => {
    it('devrait transférer le fichier via le stockage actif et enregistrer les métadonnées', async () => {
      let storageUploaded = false;
      let recordedInput: any = null;

      const mockStorage: IDocumentStorage = {
        async uploadFile(buffer: Buffer, metadata: UploadFileMetadata): Promise<UploadResult> {
          storageUploaded = true;
          return {
            storageUri: 'local://documents/2026-09/mock-id.pdf',
            checksumSha256: 'mocksha256hash1234567890abcdef',
          };
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          return { url: '/api/documents/raw?uri=test', mode: 'proxy' };
        },
        async deleteFile(): Promise<void> {},
      };

      const mockService = {
        async createDocument(input: any) {
          recordedInput = input;
          return {
            id: validDocId,
            ...input,
            statut_verification: 'NON_VERIFIE',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const formData = new FormData();
      const file = new File(['Contenu du fichier PDF de test'], 'justificatif.pdf', {
        type: 'application/pdf',
      });
      formData.set('file', file);
      formData.set('type', 'JUSTIFICATIF_DOMICILE');
      formData.set('nom_fichier', 'justificatif_domicile.pdf');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.CREATED);

      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.id, validDocId);
      assert.strictEqual(storageUploaded, true);
      assert.strictEqual(recordedInput.storage_uri, 'local://documents/2026-09/mock-id.pdf');
      assert.strictEqual(recordedInput.checksum_sha256, 'mocksha256hash1234567890abcdef');
    });

    it('devrait rejeter la requête si aucun fichier n’est fourni dans le formulaire', async () => {
      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({ url: '', mode: 'proxy' }),
        deleteFile: async () => {},
      };
      const mockService = {} as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);
      const formData = new FormData();
      formData.set('type', 'CONVENTION');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.UNPROCESSABLE_ENTITY);
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.ok(body.error.message.includes('Fichier manquant'));
    });

    it('devrait supprimer le fichier physique orphelin si l’enregistrement en base de données échoue', async () => {
      let deletedUri: string | null = null;

      const mockStorage: IDocumentStorage = {
        async uploadFile(): Promise<UploadResult> {
          return {
            storageUri: 'local://documents/2026-09/orphan-test.pdf',
            checksumSha256: 'sha256orphan123',
          };
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          return { url: '', mode: 'proxy' };
        },
        async deleteFile(uri: string): Promise<void> {
          deletedUri = uri;
        },
      };

      const mockService = {
        async createDocument() {
          throw new ConflictError('La référence document existe déjà en base');
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const formData = new FormData();
      formData.set('file', new File(['binaire orphelin'], 'test.pdf', { type: 'application/pdf' }));
      formData.set('type', 'CONVENTION');
      formData.set('nom_fichier', 'test.pdf');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.CONFLICT);
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.ok(body.error.message.includes('existe déjà'));
      assert.strictEqual(deletedUri, 'local://documents/2026-09/orphan-test.pdf');
    });

    it('ne devrait pas masquer l’erreur d’enregistrement d’origine si la suppression du fichier orphelin échoue', async () => {
      const mockStorage: IDocumentStorage = {
        async uploadFile(): Promise<UploadResult> {
          return {
            storageUri: 'local://documents/2026-09/orphan-fail.pdf',
            checksumSha256: 'sha256orphanfail',
          };
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          return { url: '', mode: 'proxy' };
        },
        async deleteFile(): Promise<void> {
          throw new Error('Disque en lecture seule / suppression impossible');
        },
      };

      const mockService = {
        async createDocument() {
          throw new ConflictError('Erreur métier initiale');
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const formData = new FormData();
      formData.set('file', new File(['binaire'], 'test.pdf', { type: 'application/pdf' }));
      formData.set('type', 'CONVENTION');
      formData.set('nom_fichier', 'test.pdf');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.CONFLICT);
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.ok(body.error.message.includes('Erreur métier initiale'));
    });

    it('devrait compresser à la volée une image > 2 Mo et synchroniser métadonnées et stockage sur le buffer compressé', async () => {
      // Générer une image JPEG > 2 Mo
      const raw = Buffer.alloc(2400 * 1800 * 3);
      for (let i = 0; i < raw.length; i += 3) {
        raw[i] = (i * 7) % 256;
        raw[i + 1] = (i * 19) % 256;
        raw[i + 2] = (i * 37) % 256;
      }
      const bigJpegBuffer = await sharp(raw, {
        raw: { width: 2400, height: 1800, channels: 3 },
      })
        .jpeg({ quality: 95 })
        .toBuffer();

      assert.ok(
        bigJpegBuffer.length > 2 * 1024 * 1024,
        `Taille initiale ${bigJpegBuffer.length} doit être > 2 Mo`,
      );

      let storedBuffer: Buffer | null = null;
      let recordedInput: any = null;

      const mockStorage: IDocumentStorage = {
        async uploadFile(buffer: Buffer, metadata: UploadFileMetadata): Promise<UploadResult> {
          storedBuffer = buffer;
          const hash = createHash('sha256').update(buffer).digest('hex');
          return {
            storageUri: 'local://documents/2026-09/photo_salle.jpg',
            checksumSha256: hash,
          };
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          return { url: '/api/documents/raw?uri=test', mode: 'proxy' };
        },
        async deleteFile(): Promise<void> {},
      };

      const mockService = {
        async createDocument(input: any) {
          recordedInput = input;
          return {
            id: validDocId,
            ...input,
            statut_verification: 'NON_VERIFIE',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const formData = new FormData();
      const file = new File([bigJpegBuffer], 'photo_salle_grande.jpg', {
        type: 'image/jpeg',
      });
      formData.set('file', file);
      formData.set('type', 'PHOTO_SALLE');
      formData.set('nom_fichier', 'photo_salle_grande.jpg');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.CREATED);

      // Vérification que le buffer physique stocké a été réduit sous 2 Mo
      assert.ok(storedBuffer !== null);
      const storedBuf = storedBuffer as Buffer;
      assert.ok(
        storedBuf.length <= 2 * 1024 * 1024,
        `Taille physique ${storedBuf.length} doit être <= 2 Mo`,
      );
      assert.ok(
        storedBuf.length < bigJpegBuffer.length,
        'La taille physique doit être inférieure à l’original',
      );

      // Vérification de la fidélité des métadonnées
      assert.strictEqual(recordedInput.taille_octets, storedBuf.length);
      const expectedHash = createHash('sha256').update(storedBuf).digest('hex');
      assert.strictEqual(recordedInput.checksum_sha256, expectedHash);
      assert.strictEqual(recordedInput.type, 'PHOTO_SALLE');
      assert.strictEqual(recordedInput.mime_type, 'image/jpeg');
    });

    it('devrait renvoyer HTTP 422 si une image dépasse 2 Mo et ne peut pas être compressée raisonnablement', async () => {
      // Mock d'un compresseur qui rejette pour cause de dégradation excessive
      const mockCompressor = {
        isImage: () => true,
        compressIfNeeded: async () => {
          throw new ValidationError(
            "L'image dépasse la limite de 2 Mo et ne peut pas être compressée sous ce seuil sans dégradation excessive de sa lisibilité ou de ses dimensions (inutilisable comme pièce justificative ou preuve).",
          );
        },
      } as any;

      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({ url: '', mode: 'proxy' }),
        deleteFile: async () => {},
      };

      const mockService = {} as DocumentsService;
      const controller = new DocumentsController(mockService, mockStorage, mockCompressor);

      const formData = new FormData();
      const file = new File([Buffer.alloc(3 * 1024 * 1024)], 'illisible.jpg', {
        type: 'image/jpeg',
      });
      formData.set('file', file);
      formData.set('type', 'PHOTO_ETAT_DES_LIEUX');
      formData.set('nom_fichier', 'illisible.jpg');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.UNPROCESSABLE_ENTITY);
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.match(body.error.message, /sans dégradation excessive/);
    });

    it('devrait accepter un fichier sain validé par le scanner antivirus et le stocker', async () => {
      let storageUploaded = false;
      let scanPerformed = false;

      const mockCleanScanner: IAntiVirusScanner = {
        async scan(buffer: Buffer) {
          scanPerformed = true;
          return {
            isClean: true,
            scanner: 'ClamAV',
          };
        },
      };

      const mockStorage: IDocumentStorage = {
        async uploadFile(): Promise<UploadResult> {
          storageUploaded = true;
          return {
            storageUri: 'local://documents/2026-10/clean-document.pdf',
            checksumSha256: 'sha256clean1234567890abcdef',
          };
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          return { url: '/api/documents/raw?uri=test', mode: 'proxy' };
        },
        deleteFile: async () => {},
      };

      const mockService = {
        async createDocument(input: any) {
          return {
            id: validDocId,
            ...input,
            statut_verification: 'NON_VERIFIE',
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(
        mockService,
        mockStorage,
        undefined,
        mockCleanScanner,
      );

      const formData = new FormData();
      formData.set(
        'file',
        new File(['Contenu d’un document PDF administratif valide'], 'contrat.pdf', {
          type: 'application/pdf',
        }),
      );
      formData.set('type', 'CONVENTION');
      formData.set('nom_fichier', 'contrat.pdf');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.CREATED);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(scanPerformed, true, 'Le scan antivirus doit avoir été exécuté');
      assert.strictEqual(storageUploaded, true, 'Le fichier sain doit être écrit sur le stockage');
    });

    it('devrait rejeter un fichier infecté (HTTP 422) sans jamais écrire sur le stockage définitif', async () => {
      let storageUploaded = false;

      const mockInfectedScanner: IAntiVirusScanner = {
        async scan() {
          return {
            isClean: false,
            virusName: 'Win.Trojan.Exploit-PDF-999',
            scanner: 'ClamAV',
          };
        },
      };

      const mockStorage: IDocumentStorage = {
        async uploadFile(): Promise<UploadResult> {
          storageUploaded = true;
          throw new Error('uploadFile ne doit JAMAIS être appelé pour un fichier infecté');
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          return { url: '', mode: 'proxy' };
        },
        deleteFile: async () => {},
      };

      const mockService = {
        async createDocument() {
          throw new Error('createDocument ne doit JAMAIS être appelé pour un fichier infecté');
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(
        mockService,
        mockStorage,
        undefined,
        mockInfectedScanner,
      );

      const formData = new FormData();
      formData.set(
        'file',
        new File(['%PDF-1.4 malveillant exploitable'], 'facture_piegee.pdf', {
          type: 'application/pdf',
        }),
      );
      formData.set('type', 'FACTURE');
      formData.set('nom_fichier', 'facture_piegee.pdf');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.UNPROCESSABLE_ENTITY); // HTTP 422
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
      assert.match(body.error.message, /malveillant ou infecté/);
      assert.match(body.error.message, /Win\.Trojan\.Exploit-PDF-999/);
      assert.strictEqual(
        storageUploaded,
        false,
        'Aucune écriture sur le stockage ne doit avoir lieu pour un fichier infecté',
      );
    });

    it('devrait appliquer une politique Fail-Closed (rejet prudent) si le service antivirus est indisponible', async () => {
      let storageUploaded = false;

      const mockUnavailableScanner: IAntiVirusScanner = {
        async scan() {
          throw new AntiVirusUnavailableError(
            "Le service d'analyse antivirus est temporairement indisponible. Par mesure de sécurité, le téléversement du document ne peut être validé.",
          );
        },
      };

      const mockStorage: IDocumentStorage = {
        async uploadFile(): Promise<UploadResult> {
          storageUploaded = true;
          throw new Error(
            'uploadFile ne doit JAMAIS être appelé en cas d’indisponibilité antivirus',
          );
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          return { url: '', mode: 'proxy' };
        },
        deleteFile: async () => {},
      };

      const mockService = {} as unknown as DocumentsService;

      const controller = new DocumentsController(
        mockService,
        mockStorage,
        undefined,
        mockUnavailableScanner,
      );

      const formData = new FormData();
      formData.set(
        'file',
        new File(['Contenu du fichier légitime'], 'piece_justificative.pdf', {
          type: 'application/pdf',
        }),
      );
      formData.set('type', 'JUSTIFICATIF_DOMICILE');
      formData.set('nom_fichier', 'piece_justificative.pdf');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.SERVICE_UNAVAILABLE); // HTTP 503
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.strictEqual(body.error.code, 'ANTIVIRUS_UNAVAILABLE');
      assert.match(
        body.error.message,
        /service d'analyse antivirus est temporairement indisponible/,
      );
      assert.match(body.error.message, /Par mesure de sécurité/);
      assert.strictEqual(
        storageUploaded,
        false,
        'Aucune écriture sur le stockage ne doit avoir lieu en cas d’indisponibilité du scanner',
      );
    });
  });

  describe('downloadDocument', () => {
    it('devrait rediriger (HTTP 307) quand le fournisseur retourne mode: "redirect"', async () => {
      const signedUrl = 'https://cloud-storage.provider.com/signed/doc-123.pdf';

      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({ url: signedUrl, mode: 'redirect' }),
        deleteFile: async () => {},
      };

      const mockService = {
        async getDocumentById(id: string) {
          return {
            id,
            storage_uri: 's3://bucket/doc-123.pdf',
            nom_fichier: 'doc.pdf',
            mime_type: 'application/pdf',
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const req = new NextRequest(`http://localhost:3000/api/documents/${validDocId}/download`, {
        headers: {
          authorization: createAuthHeader(),
        },
      });

      const res = await controller.downloadDocument(req, {
        params: Promise.resolve({ id: validDocId }),
      });

      assert.strictEqual(res.status, 307);
      assert.strictEqual(res.headers.get('location'), signedUrl);
    });

    it('devrait servir le fichier binaire par l’application quand le mode est "proxy"', async () => {
      const fileBytes = Buffer.from('Binaire du document local PubliLoc');

      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({
          url: `/api/documents/raw?uri=local://documents/${validDocId}.pdf`,
          mode: 'proxy',
        }),
        deleteFile: async () => {},
        readFile: async () => fileBytes,
      };

      const mockService = {
        async getDocumentById(id: string) {
          return {
            id,
            storage_uri: `local://documents/${validDocId}.pdf`,
            nom_fichier: 'contrat_location.pdf',
            mime_type: 'application/pdf',
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const req = new NextRequest(`http://localhost:3000/api/documents/${validDocId}/download`, {
        headers: {
          authorization: createAuthHeader(),
        },
      });

      const res = await controller.downloadDocument(req, {
        params: Promise.resolve({ id: validDocId }),
      });

      assert.strictEqual(res.status, HttpStatus.OK);
      assert.strictEqual(res.headers.get('content-type'), 'application/pdf');
      assert.strictEqual(res.headers.get('content-length'), String(fileBytes.length));
      assert.ok(res.headers.get('content-disposition')?.includes('contrat_location.pdf'));

      const arrayBuffer = await res.arrayBuffer();
      assert.deepStrictEqual(Buffer.from(arrayBuffer), fileBytes);
    });

    it('devrait renvoyer HTTP 404 si le document a été purgé conformément au RGPD', async () => {
      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({ url: '', mode: 'proxy' }),
        deleteFile: async () => {},
      };

      const mockService = {
        async getDocumentById(id: string) {
          return {
            id,
            statut_verification: 'PURGE',
            storage_uri: '',
            nom_fichier: 'contrat_purge.pdf',
            mime_type: 'application/pdf',
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const req = new NextRequest(`http://localhost:3000/api/documents/${validDocId}/download`, {
        headers: {
          authorization: createAuthHeader(),
        },
      });

      const res = await controller.downloadDocument(req, {
        params: Promise.resolve({ id: validDocId }),
      });

      assert.strictEqual(res.status, 404);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.ok(data.error?.message?.includes('purgé'));
    });
  });

  describe('getRawDocument (/api/documents/raw)', () => {
    it('devrait servir le fichier binaire quand l’usager a le droit d’accès (accepté)', async () => {
      const fileBytes = Buffer.from('Contenu binaire raw autorisé');
      const targetUri = `local://documents/2026-09/${validDocId}-piece.pdf`;

      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({ url: '', mode: 'proxy' }),
        deleteFile: async () => {},
        readFile: async (uri: string) => {
          assert.strictEqual(uri, targetUri);
          return fileBytes;
        },
      };

      const mockService = {
        async getDocumentByStorageUri(storageUri: string, user: any) {
          assert.strictEqual(storageUri, targetUri);
          assert.strictEqual(user.sub, validUserId);
          return {
            id: validDocId,
            storage_uri: targetUri,
            nom_fichier: 'justificatif_domicile.pdf',
            mime_type: 'application/pdf',
            uploader_user_id: validUserId,
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const req = new NextRequest(
        `http://localhost:3000/api/documents/raw?uri=${encodeURIComponent(targetUri)}`,
        {
          headers: {
            authorization: createAuthHeader(),
          },
        },
      );

      const res = await controller.getRawDocument(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      assert.strictEqual(res.headers.get('content-type'), 'application/pdf');
      assert.strictEqual(res.headers.get('content-length'), String(fileBytes.length));
      assert.strictEqual(
        res.headers.get('cache-control'),
        'private, no-cache, no-store, must-revalidate',
      );
      assert.ok(res.headers.get('content-disposition')?.includes('justificatif_domicile.pdf'));

      const arrayBuffer = await res.arrayBuffer();
      assert.deepStrictEqual(Buffer.from(arrayBuffer), fileBytes);
    });

    it('devrait refuser l’accès (HTTP 403) si l’usager tente d’accéder au document d’un tiers (refusé)', async () => {
      const foreignUri = 'local://documents/2026-09/autre-usager-secret.pdf';

      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({ url: '', mode: 'proxy' }),
        deleteFile: async () => {},
        readFile: async () => Buffer.from('secret'),
      };

      const mockService = {
        async getDocumentByStorageUri() {
          throw new ForbiddenError("Vous n'êtes pas autorisé à consulter ce document.");
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const req = new NextRequest(
        `http://localhost:3000/api/documents/raw?uri=${encodeURIComponent(foreignUri)}`,
        {
          headers: {
            authorization: createAuthHeader(),
          },
        },
      );

      const res = await controller.getRawDocument(req);
      assert.strictEqual(res.status, HttpStatus.FORBIDDEN);
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.ok(body.error.message.includes("n'êtes pas autorisé"));
    });

    it('devrait rejeter la requête si le paramètre uri est manquant (HTTP 422)', async () => {
      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({ url: '', mode: 'proxy' }),
        deleteFile: async () => {},
      };
      const mockService = {} as DocumentsService;
      const controller = new DocumentsController(mockService, mockStorage);

      const req = new NextRequest('http://localhost:3000/api/documents/raw', {
        headers: {
          authorization: createAuthHeader(),
        },
      });

      const res = await controller.getRawDocument(req);
      assert.strictEqual(res.status, HttpStatus.UNPROCESSABLE_ENTITY);
      const body = await res.json();
      assert.strictEqual(body.success, false);
    });

    it('devrait renvoyer HTTP 501 (STORAGE_READ_NOT_SUPPORTED) si le fournisseur de stockage ne supporte pas readFile', async () => {
      const targetUri = `gcs://documents/2026-09/${validDocId}-justificatif.pdf`;

      // Fournisseur sans méthode readFile (ex: mode redirect pur / stockage distant type GCS)
      const mockStorage: IDocumentStorage = {
        uploadFile: async () => ({ storageUri: '', checksumSha256: '' }),
        getDownloadUrl: async () => ({
          url: 'https://storage.googleapis.com/signed-url',
          mode: 'redirect',
        }),
        deleteFile: async () => {},
      };

      const mockService = {
        async getDocumentByStorageUri(storageUri: string, user: any) {
          assert.strictEqual(storageUri, targetUri);
          assert.strictEqual(user.sub, validUserId);
          return {
            id: validDocId,
            storage_uri: targetUri,
            nom_fichier: 'justificatif_domicile.pdf',
            mime_type: 'application/pdf',
            uploader_user_id: validUserId,
          };
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService, mockStorage);

      const req = new NextRequest(
        `http://localhost:3000/api/documents/raw?uri=${encodeURIComponent(targetUri)}`,
        {
          headers: {
            authorization: createAuthHeader(),
          },
        },
      );

      const res = await controller.getRawDocument(req);
      assert.strictEqual(res.status, HttpStatus.NOT_IMPLEMENTED);
      assert.strictEqual(res.status, 501);

      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.strictEqual(body.error.code, 'STORAGE_READ_NOT_SUPPORTED');
      assert.ok(body.error.message.includes('ne permet pas la lecture binaire directe'));
    });
  });

  describe('Plafond de taille et filtres snake_case', () => {
    it('devrait rejeter explicitement tout fichier dépassant le plafond maximal de 10 Mo', async () => {
      let storageCalled = false;
      const mockStorage: IDocumentStorage = {
        async uploadFile(): Promise<UploadResult> {
          storageCalled = true;
          return { storageUri: '', checksumSha256: '' };
        },
        async getDownloadUrl(): Promise<DownloadUrlResult> {
          throw new Error('Not implemented');
        },
        async deleteFile(): Promise<void> {},
      };

      const mockService = {} as unknown as DocumentsService;
      const controller = new DocumentsController(mockService, mockStorage);

      // Créer un buffer de 10.5 Mo
      const oversizedBuffer = Buffer.alloc(10.5 * 1024 * 1024);
      const formData = new FormData();
      formData.set(
        'file',
        new Blob([oversizedBuffer], { type: 'application/pdf' }),
        'grand_document.pdf',
      );
      formData.set('type', 'CONVENTION');
      formData.set('nom_fichier', 'grand_document.pdf');

      const req = new NextRequest('http://localhost:3000/api/documents/upload', {
        method: 'POST',
        headers: {
          authorization: createAuthHeader(),
        },
        body: formData,
      });

      const res = await controller.uploadDocument(req);
      assert.strictEqual(res.status, HttpStatus.UNPROCESSABLE_ENTITY);
      assert.strictEqual(
        storageCalled,
        false,
        'Le stockage ne doit pas être sollicité si la taille dépasse 10 Mo',
      );
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.ok(body.error.message.includes('10 Mo'));
    });

    it('devrait filtrer les documents en utilisant les paramètres en convention unifiée snake_case', async () => {
      let capturedFilters: any = null;
      const mockService = {
        async listDocuments(filters: any) {
          capturedFilters = filters;
          return [];
        },
      } as unknown as DocumentsService;

      const controller = new DocumentsController(mockService);
      const req = new NextRequest(
        `http://localhost:3000/api/documents?type=CONVENTION&uploader_user_id=${validUserId}&statut_verification=VALIDE&search=test`,
        {
          headers: {
            authorization: createAuthHeader(),
          },
        },
      );

      const res = await controller.getDocuments(req);
      assert.strictEqual(res.status, HttpStatus.OK);
      assert.deepStrictEqual(capturedFilters, {
        type: 'CONVENTION',
        uploader_user_id: validUserId,
        statut_verification: 'VALIDE',
        search: 'test',
      });
    });
  });
});
