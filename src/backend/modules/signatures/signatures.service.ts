/**
 * =============================================================================
 * PubliLoc — Module Signatures & Acquittements (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Règles métier et contrôles d'accès :
 * - Correspondance entre rôles de compte RBAC et rôle_signataire :
 *   - CITOYEN -> USAGER (ne peut signer que pour son propre compte)
 *   - GESTIONNAIRE -> GESTIONNAIRE
 *   - ADMINISTRATEUR -> ELU_MAIRE (par défaut) ou GESTIONNAIRE (si spécifié)
 * - Règle d'unicité applicative : un utilisateur ne peut acquitter un même document qu'une seule fois
 * - Contrôle d'accès strict :
 *   - L'acquittement est strictement réservé au titulaire authentifié (interdiction d'usurpation)
 *   - Les usagers CITOYEN ne peuvent acquitter ou consulter que leurs propres documents
 *   - Consultation de la liste des signatures : réservée au propriétaire du document et aux rôles GESTIONNAIRE/ADMINISTRATEUR
 * - Méthodes autorisées :
 *   - 'VALIDATION_FORMELLE' : double clic horodaté avec traçabilité intégrale
 *   - 'ELECTRONIQUE_OTP' : code numérique à 6 chiffres envoyé par courriel, validité 10 minutes, max 3 tentatives
 * =============================================================================
 */

import { createHash, randomInt } from 'node:crypto';
import { ISignaturesRepository, signaturesRepository } from './signatures.repository';
import { IDocumentsRepository, documentsRepository } from '../documents/documents.repository';
import {
  ISignatureOtpRepository,
  signatureOtpRepository,
} from './signature-otp.repository';
import { IAuthRepository, authRepository } from '../auth/auth.repository';
import {
  INotificationSender,
  getNotificationSender,
} from '../../services/notifications';
import {
  SignatureEntity,
  RoleSignataire,
  RequestOtpResult,
  CreateTraceSignatureServiceInput,
} from './signatures.types';
import { DocumentEntity } from '../documents/documents.types';
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  ValidationError,
  UnauthorizedError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { JwtUserPayload, USER_ROLES } from '../auth/auth.types';
import { IDocumentStorage, getDocumentStorage } from '../../services/storage';

export const OTP_VALIDITY_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 3;

export const MIN_TRACE_WIDTH = 100;
export const MIN_TRACE_HEIGHT = 50;
export const MIN_TRACE_BYTES = 500;
export const MAX_TRACE_BYTES = 2 * 1024 * 1024; // 2 Mo

/**
 * Valide et décode une image de tracé manuscrit au format PNG
 * - Vérifie l'encodage base64 (avec ou sans préfixe data URL)
 * - Contrôle la taille binaire minimale (>= 500 octets) et maximale (<= 2 Mo)
 * - Contrôle le header binaire PNG (magic bytes)
 * - Extrait et valide les dimensions IHDR (largeur >= 100px, hauteur >= 50px)
 */
export function parseAndValidatePngTrace(traceImage: string): {
  buffer: Buffer;
  width: number;
  height: number;
} {
  if (!traceImage || typeof traceImage !== 'string' || traceImage.trim() === '') {
    throw new ValidationError('Le tracé manuscrit est obligatoire et ne peut être vide.');
  }

  let base64Clean = traceImage.trim();
  const commaIndex = base64Clean.indexOf(',');
  if (base64Clean.startsWith('data:') && commaIndex !== -1) {
    const metaPart = base64Clean.substring(0, commaIndex);
    if (!metaPart.includes('image/png') && !metaPart.includes('image/')) {
      throw new ValidationError("Le tracé manuscrit doit être au format d'image PNG.");
    }
    base64Clean = base64Clean.substring(commaIndex + 1);
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64Clean, 'base64');
  } catch {
    throw new ValidationError("Le contenu du tracé manuscrit n'est pas un encodage base64 valide.");
  }

  if (buffer.length === 0) {
    throw new ValidationError('Le fichier de tracé manuscrit est vide (0 octet).');
  }

  if (buffer.length < MIN_TRACE_BYTES) {
    throw new ValidationError(
      `Le tracé manuscrit est insuffisant ou vide (${buffer.length} octets reçus, minimum ${MIN_TRACE_BYTES} octets requis).`
    );
  }

  if (buffer.length > MAX_TRACE_BYTES) {
    throw new ValidationError(
      `La taille du tracé manuscrit (${(buffer.length / 1024).toFixed(1)} Ko) dépasse le plafond maximal autorisé (2 Mo).`
    );
  }

  // Contrôle de la signature binaire standardisée PNG (8 octets magiques)
  const isPng =
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 && // P
    buffer[2] === 0x4e && // N
    buffer[3] === 0x47 && // G
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (!isPng) {
    throw new ValidationError("Le fichier transmis n'est pas une image PNG valide.");
  }

  // Lecture des dimensions dans le bloc standardisé IHDR (octets 16 à 23)
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);

  if (width < MIN_TRACE_WIDTH || height < MIN_TRACE_HEIGHT) {
    throw new ValidationError(
      `Les dimensions de l'image de signature (${width}x${height}px) sont inférieures au seuil minimal exigé (${MIN_TRACE_WIDTH}x${MIN_TRACE_HEIGHT}px).`
    );
  }

  return { buffer, width, height };
}

