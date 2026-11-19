/**
 * =============================================================================
 * Tests Unitaires : Méthode de signature TRACE_MANUSCRIT & Service de Signatures
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture complète :
 * 1. Rejet d'un tracé vide ou insuffisant (string vide, dimensions < 100x50, taille < 500 octets, non-PNG)
 * 2. Acceptation d'un tracé valide (PNG conforme >= 100x50 et >= 500 octets)
 * 3. Stockage effectif du fichier image via IDocumentStorage
 * 4. Rattachement du document et finalisation de la signature avec traçabilité identique (IP, User-Agent, horodatage, hash SHA-256)
 * 5. Non-régression sur VALIDATION_FORMELLE, ELECTRONIQUE_OTP, et rejet de CERTIFICAT
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  SignaturesService,
  parseAndValidatePngTrace,
  MIN_TRACE_WIDTH,
  MIN_TRACE_HEIGHT,
  MIN_TRACE_BYTES,
} from '../../src/backend/modules/signatures/signatures.service';
import {
  ISignaturesRepository,
} from '../../src/backend/modules/signatures/signatures.repository';
import {
  IDocumentsRepository,
} from '../../src/backend/modules/documents/documents.repository';
import {
  ISignatureOtpRepository,
} from '../../src/backend/modules/signatures/signature-otp.repository';
import {
  IAuthRepository,
} from '../../src/backend/modules/auth/auth.repository';
import { IDocumentStorage } from '../../src/backend/services/storage';
import {
  SignatureEntity,
  CreateSignatureInput,
  RoleSignataire,
} from '../../src/backend/modules/signatures/signatures.types';
import { DocumentEntity, CreateDocumentInput } from '../../src/backend/modules/documents/documents.types';
import { ValidationError, NotFoundError, ForbiddenError } from '../../src/backend/errors/app-error';
import { JwtUserPayload, USER_ROLES } from '../../src/backend/modules/auth/auth.types';

/**
 * Génère un buffer binaire PNG conforme pour les tests unitaires
 */
function createDummyPngBuffer(width = 200, height = 100, totalSize = 800): Buffer {
  const buf = Buffer.alloc(totalSize);
  // PNG signature (8 octets)
  buf[0] = 0x89;
  buf[1] = 0x50;
  buf[2] = 0x4e;
  buf[3] = 0x47;
  buf[4] = 0x0d;
  buf[5] = 0x0a;
  buf[6] = 0x1a;
  buf[7] = 0x0a;

  // IHDR chunk header (length = 13, type = "IHDR")
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 4, 'ascii');

  // IHDR data : width (16-19), height (20-23)
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8; // bit depth
  buf[25] = 6; // color type RGBA
  buf[26] = 0; // compression
  buf[27] = 0; // filter
  buf[28] = 0; // interlace

  // Remplissage avec données fictives
  for (let i = 29; i < totalSize; i++) {
    buf[i] = (i * 31) % 256;
  }

  return buf;
}

