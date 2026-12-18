/**
 * =============================================================================
 * PubliLoc — Module Salles (Schémas de validation Zod)
 *
 * Règles métier et contraintes alignées sur le schéma PostgreSQL 001_initial_schema.sql :
 * - Code unique (max 50 chars)
 * - Nom (max 150 chars)
 * - Surface strictement positive (> 0)
 * - Capacités non-négatives (>= 0), au moins une capacité strictement positive (> 0)
 * =============================================================================
 */

import { z } from 'zod';

export const createRoomSchema = z
  .object({
    code: z
      .string({ error: 'Le code de la salle est obligatoire' })
      .min(1, 'Le code de la salle ne peut être vide')
      .max(50, 'Le code ne peut excéder 50 caractères')
      .trim(),
    nom: z
      .string({ error: 'Le nom de la salle est obligatoire' })
      .min(1, 'Le nom de la salle ne peut être vide')
      .max(150, 'Le nom ne peut excéder 150 caractères')
      .trim(),
    description: z.string().optional().nullable(),
    adresse: z
      .string({ error: "L'adresse est obligatoire" })
      .min(1, "L'adresse ne peut être vide")
      .max(255, "L'adresse ne peut excéder 255 caractères")
      .trim(),
    code_postal: z.string().max(10).optional(),
    codePostal: z.string().max(10).optional(),
    ville: z.string().max(100).optional(),
    capacite_debout: z.coerce
      .number()
      .int()
      .min(0, 'La capacité debout doit être positive ou nulle')
      .default(0)
      .optional(),
    capaciteDebout: z.coerce
      .number()
      .int()
      .min(0, 'La capacité debout doit être positive ou nulle')
      .optional(),
    capacite_assise: z.coerce
      .number()
      .int()
      .min(0, 'La capacité assise doit être positive ou nulle')
      .default(0)
      .optional(),
    capaciteAssise: z.coerce
      .number()
      .int()
      .min(0, 'La capacité assise doit être positive ou nulle')
      .optional(),
    surface_m2: z.coerce
      .number()
      .positive('La surface en m2 doit être strictement supérieure à 0')
      .optional(),
    surfaceM2: z.coerce
      .number()
      .positive('La surface en m2 doit être strictement supérieure à 0')
      .optional(),
    acces_pmr: z.boolean().default(true).optional(),
    accesPmr: z.boolean().optional(),
    cuisine_equipee: z.boolean().default(false).optional(),
    cuisineEquipee: z.boolean().optional(),
    climatisation: z.boolean().default(false).optional(),
    parking: z.boolean().default(true).optional(),
    sono_video: z.boolean().default(false).optional(),
    sonoVideo: z.boolean().optional(),
    reglement_interieur_doc_id: z.string().uuid().optional().nullable(),
    reglementInterieurDocId: z.string().uuid().optional().nullable(),
    latitude: z.coerce.number().optional().nullable(),
    longitude: z.coerce.number().optional().nullable(),
    actif: z.boolean().default(true).optional(),
  })
  .transform(data => {
    const surface = data.surface_m2 ?? data.surfaceM2;
    if (surface === undefined) {
      throw new z.ZodError([
        {
          code: z.ZodIssueCode.custom,
          path: ['surface_m2'],
          message: 'La surface en m2 est obligatoire et doit être strictement positive',
        },
      ]);
    }

    const assise = data.capacite_assise ?? data.capaciteAssise ?? 0;
    const debout = data.capacite_debout ?? data.capaciteDebout ?? 0;

    if (assise <= 0 && debout <= 0) {
      throw new z.ZodError([
        {
          code: z.ZodIssueCode.custom,
          path: ['capacite'],
          message: 'Au moins une capacité (assise ou debout) doit être strictement positive (> 0)',
        },
      ]);
    }

    return {
      code: data.code,
      nom: data.nom,
      description: data.description ?? null,
      adresse: data.adresse,
      code_postal: data.code_postal ?? data.codePostal,
      ville: data.ville,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      capacite_debout: debout,
      capacite_assise: assise,
      surface_m2: surface,
      acces_pmr: data.acces_pmr ?? data.accesPmr ?? true,
      cuisine_equipee: data.cuisine_equipee ?? data.cuisineEquipee ?? false,
      climatisation: data.climatisation ?? false,
      parking: data.parking ?? true,
      sono_video: data.sono_video ?? data.sonoVideo ?? false,
      reglement_interieur_doc_id:
        data.reglement_interieur_doc_id ?? data.reglementInterieurDocId ?? null,
      actif: data.actif ?? true,
    };
  });

