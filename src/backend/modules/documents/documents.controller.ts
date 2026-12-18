/**
 * =============================================================================
 * PubliLoc — Module Documents & Pièces Justificatives (Contrôleur API)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - GET /api/documents : consultation filtrée par type et uploader_user_id
 * - POST /api/documents : enregistrement des métadonnées d'un document
 * - GET /api/documents/:id : consultation d'un document par son identifiant
 * - PATCH /api/documents/:id : validation/rejet réservé aux GESTIONNAIRE et ADMINISTRATEUR
 * =============================================================================
 */

import { NextRequest, NextResponse } from 'next/server';
import { DocumentsService, documentsService } from './documents.service';
import {
  createDocumentSchema,
  documentQuerySchema,
  updateDocumentVerificationStatusSchema,
  documentIdSchema,
  rawDocumentQuerySchema,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
} from './documents.schemas';
import { requireAuth, requireGestionnaire } from '../../middlewares/auth.middleware';
import {
  validateRequestBody,
  validateQueryParams,
  validateInput,
} from '../../middlewares/validation.middleware';
import {
  getOrCreateCorrelationId,
  withCorrelationHeader,
} from '../../middlewares/correlation.middleware';
import { handleControllerError } from '../../middlewares/error.middleware';
import { HttpStatus } from '../../errors/http-status';
import { ValidationError, AppError, NotFoundError } from '../../errors/app-error';
import { IDocumentStorage, getDocumentStorage } from '../../services/storage';
import { logger } from '../../utils/logger';
import { ImageCompressionService, imageCompressionService } from './image-compression.service';
import {
  IAntiVirusScanner,
  getAntiVirusScanner,
  AntiVirusInfectedError,
} from '../../services/antivirus';

type RouteContext = {
  params: Promise<{ id?: string }> | { id?: string };
};

export class DocumentsController {
  private getStorage: () => IDocumentStorage;
  private imageCompressor: ImageCompressionService;
  private antivirusScanner: IAntiVirusScanner;

  constructor(
    private service: DocumentsService = documentsService,
    storage?: IDocumentStorage | (() => IDocumentStorage),
    imageCompressor?: ImageCompressionService,
    antivirusScanner?: IAntiVirusScanner,
  ) {
    if (!storage) {
      this.getStorage = () => getDocumentStorage();
    } else if (typeof storage === 'function') {
      this.getStorage = storage;
    } else {
      this.getStorage = () => storage;
    }
    this.imageCompressor = imageCompressor ?? imageCompressionService;
    this.antivirusScanner = antivirusScanner ?? getAntiVirusScanner();
  }

  /**
   * GET /api/documents
   * Consultation des documents filtrables par type et uploader_user_id
   */
  async getDocuments(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const queryParams = validateQueryParams(req.url, documentQuerySchema);

      const filters = {
        type: queryParams.type,
        uploader_user_id: queryParams.uploader_user_id,
        statut_verification: queryParams.statut_verification,
        search: queryParams.search,
      };

      const documents = await this.service.listDocuments(filters, user, { correlationId });

      const response = NextResponse.json({
        success: true,
        data: documents,
        meta: {
          total: documents.length,
        },
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'DocumentsController.getDocuments');
    }
  }