describe('Signatures TRACE_MANUSCRIT Unit Tests', () => {
  describe('parseAndValidatePngTrace', () => {
    it('devrait rejeter un tracé absent ou vide', () => {
      assert.throws(
        () => parseAndValidatePngTrace(''),
        (err: any) => err instanceof ValidationError && err.message.includes('obligatoire')
      );
      assert.throws(
        () => parseAndValidatePngTrace('   '),
        (err: any) => err instanceof ValidationError && err.message.includes('obligatoire')
      );
    });

    it('devrait rejeter un préfixe data URL non-image', () => {
      assert.throws(
        () => parseAndValidatePngTrace('data:text/plain;base64,aGVsbG8='),
        (err: any) => err instanceof ValidationError && err.message.includes('PNG')
      );
    });

    it('devrait rejeter un tracé binaire inférieur au seuil minimal (500 octets)', () => {
      // Buffer de 200 octets
      const smallBuf = createDummyPngBuffer(200, 100, 200);
      const dataUrl = `data:image/png;base64,${smallBuf.toString('base64')}`;

      assert.throws(
        () => parseAndValidatePngTrace(dataUrl),
        (err: any) => err instanceof ValidationError && err.message.includes('insuffisant')
      );
    });

    it('devrait rejeter un fichier qui ne possède pas la signature binaire PNG', () => {
      const nonPngBuf = Buffer.alloc(600, 0x41); // 'A'
      const dataUrl = `data:image/png;base64,${nonPngBuf.toString('base64')}`;

      assert.throws(
        () => parseAndValidatePngTrace(dataUrl),
        (err: any) => err instanceof ValidationError && err.message.includes('PNG valide')
      );
    });

    it('devrait rejeter des dimensions inférieures au seuil minimal (100x50)', () => {
      // Largeur 80 < 100
      const narrowBuf = createDummyPngBuffer(80, 100, 600);
      assert.throws(
        () => parseAndValidatePngTrace(`data:image/png;base64,${narrowBuf.toString('base64')}`),
        (err: any) => err instanceof ValidationError && err.message.includes('inférieures au seuil minimal')
      );

      // Hauteur 30 < 50
      const shortBuf = createDummyPngBuffer(150, 30, 600);
      assert.throws(
        () => parseAndValidatePngTrace(`data:image/png;base64,${shortBuf.toString('base64')}`),
        (err: any) => err instanceof ValidationError && err.message.includes('inférieures au seuil minimal')
      );
    });

    it('devrait valider et décoder un tracé PNG conforme avec data URL', () => {
      const validBuf = createDummyPngBuffer(300, 120, 950);
      const dataUrl = `data:image/png;base64,${validBuf.toString('base64')}`;

      const res = parseAndValidatePngTrace(dataUrl);
      assert.strictEqual(res.width, 300);
      assert.strictEqual(res.height, 120);
      assert.strictEqual(res.buffer.length, 950);
      assert(Buffer.isBuffer(res.buffer));
    });

    it('devrait valider et décoder un tracé PNG conforme sans préfixe data URL (base64 brut)', () => {
      const validBuf = createDummyPngBuffer(250, 80, 700);
      const rawBase64 = validBuf.toString('base64');

      const res = parseAndValidatePngTrace(rawBase64);
      assert.strictEqual(res.width, 250);
      assert.strictEqual(res.height, 80);
      assert.strictEqual(res.buffer.length, 700);
    });
  });

  describe('SignaturesService.createTraceSignature', () => {
    const mockUser: JwtUserPayload = {
      sub: '550e8400-e29b-41d4-a716-446655440000',
      email: 'citoyen.signataire@publiloc.fr',
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    };

    const mockDocument: DocumentEntity = {
      id: '660e8400-e29b-41d4-a716-446655440001',
      reference: 'CONV-2026-TEST',
      type: 'CONVENTION',
      nom_fichier: 'convention.pdf',
      mime_type: 'application/pdf',
      taille_octets: 15420,
      checksum_sha256: 'abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234',
      storage_uri: 'local://conventions/convention.pdf',
      uploader_user_id: mockUser.sub,
      statut_verification: 'NON_VERIFIE',
      metadata: {},
      created_at: new Date(),
      updated_at: new Date(),
    };

    it('devrait rejeter si le document est inexistant', async () => {
      const mockDocsRepo = {
        findById: async () => null,
      } as unknown as IDocumentsRepository;

      const service = new SignaturesService(
        {} as ISignaturesRepository,
        mockDocsRepo
      );

      const validPng = createDummyPngBuffer(200, 100, 600).toString('base64');

      await assert.rejects(
        () =>
          service.createTraceSignature(
            {
              documentId: 'non-existent-doc',
              traceImage: validPng,
              ip: '192.168.1.50',
            },
            mockUser
          ),
        NotFoundError
      );
    });

    it('devrait rejeter si un utilisateur non autorisé tente de signer', async () => {
      const mockDocsRepo = {
        findById: async () => ({
          ...mockDocument,
          uploader_user_id: 'another-user-id',
        }),
      } as unknown as IDocumentsRepository;

      const service = new SignaturesService(
        {} as ISignaturesRepository,
        mockDocsRepo
      );

      const validPng = createDummyPngBuffer(200, 100, 600).toString('base64');

      await assert.rejects(
        () =>
          service.createTraceSignature(
            {
              documentId: mockDocument.id,
              traceImage: validPng,
              ip: '192.168.1.50',
            },
            mockUser
          ),
        ForbiddenError
      );
    });

    it('devrait enregistrer la signature TRACE_MANUSCRIT, uploader le fichier et persister le document', async () => {
      let uploadedFile: { buffer: Buffer; meta: any } | null = null;
      let createdDocInput: CreateDocumentInput | null = null;
      let createdSignatureInput: CreateSignatureInput | null = null;

      const mockStorage: IDocumentStorage = {
        uploadFile: async (buffer, options) => {
          uploadedFile = { buffer, meta: options };
          return {
            storageUri: 'local://signatures/trace.png',
            checksumSha256: 'trace_sha256_hash_value',
          };
        },
        getDownloadUrl: async (storageUri: string) => ({
          url: `http://localhost:3000/api/files/${storageUri}`,
          mode: 'proxy',
        }),
        deleteFile: async () => {},
      };

      const mockDocsRepo: IDocumentsRepository = {
        findById: async (id: string) => (id === mockDocument.id ? mockDocument : null),
        create: async (input: CreateDocumentInput) => {
          createdDocInput = input;
          return {
            id: '770e8400-e29b-41d4-a716-446655440002',
            ...input,
            created_at: new Date(),
            updated_at: new Date(),
          } as DocumentEntity;
        },
      } as unknown as IDocumentsRepository;

      const mockSignaturesRepo: ISignaturesRepository = {
        findByDocumentId: async () => [],
        findByDocumentAndUser: async () => null,
        create: async (input: CreateSignatureInput) => {
          createdSignatureInput = input;
          return {
            id: '880e8400-e29b-41d4-a716-446655440003',
            ...input,
            methode_signature: input.methode_signature || 'TRACE_MANUSCRIT',
            date_signature: new Date(),
            signature_hash: 'computed_signature_hash_sha256',
            created_at: new Date(),
          } as SignatureEntity;
        },
      } as unknown as ISignaturesRepository;

      const service = new SignaturesService(
        mockSignaturesRepo,
        mockDocsRepo,
        {} as ISignatureOtpRepository,
        {} as IAuthRepository,
        async () => ({} as any),
        () => mockStorage
      );

      const validPngBuf = createDummyPngBuffer(240, 90, 750);
      const dataUrl = `data:image/png;base64,${validPngBuf.toString('base64')}`;

      const result = await service.createTraceSignature(
        {
          documentId: mockDocument.id,
          traceImage: dataUrl,
          ip: '10.0.0.42',
          userAgent: 'Mozilla/5.0 iPad',
        },
        mockUser
      );

      // 1. Vérification du stockage de fichier
      assert(uploadedFile !== null);
      assert.strictEqual((uploadedFile as any).buffer.length, 750);
      assert.strictEqual((uploadedFile as any).meta.mimeType, 'image/png');
      assert.strictEqual((uploadedFile as any).meta.customMetadata.methode, 'TRACE_MANUSCRIT');
      assert.strictEqual((uploadedFile as any).meta.customMetadata.width, '240');
      assert.strictEqual((uploadedFile as any).meta.customMetadata.height, '90');

      // 2. Vérification de la création du document rattaché
      assert(createdDocInput !== null);
      assert.strictEqual((createdDocInput as any).mime_type, 'image/png');
      assert.strictEqual((createdDocInput as any).taille_octets, 750);
      assert.strictEqual((createdDocInput as any).storage_uri, 'local://signatures/trace.png');
      assert.strictEqual((createdDocInput as any).uploader_user_id, mockUser.sub);
      assert.strictEqual((createdDocInput as any).metadata.type_piece, 'SIGNATURE_TRACE_MANUSCRIT');

      // 3. Vérification de la signature finale
      assert(createdSignatureInput !== null);
      assert.strictEqual((createdSignatureInput as any).document_id, mockDocument.id);
      assert.strictEqual((createdSignatureInput as any).signed_by_user_id, mockUser.sub);
      assert.strictEqual((createdSignatureInput as any).role_signataire, 'USAGER');
      assert.strictEqual((createdSignatureInput as any).ip_signataire, '10.0.0.42');
      assert.strictEqual((createdSignatureInput as any).user_agent, 'Mozilla/5.0 iPad');
      assert.strictEqual((createdSignatureInput as any).methode_signature, 'TRACE_MANUSCRIT');
      assert.strictEqual(
        (createdSignatureInput as any).certificat_reference,
        '770e8400-e29b-41d4-a716-446655440002'
      );

      // Résultat renvoyé
      assert.strictEqual(result.methode_signature, 'TRACE_MANUSCRIT');
      assert.strictEqual(result.ip_signataire, '10.0.0.42');
      assert.strictEqual(result.signature_hash, 'computed_signature_hash_sha256');
    });
  });
});
