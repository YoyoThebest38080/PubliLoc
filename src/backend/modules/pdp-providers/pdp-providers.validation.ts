/**
 * =============================================================================
 * PubliLoc — Module Plateformes de Dématérialisation Partenaires (PDP / PPF)
 * (Schémas de Validation Zod)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Validation typée par plateforme (Chorus Pro / PPF, Seres,
 * Pennylane, Tiime, Sellsy, Indy, Odoo) et union discriminée.
 * =============================================================================
 */

import { z } from 'zod';
import { SENSITIVE_MASK } from './pdp-providers.types';

// =============================================================================
// FONCTIONS UTILITAIRES DE NORMALISATION (camelCase / snake_case)
// =============================================================================

function normalizeObjectKeys(obj: unknown): Record<string, unknown> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const src = obj as Record<string, unknown>;
  const res: Record<string, unknown> = {};

  for (const [k, v] of Object.entries(src)) {
    // Conversion des clés snake_case courantes vers camelCase
    let targetKey = k;
    if (k === 'client_id') targetKey = 'clientId';
    else if (k === 'client_secret') targetKey = 'clientSecret';
    else if (k === 'identifiant_technique') targetKey = 'identifiantTechnique';
    else if (k === 'mot_de_passe_technique') targetKey = 'motDePasseTechnique';
    else if (k === 'identifiant_compte') targetKey = 'identifiantCompte';
    else if (k === 'cle_api') targetKey = 'cleApi';
    else if (k === 'api_key') targetKey = 'apiKey';
    else if (k === 'url_acces') targetKey = 'urlAcces';
    else if (k === 'url_instance') targetKey = 'urlInstance';
    else if (k === 'identifiant_partenaire') targetKey = 'identifiantPartenaire';
    else if (k === 'jeton_acces') targetKey = 'jetonAcces';
    else if (k === 'id_structure_cpp') targetKey = 'idStructureCpp';
    else if (k === 'id_utilisateur_courant') targetKey = 'idUtilisateurCourant';
    else if (k === 'code_coordonnees_bancaires_fournisseur') targetKey = 'codeCoordonneesBancairesFournisseur';
    else if (k === 'validation_en_conditions_reelles') targetKey = 'validationEnConditionsReelles';

    res[targetKey] = v;
  }
  return res;
}

// =============================================================================
// 1. SCHÉMAS TYPÉS PAR PLATEFORME
// =============================================================================

/**
 * 1. Configuration Chorus Pro (PPF / PISTE)
 * Authentification à 2 niveaux distincts :
 * (a) OAuth2 PISTE (grant_type=client_credentials, scope=openid) : clientId & clientSecret
 * (b) Compte technique Chorus Pro (en-tête cpro-account) : identifiantTechnique & motDePasseTechnique
 * (c) Structure émettrice : siret (14 chiffres)
 * (d) Environnement d'exécution : sandbox ou production
 * (e) Identifiants internes Chorus Pro résolus :
 *     - idStructureCpp : identifiant numérique unique de la structure fournisseur
 *     - idUtilisateurCourant : identifiant numérique unique de l'utilisateur technique
 *     - codeCoordonneesBancairesFournisseur : code RIB/coordonnées bancaires
 *     - validationEnConditionsReelles : booléen attestant du test réussi en sandbox PISTE
 * Source : documentation officielle communaute.chorus-pro.gouv.fr (API Factures / Structures / Utilisateurs)
 */
export const chorusProConfigRawSchema = z
  .object({
    environnement: z.enum(['sandbox', 'production'], {
      error: 'L’environnement Chorus Pro / PISTE doit être "sandbox" ou "production"',
    }),
    clientId: z
      .string({ error: 'Le Client ID de l’application PISTE est requis' })
      .min(1, 'Le Client ID de l’application PISTE est requis')
      .trim(),
    clientSecret: z
      .string({ error: 'Le Client Secret de l’application PISTE est requis' })
      .min(1, 'Le Client Secret de l’application PISTE est requis')
      .trim(),
    identifiantTechnique: z
      .string({ error: 'L’identifiant du compte technique Chorus Pro est requis' })
      .min(1, 'L’identifiant du compte technique Chorus Pro est requis')
      .trim(),
    motDePasseTechnique: z
      .string({ error: 'Le mot de passe du compte technique Chorus Pro est requis' })
      .min(1, 'Le mot de passe du compte technique Chorus Pro est requis')
      .trim(),
    siret: z
      .string({ error: 'Le SIRET de la structure raccordée est requis' })
      .regex(/^[0-9]{14}$/, 'Le SIRET de la structure raccordée doit comporter exactement 14 chiffres')
      .trim(),
    idStructureCpp: z.coerce.number().int().positive().optional(),
    idUtilisateurCourant: z.coerce.number().int().positive().optional(),
    codeCoordonneesBancairesFournisseur: z.string().trim().optional(),
    validationEnConditionsReelles: z.boolean().optional().default(false),
  })
  .strict();

