'use client';

import React, { useState, useEffect, useId } from 'react';
import Link from 'next/link';
import {
  Receipt,
  CreditCard,
  Building,
  ShieldAlert,
  Save,
  RefreshCw,
  AlertTriangle,
  Sliders,
  Info,
  Lock,
  Power,
  PowerOff,
  Eye,
  EyeOff,
  CheckCircle2,
  FileCheck2,
  ExternalLink,
} from 'lucide-react';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import { apiClient } from '@/src/frontend/services/api-client';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Textarea } from '@/src/ui/components/Textarea';
import { Switch } from '@/src/ui/components/Switch';
import { Alert } from '@/src/ui/components/Alert';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/src/ui/components/Card';

// Types locaux pour les DTOs backend
interface InvoiceTemplateDto {
  id: number;
  nomEntite: string;
  adresseLigne1: string;
  adresseLigne2: string | null;
  codePostal: string;
  ville: string;
  siret: string;
  emailContact: string | null;
  telephoneContact: string | null;
  ibanMasque: string | null;
  mentionsLegalesPiedPage: string | null;
  logoDocumentId: string | null;
  updatedAt: string;
}

interface PaymentProviderDto {
  id: string;
  code: string;
  libelle: string;
  actif: boolean;
  configuration: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface PdpProviderDto {
  id: string;
  code: string;
  libelle: string;
  actif: boolean;
  disponible?: boolean;
  configuration: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

const UNAVAILABLE_PDP_CODES: readonly string[] = ['SERES', 'TIIME', 'INDY'];

interface BillingConfigDto {
  paiementEnLigneActif: boolean;
  suiviPaiementsActif: boolean;
  facturationElectroniqueActive: boolean;
  pdpConfiguration: Record<string, unknown>;
  updatedAt: string;
  warning?: string | null;
}

interface ProviderFieldDef {
  key: string;
  label: string;
  type: 'text' | 'password' | 'select' | 'textarea';
  placeholder?: string;
  helpText?: string;
  options?: { value: string; label: string }[];
  isSecret?: boolean;
}

const PROVIDER_FIELD_DEFINITIONS: Record<string, ProviderFieldDef[]> = {
  PAYFIP: [
    {
      key: 'mode',
      label: "Environnement d'exécution",
      type: 'select',
      options: [
        { value: 'TEST', label: 'Test / Homologation DGFiP' },
        { value: 'PRODUCTION', label: 'Production DGFiP' },
      ],
      helpText: 'Plateforme PayFiP ciblée',
    },
    {
      key: 'numcli',
      label: 'Numéro client DGFiP (numcli)',
      type: 'text',
      placeholder: 'ex: 000123 ou 999888',
      helpText: 'Identifiant à 6 chiffres attribué par la DGFiP',
    },
    {
      key: 'saisie',
      label: 'Type de saisie',
      type: 'select',
      options: [
        { value: 'T', label: 'Titre de recettes / Régie (T)' },
        { value: 'W', label: 'Paiement Web usager (W)' },
      ],
    },
    {
      key: 'url_notification',
      label: 'URL de notification serveur (IPN)',
      type: 'text',
      placeholder: 'https://votre-commune.fr/api/webhooks/payfip',
      helpText: 'URL appelée par la DGFiP lors de l’encaissement',
    },
    {
      key: 'url_retour',
      label: 'URL de retour usager',
      type: 'text',
      placeholder: 'https://votre-commune.fr/paiement/confirmation',
      helpText: 'Redirection de l’usager après validation ou abandon',
    },
  ],
  VIREMENT_MANUEL: [
    {
      key: 'titulaire',
      label: 'Titulaire du compte municipal',
      type: 'text',
      placeholder: 'ex: Régie des Salles — Trésorerie Principale',
      helpText: 'Nom du compte bancaire public',
    },
    {
      key: 'iban',
      label: 'Code IBAN',
      type: 'text',
      placeholder: 'FR76 3000 ...',
      helpText: 'Coordonnées bancaires pour le virement',
    },
    {
      key: 'bic',
      label: 'Code BIC / SWIFT',
      type: 'text',
      placeholder: 'BDFEFRPP...',
      helpText: 'Identifiant international de la banque',
    },
    {
      key: 'instructions',
      label: 'Instructions de virement pour l’usager',
      type: 'textarea',
      placeholder: 'Mentionner obligatoirement la référence de facture en libellé du virement.',
      helpText: 'Texte affiché sur les factures et avis de paiement',
    },
  ],
  PAYPAL: [
    {
      key: 'mode',
      label: 'Environnement PayPal',
      type: 'select',
      options: [
        { value: 'sandbox', label: 'Sandbox (Test)' },
        { value: 'production', label: 'Production (Live)' },
      ],
      helpText: 'Environnement REST ciblé',
    },
    {
      key: 'clientId',
      label: 'Client ID REST',
      type: 'text',
      placeholder: 'AX...',
      helpText: 'Identifiant client de l’application REST PayPal',
    },
    {
      key: 'clientSecret',
      label: 'Client Secret REST',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Clé secrète OAuth 2.0 PayPal (protégée et masquée)',
    },
    {
      key: 'webhookId',
      label: 'Webhook ID',
      type: 'text',
      placeholder: 'WH-...',
      helpText: 'Identifiant du webhook configuré dans la console PayPal',
    },
  ],
  STRIPE: [
    {
      key: 'mode',
      label: 'Environnement Stripe',
      type: 'select',
      options: [
        { value: 'test', label: 'Test' },
        { value: 'live', label: 'Production (Live)' },
      ],
      helpText: 'Environnement Stripe ciblé',
    },
    {
      key: 'publishableKey',
      label: 'Clé publique (Publishable Key)',
      type: 'text',
      placeholder: 'pk_test_... ou pk_live_...',
      helpText: 'Clé publique débutant par pk_test_ ou pk_live_',
    },
    {
      key: 'secretKey',
      label: 'Clé secrète API (Secret Key)',
      type: 'password',
      isSecret: true,
      placeholder: 'sk_test_... ou sk_live_...',
      helpText: 'Clé secrète API débutant par sk_test_ ou sk_live_',
    },
    {
      key: 'webhookSecret',
      label: 'Secret de webhook (Webhook Secret)',
      type: 'password',
      isSecret: true,
      placeholder: 'whsec_...',
      helpText: 'Secret de signature débutant par whsec_',
    },
  ],
  PAYPLUG: [
    {
      key: 'mode',
      label: 'Environnement Payplug',
      type: 'select',
      options: [
        { value: 'test', label: 'Test / Sandbox' },
        { value: 'live', label: 'Production (Live)' },
      ],
      helpText: 'Environnement Payplug ciblé',
    },
    {
      key: 'secretKey',
      label: 'Clé secrète API Payplug',
      type: 'password',
      isSecret: true,
      placeholder: 'sk_test_... ou sk_live_...',
      helpText: 'Clé secrète API débutant par sk_test_ ou sk_live_',
    },
    {
      key: 'notificationUrl',
      label: 'URL de notification IPN',
      type: 'text',
      placeholder: 'https://votre-commune.fr/api/webhooks/payplug',
      helpText: 'URL de callback appelée lors des validations de paiement',
    },
  ],
  ADYEN: [
    {
      key: 'mode',
      label: 'Environnement Adyen',
      type: 'select',
      options: [
        { value: 'test', label: 'Test' },
        { value: 'live', label: 'Production (Live)' },
      ],
      helpText: 'Environnement Adyen ciblé',
    },
    {
      key: 'merchantAccount',
      label: 'Compte marchand (Merchant Account)',
      type: 'text',
      placeholder: 'ex: CommuneIdaECOM',
      helpText: 'Identifiant unique de votre compte marchand Adyen',
    },
    {
      key: 'apiKey',
      label: 'Clé API Checkout (API Key)',
      type: 'password',
      isSecret: true,
      placeholder: 'AQEy...',
      helpText: 'Clé API générée dans le portail Customer Area d’Adyen',
    },
    {
      key: 'hmacKey',
      label: 'Clé HMAC de Webhook',
      type: 'password',
      isSecret: true,
      placeholder: 'Clé HMAC hexadécimale',
      helpText: 'Clé secrète de signature des webhooks Adyen',
    },
    {
      key: 'liveUrlPrefix',
      label: 'Préfixe d’URL Live (Optionnel)',
      type: 'text',
      placeholder: 'ex: 1797a84acf318797-CommuneIda',
      helpText: 'Requis uniquement en environnement de production Live',
    },
  ],
  MOLLIE: [
    {
      key: 'mode',
      label: 'Environnement Mollie',
      type: 'select',
      options: [
        { value: 'test', label: 'Test' },
        { value: 'live', label: 'Production (Live)' },
      ],
      helpText: 'Environnement Mollie ciblé',
    },
    {
      key: 'apiKey',
      label: 'Clé API Mollie',
      type: 'password',
      isSecret: true,
      placeholder: 'test_... ou live_...',
      helpText: 'Clé API débutant par test_ ou live_',
    },
    {
      key: 'webhookUrl',
      label: 'URL de Webhook Mollie',
      type: 'text',
      placeholder: 'https://votre-commune.fr/api/webhooks/mollie',
      helpText: 'URL publique appelée en POST par Mollie',
    },
    {
      key: 'profileId',
      label: 'Identifiant Profil marchand (Optionnel)',
      type: 'text',
      placeholder: 'pfl_...',
      helpText: 'Identifiant du profil de site Mollie',
    },
  ],
};

const PDP_FIELD_DEFINITIONS: Record<string, ProviderFieldDef[]> = {
  CHORUS_PRO: [
    {
      key: 'environnement',
      label: 'Environnement Chorus Pro / PISTE',
      type: 'select',
      options: [
        { value: 'sandbox', label: 'Bac à sable (Sandbox PISTE)' },
        { value: 'production', label: 'Production (PISTE / Chorus Pro)' },
      ],
      helpText: 'Plateforme PISTE et Chorus Pro ciblée',
    },
    {
      key: 'siret',
      label: 'Numéro SIRET de la collectivité',
      type: 'text',
      placeholder: 'ex: 21000000000010',
      helpText: 'SIRET à 14 chiffres de la structure raccordée sur Chorus Pro',
    },
    {
      key: 'clientId',
      label: 'Client ID OAuth2 PISTE',
      type: 'text',
      placeholder: 'ex: 01234567-89ab-cdef-0123-456789abcdef',
      helpText: 'Identifiant client de l’application créée sur le portail PISTE (piste.gouv.fr)',
    },
    {
      key: 'clientSecret',
      label: 'Client Secret OAuth2 PISTE',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Clé secrète de l’application PISTE pour l’obtention du jeton OAuth2',
    },
    {
      key: 'identifiantTechnique',
      label: 'Identifiant du compte technique Chorus Pro',
      type: 'text',
      placeholder: 'ex: TECH_COLLECTIVITE',
      helpText: 'Identifiant du compte technique rattaché à la fiche structure Chorus Pro',
    },
    {
      key: 'motDePasseTechnique',
      label: 'Mot de passe du compte technique Chorus Pro',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Mot de passe transmis encodé en base64 dans l’en-tête cpro-account',
    },
    {
      key: 'idStructureCpp',
      label: 'Identifiant Structure Chorus Pro (idStructureCPP)',
      type: 'text',
      placeholder: 'Résolution automatique via SIRET...',
      helpText:
        'Identifiant numérique unique de la structure dans Chorus Pro (résolu via /cpro/structures/v1/rechercher)',
    },
    {
      key: 'idUtilisateurCourant',
      label: 'Identifiant Utilisateur Chorus Pro (idUtilisateurCourant)',
      type: 'text',
      placeholder: 'Résolution automatique via compte technique...',
      helpText:
        'Identifiant numérique unique de l’utilisateur technique (résolu via /cpro/utilisateurs/v1/monCompte/recuperer/rattachements)',
    },
    {
      key: 'codeCoordonneesBancairesFournisseur',
      label: 'Code Coordonnées Bancaires (RIB Chorus Pro)',
      type: 'text',
      placeholder: 'Résolution automatique des coordonnées...',
      helpText:
        'Code du compte bancaire public enregistré sur la structure (/cpro/transverses/v1/recuperer/coordbanc/valides)',
    },
  ],
  SERES: [
    {
      key: 'environnement',
      label: 'Environnement d’exécution Seres',
      type: 'select',
      options: [
        { value: 'recette', label: 'Recette / Homologation Seres' },
        { value: 'production', label: 'Production Seres (Docaposte)' },
      ],
      helpText: 'Environnement cible Seres (Docaposte — DGFiP n°0020)',
    },
    {
      key: 'identifiantCompte',
      label: 'Identifiant de compte / contrat Seres',
      type: 'text',
      placeholder: 'ex: SERES-DOCA-00001',
      helpText: 'Numéro de compte ou de convention communiqué lors de l’onboarding',
    },
    {
      key: 'cleApi',
      label: 'Clé d’accès / Jeton d’API Seres',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Jeton de raccordement sécurisé fourni par Seres',
    },
    {
      key: 'urlAcces',
      label: 'URL du point d’accès Seres (Optionnel)',
      type: 'text',
      placeholder: 'https://gateway.seres.fr/api/v1',
      helpText: 'Point d’accès d’émission spécifié au contrat de raccordement',
    },
  ],
  PENNYLANE: [
    {
      key: 'apiKey',
      label: 'Clé API Pennylane (Company API Key)',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Clé générée depuis les paramètres de votre compte Pennylane (Bearer token)',
    },
  ],
  TIIME: [
    {
      key: 'identifiantPartenaire',
      label: 'Identifiant partenaire / intégrateur Tiime',
      type: 'text',
      placeholder: 'ex: TIIME-PARTNER-ID',
      helpText: 'Identifiant attribué par le partenaire d’intégration certifié Tiime',
    },
    {
      key: 'jetonAcces',
      label: 'Jeton d’accès API Tiime',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Clé ou jeton de connexion OAuth2 fourni pour votre collectivité',
    },
  ],
  SELLSY: [
    {
      key: 'typeAcces',
      label: 'Type d’accès API Sellsy (APIV2)',
      type: 'select',
      options: [
        { value: 'personnel', label: 'Personnel (Client Credentials / Usage interne)' },
        { value: 'prive', label: 'Privé (OAuth 2.0 avec redirection)' },
      ],
      helpText: 'Type d’authentification configuré dans la console Sellsy',
    },
    {
      key: 'clientId',
      label: 'Client ID Sellsy',
      type: 'text',
      placeholder: 'ex: sellsy_client_id_123',
      helpText: 'Identifiant client de l’application API v2 Sellsy',
    },
    {
      key: 'clientSecret',
      label: 'Client Secret Sellsy',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Secret OAuth2 généré dans votre espace développeur Sellsy',
    },
    {
      key: 'urlRedirection',
      label: 'URL de redirection (Obligatoire si type Privé)',
      type: 'text',
      placeholder: 'https://votre-commune.fr/api/pdp/sellsy/callback',
      helpText: 'URL de callback enregistrée pour le flux OAuth2 Privé',
    },
  ],
  INDY: [
    {
      key: 'jetonAcces',
      label: 'Jeton d’accès / Identifiant technique Indy',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText: 'Clé ou identifiant de connexion dédié transmis pour votre structure',
    },
  ],
  ODOO: [
    {
      key: 'urlInstance',
      label: 'URL de l’instance Odoo',
      type: 'text',
      placeholder: 'https://ma-commune.odoo.com',
      helpText: 'Adresse web complète de votre instance Odoo (offre Custom requise)',
    },
    {
      key: 'database',
      label: 'Nom de la base de données Odoo',
      type: 'text',
      placeholder: 'ex: collectivite_prod',
      helpText: 'Identifiant technique de la base de données Odoo',
    },
    {
      key: 'login',
      label: 'Identifiant / Login utilisateur Odoo',
      type: 'text',
      placeholder: 'ex: facturation@collectivite.fr',
      helpText: 'Adresse email du compte de service Odoo',
    },
    {
      key: 'apiKey',
      label: 'Clé API Odoo (API Key)',
      type: 'password',
      isSecret: true,
      placeholder: '••••••••',
      helpText:
        'Clé API générée dans Paramètres > Sécurité du compte Odoo (remplace le mot de passe)',
    },
  ],
};

export default function AdminFacturationPage() {
  const nomEntiteId = useId();
  const siretId = useId();
  const adresse1Id = useId();
  const adresse2Id = useId();
  const codePostalId = useId();
  const villeId = useId();
  const emailContactId = useId();
  const telContactId = useId();
  const ibanMasqueId = useId();
  const mentionsLegalesId = useId();
  const logoDocId = useId();

  // --- Authentification & Droits ---
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);

  // --- États Section 1 : Gabarit de facturation ---
  const [template, setTemplate] = useState<InvoiceTemplateDto | null>(null);
  const [templateForm, setTemplateForm] = useState({
    nomEntite: '',
    adresseLigne1: '',
    adresseLigne2: '',
    codePostal: '',
    ville: '',
    siret: '',
    emailContact: '',
    telephoneContact: '',
    ibanMasque: '',
    mentionsLegalesPiedPage: '',
  });
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(true);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [templateFeedback, setTemplateFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    details?: string[];
  } | null>(null);

  // --- États Section 2 : Prestataires de paiement ---
  const [providers, setProviders] = useState<PaymentProviderDto[]>([]);
  const [providerForms, setProviderForms] = useState<Record<string, Record<string, string>>>({});
  const [providerFieldErrors, setProviderFieldErrors] = useState<
    Record<string, Record<string, string>>
  >({});
  const [showSecretFields, setShowSecretFields] = useState<Record<string, boolean>>({});
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);
  const [savingProviderId, setSavingProviderId] = useState<string | null>(null);
  const [providersFeedback, setProvidersFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
    providerId?: string;
  } | null>(null);