export const updateRoomSchema = z
  .object({
    code: z.string().min(1).max(50).trim().optional(),
    nom: z.string().min(1).max(150).trim().optional(),
    description: z.string().optional().nullable(),
    adresse: z.string().min(1).max(255).trim().optional(),
    code_postal: z.string().max(10).optional(),
    codePostal: z.string().max(10).optional(),
    ville: z.string().max(100).optional(),
    latitude: z.coerce.number().optional().nullable(),
    longitude: z.coerce.number().optional().nullable(),
    capacite_debout: z.coerce
      .number()
      .int()
      .min(0, 'La capacité debout doit être positive ou nulle')
      .optional(),
    capaciteDebout: z.coerce
      .number()
      .int()
      .min(0, 'La capacité debout doit être positive ou nulle')
      .optional(),
    capacite_assise: z.coerce
      .number()
      .int()
      .min(0, 'La capacité assise doit être positive ou nulle')
      .optional(),
    capaciteAssise: z.coerce
      .number()
      .int()
      .min(0, 'La capacité assise doit être positive ou nulle')
      .optional(),
    surface_m2: z.coerce
      .number()
      .positive('La surface en m2 doit être strictement supérieure à 0')
      .optional(),
    surfaceM2: z.coerce
      .number()
      .positive('La surface en m2 doit être strictement supérieure à 0')
      .optional(),
    acces_pmr: z.boolean().optional(),
    accesPmr: z.boolean().optional(),
    cuisine_equipee: z.boolean().optional(),
    cuisineEquipee: z.boolean().optional(),
    climatisation: z.boolean().optional(),
    parking: z.boolean().optional(),
    sono_video: z.boolean().optional(),
    sonoVideo: z.boolean().optional(),
    reglement_interieur_doc_id: z.string().uuid().optional().nullable(),
    reglementInterieurDocId: z.string().uuid().optional().nullable(),
    actif: z.boolean().optional(),
  })
  .transform(data => {
    const result: Record<string, unknown> = {};

    if (data.code !== undefined) result.code = data.code;
    if (data.nom !== undefined) result.nom = data.nom;
    if (data.description !== undefined) result.description = data.description;
    if (data.adresse !== undefined) result.adresse = data.adresse;
    if (data.code_postal !== undefined || data.codePostal !== undefined) {
      result.code_postal = data.code_postal ?? data.codePostal;
    }
    if (data.ville !== undefined) result.ville = data.ville;
    if (data.latitude !== undefined) result.latitude = data.latitude;
    if (data.longitude !== undefined) result.longitude = data.longitude;
    if (data.capacite_debout !== undefined || data.capaciteDebout !== undefined) {
      result.capacite_debout = data.capacite_debout ?? data.capaciteDebout;
    }
    if (data.capacite_assise !== undefined || data.capaciteAssise !== undefined) {
      result.capacite_assise = data.capacite_assise ?? data.capaciteAssise;
    }
    if (data.surface_m2 !== undefined || data.surfaceM2 !== undefined) {
      result.surface_m2 = data.surface_m2 ?? data.surfaceM2;
    }
    if (data.acces_pmr !== undefined || data.accesPmr !== undefined) {
      result.acces_pmr = data.acces_pmr ?? data.accesPmr;
    }
    if (data.cuisine_equipee !== undefined || data.cuisineEquipee !== undefined) {
      result.cuisine_equipee = data.cuisine_equipee ?? data.cuisineEquipee;
    }
    if (data.climatisation !== undefined) result.climatisation = data.climatisation;
    if (data.parking !== undefined) result.parking = data.parking;
    if (data.sono_video !== undefined || data.sonoVideo !== undefined) {
      result.sono_video = data.sono_video ?? data.sonoVideo;
    }
    if (
      data.reglement_interieur_doc_id !== undefined ||
      data.reglementInterieurDocId !== undefined
    ) {
      result.reglement_interieur_doc_id =
        data.reglement_interieur_doc_id ?? data.reglementInterieurDocId;
    }
    if (data.actif !== undefined) result.actif = data.actif;

    return result;
  });