export function hashOtpCode(documentId: string, userId: string, code: string): string {
  return createHash('sha256')
    .update(`DOC:${documentId}|USER:${userId}|CODE:${code}|SALT:publiloc_otp_secret_salt`)
    .digest('hex');
}

export function obfuscateEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}${'*'.repeat(local.length - 2)}${local[local.length - 1]}@${domain}`;
}

export interface CreateFormalAcquittementServiceInput {
  documentId: string;
  ip: string;
  userAgent?: string | null;
  roleSignataireRequested?: RoleSignataire;
  signedByUserIdRequested?: string;
  certificatReference?: string | null;
}

export interface RequestOtpServiceInput {
  documentId: string;
  roleSignataireRequested?: RoleSignataire;
  signedByUserIdRequested?: string;
}

export interface VerifyOtpAndSignServiceInput {
  documentId: string;
  code: string;
  ip: string;
  userAgent?: string | null;
  roleSignataireRequested?: RoleSignataire;
  signedByUserIdRequested?: string;
  certificatReference?: string | null;
}

export class SignaturesService {
  constructor(
    private signaturesRepo: ISignaturesRepository = signaturesRepository,
    private documentsRepo: IDocumentsRepository = documentsRepository,
    private otpRepo: ISignatureOtpRepository = signatureOtpRepository,
    private authRepo: IAuthRepository = authRepository,
    private getNotificationSenderFn: () => Promise<INotificationSender> = getNotificationSender,
    private getStorage: () => IDocumentStorage = () => getDocumentStorage()
  ) {}

  /**
   * Validation commune des droits, de l'existence du document et du rôle signataire
   */
  private async validateSignerAndDocument(params: {
    documentId: string;
    user: JwtUserPayload;
    roleSignataireRequested?: RoleSignataire;
    signedByUserIdRequested?: string;
  }): Promise<{ document: DocumentEntity; effectiveRole: RoleSignataire }> {
    const { documentId, user, roleSignataireRequested, signedByUserIdRequested } = params;

    if (!user) {
      throw new UnauthorizedError('Authentification requise pour signer ou acquitter un document.');
    }

    // 1. Existence du document
    const document = await this.documentsRepo.findById(documentId);
    if (!document) {
      throw new NotFoundError(`Document introuvable avec l'identifiant "${documentId}".`);
    }

    // 2. Usurpation d'identité
    if (signedByUserIdRequested && signedByUserIdRequested !== user.sub) {
      throw new ForbiddenError(
        'Vous ne pouvez enregistrer une signature que pour votre propre compte.'
      );
    }

    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    // 3. Propriété du document pour les usagers (CITOYEN)
    if (!isManager && document.uploader_user_id && document.uploader_user_id !== user.sub) {
      throw new ForbiddenError(
        "Vous n'êtes pas autorisé à signer un document dont vous n'êtes pas le propriétaire."
      );
    }

    // 4. Contrôle d'unicité applicative : un document ne peut être signé qu'une seule fois par utilisateur
    const existingSignature = await this.signaturesRepo.findByDocumentAndUser(
      documentId,
      user.sub
    );
    if (existingSignature) {
      throw new ConflictError(
        `Ce document a déjà été acquitté par cet utilisateur le ${existingSignature.date_signature.toISOString()}.`
      );
    }

    // 5. Correspondance et validation du rôle signataire selon le rôle RBAC du compte réel
    let effectiveRole: RoleSignataire;

    if (user.role === USER_ROLES.CITOYEN) {
      if (roleSignataireRequested && roleSignataireRequested !== 'USAGER') {
        throw new ForbiddenError(
          "Un usager avec le rôle CITOYEN ne peut signer qu'avec la qualité 'USAGER'."
        );
      }
      effectiveRole = 'USAGER';
    } else if (user.role === USER_ROLES.GESTIONNAIRE) {
      if (roleSignataireRequested && roleSignataireRequested !== 'GESTIONNAIRE') {
        throw new ForbiddenError(
          "Un gestionnaire ne peut signer qu'avec la qualité 'GESTIONNAIRE'."
        );
      }
      effectiveRole = 'GESTIONNAIRE';
    } else if (user.role === USER_ROLES.ADMINISTRATEUR) {
      if (roleSignataireRequested === 'USAGER') {
        throw new ValidationError(
          "Un administrateur ne peut pas signer avec la qualité 'USAGER'."
        );
      }
      effectiveRole =
        roleSignataireRequested === 'GESTIONNAIRE' ? 'GESTIONNAIRE' : 'ELU_MAIRE';
    } else {
      throw new ForbiddenError("Rôle d'utilisateur non autorisé à signer un document.");
    }

    return { document, effectiveRole };
  }

  /**
   * Enregistre un acquittement formel (double clic horodaté avec empreinte) pour un document
   */
  async createFormalAcquittement(
    input: CreateFormalAcquittementServiceInput,
    user: JwtUserPayload,
    options?: { correlationId?: string }
  ): Promise<SignatureEntity> {
    const { document, effectiveRole } = await this.validateSignerAndDocument({
      documentId: input.documentId,
      user,
      roleSignataireRequested: input.roleSignataireRequested,
      signedByUserIdRequested: input.signedByUserIdRequested,
    });

    logger.info("Enregistrement d'un acquittement formel (VALIDATION_FORMELLE)", {
      context: 'SignaturesService.createFormalAcquittement',
      correlationId: options?.correlationId,
      meta: {
        documentId: input.documentId,
        userId: user.sub,
        userRole: user.role,
        roleSignataire: effectiveRole,
      },
    });

    const created = await this.signaturesRepo.create({
      document_id: input.documentId,
      signed_by_user_id: user.sub,
      role_signataire: effectiveRole,
      ip_signataire: input.ip,
      user_agent: input.userAgent || null,
      methode_signature: 'VALIDATION_FORMELLE',
      certificat_reference: input.certificatReference || null,
    });

    logger.info(
      `Acquittement formel enregistré avec succès (ID: ${created.id}, Document: ${created.document_id}, Qualité: ${created.role_signataire})`,
      {
        context: 'SignaturesService.createFormalAcquittement',
        correlationId: options?.correlationId,
        meta: {
          signatureId: created.id,
          documentId: created.document_id,
          roleSignataire: created.role_signataire,
          signatureHash: created.signature_hash,
        },
      }
    );

    return created;
  }

  /**
   * Génération et expédition d'un code OTP à usage unique par email pour signature électronique
   */
  async requestOtp(
    input: RequestOtpServiceInput,
    user: JwtUserPayload,
    options?: { correlationId?: string }
  ): Promise<RequestOtpResult> {
    const { document, effectiveRole } = await this.validateSignerAndDocument({
      documentId: input.documentId,
      user,
      roleSignataireRequested: input.roleSignataireRequested,
      signedByUserIdRequested: input.signedByUserIdRequested,
    });

    // 1. Invalidation de toute session OTP antérieure non consommée pour ce couple (document, utilisateur)
    await this.otpRepo.invalidatePreviousSessions(input.documentId, user.sub);

    // 2. Génération cryptographique d'un code numérique à 6 chiffres
    const rawOtpCode = randomInt(100000, 1000000).toString();
    const otpHash = hashOtpCode(input.documentId, user.sub, rawOtpCode);
    const expiresAt = new Date(Date.now() + OTP_VALIDITY_MINUTES * 60 * 1000);

    // 3. Persistance de la session OTP
    const session = await this.otpRepo.createSession({
      documentId: input.documentId,
      userId: user.sub,
      roleSignataire: effectiveRole,
      otpHash,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
    });

    // 4. Récupération des informations d'envoi du signataire (nom, email)
    const userDetails = await this.authRepo.findById(user.sub);
    const recipientEmail = userDetails?.user.email || user.email;
    const signerNom = userDetails?.profile?.nom || '';
    const signerPrenom = userDetails?.profile?.prenom || '';
    const signerName = `${signerPrenom} ${signerNom}`.trim() || user.email;

    // 5. Expédition de l'email via le service de notification en place
    // Note de sécurité : le code OTP est strictement exclu des logs et des métadonnées
    const notificationSender = await this.getNotificationSenderFn();
    await notificationSender.send({
      to: recipientEmail,
      subject: `[PubliLoc] Code de signature électronique — ${document.nom_fichier}`,
      text: `Bonjour ${signerName},\n\nVous avez demandé à signer électroniquement le document « ${document.nom_fichier} » (Réf. : ${document.reference || document.id}).\n\nVotre code de confirmation à usage unique est :\n\n${rawOtpCode}\n\nCe code est valable pendant ${OTP_VALIDITY_MINUTES} minutes (maximum ${OTP_MAX_ATTEMPTS} tentatives de saisie).\n\nSi vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer ce message.\n\nCordialement,\nLes services municipaux PubliLoc`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
          <h2 style="color: #1e3a8a; margin-top: 0;">Signature électronique PubliLoc</h2>
          <p>Bonjour <strong>${signerName}</strong>,</p>
          <p>Vous avez demandé la signature électronique du document municipal :</p>
          <p style="background: #f8fafc; padding: 10px; border-left: 4px solid #2563eb; font-family: monospace;">${document.nom_fichier}</p>
          <p>Veuillez renseigner le code de confirmation suivant pour finaliser votre signature :</p>
          <div style="text-align: center; margin: 24px 0;">
            <div style="display: inline-block; padding: 14px 28px; background: #eff6ff; border: 2px dashed #3b82f6; border-radius: 8px; font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #1e40af;">
              ${rawOtpCode}
            </div>
          </div>
          <p style="font-size: 14px; color: #64748b;">
            • Durée de validité : <strong>${OTP_VALIDITY_MINUTES} minutes</strong><br/>
            • Nombre maximal de tentatives : <strong>${OTP_MAX_ATTEMPTS} essais</strong>
          </p>
          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
          <p style="font-size: 12px; color: #94a3b8;">Si vous n'êtes pas à l'origine de cette demande, ignorez cet email en toute sécurité.</p>
        </div>
      `,
      metadata: {
        documentId: document.id,
        userId: user.sub,
        sessionId: session.id,
      },
    });

    logger.info("Code OTP de signature généré et expédié par courriel avec succès", {
      context: 'SignaturesService.requestOtp',
      correlationId: options?.correlationId,
      meta: {
        documentId: input.documentId,
        userId: user.sub,
        roleSignataire: effectiveRole,
        sessionId: session.id,
        recipientEmail: obfuscateEmail(recipientEmail),
        expiresAt: expiresAt.toISOString(),
      },
    });

    return {
      sessionId: session.id,
      documentId: document.id,
      expiresAt: expiresAt.toISOString(),
      maxAttempts: OTP_MAX_ATTEMPTS,
      message: `Un code de confirmation à usage unique a été envoyé à l'adresse ${obfuscateEmail(recipientEmail)}.`,
      recipientEmailObfuscated: obfuscateEmail(recipientEmail),
    };
  }

  /**
   * Validation du code OTP et finalisation de la signature avec traçabilité identique à VALIDATION_FORMELLE
   */
  async verifyOtpAndSign(
    input: VerifyOtpAndSignServiceInput,
    user: JwtUserPayload,
    options?: { correlationId?: string }
  ): Promise<SignatureEntity> {
    const { document, effectiveRole } = await this.validateSignerAndDocument({
      documentId: input.documentId,
      user,
      roleSignataireRequested: input.roleSignataireRequested,
      signedByUserIdRequested: input.signedByUserIdRequested,
    });

    // 1. Recherche de la session OTP active
    const session = await this.otpRepo.findActiveSession(input.documentId, user.sub);
    if (!session) {
      throw new ValidationError(
        "Aucun code OTP actif n'a été demandé pour ce document. Veuillez solliciter un nouveau code."
      );
    }

    // 2. Contrôle de l'expiration temporelle
    const now = new Date();
    if (session.expires_at.getTime() < now.getTime()) {
      await this.otpRepo.consumeSession(session.id);
      throw new ValidationError(
        "Le code OTP a expiré. Veuillez solliciter un nouveau code."
      );
    }

    // 3. Contrôle du nombre maximal de tentatives déjà atteint
    if (session.attempts_count >= session.max_attempts) {
      await this.otpRepo.consumeSession(session.id);
      throw new ValidationError(
        `Le nombre maximal de tentatives (${session.max_attempts}) a été atteint. Ce code a été révoqué, veuillez en solliciter un nouveau.`
      );
    }

    // 4. Vérification de la conformité du code soumis
    const submittedHash = hashOtpCode(input.documentId, user.sub, input.code.trim());
    if (submittedHash !== session.otp_hash) {
      const attemptsCount = await this.otpRepo.incrementAttempts(session.id);
      const remaining = session.max_attempts - attemptsCount;

      if (remaining <= 0) {
        await this.otpRepo.consumeSession(session.id);
        throw new ValidationError(
          `Code OTP incorrect. Le nombre maximal de ${session.max_attempts} tentatives est atteint. Ce code a été invalidé, veuillez en solliciter un nouveau.`
        );
      }

      throw new ValidationError(
        `Code OTP incorrect. Il vous reste ${remaining} tentative(s).`
      );
    }

    // 5. Code valide : consommation immédiate de la session (usage unique strict)
    await this.otpRepo.consumeSession(session.id);

    // 6. Enregistrement de la signature électronique avec la méthode ELECTRONIQUE_OTP
    // Réutilise scrupuleusement la même chaîne de traçabilité (IP, User-Agent, horodatage, hash SHA-256)
    const created = await this.signaturesRepo.create({
      document_id: input.documentId,
      signed_by_user_id: user.sub,
      role_signataire: effectiveRole,
      ip_signataire: input.ip,
      user_agent: input.userAgent || null,
      methode_signature: 'ELECTRONIQUE_OTP',
      certificat_reference: input.certificatReference || null,
    });

    logger.info(
      `Signature électronique par code OTP enregistrée avec succès (ID: ${created.id}, Document: ${created.document_id}, Qualité: ${created.role_signataire})`,
      {
        context: 'SignaturesService.verifyOtpAndSign',
        correlationId: options?.correlationId,
        meta: {
          signatureId: created.id,
          documentId: created.document_id,
          roleSignataire: created.role_signataire,
          signatureHash: created.signature_hash,
          methodeSignature: created.methode_signature,
        },
      }
    );

    return created;
  }

  /**
   * Enregistre une signature par tracé manuscrit (capture tactile / souris)
   * - Contrôle et valide le format de l'image (PNG en base64, non vide, seuil minimal de 100x50px et 500 octets)
   * - Stocke le fichier image via l'adaptateur IDocumentStorage en place
   * - Rattache le document de tracé à la base (table documents)
   * - Enregistre la signature avec methode_signature = 'TRACE_MANUSCRIT' et traçabilité identique (IP, User-Agent, SHA-256)
   */
  async createTraceSignature(
    input: CreateTraceSignatureServiceInput,
    user: JwtUserPayload,
    options?: { correlationId?: string }
  ): Promise<SignatureEntity> {
    // 1. Validation commune des droits et de l'état du document
    const { document, effectiveRole } = await this.validateSignerAndDocument({
      documentId: input.documentId,
      user,
      roleSignataireRequested: input.roleSignataireRequested,
      signedByUserIdRequested: input.signedByUserIdRequested,
    });

    // 2. Validation stricte du tracé manuscrit (format PNG, non vide, dimensions et taille minimales)
    const { buffer, width, height } = parseAndValidatePngTrace(input.traceImage);

    logger.info("Enregistrement d'une signature par tracé manuscrit (TRACE_MANUSCRIT)", {
      context: 'SignaturesService.createTraceSignature',
      correlationId: options?.correlationId,
      meta: {
        documentId: input.documentId,
        userId: user.sub,
        userRole: user.role,
        roleSignataire: effectiveRole,
        tailleOctets: buffer.length,
        width,
        height,
      },
    });

    // 3. Stockage effectif du fichier image via IDocumentStorage
    const storage = this.getStorage();
    const filename = `signature_trace_${input.documentId}_${user.sub}_${Date.now()}.png`;

    const uploadResult = await storage.uploadFile(buffer, {
      filename,
      mimeType: 'image/png',
      userId: user.sub,
      documentType: 'AUTRE_ADMINISTRATIF',
      customMetadata: {
        documentId: input.documentId,
        userId: user.sub,
        roleSignataire: effectiveRole,
        methode: 'TRACE_MANUSCRIT',
        width: String(width),
        height: String(height),
      },
    });

    // 4. Rattachement du fichier à la table documents (de la même façon que les autres pièces jointes du projet)
    const traceDocRef = `SIG-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const traceDoc = await this.documentsRepo.create({
      reference: traceDocRef,
      type: 'AUTRE_ADMINISTRATIF',
      nom_fichier: filename,
      mime_type: 'image/png',
      taille_octets: buffer.length,
      checksum_sha256: uploadResult.checksumSha256,
      storage_uri: uploadResult.storageUri,
      uploader_user_id: user.sub,
      metadata: {
        type_piece: 'SIGNATURE_TRACE_MANUSCRIT',
        document_cible_id: input.documentId,
        dimensions: { width, height },
        methode_signature: 'TRACE_MANUSCRIT',
      },
    });

    // 5. Finalisation de la signature avec methode_signature = 'TRACE_MANUSCRIT'
    // Réutilise scrupuleusement la même chaîne de traçabilité (IP, User-Agent, horodatage, hash SHA-256)
    // Et rattache l'enregistrement de signature au document de tracé via certificat_reference
    const effectiveCertificatRef = input.certificatReference || traceDoc.id;

    const created = await this.signaturesRepo.create({
      document_id: input.documentId,
      signed_by_user_id: user.sub,
      role_signataire: effectiveRole,
      ip_signataire: input.ip,
      user_agent: input.userAgent || null,
      methode_signature: 'TRACE_MANUSCRIT',
      certificat_reference: effectiveCertificatRef,
    });

    logger.info(
      `Signature manuscrite enregistrée avec succès (ID: ${created.id}, Document: ${created.document_id}, Qualité: ${created.role_signataire}, TraceDoc: ${traceDoc.id})`,
      {
        context: 'SignaturesService.createTraceSignature',
        correlationId: options?.correlationId,
        meta: {
          signatureId: created.id,
          documentId: created.document_id,
          roleSignataire: created.role_signataire,
          signatureHash: created.signature_hash,
          methodeSignature: created.methode_signature,
          traceDocumentId: traceDoc.id,
          storageUri: uploadResult.storageUri,
        },
      }
    );

    return created;
  }

  /**
   * Liste les signatures d'un document donné
   * - Consultation réservée au propriétaire du document et aux rôles GESTIONNAIRE / ADMINISTRATEUR
   */
  async listDocumentSignatures(
    documentId: string,
    user: JwtUserPayload,
    options?: { correlationId?: string }
  ): Promise<SignatureEntity[]> {
    if (!user) {
      throw new UnauthorizedError('Authentification requise pour consulter les signatures.');
    }

    // 1. Vérification de l'existence du document
    const document = await this.documentsRepo.findById(documentId);
    if (!document) {
      throw new NotFoundError(`Document introuvable avec l'identifiant "${documentId}".`);
    }

    // 2. Contrôle d'accès : propriétaire du document ou GESTIONNAIRE / ADMINISTRATEUR
    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    if (!isManager && document.uploader_user_id && document.uploader_user_id !== user.sub) {
      throw new ForbiddenError(
        "Vous n'êtes pas autorisé à consulter les signatures de ce document."
      );
    }

    logger.info(`Consultation des signatures du document ${documentId}`, {
      context: 'SignaturesService.listDocumentSignatures',
      correlationId: options?.correlationId,
      meta: {
        documentId,
        userRole: user.role,
        userId: user.sub,
      },
    });

    return this.signaturesRepo.findByDocumentId(documentId);
  }
}

export const signaturesService = new SignaturesService();