  // --- États Section 3 : Plateformes PDP ---
  const [pdpProviders, setPdpProviders] = useState<PdpProviderDto[]>([]);
  const [pdpForms, setPdpForms] = useState<Record<string, Record<string, string>>>({});
  const [pdpFieldErrors, setPdpFieldErrors] = useState<Record<string, Record<string, string>>>({});
  const [showPdpSecretFields, setShowPdpSecretFields] = useState<Record<string, boolean>>({});
  const [isLoadingPdp, setIsLoadingPdp] = useState(true);
  const [savingPdpId, setSavingPdpId] = useState<string | null>(null);
  const [pdpFeedback, setPdpFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
    providerId?: string;
  } | null>(null);

  // --- États Section 4 : Bascules facturation / paiement ---
  const [billingConfig, setBillingConfig] = useState<BillingConfigDto | null>(null);
  const [billingConfigForm, setBillingConfigForm] = useState({
    paiementEnLigneActif: false,
    suiviPaiementsActif: true,
    facturationElectroniqueActive: false,
  });
  const [isLoadingBillingConfig, setIsLoadingBillingConfig] = useState(true);
  const [isSavingBillingConfig, setIsSavingBillingConfig] = useState(false);
  const [billingConfigWarning, setBillingConfigWarning] = useState<string | null>(null);
  const [billingConfigFeedback, setBillingConfigFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    details?: string[];
  } | null>(null);

  // --- Onglet actif pour l'ergonomie ---
  const [activeTab, setActiveTab] = useState<'template' | 'providers' | 'pdp' | 'toggles'>(
    'template',
  );