export const chorusProConfigSchema = z.preprocess(
  (input) => normalizeObjectKeys(input),
  chorusProConfigRawSchema
);

export type ChorusProConfig = z.infer<typeof chorusProConfigRawSchema>;

/**
 * 2. Configuration Seres (Docaposte — PDP immatriculée DGFiP n°0020)
 * Opérateur PDP en marque blanche / B2B contractualisé.
 * Champs génériques de raccordement provisoires dans l'attente du contrat d'onboarding.
 */
export const seresConfigRawSchema = z
  .object({
    environnement: z.enum(['recette', 'production'], {
      error: 'L’environnement Seres doit être "recette" ou "production"',
    }),
    identifiantCompte: z
      .string({ error: 'L’identifiant de compte ou contrat Seres est requis' })
      .min(1, 'L’identifiant de compte ou contrat Seres est requis')
      .trim(),
    cleApi: z
      .string({ error: 'La clé ou jeton d’API Seres est requis' })
      .min(1, 'La clé ou jeton d’API Seres est requis')
      .trim(),
    urlAcces: z
      .string()
      .url('L’URL de point d’accès Seres doit être une URL valide (ex: https://...)')
      .trim()
      .optional()
      .or(z.literal('')),
  })
  .strict();

export const seresConfigSchema = z.preprocess(
  (input) => normalizeObjectKeys(input),
  seresConfigRawSchema
);

export type SeresConfig = z.infer<typeof seresConfigRawSchema>;

/**
 * 3. Configuration Pennylane (Company API Key)
 * API publique avec authentification par clé (Authorization: Bearer <token>)
 * Source : help.pennylane.com (« Utiliser les API publiques Pennylane »)
 */
export const pennylaneConfigRawSchema = z
  .object({
    apiKey: z
      .string({ error: 'La clé API Pennylane (Company API Key) est requise' })
      .min(1, 'La clé API Pennylane (Company API Key) est requise')
      .trim(),
  })
  .strict();

export const pennylaneConfigSchema = z.preprocess(
  (input) => normalizeObjectKeys(input),
  pennylaneConfigRawSchema
);

export type PennylaneConfig = z.infer<typeof pennylaneConfigRawSchema>;

/**
 * 4. Configuration Tiime
 * Plateforme sans documentation d'API self-service publique.
 * Raccordement via partenaire d'intégration tiers ou jeton d'accès dédié.
 */
export const tiimeConfigRawSchema = z
  .object({
    identifiantPartenaire: z
      .string({ error: 'L’identifiant partenaire Tiime est requis' })
      .min(1, 'L’identifiant partenaire Tiime est requis')
      .trim(),
    jetonAcces: z
      .string({ error: 'Le jeton d’accès Tiime est requis' })
      .min(1, 'Le jeton d’accès Tiime est requis')
      .trim(),
  })
  .strict();

export const tiimeConfigSchema = z.preprocess(
  (input) => normalizeObjectKeys(input),
  tiimeConfigRawSchema
);

export type TiimeConfig = z.infer<typeof tiimeConfigRawSchema>;

/**
 * 5. Configuration Sellsy (APIV2)
 * API v2 OAuth2 avec Client ID, Client Secret, type d'accès et URL de redirection
 * Source : help.sellsy.com (« Configuration Postman APIV2 »)
 */
export const sellsyConfigRawSchema = z
  .object({
    clientId: z
      .string({ error: 'Le Client ID Sellsy est requis' })
      .min(1, 'Le Client ID Sellsy est requis')
      .trim(),
    clientSecret: z
      .string({ error: 'Le Client Secret Sellsy est requis' })
      .min(1, 'Le Client Secret Sellsy est requis')
      .trim(),
    typeAcces: z.enum(['personnel', 'prive'], {
      error: 'Le type d’accès Sellsy doit être "personnel" ou "prive"',
    }),
    urlRedirection: z
      .string()
      .url('L’URL de redirection Sellsy doit être une URL valide (ex: https://...)')
      .trim()
      .optional()
      .or(z.literal('')),
  })
  .strict()
  .refine(
    (data) => {
      if (data.typeAcces === 'prive') {
        return Boolean(data.urlRedirection && data.urlRedirection.length > 0);
      }
      return true;
    },
    {
      message: 'L’URL de redirection est obligatoire lorsque le type d’accès est "prive"',
      path: ['urlRedirection'],
    }
  );

export const sellsyConfigSchema = z.preprocess(
  (input) => normalizeObjectKeys(input),
  sellsyConfigRawSchema
);

export type SellsyConfig = z.infer<typeof sellsyConfigRawSchema>;

/**
 * 6. Configuration Indy
 * Plateforme tout-en-un sans API self-service publique ouverte aux tiers.
 * Paramétrage générique basé sur un jeton d'accès ou identifiant de connexion.
 */
export const indyConfigRawSchema = z
  .object({
    jetonAcces: z
      .string({ error: 'Le jeton de connexion Indy est requis' })
      .min(1, 'Le jeton de connexion Indy est requis')
      .trim(),
  })
  .strict();