  /**
   * POST /api/documents
   * Enregistrement des métadonnées d'un document déjà stocké
   */
  async createDocument(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const input = await validateRequestBody(req, createDocumentSchema);

      const document = await this.service.createDocument(input, user, { correlationId });

      const response = NextResponse.json(
        {
          success: true,
          data: document,
        },
        { status: HttpStatus.CREATED },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'DocumentsController.createDocument');
    }
  }

  /**
   * GET /api/documents/:id
   * Récupération d'un document par son identifiant
   */
  async getDocumentById(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const { id } = validateInput(documentIdSchema, { id: resolvedParams?.id });

      const document = await this.service.getDocumentById(id, user, { correlationId });

      const response = NextResponse.json({
        success: true,
        data: document,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'DocumentsController.getDocumentById');
    }
  }

  /**
   * PATCH /api/documents/:id
   * Mise à jour du statut de vérification (NON_VERIFIE -> VALIDE ou REJETE)
   * Réservé aux rôles GESTIONNAIRE et ADMINISTRATEUR
   */
  async updateDocumentVerificationStatus(
    req: NextRequest,
    context: RouteContext,
  ): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireGestionnaire(req);
      const resolvedParams = await context.params;
      const { id } = validateInput(documentIdSchema, { id: resolvedParams?.id });

      const input = await validateRequestBody(req, updateDocumentVerificationStatusSchema);

      const updated = await this.service.updateVerificationStatus(id, input, user, {
        correlationId,
      });

      const response = NextResponse.json({
        success: true,
        data: updated,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(
        error,
        correlationId,
        'DocumentsController.updateDocumentVerificationStatus',
      );
    }
  }

  /**
   * POST /api/documents/upload
   * Téléversement physique d'un document (multipart/form-data) vers le stockage,
   * calcul de l'empreinte SHA-256 et enregistrement des métadonnées
   */
  async uploadDocument(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);

      const formData = await req.formData();
      const fileEntry = formData.get('file') ?? formData.get('document');

      if (!fileEntry || !(fileEntry instanceof File)) {
        throw new ValidationError(
          'Fichier manquant dans le formulaire (champ "file" ou "document" attendu).',
        );
      }

      const arrayBuffer = await fileEntry.arrayBuffer();
      let buffer: Buffer = Buffer.from(arrayBuffer);

      if (buffer.length === 0) {
        throw new ValidationError('Le fichier envoyé est vide.');
      }

      // Plafond global pour tout fichier (PDF notamment, 10 Mo)
      if (buffer.length > MAX_DOCUMENT_FILE_SIZE_BYTES) {
        throw new ValidationError(
          `La taille du fichier (${(buffer.length / (1024 * 1024)).toFixed(2)} Mo) dépasse le plafond maximal autorisé de 10 Mo.`,
        );
      }

      const type = formData.get('type');
      const reference = formData.get('reference');
      const nomFichier = formData.get('nom_fichier') || fileEntry.name;
      let mimeType = fileEntry.type || 'application/octet-stream';

      // Compression à la volée pour toute image dépassant le seuil de 2 Mo
      const compressionResult = await this.imageCompressor.compressIfNeeded(
        buffer,
        mimeType,
        String(nomFichier),
        { correlationId },
      );
      buffer = compressionResult.buffer;
      mimeType = compressionResult.mimeType;

      if (buffer.length > MAX_DOCUMENT_FILE_SIZE_BYTES) {
        throw new ValidationError(
          `La taille du fichier après traitement (${(buffer.length / (1024 * 1024)).toFixed(2)} Mo) dépasse le plafond maximal autorisé de 10 Mo.`,
        );
      }

      let parsedMetadata: Record<string, unknown> = {};
      const metadataRaw = formData.get('metadata');
      if (typeof metadataRaw === 'string' && metadataRaw.trim() !== '') {
        try {
          parsedMetadata = JSON.parse(metadataRaw);
        } catch {
          throw new ValidationError('Le champ metadata doit être un JSON valide.');
        }
      }

      // Analyse antivirus obligatoire avant écriture définitive sur IDocumentStorage
      const scanResult = await this.antivirusScanner.scan(buffer, {
        filename: String(nomFichier),
        mimeType,
        correlationId,
      });

      if (!scanResult.isClean) {
        logger.warn('Téléversement refusé : fichier infecté par un logiciel malveillant', {
          context: 'DocumentsController.uploadDocument',
          correlationId,
          meta: {
            filename: String(nomFichier),
            virusName: scanResult.virusName,
            scanner: scanResult.scanner,
          },
        });
        throw new AntiVirusInfectedError(scanResult.virusName);
      }

      // Transfert physique vers l'infrastructure de stockage active via le sélecteur
      const storage = this.getStorage();
      const uploadResult = await storage.uploadFile(buffer, {
        filename: String(nomFichier),
        mimeType,
        userId: user.sub,
        documentType: type ? String(type) : null,
      });

      let document;
      try {
        // Validation stricte des métadonnées avec le schéma existant sans duplication
        const validatedInput = validateInput(createDocumentSchema, {
          type,
          reference: reference ? String(reference) : undefined,
          nom_fichier: String(nomFichier),
          mime_type: mimeType,
          taille_octets: buffer.length,
          checksum_sha256: uploadResult.checksumSha256,
          storage_uri: uploadResult.storageUri,
          uploader_user_id: user.sub,
          metadata: parsedMetadata,
        });

        // Enregistrement des métadonnées via le service existant
        document = await this.service.createDocument(validatedInput, user, {
          correlationId,
        });
      } catch (serviceError: unknown) {
        // Nettoyage immédiat du fichier orphelin en cas d'échec d'enregistrement des métadonnées
        try {
          await storage.deleteFile(uploadResult.storageUri);
          logger.info(
            'Nettoyage du fichier physique orphelin effectué suite à un échec d’enregistrement',
            {
              context: 'DocumentsController.uploadDocument',
              correlationId,
              meta: { storageUri: uploadResult.storageUri },
            },
          );
        } catch (cleanupError: unknown) {
          logger.warn(
            'Échec du nettoyage du fichier physique orphelin après échec de createDocument',
            {
              context: 'DocumentsController.uploadDocument',
              correlationId,
              meta: { storageUri: uploadResult.storageUri, error: cleanupError },
            },
          );
        }
        throw serviceError;
      }

      const response = NextResponse.json(
        {
          success: true,
          data: document,
        },
        { status: HttpStatus.CREATED },
      );

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'DocumentsController.uploadDocument');
    }
  }

  /**
   * GET /api/documents/:id/download
   * Vérifie les droits d'accès au document puis redirige si mode === 'redirect'
   * ou sert le fichier via l'application si mode === 'proxy'.
   */
  async downloadDocument(req: NextRequest, context: RouteContext): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);
      const resolvedParams = await context.params;
      const { id } = validateInput(documentIdSchema, { id: resolvedParams?.id });

      // Contrôle d'accès RBAC identique à getDocumentById dans documents.service.ts
      const document = await this.service.getDocumentById(id, user, { correlationId });

      if (document.statut_verification === 'PURGE' || !document.storage_uri) {
        throw new NotFoundError(
          'Le fichier associé à ce document a été purgé conformément au RGPD.',
        );
      }

      // Obtention des informations de téléchargement via le sélecteur de stockage actif
      const storage = this.getStorage();
      const downloadInfo = await storage.getDownloadUrl(document.storage_uri, 900);

      // Si le fournisseur supporte des URLs externes signées (redirection directe)
      if (downloadInfo.mode === 'redirect') {
        const destination =
          downloadInfo.url.startsWith('http://') || downloadInfo.url.startsWith('https://')
            ? new URL(downloadInfo.url)
            : new URL(downloadInfo.url, req.url);

        return NextResponse.redirect(destination, 307);
      }

      // Si le mode est 'proxy' (stockage local ou sur site sans URL signée native) :
      // l'application sert directement le fichier en flux binaire sécurisé
      let fileBuffer: Buffer;
      if (typeof storage.readFile === 'function') {
        fileBuffer = await storage.readFile(document.storage_uri);
      } else {
        const internalUrl = new URL(downloadInfo.url, req.url);
        const res = await fetch(internalUrl);
        if (!res.ok) {
          throw new AppError(
            'Impossible de récupérer le document via le mandataire interne.',
            HttpStatus.INTERNAL_SERVER_ERROR,
            'PROXY_FETCH_FAILED',
          );
        }
        const ab = await res.arrayBuffer();
        fileBuffer = Buffer.from(ab);
      }

      const filename = document.nom_fichier || 'document';
      const encodedFilename = encodeURIComponent(filename);
      const headers = new Headers();
      headers.set('Content-Type', document.mime_type || 'application/octet-stream');
      headers.set('Content-Length', String(fileBuffer.length));
      headers.set(
        'Content-Disposition',
        `inline; filename="${filename.replace(/"/g, '_')}"; filename*=UTF-8''${encodedFilename}`,
      );
      headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');

      const response = new NextResponse(new Uint8Array(fileBuffer), {
        status: HttpStatus.OK,
        headers,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'DocumentsController.downloadDocument');
    }
  }

  /**
   * GET /api/documents/raw?uri=<storageUri>
   * Sert le flux binaire d'un document stocké en mode proxy.
   * Vérifie l'authentification et applique le même contrôle RBAC que downloadDocument
   * en vérifiant la correspondance avec un document autorisé en base de données.
   */
  async getRawDocument(req: NextRequest): Promise<NextResponse> {
    const correlationId = getOrCreateCorrelationId(req);

    try {
      const user = requireAuth(req);

      const url = new URL(req.url);
      const rawUri = url.searchParams.get('uri');

      const { uri } = validateInput(rawDocumentQuerySchema, { uri: rawUri });

      // Contrôle d'accès RBAC : récupère le document associé au storageUri et vérifie les droits
      const document = await this.service.getDocumentByStorageUri(uri, user, {
        correlationId,
      });

      if (document.statut_verification === 'PURGE' || !document.storage_uri) {
        throw new NotFoundError(
          'Le fichier associé à ce document a été purgé conformément au RGPD.',
        );
      }

      // Lecture du fichier via l'implémentation de stockage active
      const storage = this.getStorage();
      let fileBuffer: Buffer;

      if (typeof storage.readFile === 'function') {
        fileBuffer = await storage.readFile(document.storage_uri);
      } else {
        throw new AppError(
          'Le fournisseur de stockage actif ne permet pas la lecture binaire directe.',
          HttpStatus.NOT_IMPLEMENTED,
          'STORAGE_READ_NOT_SUPPORTED',
        );
      }

      const filename = document.nom_fichier || 'document';
      const encodedFilename = encodeURIComponent(filename);
      const headers = new Headers();
      headers.set('Content-Type', document.mime_type || 'application/octet-stream');
      headers.set('Content-Length', String(fileBuffer.length));
      headers.set(
        'Content-Disposition',
        `inline; filename="${filename.replace(/"/g, '_')}"; filename*=UTF-8''${encodedFilename}`,
      );
      headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate');

      const response = new NextResponse(new Uint8Array(fileBuffer), {
        status: HttpStatus.OK,
        headers,
      });

      return withCorrelationHeader(response, correlationId);
    } catch (error: unknown) {
      return handleControllerError(error, correlationId, 'DocumentsController.getRawDocument');
    }
  }
}

export const documentsController = new DocumentsController();