  // 1. Vérification de l'authentification avec motif standard
  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any>('/api/auth/me')
      .then(res => {
        if (isMounted && res.success) {
          const u = res.data?.user || (res.data?.id ? res.data : null);
          setCurrentUser(u);
        }
      })
      .catch(() => {
        if (isMounted) setCurrentUser(null);
      })
      .finally(() => {
        if (isMounted) setIsLoadingAuth(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const userRole = currentUser?.roleId || currentUser?.role || null;
  const isAuthorized = userRole === 'ADMINISTRATEUR';

  // 2. Chargement des données des modules si autorisé
  const fetchTemplate = async () => {
    setIsLoadingTemplate(true);
    try {
      const res = await apiClient.get<InvoiceTemplateDto>('/api/invoice-template');
      if (res.success && res.data) {
        setTemplate(res.data);
        setTemplateForm({
          nomEntite: res.data.nomEntite || '',
          adresseLigne1: res.data.adresseLigne1 || '',
          adresseLigne2: res.data.adresseLigne2 || '',
          codePostal: res.data.codePostal || '',
          ville: res.data.ville || '',
          siret: res.data.siret || '',
          emailContact: res.data.emailContact || '',
          telephoneContact: res.data.telephoneContact || '',
          ibanMasque: res.data.ibanMasque || '',
          mentionsLegalesPiedPage: res.data.mentionsLegalesPiedPage || '',
        });
      }
    } catch (err: any) {
      setTemplateFeedback({
        type: 'error',
        message: err.message || 'Impossible de charger le gabarit de facturation',
      });
    } finally {
      setIsLoadingTemplate(false);
    }
  };

  const fetchProviders = async () => {
    setIsLoadingProviders(true);
    try {
      const res = await apiClient.get<PaymentProviderDto[]>('/api/payment-providers');
      if (res.success && Array.isArray(res.data)) {
        setProviders(res.data);
        const forms: Record<string, Record<string, string>> = {};
        res.data.forEach(p => {
          const cfg = (p.configuration || {}) as Record<string, unknown>;
          const formValues: Record<string, string> = {};
          Object.entries(cfg).forEach(([k, v]) => {
            formValues[k] = v === null || v === undefined ? '' : String(v);
          });
          if (!formValues.mode) {
            if (p.code === 'PAYFIP') formValues.mode = 'TEST';
            else if (p.code === 'PAYPAL') formValues.mode = 'sandbox';
            else if (['STRIPE', 'PAYPLUG', 'ADYEN', 'MOLLIE'].includes(p.code))
              formValues.mode = 'test';
          }
          forms[p.id] = formValues;
        });
        setProviderForms(forms);
      }
    } catch (err: any) {
      setProvidersFeedback({
        type: 'error',
        message: err.message || 'Impossible de charger le catalogue des prestataires',
      });
    } finally {
      setIsLoadingProviders(false);
    }
  };

  const fetchPdpProviders = async () => {
    setIsLoadingPdp(true);
    try {
      const res = await apiClient.get<PdpProviderDto[]>('/api/pdp-providers');
      if (res.success && Array.isArray(res.data)) {
        setPdpProviders(res.data);
        const forms: Record<string, Record<string, string>> = {};
        res.data.forEach(p => {
          const cfg = (p.configuration || {}) as Record<string, unknown>;
          const formValues: Record<string, string> = {};
          Object.entries(cfg).forEach(([k, v]) => {
            formValues[k] = v === null || v === undefined ? '' : String(v);
          });
          // Valeurs par défaut ergonomiques
          if (p.code === 'CHORUS_PRO') {
            if (!formValues.environnement) formValues.environnement = 'sandbox';
          } else if (p.code === 'SERES') {
            if (!formValues.environnement) formValues.environnement = 'recette';
          } else if (p.code === 'SELLSY') {
            if (!formValues.typeAcces) formValues.typeAcces = 'personnel';
          }
          forms[p.id] = formValues;
        });
        setPdpForms(forms);
      }
    } catch (err: any) {
      setPdpFeedback({
        type: 'error',
        message: err.message || 'Impossible de charger le catalogue des plateformes PDP',
      });
    } finally {
      setIsLoadingPdp(false);
    }
  };

  const fetchBillingConfig = async () => {
    setIsLoadingBillingConfig(true);
    try {
      const res = await apiClient.get<BillingConfigDto>('/api/billing-config');
      if (res.success && res.data) {
        setBillingConfig(res.data);
        setBillingConfigForm({
          paiementEnLigneActif: Boolean(res.data.paiementEnLigneActif),
          suiviPaiementsActif: Boolean(res.data.suiviPaiementsActif),
          facturationElectroniqueActive: Boolean(res.data.facturationElectroniqueActive),
        });
        setBillingConfigWarning((res as any).warning || (res.data as any)?.warning || null);
      }
    } catch (err: any) {
      setBillingConfigFeedback({
        type: 'error',
        message: err.message || 'Impossible de charger la configuration de facturation',
      });
    } finally {
      setIsLoadingBillingConfig(false);
    }
  };

  useEffect(() => {
    if (isAuthorized) {
      void (async () => {
        await fetchTemplate();
        await fetchProviders();
        await fetchPdpProviders();
        await fetchBillingConfig();
      })();
    }
  }, [isAuthorized]);

  // --- Handlers Section 1 : Gabarit de facturation ---
  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setTemplateFeedback(null);

    const errors: string[] = [];
    if (!templateForm.nomEntite.trim()) errors.push("Le nom de l'entité est obligatoire.");
    if (!templateForm.adresseLigne1.trim()) errors.push("L'adresse (ligne 1) est obligatoire.");
    if (!templateForm.codePostal.trim()) errors.push('Le code postal est obligatoire.');
    if (!templateForm.ville.trim()) errors.push('La ville est obligatoire.');
    const siretClean = templateForm.siret.trim();
    if (!siretClean) {
      errors.push('Le numéro SIRET est obligatoire.');
    } else if (!/^[0-9]{14}$/.test(siretClean)) {
      errors.push('Le numéro SIRET doit être composé d’exactement 14 chiffres.');
    }

    if (errors.length > 0) {
      setTemplateFeedback({
        type: 'error',
        message: 'Veuillez corriger les champs obligatoires avant enregistrement.',
        details: errors,
      });
      return;
    }

    setIsSavingTemplate(true);
    try {
      const payload = {
        nomEntite: templateForm.nomEntite.trim(),
        adresseLigne1: templateForm.adresseLigne1.trim(),
        adresseLigne2: templateForm.adresseLigne2.trim() || null,
        codePostal: templateForm.codePostal.trim(),
        ville: templateForm.ville.trim(),
        siret: siretClean,
        emailContact: templateForm.emailContact.trim() || null,
        telephoneContact: templateForm.telephoneContact.trim() || null,
        ibanMasque: templateForm.ibanMasque.trim() || null,
        mentionsLegalesPiedPage: templateForm.mentionsLegalesPiedPage.trim() || null,
      };

      const res = await apiClient.patch<InvoiceTemplateDto>('/api/invoice-template', payload);
      if (res.success && res.data) {
        setTemplate(res.data);
        setTemplateFeedback({
          type: 'success',
          message: (res as any).message || 'Gabarit de facturation enregistré avec succès.',
        });
      } else {
        throw new Error(
          res.error?.message || (res as any).error || 'Erreur lors de la sauvegarde du gabarit',
        );
      }
    } catch (err: any) {
      setTemplateFeedback({
        type: 'error',
        message: err.message || 'Erreur lors de la mise à jour du gabarit de facturation.',
      });
    } finally {
      setIsSavingTemplate(false);
    }
  };

  // --- Handlers Section 2 : Prestataires de paiement ---
  const handleProviderFieldChange = (providerId: string, fieldKey: string, value: string) => {
    setProviderForms(prev => ({
      ...prev,
      [providerId]: {
        ...(prev[providerId] || {}),
        [fieldKey]: value,
      },
    }));
    setProviderFieldErrors(prev => {
      const current = { ...(prev[providerId] || {}) };
      delete current[fieldKey];
      return { ...prev, [providerId]: current };
    });
  };

  const toggleSecretVisibility = (fieldKeyId: string) => {
    setShowSecretFields(prev => ({
      ...prev,
      [fieldKeyId]: !prev[fieldKeyId],
    }));
  };

  const handleUpdateProvider = async (provider: PaymentProviderDto, newActifStatus?: boolean) => {
    setProvidersFeedback(null);
    const id = provider.id;
    const targetActif = newActifStatus !== undefined ? newActifStatus : provider.actif;
    const currentForm = providerForms[id] || {};

    const cleanedConfig: Record<string, unknown> = {};
    Object.entries(currentForm).forEach(([k, v]) => {
      if (v !== undefined && v !== '') {
        cleanedConfig[k] = v;
      }
    });

    setSavingProviderId(id);
    setProviderFieldErrors(prev => ({ ...prev, [id]: {} }));

    try {
      const payload = {
        actif: targetActif,
        configuration: cleanedConfig,
      };

      const res = await apiClient.patch<PaymentProviderDto>(
        `/api/payment-providers/${id}`,
        payload,
      );
      if (res.success && res.data) {
        const updatedProvider = res.data;
        setProviders(prev => prev.map(p => (p.id === id ? updatedProvider : p)));
        const returnedForm: Record<string, string> = {};
        Object.entries(updatedProvider.configuration || {}).forEach(([k, v]) => {
          returnedForm[k] = v === null || v === undefined ? '' : String(v);
        });
        setProviderForms(prev => ({ ...prev, [id]: returnedForm }));
        setProvidersFeedback({
          type: 'success',
          message: `Prestataire [${updatedProvider.libelle}] mis à jour avec succès (${updatedProvider.actif ? 'Actif' : 'Inactif'}).`,
          providerId: id,
        });
      } else {
        const errorMsg =
          res.error?.message || (res as any).error || 'Échec de mise à jour du prestataire';
        const details = (res as any).error?.details;
        if (Array.isArray(details)) {
          const errorsByField: Record<string, string> = {};
          details.forEach((d: { path?: string; message?: string }) => {
            const fieldKey = d.path?.replace(/^configuration\./, '') || d.path || 'general';
            errorsByField[fieldKey] = d.message || 'Valeur invalide';
          });
          setProviderFieldErrors(prev => ({ ...prev, [id]: errorsByField }));
        }
        throw new Error(errorMsg);
      }
    } catch (err: any) {
      setProvidersFeedback({
        type: 'error',
        message: err.message || 'Erreur lors de la mise à jour du prestataire de paiement.',
        providerId: id,
      });
    } finally {
      setSavingProviderId(null);
    }
  };

  // --- Handlers Section 3 : Plateformes PDP ---
  const handlePdpFieldChange = (pdpId: string, fieldKey: string, value: string) => {
    setPdpForms(prev => ({
      ...prev,
      [pdpId]: {
        ...(prev[pdpId] || {}),
        [fieldKey]: value,
      },
    }));
    setPdpFieldErrors(prev => {
      const current = { ...(prev[pdpId] || {}) };
      delete current[fieldKey];
      return { ...prev, [pdpId]: current };
    });
  };

  const togglePdpSecretVisibility = (fieldKeyId: string) => {
    setShowPdpSecretFields(prev => ({
      ...prev,
      [fieldKeyId]: !prev[fieldKeyId],
    }));
  };

  const handleUpdatePdpProvider = async (provider: PdpProviderDto, newActifStatus?: boolean) => {
    setPdpFeedback(null);
    const id = provider.id;
    const targetActif = newActifStatus !== undefined ? newActifStatus : provider.actif;

    // Protection front-end : refus d'activation pour les plateformes non disponibles
    if (
      targetActif &&
      (provider.disponible === false || UNAVAILABLE_PDP_CODES.includes(provider.code))
    ) {
      setPdpFeedback({
        type: 'warning',
        message: `L'activation de la plateforme [${provider.libelle}] est impossible : cette intégration n'est pas disponible pour le moment (absence d'API self-service publique confirmée).`,
        providerId: id,
      });
      return;
    }

    const currentForm = pdpForms[id] || {};

    const cleanedConfig: Record<string, unknown> = {};
    Object.entries(currentForm).forEach(([k, v]) => {
      if (v !== undefined && v !== '') {
        cleanedConfig[k] = v;
      }
    });

    setSavingPdpId(id);
    setPdpFieldErrors(prev => ({ ...prev, [id]: {} }));

    try {
      const payload = {
        actif: targetActif,
        configuration: cleanedConfig,
      };

      const res = await apiClient.patch<PdpProviderDto>(`/api/pdp-providers/${id}`, payload);
      if (res.success && res.data) {
        const updatedPdp = res.data;
        setPdpProviders(prev => prev.map(p => (p.id === id ? updatedPdp : p)));
        const returnedForm: Record<string, string> = {};
        Object.entries(updatedPdp.configuration || {}).forEach(([k, v]) => {
          returnedForm[k] = v === null || v === undefined ? '' : String(v);
        });
        setPdpForms(prev => ({ ...prev, [id]: returnedForm }));
        setPdpFeedback({
          type: 'success',
          message: `Plateforme PDP [${updatedPdp.libelle}] mise à jour avec succès (${updatedPdp.actif ? 'Active' : 'Inactive'}).`,
          providerId: id,
        });

        // Si la plateforme devient active et que la transmission globale est inactive, on synchronise
        if (updatedPdp.actif && !billingConfigForm.facturationElectroniqueActive) {
          setBillingConfigForm(prev => ({ ...prev, facturationElectroniqueActive: true }));
          void apiClient.patch('/api/billing-config', {
            facturationElectroniqueActive: true,
            pdpConfiguration: {
              activePlatform: updatedPdp.code,
              libelle: updatedPdp.libelle,
              mode: 'CATALOGUE_PDP',
            },
          });
        }
      } else {
        const errorMsg =
          res.error?.message || (res as any).error || 'Échec de mise à jour de la plateforme PDP';
        const details = (res as any).error?.details;
        if (Array.isArray(details)) {
          const errorsByField: Record<string, string> = {};
          details.forEach((d: { path?: string; message?: string }) => {
            const fieldKey = d.path?.replace(/^configuration\./, '') || d.path || 'general';
            errorsByField[fieldKey] = d.message || 'Valeur invalide';
          });
          setPdpFieldErrors(prev => ({ ...prev, [id]: errorsByField }));
        }
        throw new Error(errorMsg);
      }
    } catch (err: any) {
      setPdpFeedback({
        type: 'error',
        message: err.message || 'Erreur lors de la mise à jour de la plateforme PDP.',
        providerId: id,
      });
    } finally {
      setSavingPdpId(null);
    }
  };

  // --- Handlers Section 4 : Bascules facturation / paiement ---
  const handleSaveBillingConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBillingConfigFeedback(null);

    // Contrôle d'activation de la facturation électronique globale
    if (billingConfigForm.facturationElectroniqueActive) {
      const hasActivePdp = pdpProviders.some(p => p.actif);
      const hasConfiguredPdp = pdpProviders.some(
        p => p.configuration && Object.keys(p.configuration).length > 0,
      );

      if (!hasActivePdp && !hasConfiguredPdp) {
        setBillingConfigFeedback({
          type: 'error',
          message:
            "L'activation de la transmission électronique requiert qu'au moins une plateforme PDP (ex : Chorus Pro / PPF) soit configurée dans le catalogue.",
        });
        return;
      }
    }

    setIsSavingBillingConfig(true);
    try {
      const activePdpList = pdpProviders.filter(p => p.actif).map(p => p.code);
      const payload: Record<string, unknown> = {
        paiementEnLigneActif: billingConfigForm.paiementEnLigneActif,
        suiviPaiementsActif: billingConfigForm.suiviPaiementsActif,
        facturationElectroniqueActive: billingConfigForm.facturationElectroniqueActive,
      };

      if (billingConfigForm.facturationElectroniqueActive) {
        payload.pdpConfiguration = {
          mode: 'CATALOGUE_PDP',
          plateformesActives: activePdpList,
          timestamp: new Date().toISOString(),
        };
      }

      const res = await apiClient.patch<BillingConfigDto>('/api/billing-config', payload);
      if (res.success && res.data) {
        setBillingConfig(res.data);
        setBillingConfigWarning((res as any).warning || (res.data as any)?.warning || null);
        setBillingConfigFeedback({
          type: 'success',
          message:
            (res as any).message || 'Options et bascules de facturation enregistrées avec succès.',
        });
      } else {
        throw new Error(
          res.error?.message || (res as any).error || 'Erreur lors de la mise à jour des options',
        );
      }
    } catch (err: any) {
      setBillingConfigFeedback({
        type: 'error',
        message: err.message || 'Erreur lors de la mise à jour de la configuration.',
      });
    } finally {
      setIsSavingBillingConfig(false);
    }
  };

  // --- Affichage Chargement Auth ---
  if (isLoadingAuth) {
    return (
      <AdminLayout title="Facturation &amp; Prestataires de Paiement">
        <div className="flex flex-col items-center justify-center py-24 space-y-4">
          <RefreshCw className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
          <p className="text-xs text-slate-500 font-medium">
            Vérification des habilitations administrateur...
          </p>
        </div>
      </AdminLayout>
    );
  }

  // --- Affichage Accès Restreint ---
  if (!isAuthorized) {
    return (
      <AdminLayout title="Accès Restreint">
        <div
          id="acces-restreint-facturation"
          className="max-w-xl mx-auto my-12 p-8 bg-white border border-rose-200 rounded-2xl shadow-xs text-center space-y-4"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Accès réservé aux administrateurs système
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            La configuration de la facturation, des prestataires de paiement et des plateformes de
            dématérialisation électronique (PDP) est strictement réservée au profil{' '}
            <span className="font-semibold text-slate-800">ADMINISTRATEUR</span>.
          </p>
          <div className="pt-2">
            <Link href="/connexion">
              <Button id="btn-login-admin" variant="outline" size="sm">
                Se connecter avec un compte administrateur
              </Button>
            </Link>
          </div>
        </div>
      </AdminLayout>
    );
  }

  const activePdpCount = pdpProviders.filter(p => p.actif).length;

  return (
    <AdminLayout
      breadcrumbs={[
        { label: 'Administration', href: '/admin' },
        { label: 'Facturation & Prestataires', isCurrent: true },
      ]}
      title="Facturation, Prestataires &amp; Dématérialisation"
      subtitle="Gestion du gabarit légal de facturation, du catalogue des prestataires de paiement et des plateformes PDP."
      actions={
        <div className="flex items-center gap-2">
          <Link href="/admin">
            <Button id="btn-nav-admin-themes" variant="outline" size="sm">
              <Sliders className="w-3.5 h-3.5 mr-1.5" />
              Thèmes &amp; Système
            </Button>
          </Link>
          <Button
            id="btn-refresh-all-facturation"
            variant="ghost"
            size="sm"
            onClick={() => {
              fetchTemplate();
              fetchProviders();
              fetchPdpProviders();
              fetchBillingConfig();
            }}
            title="Rafraîchir les données"
            aria-label="Actualiser les données de facturation"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Actualiser
          </Button>
        </div>
      }
    >
      <div className="space-y-6 max-w-6xl">
        {/* Navigation par Onglets */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
          <button
            type="button"
            id="tab-btn-template"
            onClick={() => setActiveTab('template')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              activeTab === 'template'
                ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>1. Gabarit de facturation</span>
          </button>
          <button
            type="button"
            id="tab-btn-providers"
            onClick={() => setActiveTab('providers')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              activeTab === 'providers'
                ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>2. Prestataires de paiement</span>
            <span className="ml-1 text-xxs px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-800">
              {providers.length}
            </span>
          </button>
          <button
            type="button"
            id="tab-btn-pdp"
            onClick={() => setActiveTab('pdp')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              activeTab === 'pdp'
                ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FileCheck2 className="w-4 h-4" />
            <span>3. Facturation électronique (PDP)</span>
            <span
              className={`ml-1 text-xxs px-1.5 py-0.5 rounded-full font-bold ${
                activePdpCount > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {activePdpCount > 0
                ? `${activePdpCount} active${activePdpCount > 1 ? 's' : ''}`
                : pdpProviders.length}
            </span>
          </button>
          <button
            type="button"
            id="tab-btn-toggles"
            onClick={() => setActiveTab('toggles')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              activeTab === 'toggles'
                ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>4. Bascules &amp; Options</span>
          </button>
        </div>

        {/* ========================================================================= */}
        {/* SECTION 1 : GABARIT DE FACTURATION                                       */}
        {/* ========================================================================= */}
        {activeTab === 'template' && (
          <div id="section-gabarit-facturation" className="space-y-6">
            {templateFeedback && (
              <Alert
                variant={templateFeedback.type}
                title={templateFeedback.type === 'success' ? 'Succès' : 'Erreur de validation'}
                onClose={() => setTemplateFeedback(null)}
              >
                <p>{templateFeedback.message}</p>
                {templateFeedback.details && templateFeedback.details.length > 0 && (
                  <ul className="mt-2 list-disc list-inside space-y-1 text-xs">
                    {templateFeedback.details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                )}
              </Alert>
            )}

            <Card className="border-slate-200 shadow-xs">
              <CardHeader className="bg-slate-50/50 border-b border-slate-200 pb-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                      <Building className="w-4 h-4 text-[var(--theme-primary)]" />
                      <span>Coordonnées légales &amp; En-tête des factures</span>
                    </CardTitle>
                    <CardDescription>
                      Ces informations figurent obligatoirement sur les avis des sommes à payer et
                      factures générées par PubliLoc.
                    </CardDescription>
                  </div>
                  {template?.updatedAt && (
                    <span className="text-xxs text-slate-400 bg-white border border-slate-200 px-2 py-1 rounded-md">
                      Dernière mise à jour : {new Date(template.updatedAt).toLocaleString('fr-FR')}
                    </span>
                  )}
                </div>
              </CardHeader>

              {isLoadingTemplate ? (
                <CardContent className="py-12 flex justify-center">
                  <RefreshCw className="w-6 h-6 animate-spin text-[var(--theme-primary)]" />
                </CardContent>
              ) : (
                <form id="form-gabarit-facturation" onSubmit={handleSaveTemplate}>
                  <CardContent className="p-6 space-y-6">
                    <div>
                      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-primary)]"></span>
                        Identification de l&apos;Émetteur (Champs obligatoires)
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Input
                          id={nomEntiteId}
                          label="Nom de l'entité publique émettrice"
                          placeholder="Ex: Commune de Ma Ville"
                          value={templateForm.nomEntite}
                          onChange={e =>
                            setTemplateForm(prev => ({ ...prev, nomEntite: e.target.value }))
                          }
                          isRequired
                          helperText="Dénomination légale de la collectivité"
                        />
                        <Input
                          id={siretId}
                          label="Numéro SIRET (14 chiffres)"
                          placeholder="Ex: 21000000000010"
                          value={templateForm.siret}
                          onChange={e =>
                            setTemplateForm(prev => ({ ...prev, siret: e.target.value }))
                          }
                          isRequired
                          maxLength={14}
                          helperText="Identifiant légal de l'établissement public"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-primary)]"></span>
                        Adresse du Siège (Obligatoire)
                      </h3>
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <Input
                            id={adresse1Id}
                            label="Adresse (Ligne 1)"
                            placeholder="Ex: 1 Place de la Mairie"
                            value={templateForm.adresseLigne1}
                            onChange={e =>
                              setTemplateForm(prev => ({ ...prev, adresseLigne1: e.target.value }))
                            }
                            isRequired
                          />
                          <Input
                            id={adresse2Id}
                            label="Complément d'adresse (Optionnel)"
                            placeholder="Ex: CS 50001, Bâtiment B"
                            value={templateForm.adresseLigne2}
                            onChange={e =>
                              setTemplateForm(prev => ({ ...prev, adresseLigne2: e.target.value }))
                            }
                          />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <Input
                            id={codePostalId}
                            label="Code postal"
                            placeholder="Ex: 75001"
                            value={templateForm.codePostal}
                            onChange={e =>
                              setTemplateForm(prev => ({ ...prev, codePostal: e.target.value }))
                            }
                            isRequired
                            maxLength={10}
                          />
                          <div className="md:col-span-2">
                            <Input
                              id={villeId}
                              label="Ville"
                              placeholder="Ex: Ma Ville"
                              value={templateForm.ville}
                              onChange={e =>
                                setTemplateForm(prev => ({ ...prev, ville: e.target.value }))
                              }
                              isRequired
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-primary)]"></span>
                        Contacts &amp; Coordonnées Bancaires
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <Input
                          id={emailContactId}
                          type="email"
                          label="Email de contact facturation"
                          placeholder="facturation@collectivite.fr"
                          value={templateForm.emailContact}
                          onChange={e =>
                            setTemplateForm(prev => ({ ...prev, emailContact: e.target.value }))
                          }
                          helperText="Destinataire des réclamations usagers"
                        />
                        <Input
                          id={telContactId}
                          label="Téléphone du service financier"
                          placeholder="01 23 45 67 89"
                          value={templateForm.telephoneContact}
                          onChange={e =>
                            setTemplateForm(prev => ({ ...prev, telephoneContact: e.target.value }))
                          }
                          helperText="Contact téléphonique direct"
                        />
                        <Input
                          id={ibanMasqueId}
                          label="IBAN masqué (affichage facture)"
                          placeholder="FR76 •••• •••• •••• •••• •••• 123"
                          value={templateForm.ibanMasque}
                          onChange={e =>
                            setTemplateForm(prev => ({ ...prev, ibanMasque: e.target.value }))
                          }
                          helperText="Pour virement administratif (masqué)"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-4">
                      <Textarea
                        id={mentionsLegalesId}
                        label="Mentions légales de pied de page"
                        placeholder="Ex : Exonération de TVA en application de l'article 261-7-1° du CGI. En cas de non-paiement, poursuites engagées par la Trésorerie Principale."
                        value={templateForm.mentionsLegalesPiedPage}
                        onChange={e =>
                          setTemplateForm(prev => ({
                            ...prev,
                            mentionsLegalesPiedPage: e.target.value,
                          }))
                        }
                        rows={3}
                        helperText="Texte réglementaire imprimé en bas de chaque page de facture"
                      />

                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                        <label
                          htmlFor={logoDocId}
                          className="block text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5 text-slate-400" />
                          <span>Logo officiel (logoDocumentId) — Lecture seule</span>
                        </label>
                        <input
                          id={logoDocId}
                          type="text"
                          readOnly
                          disabled
                          value={
                            template?.logoDocumentId || 'Aucun document associé (valeur par défaut)'
                          }
                          className="w-full text-xs font-mono text-slate-500 bg-slate-100/80 border border-slate-200 rounded-lg px-3 py-2 cursor-not-allowed"
                        />
                        <p className="text-xxs text-slate-500 flex items-center gap-1">
                          <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            Le mécanisme d&apos;upload et d&apos;association documentaire sera
                            raccordé dans un lot ultérieur.
                          </span>
                        </p>
                      </div>
                    </div>
                  </CardContent>

                  <CardFooter className="bg-slate-50/70 border-t border-slate-200 p-4 flex justify-end">
                    <Button
                      id="btn-submit-gabarit"
                      type="submit"
                      variant="primary"
                      disabled={isSavingTemplate}
                      className="min-w-[160px]"
                    >
                      {isSavingTemplate ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                          Enregistrement...
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5 mr-1.5" />
                          Enregistrer le gabarit
                        </>
                      )}
                    </Button>
                  </CardFooter>
                </form>
              )}
            </Card>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SECTION 2 : PRESTATAIRES DE PAIEMENT                                     */}
        {/* ========================================================================= */}
        {activeTab === 'providers' && (
          <div id="section-prestataires-paiement" className="space-y-6">
            {providersFeedback && (
              <Alert
                variant={providersFeedback.type}
                title={
                  providersFeedback.type === 'success'
                    ? 'Succès'
                    : providersFeedback.type === 'warning'
                      ? 'Avertissement de validation'
                      : 'Erreur'
                }
                onClose={() => setProvidersFeedback(null)}
              >
                <p>{providersFeedback.message}</p>
              </Alert>
            )}

            <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 text-xs text-blue-900 leading-relaxed flex items-start gap-3">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold mb-0.5">
                  Règle technique d&apos;activation des prestataires :
                </p>
                <p>
                  Un prestataire ne peut pas être activé si ses paramètres techniques sont
                  incomplets ou manquants. Renseignez l&apos;ensemble des champs obligatoires et
                  enregistrez la configuration avant de l&apos;activer. Les clés secrètes sont
                  automatiquement masquées.
                </p>
              </div>
            </div>

            {isLoadingProviders ? (
              <div className="py-12 flex justify-center">
                <RefreshCw className="w-6 h-6 animate-spin text-[var(--theme-primary)]" />
              </div>
            ) : providers.length === 0 ? (
              <Card className="p-8 text-center text-slate-500">
                <p className="text-sm">
                  Aucun prestataire de paiement disponible dans le catalogue.
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-6">
                {providers.map(provider => {
                  const id = provider.id;
                  const formValues = providerForms[id] || {};
                  const fieldErrors = providerFieldErrors[id] || {};
                  const fields = PROVIDER_FIELD_DEFINITIONS[provider.code] || [];
                  const isSavingThis = savingProviderId === id;

                  return (
                    <Card
                      key={id}
                      id={`provider-card-${provider.code.toLowerCase()}`}
                      className="border-slate-200 shadow-xs"
                    >
                      <CardHeader className="bg-slate-50/50 border-b border-slate-200 pb-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-sm font-bold text-slate-900">
                                {provider.libelle}
                              </CardTitle>
                              <span className="text-xxs font-mono bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-slate-700 font-semibold">
                                {provider.code}
                              </span>
                            </div>
                            <CardDescription>
                              Identifiant technique :{' '}
                              <span className="font-mono text-xxs">{provider.id}</span>
                            </CardDescription>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span
                              className={`text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1.5 ${
                                provider.actif
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  provider.actif ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'
                                }`}
                              />
                              {provider.actif ? 'Actif' : 'Inactif'}
                            </span>

                            <Button
                              id={`btn-toggle-provider-${provider.code.toLowerCase()}`}
                              variant={provider.actif ? 'outline' : 'primary'}
                              size="sm"
                              disabled={isSavingThis}
                              onClick={() => handleUpdateProvider(provider, !provider.actif)}
                            >
                              {isSavingThis ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" />
                              ) : provider.actif ? (
                                <PowerOff className="w-3.5 h-3.5 mr-1 text-rose-500" />
                              ) : (
                                <Power className="w-3.5 h-3.5 mr-1" />
                              )}
                              {provider.actif ? 'Désactiver' : 'Activer'}
                            </Button>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="p-5 space-y-4">
                        {fields.length === 0 ? (
                          <p className="text-xs text-slate-500 italic">
                            Aucun paramètre technique spécifique n&apos;est requis pour ce
                            prestataire.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {fields.map(field => {
                              const value = formValues[field.key] || '';
                              const fieldError = fieldErrors[field.key];
                              const isSecretVisible = Boolean(
                                showSecretFields[`${id}-${field.key}`],
                              );
                              const isFullWidth = field.type === 'textarea' || fields.length === 1;

                              return (
                                <div
                                  key={field.key}
                                  className={`space-y-1.5 ${isFullWidth ? 'md:col-span-2' : ''}`}
                                >
                                  <div className="flex items-center justify-between">
                                    <label
                                      htmlFor={`field-${id}-${field.key}`}
                                      className="block text-xs font-semibold text-slate-700"
                                    >
                                      {field.label}
                                    </label>
                                    {field.isSecret && (
                                      <span className="text-xxs text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">
                                        <Lock className="w-2.5 h-2.5" /> Clé protégée
                                      </span>
                                    )}
                                  </div>

                                  {field.type === 'select' ? (
                                    <select
                                      id={`field-${id}-${field.key}`}
                                      value={value}
                                      onChange={e =>
                                        handleProviderFieldChange(id, field.key, e.target.value)
                                      }
                                      className={`w-full text-xs px-3 py-2 rounded-xl border transition-colors bg-white focus:outline-none focus:ring-2 ${
                                        fieldError
                                          ? 'border-rose-300 bg-rose-50/40 text-rose-900 focus:ring-rose-400'
                                          : 'border-slate-200 text-slate-800 focus:ring-[var(--theme-primary)]'
                                      }`}
                                    >
                                      {field.options?.map(opt => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  ) : field.type === 'textarea' ? (
                                    <Textarea
                                      id={`field-${id}-${field.key}`}
                                      rows={3}
                                      value={value}
                                      onChange={e =>
                                        handleProviderFieldChange(id, field.key, e.target.value)
                                      }
                                      placeholder={field.placeholder}
                                      className={`text-xs ${
                                        fieldError ? 'border-rose-300 bg-rose-50/40' : ''
                                      }`}
                                    />
                                  ) : field.type === 'password' ? (
                                    <div className="relative">
                                      <input
                                        id={`field-${id}-${field.key}`}
                                        type={isSecretVisible ? 'text' : 'password'}
                                        value={value}
                                        onChange={e =>
                                          handleProviderFieldChange(id, field.key, e.target.value)
                                        }
                                        placeholder={field.placeholder}
                                        className={`w-full text-xs font-mono pr-10 pl-3 py-2 rounded-xl border transition-colors bg-white focus:outline-none focus:ring-2 ${
                                          fieldError
                                            ? 'border-rose-300 bg-rose-50/40 text-rose-900 focus:ring-rose-400'
                                            : 'border-slate-200 text-slate-900 focus:ring-[var(--theme-primary)]'
                                        }`}
                                      />
                                      <button
                                        type="button"
                                        onClick={() => toggleSecretVisibility(`${id}-${field.key}`)}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                                        title={isSecretVisible ? 'Masquer' : 'Afficher la clé'}
                                      >
                                        {isSecretVisible ? (
                                          <EyeOff className="w-3.5 h-3.5" />
                                        ) : (
                                          <Eye className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  ) : (
                                    <input
                                      id={`field-${id}-${field.key}`}
                                      type="text"
                                      value={value}
                                      onChange={e =>
                                        handleProviderFieldChange(id, field.key, e.target.value)
                                      }
                                      placeholder={field.placeholder}
                                      className={`w-full text-xs font-mono px-3 py-2 rounded-xl border transition-colors bg-white focus:outline-none focus:ring-2 ${
                                        fieldError
                                          ? 'border-rose-300 bg-rose-50/40 text-rose-900 focus:ring-rose-400'
                                          : 'border-slate-200 text-slate-900 focus:ring-[var(--theme-primary)]'
                                      }`}
                                    />
                                  )}

                                  {value === '••••••••' && (
                                    <p className="text-xxs text-emerald-700 flex items-center gap-1 mt-1">
                                      <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                      <span>
                                        Secret masqué déjà configuré. Saisissez une nouvelle clé
                                        pour la remplacer.
                                      </span>
                                    </p>
                                  )}

                                  {fieldError ? (
                                    <p className="text-xxs text-rose-600 font-medium flex items-center gap-1 mt-1">
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                      <span>{fieldError}</span>
                                    </p>
                                  ) : field.helpText ? (
                                    <p className="text-xxs text-slate-500 mt-1">{field.helpText}</p>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </CardContent>

                      <CardFooter className="bg-slate-50/50 border-t border-slate-200 p-4 flex items-center justify-between">
                        <span className="text-xxs text-slate-400">
                          Mis à jour : {new Date(provider.updatedAt).toLocaleString('fr-FR')}
                        </span>
                        <Button
                          id={`btn-save-config-${provider.code.toLowerCase()}`}
                          variant="outline"
                          size="sm"
                          disabled={isSavingThis}
                          onClick={() => handleUpdateProvider(provider)}
                        >
                          {isSavingThis ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                              Enregistrement...
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5 mr-1.5" />
                              Enregistrer les paramètres
                            </>
                          )}
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* SECTION 3 : FACTURATION ÉLECTRONIQUE (CATALOGUE PDP)                      */}
        {/* ========================================================================= */}
        {activeTab === 'pdp' && (
          <div id="section-pdp-facturation" className="space-y-6">
            {pdpFeedback && (
              <Alert
                variant={pdpFeedback.type}
                title={
                  pdpFeedback.type === 'success'
                    ? 'Succès'
                    : pdpFeedback.type === 'warning'
                      ? 'Avertissement de validation'
                      : 'Erreur'
                }
                onClose={() => setPdpFeedback(null)}
              >
                <p>{pdpFeedback.message}</p>
              </Alert>
            )}

            {/* Carte de pilotage de la transmission globale */}
            <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Transmission dématérialisée active globalement
                  </h3>
                  <span
                    className={`text-xxs px-2 py-0.5 rounded-full font-bold ${
                      billingConfigForm.facturationElectroniqueActive
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {billingConfigForm.facturationElectroniqueActive ? 'Activée' : 'Désactivée'}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Gouverne la transmission automatique des factures émises vers les plateformes
                  partenaires (Chorus Pro / PDP).
                </p>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  id="btn-toggle-global-pdp"
                  variant={billingConfigForm.facturationElectroniqueActive ? 'outline' : 'primary'}
                  size="sm"
                  disabled={isSavingBillingConfig}
                  onClick={async () => {
                    const nextStatus = !billingConfigForm.facturationElectroniqueActive;
                    setBillingConfigForm(prev => ({
                      ...prev,
                      facturationElectroniqueActive: nextStatus,
                    }));
                    try {
                      setIsSavingBillingConfig(true);
                      await apiClient.patch('/api/billing-config', {
                        facturationElectroniqueActive: nextStatus,
                        pdpConfiguration: {
                          mode: 'CATALOGUE_PDP',
                          plateformesActives: pdpProviders.filter(p => p.actif).map(p => p.code),
                          timestamp: new Date().toISOString(),
                        },
                      });
                      setPdpFeedback({
                        type: 'success',
                        message: `Transmission dématérialisée globale ${nextStatus ? 'activée' : 'suspendue'}.`,
                      });
                    } catch (err: any) {
                      setPdpFeedback({
                        type: 'error',
                        message:
                          err.message || 'Impossible de mettre à jour le commutateur global.',
                      });
                    } finally {
                      setIsSavingBillingConfig(false);
                    }
                  }}
                >
                  {isSavingBillingConfig ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" />
                  ) : billingConfigForm.facturationElectroniqueActive ? (
                    <PowerOff className="w-3.5 h-3.5 mr-1 text-rose-500" />
                  ) : (
                    <Power className="w-3.5 h-3.5 mr-1" />
                  )}
                  {billingConfigForm.facturationElectroniqueActive
                    ? 'Désactiver globalement'
                    : 'Activer globalement'}
                </Button>
              </div>
            </div>

            <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 text-xs text-blue-900 leading-relaxed flex items-start gap-3">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold mb-0.5">
                  Règle de gestion des plateformes de facturation :
                </p>
                <p>
                  Chaque plateforme dispose de son propre schéma de connexion sécurisé. Les secrets
                  (mots de passe, clés secrètes PISTE, jetons API) sont chiffrés et masqués.
                  L&apos;activation d&apos;une plateforme exige que tous ses champs obligatoires
                  soient renseignés.
                </p>
              </div>
            </div>

            {isLoadingPdp ? (
              <div className="py-12 flex justify-center">
                <RefreshCw className="w-6 h-6 animate-spin text-[var(--theme-primary)]" />
              </div>
            ) : pdpProviders.length === 0 ? (
              <Card className="p-8 text-center text-slate-500">
                <p className="text-sm">Aucune plateforme PDP disponible dans le catalogue.</p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-6">
                {pdpProviders.map(provider => {
                  const id = provider.id;
                  const formValues = pdpForms[id] || {};
                  const fieldErrors = pdpFieldErrors[id] || {};
                  const fields = PDP_FIELD_DEFINITIONS[provider.code] || [];
                  const isSavingThis = savingPdpId === id;
                  const isChorusPro = provider.code === 'CHORUS_PRO';
                  const isAvailable =
                    provider.disponible !== false && !UNAVAILABLE_PDP_CODES.includes(provider.code);

                  // État replié pour les plateformes sans API self-service (Seres, Tiime, Indy)
                  if (!isAvailable) {
                    return (
                      <Card
                        key={id}
                        id={`pdp-card-${provider.code.toLowerCase().replace('_', '-')}`}
                        className="border-slate-200 bg-slate-50/40 shadow-xs"
                      >
                        <CardHeader className="p-4 sm:p-5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <CardTitle className="text-sm font-bold text-slate-800">
                                  {provider.libelle}
                                </CardTitle>
                                <span className="text-xxs font-mono bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-slate-600 font-semibold">
                                  {provider.code}
                                </span>
                                <span className="text-xxs px-2.5 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-900 border border-amber-200">
                                  Intégration non disponible pour le moment
                                </span>
                              </div>
                              <CardDescription className="text-xxs text-slate-500">
                                Identifiant technique :{' '}
                                <span className="font-mono">{provider.id}</span>
                              </CardDescription>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-slate-100 text-slate-500 inline-flex items-center gap-1.5 border border-slate-200">
                                <span className="w-2 h-2 rounded-full bg-slate-400" />
                                Désactivée
                              </span>

                              <Button
                                id={`btn-toggle-pdp-${provider.code.toLowerCase().replace('_', '-')}`}
                                variant="outline"
                                size="sm"
                                disabled={true}
                                title="Cette plateforme ne peut pas être activée pour le moment"
                                className="opacity-50 cursor-not-allowed text-slate-400"
                              >
                                <PowerOff className="w-3.5 h-3.5 mr-1 text-slate-400" />
                                Désactivé
                              </Button>
                            </div>
                          </div>
                        </CardHeader>

                        <CardContent className="px-5 pb-5 pt-0">
                          {provider.code === 'SERES' && (
                            <div className="p-3.5 bg-white border border-amber-200/80 rounded-xl text-xs text-slate-700 leading-relaxed space-y-1">
                              <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                                <Info className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                Plateforme Agréée DGFiP n°0020 (Docaposte) :
                              </p>
                              <p className="text-slate-600 text-xxs">
                                Seres opère en marque blanche et flux B2B contractualisés sans API
                                publique en self-service. L&apos;activation sera ouverte dès la
                                formalisation du contrat d&apos;onboarding et la fourniture des
                                accès techniques dédiés par Docaposte.
                              </p>
                            </div>
                          )}

                          {provider.code === 'TIIME' && (
                            <div className="p-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 leading-relaxed space-y-1">
                              <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                                <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                Raccordement Tiime via partenaire :
                              </p>
                              <p className="text-slate-600 text-xxs">
                                Tiime ne propose pas d&apos;API self-service publique directe. Le
                                raccordement nécessite de passer par un intégrateur partenaire
                                certifié pour obtenir un accès OAuth2 conventionné.
                              </p>
                            </div>
                          )}

                          {provider.code === 'INDY' && (
                            <div className="p-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 leading-relaxed space-y-1">
                              <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                                <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                Intégration Indy :
                              </p>
                              <p className="text-slate-600 text-xxs">
                                Indy est conçu comme un outil tout-en-un pour indépendants sans API
                                publique ouverte aux intégrateurs tiers. L&apos;intégration directe
                                est suspendue dans l&apos;attente d&apos;une solution officielle de
                                connexion.
                              </p>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  }

                  return (
                    <Card
                      key={id}
                      id={`pdp-card-${provider.code.toLowerCase().replace('_', '-')}`}
                      className={`border-slate-200 shadow-xs ${
                        isChorusPro
                          ? 'ring-1 ring-blue-500/20 bg-gradient-to-b from-blue-50/30 to-transparent'
                          : ''
                      }`}
                    >
                      <CardHeader className="bg-slate-50/50 border-b border-slate-200 pb-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-sm font-bold text-slate-900">
                                {provider.libelle}
                              </CardTitle>
                              <span className="text-xxs font-mono bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-slate-700 font-semibold">
                                {provider.code}
                              </span>
                              {isChorusPro && (
                                <span className="text-xxs px-2 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
                                  PPF Officiel Obligatoire
                                </span>
                              )}
                            </div>
                            <CardDescription>
                              Identifiant technique :{' '}
                              <span className="font-mono text-xxs">{provider.id}</span>
                            </CardDescription>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span
                              className={`text-xs px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1.5 ${
                                provider.actif
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  provider.actif ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'
                                }`}
                              />
                              {provider.actif ? 'Active' : 'Inactive'}
                            </span>

                            <Button
                              id={`btn-toggle-pdp-${provider.code.toLowerCase().replace('_', '-')}`}
                              variant={provider.actif ? 'outline' : 'primary'}
                              size="sm"
                              disabled={isSavingThis}
                              onClick={() => handleUpdatePdpProvider(provider, !provider.actif)}
                            >
                              {isSavingThis ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" />
                              ) : provider.actif ? (
                                <PowerOff className="w-3.5 h-3.5 mr-1 text-rose-500" />
                              ) : (
                                <Power className="w-3.5 h-3.5 mr-1" />
                              )}
                              {provider.actif ? 'Désactiver' : 'Activer'}
                            </Button>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="p-5 space-y-4">
                        {/* Avertissements documentaires spécifiques par plateforme */}
                        {isChorusPro && (
                          <div className="space-y-3">
                            {/* Avertissement de transmission non validée en conditions réelles */}
                            {formValues.validationEnConditionsReelles === 'true' ? (
                              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xxs text-emerald-900 leading-relaxed flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2">
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                  <span>
                                    <strong>Homologation validée :</strong> Transmission testée et
                                    certifiée conforme contre le bac à sable PISTE / Chorus Pro.
                                  </span>
                                </div>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xxs border-emerald-300 text-emerald-800 hover:bg-emerald-100 shrink-0"
                                  onClick={async () => {
                                    handlePdpFieldChange(
                                      id,
                                      'validationEnConditionsReelles',
                                      'false',
                                    );
                                  }}
                                >
                                  Révoquer
                                </Button>
                              </div>
                            ) : (
                              <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xxs text-amber-950 leading-relaxed space-y-2">
                                <div className="flex items-start gap-2">
                                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                  <div>
                                    <p className="font-bold text-amber-900">
                                      Transmission non validée en conditions réelles (Bac à sable
                                      PISTE)
                                    </p>
                                    <p className="text-amber-800 mt-0.5">
                                      Tant que le raccordement technique n&apos;a pas fait
                                      l&apos;objet d&apos;un dépôt d&apos;essai réussi sur
                                      l&apos;environnement de qualification PISTE (Sandbox), les
                                      flux de facturation ne sont pas certifiés.
                                    </p>
                                  </div>
                                </div>
                                <div className="flex justify-end pt-1">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xxs font-semibold bg-white border-amber-400 text-amber-900 hover:bg-amber-100"
                                    onClick={async () => {
                                      handlePdpFieldChange(
                                        id,
                                        'validationEnConditionsReelles',
                                        'true',
                                      );
                                    }}
                                  >
                                    <FileCheck2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                                    Attester de la validation en conditions réelles
                                  </Button>
                                </div>
                              </div>
                            )}

                            <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-xxs text-blue-900 leading-relaxed space-y-1">
                              <p className="font-bold flex items-center gap-1">
                                <Info className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                                Authentification à deux niveaux distincts (Spécification DGFiP /
                                AIFE) :
                              </p>
                              <p>
                                (1) <strong>Portail PISTE</strong> : Couple Client ID &amp; Client
                                Secret OAuth 2.0 (scope{' '}
                                <code className="font-mono bg-blue-100 px-1 py-0.5 rounded">
                                  openid
                                </code>
                                ). (2) <strong>Chorus Pro</strong> : Compte technique habilité sur
                                la fiche structure de la commune, transmis encodé en Base64 dans
                                l&apos;en-tête{' '}
                                <code className="font-mono bg-blue-100 px-1 py-0.5 rounded">
                                  cpro-account
                                </code>
                                .
                              </p>
                            </div>
                          </div>
                        )}

                        {provider.code === 'SERES' && (
                          <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-xxs text-amber-900 leading-relaxed">
                            <p className="font-semibold mb-0.5">
                              Plateforme Agréée DGFiP n°0020 (Docaposte) :
                            </p>
                            <p>
                              Ces paramètres sont génériques et provisoires. Ils seront ajustés dès
                              contractualisation et réception du dossier d&apos;onboarding technique
                              transmis par les équipes Docaposte.
                            </p>
                          </div>
                        )}

                        {provider.code === 'TIIME' && (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xxs text-slate-700 leading-relaxed">
                            <p className="font-semibold mb-0.5">
                              Raccordement Tiime via partenaire :
                            </p>
                            <p>
                              Tiime ne propose pas d&apos;API self-service publique. Le raccordement
                              nécessite de renseigner l&apos;identifiant et le jeton d&apos;accès
                              délivrés par un intégrateur partenaire certifié.
                            </p>
                          </div>
                        )}

                        {provider.code === 'INDY' && (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xxs text-slate-700 leading-relaxed">
                            <p className="font-semibold mb-0.5">Intégration Indy :</p>
                            <p>
                              Indy est positionné comme un outil intégré pour indépendants sans API
                              publique ouverte en self-service. Renseignez la clé ou le jeton de
                              connexion transmis pour votre dossier.
                            </p>
                          </div>
                        )}

                        {provider.code === 'ODOO' && (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xxs text-slate-700 leading-relaxed space-y-1">
                            <p className="font-semibold mb-0.5">
                              Instance Odoo (Offre Custom requise) :
                            </p>
                            <p>
                              L&apos;API externe Odoo nécessite une offre Odoo <em>Custom</em> (non
                              disponible sur One App Free / Standard). Utilisez une clé API générée
                              dans Sécurité du compte Odoo.
                            </p>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {fields.map(field => {
                            const value = formValues[field.key] || '';
                            const fieldError = fieldErrors[field.key];
                            const isSecretVisible = Boolean(
                              showPdpSecretFields[`${id}-${field.key}`],
                            );
                            const isFullWidth = field.type === 'textarea' || fields.length === 1;

                            return (
                              <div
                                key={field.key}
                                className={`space-y-1.5 ${isFullWidth ? 'md:col-span-2' : ''}`}
                              >
                                <div className="flex items-center justify-between">
                                  <label
                                    htmlFor={`field-pdp-${id}-${field.key}`}
                                    className="block text-xs font-semibold text-slate-700"
                                  >
                                    {field.label}
                                  </label>
                                  {field.isSecret && (
                                    <span className="text-xxs text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">
                                      <Lock className="w-2.5 h-2.5" /> Clé protégée
                                    </span>
                                  )}
                                </div>

                                {field.type === 'select' ? (
                                  <select
                                    id={`field-pdp-${id}-${field.key}`}
                                    value={value}
                                    onChange={e =>
                                      handlePdpFieldChange(id, field.key, e.target.value)
                                    }
                                    className={`w-full text-xs px-3 py-2 rounded-xl border transition-colors bg-white focus:outline-none focus:ring-2 ${
                                      fieldError
                                        ? 'border-rose-300 bg-rose-50/40 text-rose-900 focus:ring-rose-400'
                                        : 'border-slate-200 text-slate-800 focus:ring-[var(--theme-primary)]'
                                    }`}
                                  >
                                    {field.options?.map(opt => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : field.type === 'textarea' ? (
                                  <Textarea
                                    id={`field-pdp-${id}-${field.key}`}
                                    rows={3}
                                    value={value}
                                    onChange={e =>
                                      handlePdpFieldChange(id, field.key, e.target.value)
                                    }
                                    placeholder={field.placeholder}
                                    className={`text-xs ${
                                      fieldError ? 'border-rose-300 bg-rose-50/40' : ''
                                    }`}
                                  />
                                ) : field.type === 'password' ? (
                                  <div className="relative">
                                    <input
                                      id={`field-pdp-${id}-${field.key}`}
                                      type={isSecretVisible ? 'text' : 'password'}
                                      value={value}
                                      onChange={e =>
                                        handlePdpFieldChange(id, field.key, e.target.value)
                                      }
                                      placeholder={field.placeholder}
                                      className={`w-full text-xs font-mono pr-10 pl-3 py-2 rounded-xl border transition-colors bg-white focus:outline-none focus:ring-2 ${
                                        fieldError
                                          ? 'border-rose-300 bg-rose-50/40 text-rose-900 focus:ring-rose-400'
                                          : 'border-slate-200 text-slate-900 focus:ring-[var(--theme-primary)]'
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        togglePdpSecretVisibility(`${id}-${field.key}`)
                                      }
                                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                                      title={isSecretVisible ? 'Masquer' : 'Afficher la clé'}
                                    >
                                      {isSecretVisible ? (
                                        <EyeOff className="w-3.5 h-3.5" />
                                      ) : (
                                        <Eye className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                ) : (
                                  <input
                                    id={`field-pdp-${id}-${field.key}`}
                                    type="text"
                                    value={value}
                                    onChange={e =>
                                      handlePdpFieldChange(id, field.key, e.target.value)
                                    }
                                    placeholder={field.placeholder}
                                    className={`w-full text-xs font-mono px-3 py-2 rounded-xl border transition-colors bg-white focus:outline-none focus:ring-2 ${
                                      fieldError
                                        ? 'border-rose-300 bg-rose-50/40 text-rose-900 focus:ring-rose-400'
                                        : 'border-slate-200 text-slate-900 focus:ring-[var(--theme-primary)]'
                                    }`}
                                  />
                                )}

                                {value === '••••••••' && (
                                  <p className="text-xxs text-emerald-700 flex items-center gap-1 mt-1">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                    <span>
                                      Secret masqué déjà configuré. Saisissez une nouvelle clé pour
                                      la remplacer.
                                    </span>
                                  </p>
                                )}

                                {fieldError ? (
                                  <p className="text-xxs text-rose-600 font-medium flex items-center gap-1 mt-1">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    <span>{fieldError}</span>
                                  </p>
                                ) : field.helpText ? (
                                  <p className="text-xxs text-slate-500 mt-1">{field.helpText}</p>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </CardContent>

                      <CardFooter className="bg-slate-50/50 border-t border-slate-200 p-4 flex items-center justify-between">
                        <span className="text-xxs text-slate-400">
                          Mis à jour : {new Date(provider.updatedAt).toLocaleString('fr-FR')}
                        </span>
                        <Button
                          id={`btn-save-pdp-${provider.code.toLowerCase().replace('_', '-')}`}
                          variant="outline"
                          size="sm"
                          disabled={isSavingThis}
                          onClick={() => handleUpdatePdpProvider(provider)}
                        >
                          {isSavingThis ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                              Enregistrement...
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5 mr-1.5" />
                              Enregistrer les paramètres
                            </>
                          )}
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* SECTION 4 : BASCULES & OPTIONS FACTURATION / PAIEMENT                      */}
        {/* ========================================================================= */}
        {activeTab === 'toggles' && (
          <div id="section-bascules-facturation" className="space-y-6">
            {billingConfigFeedback && (
              <Alert
                variant={billingConfigFeedback.type}
                title={billingConfigFeedback.type === 'success' ? 'Succès' : 'Erreur'}
                onClose={() => setBillingConfigFeedback(null)}
              >
                <p>{billingConfigFeedback.message}</p>
              </Alert>
            )}

            {(billingConfigWarning ||
              (!billingConfigForm.paiementEnLigneActif &&
                !billingConfigForm.suiviPaiementsActif)) && (
              <div
                id="banner-warning-no-tracking"
                className="p-4 rounded-xl border border-amber-300 bg-amber-50/90 text-amber-950 flex items-start gap-3 shadow-xs"
              >
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="flex-1 text-xs leading-relaxed">
                  <h4 className="font-bold text-sm tracking-tight text-amber-900 mb-1">
                    Avertissement de traçabilité comptable
                  </h4>
                  <p>
                    {billingConfigWarning ||
                      "Attention : Le paiement en ligne et le suivi manuel des paiements sont tous deux désactivés. Aucune traçabilité des paiements ne sera alors assurée par l'application."}
                  </p>
                </div>
              </div>
            )}

            <Card className="border-slate-200 shadow-xs">
              <CardHeader className="bg-slate-50/50 border-b border-slate-200 pb-4">
                <CardTitle className="text-base text-slate-900 flex items-center gap-2">
                  <Power className="w-4 h-4 text-[var(--theme-primary)]" />
                  <span>
                    Bascules d&apos;activation des modules de paiement &amp; dématérialisation
                  </span>
                </CardTitle>
                <CardDescription>
                  Activez ou désactivez les canaux de règlement usagers et le raccordement aux
                  plateformes de facturation électronique.
                </CardDescription>
              </CardHeader>

              {isLoadingBillingConfig ? (
                <CardContent className="py-12 flex justify-center">
                  <RefreshCw className="w-6 h-6 animate-spin text-[var(--theme-primary)]" />
                </CardContent>
              ) : (
                <form id="form-billing-config" onSubmit={handleSaveBillingConfig}>
                  <CardContent className="p-6 space-y-6">
                    {/* Interrupteur 1 : Paiement en ligne */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors">
                      <Switch
                        id="switch-paiement-en-ligne"
                        checked={billingConfigForm.paiementEnLigneActif}
                        onChange={checked =>
                          setBillingConfigForm(prev => ({
                            ...prev,
                            paiementEnLigneActif: checked,
                          }))
                        }
                        label="Paiement en ligne usagers (PayFiP / Passerelle sécurisée)"
                        description="Permet aux usagers et associations de régler instantanément leurs réservations par carte bancaire en ligne."
                      />
                    </div>

                    {/* Interrupteur 2 : Suivi des paiements administratifs */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors">
                      <Switch
                        id="switch-suivi-paiements"
                        checked={billingConfigForm.suiviPaiementsActif}
                        onChange={checked =>
                          setBillingConfigForm(prev => ({
                            ...prev,
                            suiviPaiementsActif: checked,
                          }))
                        }
                        label="Suivi administratif et encaissement manuel des règlements"
                        description="Autorise les agents de la mairie à enregistrer manuellement les règlements par chèque, espèces ou virement bancaire administratif."
                      />
                    </div>

                    {/* Interrupteur 3 : Facturation électronique globale */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors">
                      <Switch
                        id="switch-facturation-electronique"
                        checked={billingConfigForm.facturationElectroniqueActive}
                        onChange={checked =>
                          setBillingConfigForm(prev => ({
                            ...prev,
                            facturationElectroniqueActive: checked,
                          }))
                        }
                        label="Facturation électronique dématérialisée (PPF / Chorus Pro / PDP)"
                        description="Active la transmission réglementaire des factures vers le Portail Public de Facturation ou la Plateforme de Dématérialisation Partenaire configurée."
                      />
                    </div>

                    {/* Synthèse du catalogue PDP au lieu de la zone de texte JSON brute */}
                    <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/50 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0" />
                          <span className="text-xs font-bold text-blue-950">
                            Plateformes de Dématérialisation Partenaires (Catalogue structuré)
                          </span>
                        </div>
                        <span className="text-xxs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">
                          {activePdpCount} active{activePdpCount > 1 ? 's' : ''} sur{' '}
                          {pdpProviders.length}
                        </span>
                      </div>

                      <p className="text-xs text-blue-900 leading-relaxed">
                        La configuration JSON brute a été remplacée par un catalogue typé conforme
                        aux standards DGFiP. Renseignez directement les identifiants techniques dans
                        l&apos;onglet dédié pour chaque plateforme cible.
                      </p>

                      <div className="pt-1">
                        <Button
                          type="button"
                          id="btn-goto-pdp-tab"
                          variant="outline"
                          size="sm"
                          onClick={() => setActiveTab('pdp')}
                          className="bg-white hover:bg-blue-50 text-blue-800 border-blue-300"
                        >
                          <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                          Configurer les plateformes PDP (Chorus Pro, Seres, Pennylane...)
                        </Button>
                      </div>
                    </div>
                  </CardContent>

                  <CardFooter className="bg-slate-50/70 border-t border-slate-200 p-4 flex items-center justify-between">
                    <span className="text-xxs text-slate-400">
                      {billingConfig?.updatedAt &&
                        `Dernière modification : ${new Date(billingConfig.updatedAt).toLocaleString('fr-FR')}`}
                    </span>

                    <Button
                      id="btn-submit-billing-config"
                      type="submit"
                      variant="primary"
                      disabled={isSavingBillingConfig}
                      className="min-w-[160px]"
                    >
                      {isSavingBillingConfig ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                          Enregistrement...
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5 mr-1.5" />
                          Enregistrer les bascules
                        </>
                      )}
                    </Button>
                  </CardFooter>
                </form>
              )}
            </Card>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