export const roomQuerySchema = z.object({
  activesUniquement: z
    .preprocess(val => {
      if (val === 'true' || val === true) return true;
      if (val === 'false' || val === false) return false;
      return undefined;
    }, z.boolean().optional())
    .optional(),
  actif: z
    .preprocess(val => {
      if (val === 'true' || val === true) return true;
      if (val === 'false' || val === false) return false;
      return undefined;
    }, z.boolean().optional())
    .optional(),
  etat: z.string().max(50).optional(),
  capaciteMin: z.coerce.number().int().min(0).optional(),
  search: z.string().max(100).optional(),
});

export const addRoomPhotoSchema = z
  .object({
    document_id: z.string().uuid().optional(),
    documentId: z.string().uuid().optional(),
    storage_uri: z.string().min(1).max(500).optional(),
    storageUri: z.string().min(1).max(500).optional(),
    nom_fichier: z.string().min(1).max(255).optional(),
    nomFichier: z.string().min(1).max(255).optional(),
    mime_type: z.string().min(1).max(100).default('image/jpeg').optional(),
    mimeType: z.string().min(1).max(100).optional(),
    taille_octets: z.coerce.number().int().positive().default(1024000).optional(),
    tailleOctets: z.coerce.number().int().positive().optional(),
    ordre: z.coerce.number().int().min(0).default(0).optional(),
    legende: z.string().max(255).optional().nullable(),
    is_principale: z.boolean().default(false).optional(),
    isPrincipale: z.boolean().optional(),
  })
  .transform(data => {
    const docId = data.document_id ?? data.documentId;
    const uri = data.storage_uri ?? data.storageUri;

    if (!docId && !uri) {
      throw new z.ZodError([
        {
          code: z.ZodIssueCode.custom,
          path: ['document_id'],
          message:
            'Vous devez fournir soit un documentId existant, soit un storageUri pour la photo',
        },
      ]);
    }

    return {
      document_id: docId,
      storage_uri: uri,
      nom_fichier: data.nom_fichier ?? data.nomFichier ?? 'photo-salle.jpg',
      mime_type: data.mime_type ?? data.mimeType ?? 'image/jpeg',
      taille_octets: data.taille_octets ?? data.tailleOctets ?? 1024000,
      ordre: data.ordre ?? 0,
      legende: data.legende ?? null,
      is_principale: data.is_principale ?? data.isPrincipale ?? false,
    };
  });

export const updateRoomPhotoSchema = z
  .object({
    ordre: z.coerce.number().int().min(0).optional(),
    legende: z.string().max(255).optional().nullable(),
    is_principale: z.boolean().optional(),
    isPrincipale: z.boolean().optional(),
  })
  .transform(data => ({
    ordre: data.ordre,
    legende: data.legende,
    is_principale: data.is_principale ?? data.isPrincipale,
  }));

export const reorderRoomPhotosSchema = z.object({
  photos: z
    .array(
      z.object({
        id: z.string().uuid(),
        ordre: z.coerce.number().int().min(0),
      }),
    )
    .min(1, 'La liste des photos à réordonner ne peut être vide'),
});

export const roomOccupationQuerySchema = z
  .object({
    dateDebut: z.string().optional(),
    date_debut: z.string().optional(),
    dateFin: z.string().optional(),
    date_fin: z.string().optional(),
  })
  .transform(data => ({
    dateDebut: data.dateDebut ?? data.date_debut,
    dateFin: data.dateFin ?? data.date_fin,
  }));

export const topReservedRoomsQuerySchema = z
  .object({
    dateDebut: z.string().optional(),
    date_debut: z.string().optional(),
    dateFin: z.string().optional(),
    date_fin: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(5).optional(),
  })
  .transform(data => ({
    dateDebut: data.dateDebut ?? data.date_debut,
    dateFin: data.dateFin ?? data.date_fin,
    limit: data.limit ?? 5,
  }));

export type TopReservedRoomsQueryDTO = z.infer<typeof topReservedRoomsQuerySchema>;