export const indyConfigSchema = z.preprocess((input) => {
  const norm = normalizeObjectKeys(input);
  if (!norm.jetonAcces && norm.apiKey) {
    norm.jetonAcces = norm.apiKey;
  }
  return norm;
}, indyConfigRawSchema);

export type IndyConfig = z.infer<typeof indyConfigRawSchema>;

/**
 * 7. Configuration Odoo
 * API externe Odoo (XML-RPC historique / REST / JSON-RPC v2)
 * Note : requiert une offre Odoo "Custom" (non disponible sur One App Free / Standard)
 */
export const odooConfigRawSchema = z
  .object({
    urlInstance: z
      .string({ error: 'L’URL de l’instance Odoo est requise' })
      .url('L’URL de l’instance Odoo doit être une URL valide (ex: https://ma-commune.odoo.com)')
      .trim(),
    database: z
      .string({ error: 'Le nom de la base de données Odoo est requis' })
      .min(1, 'Le nom de la base de données Odoo est requis')
      .trim(),
    login: z
      .string({ error: 'Le login utilisateur Odoo est requis' })
      .min(1, 'Le login utilisateur Odoo est requis')
      .trim(),
    apiKey: z
      .string({ error: 'La clé API Odoo est requise' })
      .min(1, 'La clé API Odoo est requise')
      .trim(),
  })
  .strict();

export const odooConfigSchema = z.preprocess(
  (input) => normalizeObjectKeys(input),
  odooConfigRawSchema
);

export type OdooConfig = z.infer<typeof odooConfigRawSchema>;

// =============================================================================
// 2. UNION DISCRIMINÉE & CATALOGUE DES SCHÉMAS
// =============================================================================

export const PDP_PROVIDER_CONFIG_SCHEMAS: Record<string, z.ZodTypeAny> = {
  CHORUS_PRO: chorusProConfigSchema,
  SERES: seresConfigSchema,
  PENNYLANE: pennylaneConfigSchema,
  TIIME: tiimeConfigSchema,
  SELLSY: sellsyConfigSchema,
  INDY: indyConfigSchema,
  ODOO: odooConfigSchema,
};

/**
 * Union discriminée sur le code de la plateforme PDP
 */
export const pdpProviderConfigurationUnionSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('CHORUS_PRO'), configuration: chorusProConfigSchema }),
  z.object({ code: z.literal('SERES'), configuration: seresConfigSchema }),
  z.object({ code: z.literal('PENNYLANE'), configuration: pennylaneConfigSchema }),
  z.object({ code: z.literal('TIIME'), configuration: tiimeConfigSchema }),
  z.object({ code: z.literal('SELLSY'), configuration: sellsyConfigSchema }),
  z.object({ code: z.literal('INDY'), configuration: indyConfigSchema }),
  z.object({ code: z.literal('ODOO'), configuration: odooConfigSchema }),
]);

/**
 * Obtient le schéma Zod associé à un code de plateforme PDP
 */
export function getPdpProviderConfigSchema(code: string): z.ZodTypeAny | null {
  return PDP_PROVIDER_CONFIG_SCHEMAS[code] || null;
}

/**
 * Valide un objet de configuration selon le schéma spécifique de la plateforme PDP
 */
export function validatePdpConfiguration(
  code: string,
  config: unknown
): { success: true; data: Record<string, unknown> } | { success: false; issues: z.ZodIssue[] } {
  const schema = getPdpProviderConfigSchema(code);
  if (!schema) {
    return {
      success: false,
      issues: [
        {
          code: z.ZodIssueCode.custom,
          message: `Plateforme PDP inconnue dans le catalogue : [${code}]`,
          path: ['code'],
        },
      ],
    };
  }

  const result = schema.safeParse(config);
  if (result.success) {
    return { success: true, data: result.data as Record<string, unknown> };
  }

  return { success: false, issues: result.error.issues };
}

// =============================================================================
// 3. SCHÉMAS POUR LES ENDPOINTS API
// =============================================================================

/**
 * Schéma Zod pour la mise à jour d'une plateforme PDP (PATCH /api/pdp-providers/:id)
 * Restriction stricte : le code n'est pas modifiable, uniquement actif et configuration.
 */
export const updatePdpProviderSchema = z
  .object({
    actif: z
      .boolean({ error: 'Le champ actif doit être un booléen' })
      .optional(),

    configuration: z
      .record(z.string(), z.unknown(), {
        error: 'La configuration doit être un objet JSON valide',
      })
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.actif !== undefined || data.configuration !== undefined,
    {
      message: 'Au moins un champ modifiable (actif ou configuration) doit être fourni',
    }
  );

export type UpdatePdpProviderInputValidated = z.infer<typeof updatePdpProviderSchema>;

/**
 * Schéma de validation pour l'identifiant de plateforme PDP (UUID)
 */
export const pdpProviderIdParamSchema = z
  .string({ error: 'L’identifiant de la plateforme PDP est obligatoire' })
  .trim()
  .uuid({ error: 'L’identifiant de la plateforme PDP doit être un UUID valide' });
