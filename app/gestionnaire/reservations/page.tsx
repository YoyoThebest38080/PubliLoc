'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AdminLayout } from '@/src/ui/layout/AdminLayout';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Select } from '@/src/ui/components/Select';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/src/ui/components/Table';
import { Modal } from '@/src/ui/components/Modal';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import {
  formatProfileType,
  formatEventNature,
  formatCentimesToEuros,
} from '@/src/frontend/utils/format';
import { Pagination } from '@/src/ui/components/Pagination';
import {
  Search,
  CheckCircle,
  XCircle,
  Eye,
  Package,
  Phone,
  Mail,
  MapPin,
  Calendar,
  AlertCircle,
  Loader2,
  Receipt,
  CreditCard,
  PlusCircle,
  CheckCircle2,
  ShieldAlert,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  FileCheck,
  Download,
  ClipboardCheck,
  Trash2,
  Camera,
  Upload,
  X,
  Image as ImageIcon,
  Send,
  RefreshCw,
  FileCode,
} from 'lucide-react';

function InvoiceStatusBadge({ statut }: { statut: string }) {
  switch (statut) {
    case 'PAYEE':
      return (
        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xxs font-semibold text-emerald-800 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          Payée
        </span>
      );
    case 'EMISE':
      return (
        <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xxs font-semibold text-blue-800 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
          Émise
        </span>
      );
    case 'EN_RETARD':
      return (
        <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xxs font-semibold text-amber-900 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0" />
          En retard
        </span>
      );
    case 'ANNULEE':
      return (
        <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xxs font-semibold text-rose-800 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
          Annulée
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xxs font-medium text-slate-700 gap-1">
          {statut}
        </span>
      );
  }
}

function ChorusProStatusBadge({ statut }: { statut?: string | null }) {
  if (!statut) {
    return (
      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xxs font-medium text-slate-600 gap-1">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
        Non transmise
      </span>
    );
  }
  switch (statut) {
    case 'DEPOSEE':
      return (
        <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xxs font-semibold text-blue-800 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
          Déposée Chorus
        </span>
      );
    case 'ACHEMINEE':
    case 'MISE_A_DISPOSITION':
      return (
        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xxs font-semibold text-indigo-800 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
          Mise à disposition
        </span>
      );
    case 'VALIDEE':
      return (
        <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xxs font-semibold text-teal-800 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" />
          Service fait
        </span>
      );
    case 'MANDATEE':
    case 'PAYEE':
      return (
        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xxs font-semibold text-emerald-800 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          Payée Chorus
        </span>
      );
    case 'REJETEE':
    case 'REFUSEE':
    case 'ECHEC_EMISSION':
      return (
        <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-xxs font-semibold text-rose-900 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-600 shrink-0" />
          Rejetée Chorus
        </span>
      );
    case 'SUSPENDUE':
      return (
        <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xxs font-semibold text-amber-900 gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0" />
          Suspendue
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xxs font-medium text-slate-700 gap-1">
          {statut}
        </span>
      );
  }
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  PAYFIP: 'PayFiP (télépaiement)',
  CARTE_BANCAIRE: 'Carte bancaire',
  VIREMENT: 'Virement bancaire',
  CHEQUE: 'Chèque',
  ESPECES: 'Espèces',
};

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  ACOMPTE: 'Acompte',
  SOLDE: 'Solde',
  CAUTION_ENCAISSEMENT: 'Encaissement caution',
  REMBOURSEMENT: 'Remboursement',
};

const INVOICE_TYPE_LABELS: Record<string, string> = {
  SOLDE: 'Facture de solde',
  ACOMPTE: 'Facture d’acompte',
  AVOIR: 'Avoir',
  DOMMAGES: 'Dégradations / Dommages',
};

interface PaymentDetail {
  id: string;
  invoice_id: string;
  type: string;
  moyen_paiement: string;
  reference_transaction: string | null;
  montant_centimes: number;
  date_paiement: string;
  statut: string;
}

interface InvoiceDetail {
  id: string;
  reservation_id: string;
  reference: string;
  type_facture: string;
  statut: string;
  montant_ht_centimes: number;
  montant_tva_centimes: number;
  montant_ttc_centimes: number;
  date_emission: string;
  date_echeance: string;
  date_paiement: string | null;
  chorus_pro_statut?: string | null;
  chorus_pro_identifiant?: string | null;
  chorus_pro_depot_at?: string | null;
  motif_rejet?: string | null;
  payments: PaymentDetail[];
}

const ETAT_GENERAL_CONFIG: Record<string, { label: string; badgeClass: string }> = {
  EXCELLENT: {
    label: 'Excellent état',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  BON: { label: 'Bon état', badgeClass: 'bg-green-50 text-green-800 border-green-200' },
  SATISFAISANT: { label: 'Satisfaisant', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
  DEGRADE: { label: 'Dégradé', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  MAUVAIS: { label: 'Mauvais état', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const GRAVITE_BADGES: Record<string, { label: string; badgeClass: string }> = {
  FAIBLE: { label: 'Faible', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  MOYENNE: { label: 'Moyenne', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  ELEVEE: { label: 'Élevée', badgeClass: 'bg-orange-50 text-orange-800 border-orange-200' },
  CRITIQUE: { label: 'Critique', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' },
};

interface EtatDesLieuxPhotoDetail {
  id: string;
  reference?: string | null;
  nom_fichier: string;
  storage_uri: string;
  mime_type: string;
  taille_octets: number;
  created_at: string;
}

interface EtatDesLieuxDetail {
  id: string;
  reservation_id: string;
  type: 'ENTREE' | 'SORTIE';
  date_realisation: string;
  realise_par_user_id: string;
  etat_general: 'EXCELLENT' | 'BON' | 'SATISFAISANT' | 'DEGRADE' | 'MAUVAIS';
  commentaires: string | null;
  degradations: Array<{
    id: string;
    element: string;
    description: string;
    gravite: 'FAIBLE' | 'MOYENNE' | 'ELEVEE' | 'CRITIQUE';
    cout_estime_centimes?: number;
  }>;
  agent?: {
    id: string;
    nom: string;
    prenom: string;
    email: string;
  };
  photos: EtatDesLieuxPhotoDetail[];
  created_at: string;
}

interface NormalizedReservationRoom {
  id: string;
  reservationId: string;
  roomId: string;
  roomNom?: string;
  dateDebut: string;
  dateFin: string;
  tariffId: string | null;
  prixTtcCentimes: number;
  cautionCentimes: number;
  statutCreneau: string;
}

interface NormalizedReservationEquipment {
  id: string;
  reservationId: string;
  equipmentId: string;
  equipmentNom?: string;
  quantite: number;
  dateDebut: string;
  dateFin: string;
  tariffId: string | null;
  prixUnitaireTtcCentimes: number;
  prixTotalTtcCentimes: number;
  statutPreparation: string;
}

interface NormalizedReservation {
  id: string;
  reference: string;
  userId: string;
  titreEvenement: string;
  natureEvenement: any;
  nombrePersonnesAttendu: number | null;
  statut: string;
  dateExpirationOption: string | null;
  motifRefus: string | null;
  motifAnnulation: string | null;
  montantTotalHtCentimes: number;
  montantTotalTtcCentimes: number;
  cautionTotaleCentimes: number;
  statutPaiement: string;
  statutCaution: string;
  dateDemande: string;
  dateDecision: string | null;
  reservationRooms: NormalizedReservationRoom[];
  reservationEquipments: NormalizedReservationEquipment[];
  demandeur?: {
    displayName: string;
    profileType?: any;
    email: string;
    telephone?: string;
    adresseLigne1?: string;
    codePostal?: string;
    ville?: string;
    numeroSiret?: string;
  };
}

function getTariffDisplay(res: {
  montantTotalTtcCentimes: number;
  reservationRooms: { tariffId: string | null }[];
  reservationEquipments: { tariffId: string | null }[];
}): { label: string; isDetermined: boolean } {
  if (res.montantTotalTtcCentimes > 0) {
    return { label: formatCentimesToEuros(res.montantTotalTtcCentimes), isDetermined: true };
  }
  const hasTariff =
    res.reservationRooms.some(r => Boolean(r.tariffId)) ||
    res.reservationEquipments.some(e => Boolean(e.tariffId));
  if (hasTariff) {
    return { label: 'Gratuit', isDetermined: true };
  }
  return { label: 'Montant non déterminé', isDetermined: false };
}

function normalizeReservation(r: any): NormalizedReservation {
  const roomsRaw = r.rooms ?? r.reservationRooms ?? [];
  const equipmentsRaw = r.equipments ?? r.reservationEquipments ?? [];

  const reservationRooms: NormalizedReservationRoom[] = roomsRaw.map((slot: any) => ({
    id: slot.id,
    reservationId: slot.reservation_id ?? slot.reservationId ?? r.id,
    roomId: slot.room_id ?? slot.roomId,
    roomNom: slot.room_nom ?? slot.roomNom ?? 'Salle non renseignée',
    dateDebut:
      typeof slot.date_debut === 'string'
        ? slot.date_debut
        : (slot.date_debut?.toISOString?.() ?? slot.dateDebut),
    dateFin:
      typeof slot.date_fin === 'string'
        ? slot.date_fin
        : (slot.date_fin?.toISOString?.() ?? slot.dateFin),
    tariffId: slot.tariff_id ?? slot.tariffId ?? null,
    prixTtcCentimes: Number(slot.prix_ttc_centimes ?? slot.prixTtcCentimes ?? 0),
    cautionCentimes: Number(slot.caution_centimes ?? slot.cautionCentimes ?? 0),
    statutCreneau: slot.statut_creneau ?? slot.statutCreneau ?? 'EN_ATTENTE',
  }));

  const reservationEquipments: NormalizedReservationEquipment[] = equipmentsRaw.map((eq: any) => ({
    id: eq.id,
    reservationId: eq.reservation_id ?? eq.reservationId ?? r.id,
    equipmentId: eq.equipment_id ?? eq.equipmentId,
    equipmentNom: eq.equipment_nom ?? eq.equipmentNom ?? 'Matériel non renseigné',
    quantite: Number(eq.quantite ?? 1),
    dateDebut:
      typeof eq.date_debut === 'string'
        ? eq.date_debut
        : (eq.date_debut?.toISOString?.() ?? eq.dateDebut),
    dateFin:
      typeof eq.date_fin === 'string' ? eq.date_fin : (eq.date_fin?.toISOString?.() ?? eq.dateFin),
    tariffId: eq.tariff_id ?? eq.tariffId ?? null,
    prixUnitaireTtcCentimes: Number(
      eq.prix_unitaire_ttc_centimes ?? eq.prixUnitaireTtcCentimes ?? 0,
    ),
    prixTotalTtcCentimes: Number(eq.prix_total_ttc_centimes ?? eq.prixTotalTtcCentimes ?? 0),
    statutPreparation: eq.statut_preparation ?? eq.statutPreparation ?? 'A_PREPARER',
  }));

  let demandeur = undefined;
  if (r.demandeur) {
    const d = r.demandeur;
    demandeur = {
      displayName: d.organisation_nom || (d.prenom && d.nom ? `${d.prenom} ${d.nom}` : d.email),
      profileType: d.profile_type ?? d.profileType ?? 'PARTICULIER_RESIDENT',
      email: d.email,
      telephone: d.telephone,
      adresseLigne1: d.adresseLigne1 ?? d.adresse_ligne1,
      codePostal: d.codePostal ?? d.code_postal,
      ville: d.ville,
      numeroSiret: d.numeroSiret ?? d.numero_siret,
    };
  }

  return {
    id: r.id,
    reference: r.reference,
    userId: r.user_id ?? r.userId,
    titreEvenement: r.titre_evenement ?? r.titreEvenement ?? 'Événement',
    natureEvenement: r.nature_evenement ?? r.natureEvenement ?? 'AUTRE',
    nombrePersonnesAttendu: r.nombre_personnes_attendu ?? r.nombrePersonnesAttendu ?? null,
    statut: r.statut,
    dateExpirationOption: r.date_expiration_option ?? r.dateExpirationOption ?? null,
    motifRefus: r.motif_refus ?? r.motifRefus ?? null,
    motifAnnulation: r.motif_annulation ?? r.motifAnnulation ?? null,
    montantTotalHtCentimes: Number(r.montant_total_ht_centimes ?? r.montantTotalHtCentimes ?? 0),
    montantTotalTtcCentimes: Number(r.montant_total_ttc_centimes ?? r.montantTotalTtcCentimes ?? 0),
    cautionTotaleCentimes: Number(r.caution_totale_centimes ?? r.cautionTotaleCentimes ?? 0),
    statutPaiement: r.statut_paiement ?? r.statutPaiement ?? 'EN_ATTENTE',
    statutCaution: r.statut_caution ?? r.statutCaution ?? 'NON_DEPOSEE',
    dateDemande:
      typeof r.date_demande === 'string'
        ? r.date_demande
        : (r.date_demande?.toISOString?.() ?? r.dateDemande),
    dateDecision:
      typeof r.date_decision === 'string'
        ? r.date_decision
        : (r.date_decision?.toISOString?.() ?? r.dateDecision ?? null),
    reservationRooms,
    reservationEquipments,
    demandeur,
  };
}

function getNormalizedStatusFromParam(param: string | null): string {
  if (!param) return '';
  const upper = param.toUpperCase().replace(/-/g, '_');
  if (
    upper === 'EN_ATTENTE_INSTRUCTION' ||
    upper === 'ATTENTE' ||
    upper === 'PENDING' ||
    upper === 'EN_ATTENTE'
  ) {
    return 'EN_ATTENTE_INSTRUCTION';
  }
  if (upper === 'OPTION_TEMPORAIRE' || upper === 'OPTION') {
    return 'OPTION_TEMPORAIRE';
  }
  if (upper === 'VALIDEE' || upper === 'VALIDE') {
    return 'VALIDEE';
  }
  if (upper === 'REFUSEE' || upper === 'REFUSE') {
    return 'REFUSEE';
  }
  if (upper === 'TERMINEE' || upper === 'TERMINE') {
    return 'TERMINEE';
  }
  if (upper === 'ANNULEE_USAGER' || upper === 'ANNULEE_ADMIN') {
    return upper;
  }
  return '';
}

function ReservationsManagementContent({ rawStatusParam }: { rawStatusParam: string | null }) {
  const toast = useToast();

  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [reservations, setReservations] = useState<NormalizedReservation[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    apiClient
      .get<any>('/api/auth/me')
      .then(res => {
        if (!isMounted) return;
        const u = res.data?.user || (res.data?.id ? res.data : null);
        const role = u?.roleId || u?.role || null;
        if (res.success && role) {
          setUserRole(role);
        } else {
          setUserRole(null);
        }
      })
      .catch(() => {
        if (isMounted) setUserRole(null);
      })
      .finally(() => {
        if (isMounted) setIsAuthLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(() =>
    getNormalizedStatusFromParam(rawStatusParam),
  );
  const [selectedRes, setSelectedRes] = useState<NormalizedReservation | null>(null);

  // Tri et pagination
  type ReservationSortField = 'reference' | 'rooms' | 'demandeur' | 'dates' | 'montant' | 'statut';
  type SortDirection = 'asc' | 'desc';
  const [sortField, setSortField] = useState<ReservationSortField>('dates');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 10;

  const handleSort = (field: ReservationSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setCurrentPage(1);
  };

  // Actions d'instruction
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Formulaire modal de refus
  const [isRejectOpen, setIsRejectOpen] = useState<boolean>(false);
  const [motifRefus, setMotifRefus] = useState<string>('');

  // Documents & Conventions de mise à disposition
  const [conventionsByReservation, setConventionsByReservation] = useState<Record<string, any>>({});
  const [signaturesByDocId, setSignaturesByDocId] = useState<Record<string, any[]>>({});

  const fetchConventionsAndSignatures = useCallback(() => {
    apiClient
      .get<any[]>('/api/documents?type=CONVENTION')
      .then(async res => {
        if (res.success && Array.isArray(res.data)) {
          const convMap: Record<string, any> = {};
          for (const doc of res.data) {
            const resId = doc.metadata?.reservation_id || doc.metadata?.reservationId;
            const resRef =
              doc.metadata?.reservation_reference || doc.metadata?.reservationReference;
            if (resId) convMap[resId] = doc;
            if (resRef) convMap[resRef] = doc;
            if (doc.reference && doc.reference.startsWith('CONV-')) {
              const cleanRef = doc.reference.replace(/^CONV-/, '');
              convMap[cleanRef] = doc;
            }
          }
          setConventionsByReservation(convMap);

          const sigMap: Record<string, any[]> = {};
          await Promise.all(
            res.data.map(async (doc: any) => {
              try {
                const sRes = await apiClient.get<any[]>(`/api/documents/${doc.id}/signatures`);
                if (sRes.success && Array.isArray(sRes.data)) {
                  sigMap[doc.id] = sRes.data;
                }
              } catch {
                // ignore
              }
            }),
          );
          setSignaturesByDocId(sigMap);
        }
      })
      .catch(() => {
        // Silently keep empty on error
      });
  }, []);

  const getConventionStatus = useCallback(
    (res: NormalizedReservation) => {
      if (res.statut !== 'VALIDEE') return null;
      const convention =
        conventionsByReservation[res.id] || conventionsByReservation[res.reference];
      if (!convention) {
        return { exists: false, doc: null, isAcquitted: false, signatureDate: null };
      }
      const sigs = signaturesByDocId[convention.id] || [];
      const userSig = sigs.find(
        s => s.role_signataire === 'USAGER' || (res.userId && s.signed_by_user_id === res.userId),
      );
      return {
        exists: true,
        doc: convention,
        isAcquitted: Boolean(userSig),
        signatureDate:
          userSig?.date_signature || userSig?.dateSignature || userSig?.created_at || null,
      };
    },
    [conventionsByReservation, signaturesByDocId],
  );

  const fetchReservations = useCallback(() => {
    apiClient
      .get<any[]>('/api/reservations?limit=100')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const list: NormalizedReservation[] = res.data.map((item: any) =>
            normalizeReservation(item),
          );
          setReservations(list);
          setSelectedRes(prev =>
            prev ? (list.find((r: NormalizedReservation) => r.id === prev.id) ?? prev) : null,
          );
        } else {
          setError(res.error?.message || 'Impossible de charger les réservations.');
        }
      })
      .catch(() => {
        setError('Erreur réseau lors du chargement des réservations.');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  const handleRetry = () => {
    setIsLoading(true);
    setError(null);
    fetchReservations();
    fetchConventionsAndSignatures();
  };

  useEffect(() => {
    if (userRole === 'GESTIONNAIRE' || userRole === 'ADMINISTRATEUR') {
      fetchReservations();
      fetchConventionsAndSignatures();
    }
  }, [fetchReservations, fetchConventionsAndSignatures, userRole]);

  const statusCounts = useMemo(() => {
    return {
      all: reservations.length,
      pending: reservations.filter(r => r.statut === 'EN_ATTENTE_INSTRUCTION').length,
      option: reservations.filter(r => r.statut === 'OPTION_TEMPORAIRE').length,
      validee: reservations.filter(r => r.statut === 'VALIDEE').length,
      refusee: reservations.filter(r => r.statut === 'REFUSEE').length,
    };
  }, [reservations]);

  const filteredReservations = reservations.filter(r => {
    if (statusFilter && r.statut !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const applicantName = r.demandeur?.displayName || '';
      const roomNames = r.reservationRooms
        .map(rr => rr.roomNom || '')
        .join(' ')
        .toLowerCase();
      const match =
        r.reference.toLowerCase().includes(q) ||
        r.titreEvenement.toLowerCase().includes(q) ||
        applicantName.toLowerCase().includes(q) ||
        roomNames.includes(q);
      if (!match) return false;
    }
    return true;
  });

  const sortedReservations = useMemo(() => {
    return [...filteredReservations].sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'reference': {
          comparison = (a.reference || '').localeCompare(b.reference || '', 'fr', {
            numeric: true,
          });
          if (comparison === 0) {
            comparison = (a.titreEvenement || '').localeCompare(b.titreEvenement || '', 'fr');
          }
          break;
        }
        case 'rooms': {
          const roomA = a.reservationRooms[0]?.roomNom || '';
          const roomB = b.reservationRooms[0]?.roomNom || '';
          comparison = roomA.localeCompare(roomB, 'fr');
          if (comparison === 0) {
            comparison = a.reservationRooms.length - b.reservationRooms.length;
          }
          break;
        }
        case 'demandeur': {
          const nameA = a.demandeur?.displayName || '';
          const nameB = b.demandeur?.displayName || '';
          comparison = nameA.localeCompare(nameB, 'fr');
          break;
        }
        case 'dates': {
          const dateA = a.reservationRooms[0]?.dateDebut || a.dateDemande || '';
          const dateB = b.reservationRooms[0]?.dateDebut || b.dateDemande || '';
          comparison = dateA.localeCompare(dateB);
          break;
        }
        case 'montant': {
          const amtA = a.montantTotalTtcCentimes ?? 0;
          const amtB = b.montantTotalTtcCentimes ?? 0;
          comparison = amtA - amtB;
          if (comparison === 0) {
            comparison = (a.cautionTotaleCentimes ?? 0) - (b.cautionTotaleCentimes ?? 0);
          }
          break;
        }
        case 'statut': {
          comparison = (a.statut || '').localeCompare(b.statut || '', 'fr');
          break;
        }
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [filteredReservations, sortField, sortDirection]);

  const totalPages = Math.ceil(sortedReservations.length / pageSize);
  const safeCurrentPage = totalPages > 0 ? Math.min(Math.max(1, currentPage), totalPages) : 1;

  const paginatedReservations = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return sortedReservations.slice(start, start + pageSize);
  }, [sortedReservations, safeCurrentPage, pageSize]);

  const handleValidate = async (resId: string) => {
    setIsSubmitting(true);
    setActionError(null);

    try {
      const res = await apiClient.patch<any>(`/api/reservations/${resId}/valider`);

      if (res.success) {
        setReservations(prev =>
          prev.map(r => {
            if (r.id !== resId) return r;
            return {
              ...r,
              statut: 'VALIDEE',
              reservationRooms: r.reservationRooms.map(slot => ({
                ...slot,
                statutCreneau: 'CONFIRME',
              })),
            };
          }),
        );
        setSelectedRes(null);
        window.dispatchEvent(new CustomEvent('publiloc-reservations-changed'));
        fetchConventionsAndSignatures();
        toast.success(
          'Réservation validée avec succès',
          'Le créneau est désormais validé dans le planning communal et la convention a été émise.',
        );
      } else {
        const errMsg = res.error?.message || 'Erreur lors de la validation du dossier.';
        setActionError(errMsg);
        toast.error('Échec de la validation', errMsg);
      }
    } catch {
      const errMsg = 'Erreur réseau lors de la communication avec le serveur.';
      setActionError(errMsg);
      toast.error('Erreur réseau', errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!selectedRes) return;
    if (!motifRefus.trim() || motifRefus.trim().length < 5) {
      setActionError('Le motif du refus est obligatoire et doit comporter au moins 5 caractères.');
      return;
    }

    setIsSubmitting(true);
    setActionError(null);

    try {
      const res = await apiClient.patch<any>(`/api/reservations/${selectedRes.id}/refuser`, {
        motifRefus: motifRefus.trim(),
      });

      if (res.success) {
        setReservations(prev =>
          prev.map(r => {
            if (r.id !== selectedRes.id) return r;
            return {
              ...r,
              statut: 'REFUSEE',
              motifRefus: motifRefus.trim(),
              reservationRooms: r.reservationRooms.map(slot => ({
                ...slot,
                statutCreneau: 'ANNULE',
              })),
            };
          }),
        );
        setIsRejectOpen(false);
        setMotifRefus('');
        setSelectedRes(null);
        window.dispatchEvent(new CustomEvent('publiloc-reservations-changed'));
        toast.error('Demande refusée', 'Le créneau a été libéré dans le calendrier communal.');
      } else {
        const errMsg = res.error?.message || 'Erreur lors du refus de la réservation.';
        setActionError(errMsg);
        toast.error('Échec du refus', errMsg);
      }
    } catch {
      const errMsg = 'Erreur réseau lors de la communication avec le serveur.';
      setActionError(errMsg);
      toast.error('Erreur réseau', errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Factures & Règlements
  const [invoices, setInvoices] = useState<InvoiceDetail[]>([]);
  const [isInvoicesLoading, setIsInvoicesLoading] = useState<boolean>(false);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);

  // Formulaire d'émission de facture
  const [isCreateInvoiceOpen, setIsCreateInvoiceOpen] = useState<boolean>(false);
  const [invoiceType, setInvoiceType] = useState<string>('SOLDE');
  const [invoiceHt, setInvoiceHt] = useState<string>('0.00');
  const [invoiceTva, setInvoiceTva] = useState<string>('0.00');
  const [invoiceTtc, setInvoiceTtc] = useState<string>('0.00');
  const [invoiceEcheance, setInvoiceEcheance] = useState<string>('');
  const [isSubmittingInvoice, setIsSubmittingInvoice] = useState<boolean>(false);
  const [invoiceFormError, setInvoiceFormError] = useState<string | null>(null);

  // Formulaire d'enregistrement de règlement
  const [activePaymentInvoiceId, setActivePaymentInvoiceId] = useState<string | null>(null);
  const [paymentType, setPaymentType] = useState<string>('SOLDE');
  const [paymentMethod, setPaymentMethod] = useState<string>('CARTE_BANCAIRE');
  const [paymentAmount, setPaymentAmount] = useState<string>('0.00');
  const [paymentRef, setPaymentRef] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState<boolean>(false);
  const [paymentFormError, setPaymentFormError] = useState<string | null>(null);
  const [minEcheanceDate, setMinEcheanceDate] = useState<string>('');

  const fetchInvoicesForReservation = useCallback(async (resId: string) => {
    setIsInvoicesLoading(true);
    setInvoicesError(null);
    try {
      const res = await apiClient.get<any[]>(`/api/invoices?reservationId=${resId}`);
      if (res.success && Array.isArray(res.data)) {
        const rawInvoices = res.data;
        const enrichedInvoices: InvoiceDetail[] = await Promise.all(
          rawInvoices.map(async (inv: any) => {
            let payments: PaymentDetail[] = [];
            try {
              const pRes = await apiClient.get<any[]>(`/api/payments?invoiceId=${inv.id}`);
              if (pRes.success && Array.isArray(pRes.data)) {
                payments = pRes.data;
              }
            } catch {
              // Ignore individual payment fetch failure
            }
            return {
              id: inv.id,
              reservation_id: inv.reservation_id || inv.reservationId,
              reference: inv.reference,
              type_facture: inv.type_facture || inv.typeFacture,
              statut: inv.statut,
              montant_ht_centimes: Number(inv.montant_ht_centimes ?? inv.montantHtCentimes ?? 0),
              montant_tva_centimes: Number(inv.montant_tva_centimes ?? inv.montantTvaCentimes ?? 0),
              montant_ttc_centimes: Number(inv.montant_ttc_centimes ?? inv.montantTtcCentimes ?? 0),
              date_emission: inv.date_emission || inv.dateEmission,
              date_echeance: inv.date_echeance || inv.dateEcheance,
              date_paiement: inv.date_paiement || inv.datePaiement || null,
              chorus_pro_statut: inv.chorus_pro_statut || inv.chorusProStatut || null,
              chorus_pro_identifiant:
                inv.chorus_pro_identifiant || inv.chorusProIdentifiant || null,
              chorus_pro_depot_at: inv.chorus_pro_depot_at || inv.chorusProDepotAt || null,
              motif_rejet: inv.motif_rejet || inv.motifRejet || null,
              payments,
            };
          }),
        );
        setInvoices(enrichedInvoices);
      } else {
        setInvoices([]);
        if (res.error?.message) {
          setInvoicesError(res.error.message);
        }
      }
    } catch {
      setInvoicesError('Erreur réseau lors du chargement des factures.');
    } finally {
      setIsInvoicesLoading(false);
    }
  }, []);

  const [transmittingChorusInvoiceId, setTransmittingChorusInvoiceId] = useState<string | null>(
    null,
  );
  const [syncingChorusInvoiceId, setSyncingChorusInvoiceId] = useState<string | null>(null);

  const handleTransmitToChorus = async (invoiceId: string) => {
    setTransmittingChorusInvoiceId(invoiceId);
    try {
      const res = await apiClient.post<any>(`/api/invoices/${invoiceId}/chorus-pro/transmit`, {});
      if (res.success) {
        toast.success('Transmission Chorus Pro', 'Facture transmise avec succès à Chorus Pro.');
        if (selectedRes) {
          await fetchInvoicesForReservation(selectedRes.id);
        }
      } else {
        toast.error(
          'Échec de transmission Chorus Pro',
          res.error?.message || 'Échec de transmission Chorus Pro.',
        );
        if (selectedRes) {
          await fetchInvoicesForReservation(selectedRes.id);
        }
      }
    } catch {
      toast.error('Erreur technique', 'Erreur lors de la transmission à Chorus Pro.');
    } finally {
      setTransmittingChorusInvoiceId(null);
    }
  };

  const handleSyncChorusStatus = async (invoiceId: string) => {
    setSyncingChorusInvoiceId(invoiceId);
    try {
      const res = await apiClient.post<any>(`/api/invoices/${invoiceId}/chorus-pro/sync`, {});
      if (res.success) {
        toast.success(
          'Actualisation Chorus Pro',
          `Statut actualisé : ${res.data?.statutLibelle || 'Succès'}`,
        );
        if (selectedRes) {
          await fetchInvoicesForReservation(selectedRes.id);
        }
      } else {
        toast.error(
          'Échec actualisation',
          res.error?.message || "Échec de l'actualisation Chorus Pro.",
        );
      }
    } catch {
      toast.error('Erreur technique', 'Erreur lors de la synchronisation Chorus Pro.');
    } finally {
      setSyncingChorusInvoiceId(null);
    }
  };

  // États des lieux
  const [etatsDesLieux, setEtatsDesLieux] = useState<EtatDesLieuxDetail[]>([]);
  const [isEtatsDesLieuxLoading, setIsEtatsDesLieuxLoading] = useState<boolean>(false);
  const [etatsDesLieuxError, setEtatsDesLieuxError] = useState<string | null>(null);

  // Formulaire de réalisation d'un état des lieux
  const [isCreateEtatOpen, setIsCreateEtatOpen] = useState<boolean>(false);
  const [etatType, setEtatType] = useState<'ENTREE' | 'SORTIE'>('ENTREE');
  const [etatGeneral, setEtatGeneral] = useState<
    'EXCELLENT' | 'BON' | 'SATISFAISANT' | 'DEGRADE' | 'MAUVAIS'
  >('BON');
  const [etatCommentaires, setEtatCommentaires] = useState<string>('');
  const [etatDegradations, setEtatDegradations] = useState<
    Array<{
      id: string;
      element: string;
      description: string;
      gravite: 'FAIBLE' | 'MOYENNE' | 'ELEVEE' | 'CRITIQUE';
      cout_estime_centimes?: number;
    }>
  >([]);
  const [newDegElement, setNewDegElement] = useState<string>('');
  const [newDegDesc, setNewDegDesc] = useState<string>('');
  const [newDegGravite, setNewDegGravite] = useState<'FAIBLE' | 'MOYENNE' | 'ELEVEE' | 'CRITIQUE'>(
    'FAIBLE',
  );
  const [newDegCost, setNewDegCost] = useState<string>('');
  const [isSubmittingEtat, setIsSubmittingEtat] = useState<boolean>(false);
  const [etatFormError, setEtatFormError] = useState<string | null>(null);

  // Photos pour l'état des lieux
  const [selectedPhotos, setSelectedPhotos] = useState<File[]>([]);
  const [photoUploadStatus, setPhotoUploadStatus] = useState<string | null>(null);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      setSelectedPhotos(prev => [...prev, ...newFiles]);
      e.target.value = '';
    }
  };

  const handleRemoveSelectedPhoto = (index: number) => {
    setSelectedPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const fetchEtatsDesLieuxForReservation = useCallback(async (resId: string) => {
    setIsEtatsDesLieuxLoading(true);
    setEtatsDesLieuxError(null);
    try {
      const res = await apiClient.get<EtatDesLieuxDetail[]>(
        `/api/etats-des-lieux?reservation_id=${resId}`,
      );
      if (res.success && Array.isArray(res.data)) {
        setEtatsDesLieux(res.data);
      } else {
        setEtatsDesLieux([]);
        if (res.error?.message) {
          setEtatsDesLieuxError(res.error.message);
        }
      }
    } catch {
      setEtatsDesLieuxError('Erreur réseau lors du chargement des états des lieux.');
    } finally {
      setIsEtatsDesLieuxLoading(false);
    }
  }, []);

  const handleOpenCreateEtat = () => {
    const hasEntree = etatsDesLieux.some(e => e.type === 'ENTREE');
    const hasSortie = etatsDesLieux.some(e => e.type === 'SORTIE');
    if (hasEntree && !hasSortie) {
      setEtatType('SORTIE');
    } else {
      setEtatType('ENTREE');
    }
    setEtatGeneral('BON');
    setEtatCommentaires('');
    setEtatDegradations([]);
    setNewDegElement('');
    setNewDegDesc('');
    setNewDegGravite('FAIBLE');
    setNewDegCost('');
    setEtatFormError(null);
    setSelectedPhotos([]);
    setPhotoUploadStatus(null);
    setIsCreateEtatOpen(true);
  };

  const handleAddDegradation = () => {
    if (!newDegElement.trim() || !newDegDesc.trim()) {
      setEtatFormError(
        "Veuillez renseigner au moins l'élément et la description de la dégradation.",
      );
      return;
    }
    const parsedCost = newDegCost.trim() ? Math.round(parseFloat(newDegCost) * 100) : undefined;
    setEtatDegradations(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        element: newDegElement.trim(),
        description: newDegDesc.trim(),
        gravite: newDegGravite,
        cout_estime_centimes: parsedCost && !isNaN(parsedCost) ? parsedCost : undefined,
      },
    ]);
    setNewDegElement('');
    setNewDegDesc('');
    setNewDegCost('');
    setEtatFormError(null);
  };

  const handleRemoveDegradation = (degId: string) => {
    setEtatDegradations(prev => prev.filter(d => d.id !== degId));
  };

  const handleCreateEtatDesLieux = async () => {
    if (!selectedRes) return;
    setIsSubmittingEtat(true);
    setEtatFormError(null);
    setPhotoUploadStatus(null);
    try {
      // 1. Enregistrement initial du constat d'état des lieux
      const payload = {
        reservation_id: selectedRes.id,
        type: etatType,
        etat_general: etatGeneral,
        commentaires: etatCommentaires.trim() || null,
        degradations: etatDegradations,
      };
      const res = await apiClient.post<EtatDesLieuxDetail>('/api/etats-des-lieux', payload);
      if (!res.success || !res.data) {
        const msg = res.error?.message || "Erreur lors de l'enregistrement de l'état des lieux.";
        setEtatFormError(msg);
        toast.error('Échec', msg);
        setIsSubmittingEtat(false);
        return;
      }

      const createdEtat = res.data;

      // 2. Téléversement séquentiel des photos justificatives et rattachement via métadonnées
      const failedPhotos: Array<{ name: string; error: string }> = [];
      const successfulPhotos: string[] = [];

      if (selectedPhotos.length > 0) {
        for (let i = 0; i < selectedPhotos.length; i++) {
          const file = selectedPhotos[i];
          setPhotoUploadStatus(
            `Téléversement de la photo ${i + 1}/${selectedPhotos.length} : ${file.name}...`,
          );

          try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('type', 'PHOTO_ETAT_DES_LIEUX');
            formData.append('nom_fichier', file.name);
            formData.append(
              'metadata',
              JSON.stringify({
                etat_des_lieux_id: createdEtat.id,
                reservation_id: selectedRes.id,
              }),
            );

            const uploadRes = await apiClient.upload<{ id: string; nom_fichier: string }>(
              '/api/documents/upload',
              formData,
            );

            if (uploadRes.success && uploadRes.data) {
              successfulPhotos.push(file.name);
            } else {
              failedPhotos.push({
                name: file.name,
                error: uploadRes.error?.message || 'Erreur lors du téléversement',
              });
            }
          } catch (uploadErr: any) {
            failedPhotos.push({
              name: file.name,
              error: uploadErr?.message || 'Erreur réseau',
            });
          }
        }
      }

      // 3. Gestion des retours et notification (le constat n'est jamais perdu en cas d'échec photo)
      if (failedPhotos.length === 0) {
        const photoInfo =
          successfulPhotos.length > 0
            ? ` avec ${successfulPhotos.length} photo(s) justificative(s)`
            : '';
        toast.success(
          'État des lieux enregistré',
          `L'état des lieux de ${etatType === 'ENTREE' ? 'entrée' : 'sortie'} a été enregistré avec succès${photoInfo}.`,
        );
      } else if (successfulPhotos.length > 0) {
        // Échec partiel : constat enregistré, mais certaines photos ont échoué
        const failedNames = failedPhotos.map(f => f.name).join(', ');
        toast.warning(
          'Constat enregistré (échec partiel photos)',
          `L'état des lieux a été enregistré avec ${successfulPhotos.length} photo(s). Cependant, ${failedPhotos.length} photo(s) n'ont pas pu être téléversées : ${failedNames}.`,
        );
      } else {
        // Constat enregistré, mais toutes les photos ont échoué
        const failedNames = failedPhotos.map(f => f.name).join(', ');
        toast.warning(
          'Constat enregistré sans photos',
          `L'état des lieux a bien été enregistré, mais aucune photo n'a pu être téléversée : ${failedNames}.`,
        );
      }

      setIsCreateEtatOpen(false);
      setEtatCommentaires('');
      setEtatDegradations([]);
      setSelectedPhotos([]);
      setPhotoUploadStatus(null);
      fetchEtatsDesLieuxForReservation(selectedRes.id);
    } catch {
      const msg = 'Erreur réseau lors de la communication avec le serveur.';
      setEtatFormError(msg);
      toast.error('Erreur réseau', msg);
    } finally {
      setIsSubmittingEtat(false);
      setPhotoUploadStatus(null);
    }
  };

  const handleSelectReservation = (res: NormalizedReservation) => {
    setSelectedRes(res);
    setActionError(null);
    setIsRejectOpen(false);
    setMotifRefus('');
    setIsCreateInvoiceOpen(false);
    setActivePaymentInvoiceId(null);
    setInvoiceFormError(null);
    setPaymentFormError(null);
    setIsCreateEtatOpen(false);
    setEtatFormError(null);
    setSelectedPhotos([]);
    setPhotoUploadStatus(null);
    fetchInvoicesForReservation(res.id);
    fetchEtatsDesLieuxForReservation(res.id);
  };

  const handleCloseModal = () => {
    if (!isSubmitting) {
      setSelectedRes(null);
      setIsRejectOpen(false);
      setActionError(null);
      setInvoices([]);
      setEtatsDesLieux([]);
      setIsCreateInvoiceOpen(false);
      setActivePaymentInvoiceId(null);
      setIsCreateEtatOpen(false);
    }
  };

  const handleOpenCreateInvoice = () => {
    if (!selectedRes) return;
    setIsCreateInvoiceOpen(true);
    setInvoiceFormError(null);

    const d = new Date();
    const tomorrow = new Date(d);
    tomorrow.setDate(d.getDate() + 1);
    setMinEcheanceDate(tomorrow.toISOString().split('T')[0]);

    const defaultEcheance = new Date(d);
    defaultEcheance.setDate(d.getDate() + 30);
    setInvoiceEcheance(defaultEcheance.toISOString().split('T')[0]);

    const htEuros = (selectedRes.montantTotalHtCentimes / 100).toFixed(2);
    const ttcEuros = (selectedRes.montantTotalTtcCentimes / 100).toFixed(2);
    const tvaCentimes = Math.max(
      0,
      selectedRes.montantTotalTtcCentimes - selectedRes.montantTotalHtCentimes,
    );
    const tvaEuros = (tvaCentimes / 100).toFixed(2);

    setInvoiceHt(htEuros);
    setInvoiceTtc(ttcEuros);
    setInvoiceTva(tvaEuros);
    setInvoiceType('SOLDE');
  };

  const handleHtChange = (val: string) => {
    setInvoiceHt(val);
    const htNum = parseFloat(val) || 0;
    const tvaNum = Math.round(htNum * 20) / 100;
    const ttcNum = Math.round((htNum + tvaNum) * 100) / 100;
    setInvoiceTva(tvaNum.toFixed(2));
    setInvoiceTtc(ttcNum.toFixed(2));
  };

  const handleCreateInvoice = async () => {
    if (!selectedRes) return;
    setInvoiceFormError(null);

    const htCents = Math.round((parseFloat(invoiceHt) || 0) * 100);
    const tvaCents = Math.round((parseFloat(invoiceTva) || 0) * 100);
    const ttcCents = Math.round((parseFloat(invoiceTtc) || 0) * 100);

    if (htCents < 0 || tvaCents < 0 || ttcCents < 0) {
      setInvoiceFormError('Les montants doivent être positifs ou nuls.');
      return;
    }

    if (Math.abs(htCents + tvaCents - ttcCents) > 1) {
      setInvoiceFormError(
        "Incohérence des montants : Montant HT + TVA doit être égal au montant TTC (à 1 centime d'arrondi près).",
      );
      return;
    }

    if (!invoiceEcheance) {
      setInvoiceFormError("La date d'échéance est obligatoire.");
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    if (invoiceEcheance <= todayStr) {
      setInvoiceFormError(
        "La date d'échéance doit être strictement postérieure à la date d'émission (date du jour).",
      );
      return;
    }

    setIsSubmittingInvoice(true);
    try {
      const res = await apiClient.post<any>('/api/invoices', {
        reservationId: selectedRes.id,
        typeFacture: invoiceType,
        montantHtCentimes: htCents,
        montantTvaCentimes: tvaCents,
        montantTtcCentimes: ttcCents,
        dateEcheance: invoiceEcheance,
      });

      if (res.success && res.data) {
        toast.success(
          'Facture émise avec succès',
          `Facture ${res.data.reference} émise pour ${formatCentimesToEuros(ttcCents)} TTC.`,
        );
        setIsCreateInvoiceOpen(false);
        fetchInvoicesForReservation(selectedRes.id);
      } else {
        const msg = res.error?.message || "Erreur lors de l'émission de la facture.";
        setInvoiceFormError(msg);
        toast.error("Échec de l'émission", msg);
      }
    } catch {
      const msg = "Erreur réseau lors de l'émission de la facture.";
      setInvoiceFormError(msg);
      toast.error('Erreur réseau', msg);
    } finally {
      setIsSubmittingInvoice(false);
    }
  };

  const handleOpenPayment = (inv: InvoiceDetail) => {
    setActivePaymentInvoiceId(inv.id);
    setPaymentFormError(null);
    const validPayments = inv.payments.filter(p => p.statut === 'VALIDE');
    const totalPaid = validPayments.reduce((acc, p) => acc + p.montant_centimes, 0);
    const remainingCents = Math.max(0, inv.montant_ttc_centimes - totalPaid);

    setPaymentAmount((remainingCents / 100).toFixed(2));
    setPaymentType(
      totalPaid > 0 ? 'SOLDE' : remainingCents === inv.montant_ttc_centimes ? 'SOLDE' : 'ACOMPTE',
    );
    setPaymentMethod('CARTE_BANCAIRE');
    setPaymentRef('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
  };

  const handleCreatePayment = async (inv: InvoiceDetail) => {
    setPaymentFormError(null);
    const amountCents = Math.round((parseFloat(paymentAmount) || 0) * 100);

    if (amountCents <= 0) {
      setPaymentFormError('Le montant du règlement doit être strictement supérieur à 0 €.');
      return;
    }

    const validPayments = inv.payments.filter(p => p.statut === 'VALIDE');
    const totalPaid = validPayments.reduce((acc, p) => acc + p.montant_centimes, 0);
    const remainingCents = Math.max(0, inv.montant_ttc_centimes - totalPaid);

    if ((paymentType === 'SOLDE' || paymentType === 'ACOMPTE') && amountCents > remainingCents) {
      setPaymentFormError(
        `Dépassement du solde restant : Le montant saisi (${formatCentimesToEuros(amountCents)}) est supérieur au solde restant dû (${formatCentimesToEuros(remainingCents)}).`,
      );
      return;
    }

    setIsSubmittingPayment(true);
    try {
      const res = await apiClient.post<any>('/api/payments', {
        invoiceId: inv.id,
        type: paymentType,
        moyenPaiement: paymentMethod,
        montantCentimes: amountCents,
        referenceTransaction: paymentRef.trim() || undefined,
        datePaiement: paymentDate || undefined,
      });

      if (res.success && res.data) {
        toast.success(
          'Règlement enregistré avec succès',
          `Règlement de ${formatCentimesToEuros(amountCents)} validé pour la facture ${inv.reference}.`,
        );
        setActivePaymentInvoiceId(null);
        if (selectedRes) {
          fetchInvoicesForReservation(selectedRes.id);
        }
      } else {
        const msg = res.error?.message || "Erreur lors de l'enregistrement du règlement.";
        setPaymentFormError(msg);
        toast.error('Échec du règlement', msg);
      }
    } catch {
      const msg = "Erreur réseau lors de l'enregistrement du règlement.";
      setPaymentFormError(msg);
      toast.error('Erreur réseau', msg);
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const applicant = selectedRes?.demandeur;

  if (isAuthLoading) {
    return (
      <AdminLayout title="Instruction &amp; Gestion des Réservations">
        <div className="p-16 flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
          <p className="text-xs text-slate-500 font-medium">
            Vérification des droits d’accès gestionnaire...
          </p>
        </div>
      </AdminLayout>
    );
  }

  const isAuthorized = userRole === 'GESTIONNAIRE' || userRole === 'ADMINISTRATEUR';
  if (!isAuthorized) {
    return (
      <AdminLayout title="Accès Restreint">
        <div className="max-w-xl mx-auto my-12 p-8 bg-white border border-rose-200 rounded-2xl shadow-xs text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            Accès réservé aux gestionnaires municipaux
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            L&apos;instruction et la validation des dossiers de réservation sont réservées aux
            profils <span className="font-semibold text-slate-800">GESTIONNAIRE</span> et{' '}
            <span className="font-semibold text-slate-800">ADMINISTRATEUR</span>.
          </p>
          <div className="pt-2">
            <Link href="/connexion">
              <Button variant="outline" size="sm">
                Se connecter avec un compte habilité
              </Button>
            </Link>
          </div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      breadcrumbs={[
        { label: 'Espace Gestionnaire', href: '/gestionnaire' },
        { label: 'Gestion des réservations', isCurrent: true },
      ]}
      title="Instruction & Gestion des Réservations"
      subtitle="Examen des demandes citoyennes et associatives, contrôle des pièces et validation des créneaux."
    >
      <div className="space-y-6">
        {/* Status quick tabs & Calendar Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filtrer par statut de réservation"
          >
            {[
              { id: '', label: 'Toutes les demandes', count: statusCounts.all, color: 'slate' },
              {
                id: 'EN_ATTENTE_INSTRUCTION',
                label: 'En attente d’instruction',
                count: statusCounts.pending,
                color: 'amber',
              },
              {
                id: 'OPTION_TEMPORAIRE',
                label: 'Options temporaires',
                count: statusCounts.option,
                color: 'blue',
              },
              { id: 'VALIDEE', label: 'Validées', count: statusCounts.validee, color: 'emerald' },
              { id: 'REFUSEE', label: 'Refusées', count: statusCounts.refusee, color: 'rose' },
            ].map(tab => {
              const isSelected = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white border border-slate-200/90 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-xxs font-semibold ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : tab.color === 'amber'
                          ? 'bg-amber-100 text-amber-800'
                          : tab.color === 'blue'
                            ? 'bg-sky-100 text-sky-800'
                            : tab.color === 'emerald'
                              ? 'bg-emerald-100 text-emerald-800'
                              : tab.color === 'rose'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <Link href="/gestionnaire/calendrier" className="shrink-0 self-start sm:self-auto">
            <Button variant="outline" size="sm" className="gap-1.5 shadow-2xs">
              <Calendar className="w-4 h-4 text-[var(--theme-primary)]" />
              <span>Vue Calendrier des réservations</span>
            </Button>
          </Link>
        </div>

        {/* Filters bar */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="w-full sm:w-80">
            <Input
              placeholder="Rechercher par référence, événement, salle, demandeur..."
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div className="w-full sm:w-64">
            <Select
              value={statusFilter}
              onChange={e => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Tous les statuts"
              options={[
                { value: '', label: 'Tous les statuts' },
                { value: 'EN_ATTENTE_INSTRUCTION', label: 'En attente d’instruction' },
                { value: 'OPTION_TEMPORAIRE', label: 'Option temporaire' },
                { value: 'VALIDEE', label: 'Validée' },
                { value: 'TERMINEE', label: 'Terminée' },
                { value: 'REFUSEE', label: 'Refusée' },
                { value: 'ANNULEE_USAGER', label: 'Annulée par l’usager' },
                { value: 'ANNULEE_ADMIN', label: 'Annulée par la collectivité' },
              ]}
            />
          </div>
        </div>

        {/* Global Error Banner */}
        {error && (
          <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-900 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <p className="font-semibold text-xs">Accès aux réservations</p>
                <p className="text-xxs text-amber-700">{error}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={handleRetry}>
              Réessayer
            </Button>
          </div>
        )}

        {/* Reservations Table */}
        {isLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[var(--theme-primary)]" />
            <p className="text-xs text-slate-500">Chargement de la liste des réservations...</p>
          </div>
        ) : filteredReservations.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-3">
            <p className="font-medium text-slate-800">Aucune réservation trouvée</p>
            <p className="text-xs text-slate-400">
              {searchQuery || statusFilter
                ? 'Aucune réservation ne correspond aux critères de filtre.'
                : 'Aucun dossier de réservation enregistré dans le système.'}
            </p>
            {(searchQuery || statusFilter) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('');
                  setCurrentPage(1);
                }}
              >
                Réinitialiser les filtres
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Table caption="Liste complète des dossiers de réservation">
              <TableHeader>
                <TableRow>
                  <TableHead
                    aria-sort={
                      sortField === 'reference'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('reference')}
                      aria-label={`Trier par référence ou événement, ordre ${sortField === 'reference' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par référence ou événement"
                    >
                      <span>Réf. &amp; Événement</span>
                      {sortField === 'reference' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'rooms'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('rooms')}
                      aria-label={`Trier par salle ou créneaux, ordre ${sortField === 'rooms' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par salle ou créneaux"
                    >
                      <span>Salle(s) &amp; Créneaux</span>
                      {sortField === 'rooms' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'demandeur'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('demandeur')}
                      aria-label={`Trier par demandeur, ordre ${sortField === 'demandeur' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par demandeur"
                    >
                      <span>Demandeur</span>
                      {sortField === 'demandeur' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'dates'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('dates')}
                      aria-label={`Trier par dates prévues, ordre ${sortField === 'dates' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par dates prévues"
                    >
                      <span>Dates prévues</span>
                      {sortField === 'dates' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'montant'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('montant')}
                      aria-label={`Trier par tarif ou caution, ordre ${sortField === 'montant' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par tarif ou caution"
                    >
                      <span>Tarif &amp; Caution</span>
                      {sortField === 'montant' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead
                    aria-sort={
                      sortField === 'statut'
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('statut')}
                      aria-label={`Trier par statut, ordre ${sortField === 'statut' && sortDirection === 'asc' ? 'décroissant' : 'croissant'}`}
                      className="group inline-flex items-center gap-1.5 font-semibold text-xs text-slate-700 hover:text-slate-900 transition-colors focus:outline-hidden"
                      title="Trier par statut"
                    >
                      <span>Statut</span>
                      {sortField === 'statut' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedReservations.map(res => {
                  const resApplicant = res.demandeur;
                  const roomNames = res.reservationRooms
                    .map(rr => rr.roomNom)
                    .filter(Boolean)
                    .join(', ');
                  const firstSlot = res.reservationRooms[0];
                  const lastSlot = res.reservationRooms[res.reservationRooms.length - 1];

                  const dateDisplay = firstSlot
                    ? `Du ${new Date(firstSlot.dateDebut).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} au ${new Date(lastSlot.dateFin).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
                    : '-';

                  return (
                    <TableRow key={res.id}>
                      <TableCell>
                        <span className="font-mono text-xxs font-bold text-slate-500 block">
                          {res.reference}
                        </span>
                        <strong className="text-xs text-slate-900 block">
                          {res.titreEvenement}
                        </strong>
                        <span className="text-xxs text-slate-400 block">
                          {formatEventNature(res.natureEvenement)}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-800">
                        {roomNames || 'Salle communale'}
                        <span className="text-xxs text-slate-400 block font-normal">
                          {res.reservationRooms.length} créneau
                          {res.reservationRooms.length > 1 ? 'x' : ''}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-bold text-slate-900 block">
                          {resApplicant?.displayName || 'Demandeur communal'}
                        </span>
                        {resApplicant?.profileType && (
                          <span className="text-xxs text-slate-500">
                            {formatProfileType(resApplicant.profileType)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="text-slate-800 block">{dateDisplay}</span>
                        <span className="text-xxs text-slate-400">
                          {firstSlot
                            ? `${new Date(firstSlot.dateDebut).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} - ${new Date(lastSlot.dateFin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        {(() => {
                          const tariffInfo = getTariffDisplay(res);
                          return (
                            <strong
                              className={`block ${
                                tariffInfo.isDetermined
                                  ? 'text-slate-900 font-bold'
                                  : 'text-slate-500 font-medium italic'
                              }`}
                            >
                              {tariffInfo.label}
                            </strong>
                          );
                        })()}
                        <span className="text-xxs text-slate-500">
                          Caution : {formatCentimesToEuros(res.cautionTotaleCentimes)} (
                          {res.statutCaution.toLowerCase()})
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={res.statut.toLowerCase() as any} size="sm" />
                          {res.statut === 'VALIDEE' &&
                            (() => {
                              const conv = getConventionStatus(res);
                              if (!conv || !conv.exists) {
                                return (
                                  <span className="text-xxs text-slate-400">Sans convention</span>
                                );
                              }
                              if (conv.isAcquitted) {
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xxs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap"
                                    title={
                                      conv.signatureDate
                                        ? `Acquittée le ${new Date(conv.signatureDate).toLocaleDateString('fr-FR')}`
                                        : 'Acquittée'
                                    }
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                    Convention acquittée
                                  </span>
                                );
                              }
                              return (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xxs font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap"
                                  title="En attente de validation formelle / acquittement par l'usager"
                                >
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                  En attente d&apos;acquittement
                                </span>
                              );
                            })()}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleSelectReservation(res)}
                            leftIcon={<Eye className="w-3.5 h-3.5" />}
                          >
                            Examiner
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination
              currentPage={safeCurrentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={sortedReservations.length}
              pageSize={pageSize}
            />
          </div>
        )}
      </div>

      {/* Review & Instruction Modal */}
      {selectedRes && (
        <Modal
          isOpen={Boolean(selectedRes)}
          onClose={handleCloseModal}
          title={`Instruction dossier ${selectedRes.reference}`}
          size="lg"
          footer={
            <div className="flex flex-col sm:flex-row items-center justify-between w-full gap-3">
              <Button
                variant="ghost"
                size="sm"
                className="text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                disabled={
                  isSubmitting ||
                  selectedRes.statut === 'REFUSEE' ||
                  selectedRes.statut === 'ANNULEE_USAGER' ||
                  selectedRes.statut === 'ANNULEE_ADMIN'
                }
                onClick={() => {
                  setActionError(null);
                  setIsRejectOpen(true);
                }}
                leftIcon={<XCircle className="w-4 h-4" />}
              >
                Refuser la demande
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={handleCloseModal}
                >
                  Fermer
                </Button>
                {selectedRes.statut === 'VALIDEE' && (
                  <Button
                    size="sm"
                    variant={isCreateInvoiceOpen ? 'secondary' : 'primary'}
                    onClick={() => {
                      if (isCreateInvoiceOpen) {
                        setIsCreateInvoiceOpen(false);
                        setInvoiceFormError(null);
                      } else {
                        handleOpenCreateInvoice();
                      }
                    }}
                    leftIcon={
                      isCreateInvoiceOpen ? (
                        <XCircle className="w-4 h-4" />
                      ) : (
                        <Receipt className="w-4 h-4" />
                      )
                    }
                  >
                    {isCreateInvoiceOpen ? 'Fermer formulaire facture' : 'Émettre une facture'}
                  </Button>
                )}
                {selectedRes.statut !== 'VALIDEE' && selectedRes.statut !== 'REFUSEE' && (
                  <Button
                    size="sm"
                    variant="success"
                    disabled={isSubmitting}
                    onClick={() => handleValidate(selectedRes.id)}
                    leftIcon={
                      isSubmitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle className="w-4 h-4" />
                      )
                    }
                  >
                    {isSubmitting ? 'Validation en cours...' : 'Valider & Émettre convention'}
                  </Button>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-6 text-xs">
            {/* Action error banner */}
            {actionError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Refusal inline form */}
            {isRejectOpen && (
              <div className="p-4 bg-rose-50/80 border border-rose-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-rose-900 text-xs flex items-center gap-1.5">
                    <XCircle className="w-4 h-4 text-rose-600" />
                    Motif obligatoire du refus
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsRejectOpen(false)}
                    className="text-xxs text-rose-700 underline cursor-pointer"
                  >
                    Annuler le refus
                  </button>
                </div>
                <p className="text-xxs text-rose-700">
                  Veuillez spécifier le motif légitime justifiant le refus de cette demande (minimum
                  5 caractères) :
                </p>
                <textarea
                  value={motifRefus}
                  onChange={e => setMotifRefus(e.target.value)}
                  placeholder="Ex : Indisponibilité technique de la salle pour travaux de sécurité urgents..."
                  rows={3}
                  className="w-full text-xs p-2.5 bg-white border border-rose-300 rounded-lg focus:outline-rose-500 text-slate-800"
                />
                <div className="flex items-center justify-between">
                  <span className="text-xxs text-slate-400">
                    {motifRefus.trim().length} caractère(s) (min. 5)
                  </span>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={isSubmitting || motifRefus.trim().length < 5}
                    onClick={handleReject}
                    leftIcon={
                      isSubmitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )
                    }
                  >
                    {isSubmitting ? 'Refus en cours...' : 'Confirmer le refus'}
                  </Button>
                </div>
              </div>
            )}

            {/* Applicant info block */}
            {applicant && (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="text-xxs font-bold text-slate-400 uppercase">Demandeur</span>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">{applicant.displayName}</p>
                  <p className="text-xxs text-slate-500">
                    {formatProfileType(applicant.profileType)}
                  </p>
                  {applicant.numeroSiret && (
                    <p className="text-xxs text-slate-500 font-mono mt-0.5">
                      SIRET : {applicant.numeroSiret}
                    </p>
                  )}
                </div>
                <div className="space-y-1 text-slate-600">
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{applicant.email}</span>
                  </div>
                  {applicant.telephone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{applicant.telephone}</span>
                    </div>
                  )}
                  {applicant.adresseLigne1 && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {applicant.adresseLigne1}, {applicant.codePostal} {applicant.ville}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Event specs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <span className="text-slate-400 text-xxs block">Nature d&apos;événement</span>
                <strong className="text-slate-900 font-bold">
                  {formatEventNature(selectedRes.natureEvenement)}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 text-xxs block">Intitulé</span>
                <strong className="text-slate-900 font-bold">{selectedRes.titreEvenement}</strong>
              </div>
              <div>
                <span className="text-slate-400 text-xxs block">Affluence prévue</span>
                <strong className="text-slate-900 font-bold">
                  {selectedRes.nombrePersonnesAttendu
                    ? `${selectedRes.nombrePersonnesAttendu} personnes`
                    : 'Non précisé'}
                </strong>
              </div>
            </div>

            {/* Motif refus/annulation existant */}
            {selectedRes.motifRefus && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl">
                <span className="text-xxs font-bold text-rose-900 uppercase block">
                  Motif du refus notifié
                </span>
                <p className="text-xs text-rose-800 mt-0.5">{selectedRes.motifRefus}</p>
              </div>
            )}
            {selectedRes.motifAnnulation && (
              <div className="p-3 bg-slate-100 border border-slate-200 rounded-xl">
                <span className="text-xxs font-bold text-slate-700 uppercase block">
                  Motif d&apos;annulation
                </span>
                <p className="text-xs text-slate-600 mt-0.5">{selectedRes.motifAnnulation}</p>
              </div>
            )}

            {/* Room slots breakdown (1:N reservation_rooms) */}
            <div>
              <span className="text-slate-400 text-xxs font-bold uppercase block mb-2">
                Salles &amp; Créneaux réservés ({selectedRes.reservationRooms.length})
              </span>
              <div className="space-y-2">
                {selectedRes.reservationRooms.map(slot => {
                  return (
                    <div
                      key={slot.id}
                      className="p-3 bg-white rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <strong className="text-slate-900">{slot.roomNom || 'Salle'}</strong>
                          <StatusBadge status={slot.statutCreneau.toLowerCase() as any} size="sm" />
                        </div>
                        <div className="flex items-center gap-2 text-xxs text-slate-500">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            Du {new Date(slot.dateDebut).toLocaleDateString('fr-FR')}{' '}
                            {new Date(slot.dateDebut).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            au {new Date(slot.dateFin).toLocaleDateString('fr-FR')}{' '}
                            {new Date(slot.dateFin).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-900">
                          {formatCentimesToEuros(slot.prixTtcCentimes)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Materials block (reservation_equipments) */}
            <div>
              <span className="text-slate-400 text-xxs font-bold uppercase block mb-2">
                Matériel communal sollicité ({selectedRes.reservationEquipments.length})
              </span>
              {selectedRes.reservationEquipments.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedRes.reservationEquipments.map(eq => {
                    return (
                      <div
                        key={eq.id}
                        className="px-3 py-2 bg-slate-50 rounded-lg text-xs font-semibold text-slate-800 border border-slate-200 flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4 text-slate-500" />
                          <span>
                            {eq.quantite}x {eq.equipmentNom || 'Équipement'}
                          </span>
                        </div>
                        <span className="text-xxs font-normal text-slate-500">
                          {eq.statutPreparation}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-slate-500 italic">Aucun matériel supplémentaire requis.</p>
              )}
            </div>

            {/* Financial summary */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
              <div>
                <span className="text-xxs text-slate-400 uppercase font-bold block">
                  Total TTC Dossier
                </span>
                <span className="text-sm font-extrabold text-slate-900">
                  {getTariffDisplay(selectedRes).label}
                </span>
              </div>
              <div className="text-right">
                <span className="text-xxs text-slate-400 uppercase font-bold block">
                  Caution exigée
                </span>
                <span className="text-sm font-bold text-slate-800">
                  {formatCentimesToEuros(selectedRes.cautionTotaleCentimes)} (
                  {selectedRes.statutCaution.toLowerCase()})
                </span>
              </div>
            </div>

            {/* Convention d'occupation & Acquittement du demandeur */}
            {selectedRes.statut === 'VALIDEE' &&
              (() => {
                const convStatus = getConventionStatus(selectedRes);
                return (
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileCheck className="w-4 h-4 text-slate-700" />
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                          Convention d&apos;occupation &amp; Acquittement
                        </span>
                      </div>
                      {convStatus?.exists && convStatus.doc && (
                        <a
                          href={`/api/documents/${convStatus.doc.id}/download`}
                          download={
                            convStatus.doc.nom_fichier || `convention-${selectedRes.reference}.pdf`
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs self-start sm:self-auto"
                        >
                          <Download className="w-3.5 h-3.5 text-slate-500" />
                          Télécharger la convention PDF
                        </a>
                      )}
                    </div>

                    {convStatus && convStatus.exists ? (
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 font-mono">
                                {convStatus.doc.reference || `CONV-${selectedRes.reference}`}
                              </span>
                              {convStatus.isAcquitted ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xxs font-semibold text-emerald-800">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                  Acquittée par le demandeur
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xxs font-semibold text-amber-900">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                  En attente d&apos;acquittement par le demandeur
                                </span>
                              )}
                            </div>
                            <p className="text-xxs text-slate-500 mt-1">
                              Document : {convStatus.doc.nom_fichier} (
                              {Math.round(convStatus.doc.taille_octets / 1024)} Ko)
                            </p>
                          </div>
                          {convStatus.isAcquitted && convStatus.signatureDate && (
                            <div className="text-left sm:text-right text-xxs text-slate-600">
                              <span className="text-slate-400 block">Horodatage acquittement</span>
                              <span className="font-semibold text-slate-800">
                                {new Date(convStatus.signatureDate).toLocaleString('fr-FR')}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xxs text-slate-500 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>Aucun document de convention enregistré pour ce dossier.</span>
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* Facturation & Règlements */}
            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-slate-700" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Facturation &amp; Règlements
                  </span>
                  <span className="text-xxs font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                    {invoices.length} facture{invoices.length > 1 ? 's' : ''}
                  </span>
                </div>

                {selectedRes.statut === 'VALIDEE' && (
                  <Button
                    size="sm"
                    variant={isCreateInvoiceOpen ? 'outline' : 'primary'}
                    onClick={() => {
                      if (isCreateInvoiceOpen) {
                        setIsCreateInvoiceOpen(false);
                        setInvoiceFormError(null);
                      } else {
                        handleOpenCreateInvoice();
                      }
                    }}
                    leftIcon={
                      isCreateInvoiceOpen ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : (
                        <PlusCircle className="w-3.5 h-3.5" />
                      )
                    }
                  >
                    {isCreateInvoiceOpen ? 'Annuler l’émission' : 'Émettre une facture'}
                  </Button>
                )}
              </div>

              {selectedRes.statut !== 'VALIDEE' && invoices.length === 0 && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xxs text-slate-500 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    La réservation doit être validée pour permettre l’émission d’une facture.
                  </span>
                </div>
              )}

              {/* Invoice creation form */}
              {isCreateInvoiceOpen && (
                <div className="p-4 bg-slate-50/90 border border-slate-300 rounded-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <strong className="text-xs font-bold text-slate-900 block">
                        Émission d&apos;une nouvelle facture
                      </strong>
                      <span className="text-xxs text-slate-500">
                        Dossier {selectedRes.reference} — {selectedRes.titreEvenement}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCreateInvoiceOpen(false)}
                      className="text-xxs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      Fermer
                    </button>
                  </div>

                  {invoiceFormError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-xxs">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{invoiceFormError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Select
                      label="Type de facture"
                      value={invoiceType}
                      onChange={e => setInvoiceType(e.target.value)}
                      options={[
                        { value: 'SOLDE', label: 'Facture de solde' },
                        { value: 'ACOMPTE', label: 'Facture d’acompte' },
                        { value: 'AVOIR', label: 'Avoir' },
                        { value: 'DOMMAGES', label: 'Dégradations / Dommages' },
                      ]}
                      isRequired
                    />

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 tracking-tight mb-1.5">
                        Date d&apos;échéance <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="date"
                        value={invoiceEcheance}
                        min={minEcheanceDate || undefined}
                        onChange={e => setInvoiceEcheance(e.target.value)}
                        className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg focus:outline-slate-500 text-slate-800"
                        required
                      />
                      <span className="text-xxs text-slate-400 block mt-1">
                        Doit être strictement postérieure à la date du jour.
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      label="Montant HT (€)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={invoiceHt}
                      onChange={e => handleHtChange(e.target.value)}
                      isRequired
                    />
                    <Input
                      label="Montant TVA (€)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={invoiceTva}
                      onChange={e => setInvoiceTva(e.target.value)}
                      isRequired
                    />
                    <Input
                      label="Montant TTC (€)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={invoiceTtc}
                      onChange={e => setInvoiceTtc(e.target.value)}
                      isRequired
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const htNum = parseFloat(invoiceHt) || 0;
                          const tva = (Math.round(htNum * 20) / 100).toFixed(2);
                          const ttc = (Math.round((htNum + parseFloat(tva)) * 100) / 100).toFixed(
                            2,
                          );
                          setInvoiceTva(tva);
                          setInvoiceTtc(ttc);
                        }}
                        className="text-xxs px-2 py-1 bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Recalculer TVA 20%
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInvoiceTva('0.00');
                          setInvoiceTtc(invoiceHt);
                        }}
                        className="text-xxs px-2 py-1 bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Exonéré (TVA 0%)
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isSubmittingInvoice}
                        onClick={() => setIsCreateInvoiceOpen(false)}
                      >
                        Annuler
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={isSubmittingInvoice}
                        onClick={handleCreateInvoice}
                        leftIcon={
                          isSubmittingInvoice ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Receipt className="w-3.5 h-3.5" />
                          )
                        }
                      >
                        {isSubmittingInvoice ? 'Émission...' : 'Confirmer l’émission'}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Invoices List */}
              {isInvoicesLoading ? (
                <div className="p-6 bg-slate-50 rounded-xl border border-slate-200 flex flex-col items-center justify-center space-y-2">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--theme-primary)]" />
                  <span className="text-xxs text-slate-500">
                    Chargement des factures et règlements...
                  </span>
                </div>
              ) : invoicesError ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xxs flex items-center justify-between">
                  <span>{invoicesError}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => fetchInvoicesForReservation(selectedRes.id)}
                  >
                    Réessayer
                  </Button>
                </div>
              ) : invoices.length === 0 && !isCreateInvoiceOpen ? (
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-center text-slate-500 text-xxs">
                  Aucune facture émise pour cette réservation.
                </div>
              ) : (
                <div className="space-y-3">
                  {invoices.map(inv => {
                    const validPayments = (inv.payments || []).filter(p => p.statut === 'VALIDE');
                    const totalPaid = validPayments.reduce((sum, p) => sum + p.montant_centimes, 0);
                    const soldeRestant = Math.max(0, inv.montant_ttc_centimes - totalPaid);
                    const isFullyPaid =
                      inv.statut === 'PAYEE' ||
                      (inv.montant_ttc_centimes > 0 && soldeRestant === 0);
                    const canRegisterPayment =
                      (inv.statut === 'EMISE' || inv.statut === 'EN_RETARD') && soldeRestant > 0;
                    const isPaymentFormOpen = activePaymentInvoiceId === inv.id;

                    return (
                      <div
                        key={inv.id}
                        className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-3"
                      >
                        {/* Header invoice row */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                              {inv.reference}
                            </span>
                            <span className="text-xxs font-medium text-slate-500">
                              {INVOICE_TYPE_LABELS[inv.type_facture] || inv.type_facture}
                            </span>
                            <InvoiceStatusBadge statut={inv.statut} />
                          </div>

                          <div className="flex items-center gap-2">
                            {canRegisterPayment && (
                              <Button
                                size="sm"
                                variant={isPaymentFormOpen ? 'secondary' : 'outline'}
                                onClick={() => {
                                  if (isPaymentFormOpen) {
                                    setActivePaymentInvoiceId(null);
                                    setPaymentFormError(null);
                                  } else {
                                    handleOpenPayment(inv);
                                  }
                                }}
                                leftIcon={<CreditCard className="w-3.5 h-3.5" />}
                              >
                                {isPaymentFormOpen
                                  ? 'Fermer le règlement'
                                  : 'Enregistrer un règlement'}
                              </Button>
                            )}
                            {isFullyPaid && (
                              <span className="text-xxs font-semibold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Facture soldée
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Invoice specs */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xxs p-2.5 bg-slate-50/70 rounded-lg border border-slate-100">
                          <div>
                            <span className="text-slate-400 block">Date d&apos;émission</span>
                            <strong className="text-slate-800">
                              {inv.date_emission
                                ? new Date(inv.date_emission).toLocaleDateString('fr-FR')
                                : '-'}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Date d&apos;échéance</span>
                            <strong className="text-slate-800">
                              {inv.date_echeance
                                ? new Date(inv.date_echeance).toLocaleDateString('fr-FR')
                                : '-'}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Montant HT &bull; TVA</span>
                            <span className="text-slate-700 font-medium">
                              {formatCentimesToEuros(inv.montant_ht_centimes)} +{' '}
                              {formatCentimesToEuros(inv.montant_tva_centimes)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Total TTC</span>
                            <strong className="text-slate-900 font-extrabold text-xs">
                              {formatCentimesToEuros(inv.montant_ttc_centimes)}
                            </strong>
                          </div>
                        </div>

                        {/* Balance display */}
                        <div className="flex items-center justify-between text-xxs px-2 text-slate-600">
                          <span>
                            Total réglé :{' '}
                            <strong className="text-slate-900">
                              {formatCentimesToEuros(totalPaid)}
                            </strong>
                          </span>
                          <span>
                            Reste à payer :{' '}
                            <strong
                              className={
                                soldeRestant > 0
                                  ? 'text-amber-800 font-bold'
                                  : 'text-emerald-700 font-bold'
                              }
                            >
                              {formatCentimesToEuros(soldeRestant)}
                            </strong>
                          </span>
                        </div>

                        {/* Payment form */}
                        {isPaymentFormOpen && (
                          <div className="p-3.5 bg-amber-50/60 border border-amber-200/80 rounded-xl space-y-3">
                            <div className="flex items-center justify-between">
                              <strong className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                                <CreditCard className="w-3.5 h-3.5 text-amber-700" />
                                Enregistrer un règlement sur {inv.reference}
                              </strong>
                              <span className="text-xxs text-amber-800">
                                Reste dû : <strong>{formatCentimesToEuros(soldeRestant)}</strong>
                              </span>
                            </div>

                            {paymentFormError && (
                              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xxs flex items-center gap-2">
                                <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                <span>{paymentFormError}</span>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <Select
                                label="Type de règlement"
                                value={paymentType}
                                onChange={e => setPaymentType(e.target.value)}
                                options={[
                                  { value: 'SOLDE', label: 'Règlement du solde' },
                                  { value: 'ACOMPTE', label: 'Règlement d’un acompte' },
                                  {
                                    value: 'CAUTION_ENCAISSEMENT',
                                    label: 'Encaissement de caution',
                                  },
                                  { value: 'REMBOURSEMENT', label: 'Remboursement' },
                                ]}
                                isRequired
                              />

                              <Select
                                label="Moyen de paiement"
                                value={paymentMethod}
                                onChange={e => setPaymentMethod(e.target.value)}
                                options={[
                                  { value: 'CARTE_BANCAIRE', label: 'Carte bancaire' },
                                  { value: 'VIREMENT', label: 'Virement bancaire' },
                                  { value: 'CHEQUE', label: 'Chèque' },
                                  { value: 'ESPECES', label: 'Espèces' },
                                  { value: 'PAYFIP', label: 'PayFiP (télépaiement)' },
                                ]}
                                isRequired
                              />

                              <Input
                                label="Montant (€)"
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={paymentAmount}
                                onChange={e => setPaymentAmount(e.target.value)}
                                isRequired
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <Input
                                label="Référence de transaction (optionnelle)"
                                placeholder="Ex : Chèque n° 882104, Virement VIR-09..."
                                value={paymentRef}
                                onChange={e => setPaymentRef(e.target.value)}
                              />
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 tracking-tight mb-1.5">
                                  Date du paiement
                                </label>
                                <input
                                  type="date"
                                  value={paymentDate}
                                  onChange={e => setPaymentDate(e.target.value)}
                                  className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg focus:outline-slate-500 text-slate-800"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-amber-200/60">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isSubmittingPayment}
                                onClick={() => setActivePaymentInvoiceId(null)}
                              >
                                Annuler
                              </Button>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={isSubmittingPayment}
                                onClick={() => handleCreatePayment(inv)}
                                leftIcon={
                                  isSubmittingPayment ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle className="w-3.5 h-3.5" />
                                  )
                                }
                              >
                                {isSubmittingPayment ? 'Enregistrement...' : 'Valider le règlement'}
                              </Button>
                            </div>
                          </div>
                        )}

                        {/* Payments history */}
                        {inv.payments && inv.payments.length > 0 ? (
                          <div className="space-y-1.5 pt-2 border-t border-slate-100">
                            <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider block">
                              Règlements reçus ({inv.payments.length})
                            </span>
                            <div className="space-y-1">
                              {inv.payments.map(p => (
                                <div
                                  key={p.id}
                                  className="px-3 py-2 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between text-xxs"
                                >
                                  <div className="flex items-center gap-2 text-slate-700">
                                    <span className="font-semibold text-slate-900">
                                      {new Date(p.date_paiement).toLocaleDateString('fr-FR')}
                                    </span>
                                    <span>&bull;</span>
                                    <span>{PAYMENT_TYPE_LABELS[p.type] || p.type}</span>
                                    <span>&bull;</span>
                                    <span className="text-slate-500">
                                      {PAYMENT_METHOD_LABELS[p.moyen_paiement] || p.moyen_paiement}
                                    </span>
                                    {p.reference_transaction && (
                                      <span className="font-mono text-slate-400">
                                        ({p.reference_transaction})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <strong className="text-slate-900 font-bold">
                                      {formatCentimesToEuros(p.montant_centimes)}
                                    </strong>
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      {p.statut}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xxs text-slate-400 italic">
                            Aucun règlement enregistré pour cette facture.
                          </p>
                        )}

                        {/* Section Facturation Électronique Chorus Pro (PPF) */}
                        <div className="p-3 bg-slate-50/80 rounded-xl border border-slate-200/80 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xxs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                <Send className="w-3.5 h-3.5 text-blue-600" />
                                Chorus Pro (Facturation Électronique)
                              </span>
                              <ChorusProStatusBadge statut={inv.chorus_pro_statut} />
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              {/* Bouton de téléchargement Factur-X XML */}
                              <a
                                href={`/api/invoices/${inv.id}/chorus-pro/xml`}
                                download={`factur-x-${inv.reference}.xml`}
                                className="inline-flex items-center gap-1 text-xxs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 px-2 py-1 rounded-md transition-colors"
                                title="Télécharger le fichier Factur-X XML conforme EN 16931"
                              >
                                <FileCode className="w-3 h-3 text-slate-500" />
                                Factur-X XML
                              </a>

                              {/* Bouton Actualiser le statut */}
                              {inv.chorus_pro_identifiant && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={syncingChorusInvoiceId === inv.id}
                                  onClick={() => handleSyncChorusStatus(inv.id)}
                                  className="text-xxs h-7 px-2"
                                  leftIcon={
                                    syncingChorusInvoiceId === inv.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <RefreshCw className="w-3 h-3" />
                                    )
                                  }
                                >
                                  {syncingChorusInvoiceId === inv.id
                                    ? 'Vérification...'
                                    : 'Actualiser statut'}
                                </Button>
                              )}

                              {/* Bouton Dépôt / Retransmission */}
                              {inv.statut !== 'ANNULEE' && (
                                <Button
                                  size="sm"
                                  variant={
                                    inv.chorus_pro_statut === 'REJETEE' ? 'primary' : 'outline'
                                  }
                                  disabled={transmittingChorusInvoiceId === inv.id}
                                  onClick={() => handleTransmitToChorus(inv.id)}
                                  className="text-xxs h-7 px-2.5"
                                  leftIcon={
                                    transmittingChorusInvoiceId === inv.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Send className="w-3 h-3" />
                                    )
                                  }
                                >
                                  {transmittingChorusInvoiceId === inv.id
                                    ? 'Transmission...'
                                    : inv.chorus_pro_statut === 'REJETEE'
                                      ? 'Corriger et retransmettre'
                                      : inv.chorus_pro_statut
                                        ? 'Retransmettre'
                                        : 'Transmettre à Chorus Pro'}
                                </Button>
                              )}
                            </div>
                          </div>

                          {/* Détails identifiant CPP et date */}
                          {(inv.chorus_pro_identifiant || inv.chorus_pro_depot_at) && (
                            <div className="flex items-center gap-3 text-xxs text-slate-500 flex-wrap">
                              {inv.chorus_pro_identifiant && (
                                <span>
                                  ID Chorus :{' '}
                                  <strong className="font-mono text-slate-800">
                                    {inv.chorus_pro_identifiant}
                                  </strong>
                                </span>
                              )}
                              {inv.chorus_pro_depot_at && (
                                <span>
                                  Déposée le :{' '}
                                  <strong className="text-slate-800">
                                    {new Date(inv.chorus_pro_depot_at).toLocaleString('fr-FR')}
                                  </strong>
                                </span>
                              )}
                            </div>
                          )}

                          {/* Motif de rejet en cas d'erreur / rejet Chorus Pro */}
                          {inv.chorus_pro_statut === 'REJETEE' && inv.motif_rejet && (
                            <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-rose-900 text-xxs flex items-start gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                              <div>
                                <span className="font-bold">Motif du rejet Chorus Pro : </span>
                                <span>{inv.motif_rejet}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* États des lieux (Entrée & Sortie) */}
            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-slate-700" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    États des lieux (Entrée &amp; Sortie)
                  </span>
                  <span className="text-xxs font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                    {etatsDesLieux.length} enregistré{etatsDesLieux.length > 1 ? 's' : ''}
                  </span>
                </div>

                {(selectedRes.statut === 'VALIDEE' || selectedRes.statut === 'TERMINEE') &&
                  (() => {
                    const hasEntree = etatsDesLieux.some(e => e.type === 'ENTREE');
                    const hasSortie = etatsDesLieux.some(e => e.type === 'SORTIE');
                    const canCreate = !hasEntree || !hasSortie;

                    if (!canCreate) {
                      return (
                        <span className="text-xxs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Entrée et Sortie réalisées
                        </span>
                      );
                    }

                    return (
                      <Button
                        size="sm"
                        variant={isCreateEtatOpen ? 'outline' : 'primary'}
                        onClick={() => {
                          if (isCreateEtatOpen) {
                            setIsCreateEtatOpen(false);
                            setEtatFormError(null);
                          } else {
                            handleOpenCreateEtat();
                          }
                        }}
                        leftIcon={
                          isCreateEtatOpen ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <PlusCircle className="w-3.5 h-3.5" />
                          )
                        }
                      >
                        {isCreateEtatOpen
                          ? "Annuler l'état des lieux"
                          : 'Réaliser un état des lieux'}
                      </Button>
                    );
                  })()}
              </div>

              {selectedRes.statut !== 'VALIDEE' &&
                selectedRes.statut !== 'TERMINEE' &&
                etatsDesLieux.length === 0 && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xxs text-slate-500 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>
                      La réservation doit être validée ou terminée pour permettre la réalisation
                      d’un état des lieux.
                    </span>
                  </div>
                )}

              {/* Formulaire de création d'un état des lieux */}
              {isCreateEtatOpen && (
                <div className="p-4 bg-slate-50/90 border border-slate-300 rounded-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <strong className="text-xs font-bold text-slate-900 block">
                        Constat d&apos;état des lieux contradictoire
                      </strong>
                      <span className="text-xxs text-slate-500">
                        Dossier {selectedRes.reference} — {selectedRes.titreEvenement}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCreateEtatOpen(false)}
                      className="text-xxs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      Fermer
                    </button>
                  </div>

                  {etatFormError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-xxs">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{etatFormError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Select
                      label="Type d'état des lieux"
                      value={etatType}
                      onChange={e => setEtatType(e.target.value as 'ENTREE' | 'SORTIE')}
                      options={[
                        {
                          value: 'ENTREE',
                          label: `État des lieux d'entrée ${etatsDesLieux.some(e => e.type === 'ENTREE') ? '(Déjà réalisé)' : ''}`,
                        },
                        {
                          value: 'SORTIE',
                          label: `État des lieux de sortie ${etatsDesLieux.some(e => e.type === 'SORTIE') ? '(Déjà réalisé)' : ''}`,
                        },
                      ]}
                      isRequired
                    />

                    <Select
                      label="Évaluation de l'état général"
                      value={etatGeneral}
                      onChange={e => setEtatGeneral(e.target.value as any)}
                      options={[
                        { value: 'EXCELLENT', label: 'Excellent état' },
                        { value: 'BON', label: 'Bon état' },
                        { value: 'SATISFAISANT', label: 'Satisfaisant' },
                        { value: 'DEGRADE', label: 'Dégradé' },
                        { value: 'MAUVAIS', label: 'Mauvais état' },
                      ]}
                      isRequired
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 tracking-tight mb-1.5">
                      Observations et commentaires généraux
                    </label>
                    <textarea
                      value={etatCommentaires}
                      onChange={e => setEtatCommentaires(e.target.value)}
                      placeholder="Commentaires généraux, propreté, remise des clés, remarques de l'usager..."
                      rows={2}
                      className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:outline-slate-500 text-slate-800"
                    />
                  </div>

                  {/* Section dégradations */}
                  <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xxs font-bold text-slate-700 uppercase tracking-wider">
                        Dégradations constatées ({etatDegradations.length})
                      </span>
                    </div>

                    {etatDegradations.length > 0 && (
                      <div className="space-y-1.5">
                        {etatDegradations.map(deg => (
                          <div
                            key={deg.id}
                            className="p-2 bg-slate-50 rounded border border-slate-200 flex items-center justify-between text-xxs"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <strong className="text-slate-900">{deg.element}</strong>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                    GRAVITE_BADGES[deg.gravite]?.badgeClass || 'bg-slate-100'
                                  }`}
                                >
                                  {GRAVITE_BADGES[deg.gravite]?.label || deg.gravite}
                                </span>
                                {deg.cout_estime_centimes !== undefined && (
                                  <span className="text-slate-600 font-mono">
                                    Est. {formatCentimesToEuros(deg.cout_estime_centimes)}
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-600">{deg.description}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveDegradation(deg.id)}
                              className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                              title="Supprimer la dégradation"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <span className="text-xxs text-slate-500 block font-medium">
                        Ajouter un constat de dégradation :
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          label="Élément concerné"
                          placeholder="Ex : Poignée de porte, Tableau, Sol..."
                          value={newDegElement}
                          onChange={e => setNewDegElement(e.target.value)}
                        />
                        <Select
                          label="Gravité"
                          value={newDegGravite}
                          onChange={e => setNewDegGravite(e.target.value as any)}
                          options={[
                            { value: 'FAIBLE', label: 'Faible' },
                            { value: 'MOYENNE', label: 'Moyenne' },
                            { value: 'ELEVEE', label: 'Élevée' },
                            { value: 'CRITIQUE', label: 'Critique' },
                          ]}
                        />
                        <Input
                          label="Coût estimé (€)"
                          type="number"
                          step="0.01"
                          placeholder="Ex : 120.00"
                          value={newDegCost}
                          onChange={e => setNewDegCost(e.target.value)}
                        />
                      </div>
                      <Input
                        label="Description détaillée"
                        placeholder="Ex : Rayure profonde de 30cm sur le mur est..."
                        value={newDegDesc}
                        onChange={e => setNewDegDesc(e.target.value)}
                      />
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleAddDegradation}
                          leftIcon={<PlusCircle className="w-3.5 h-3.5" />}
                        >
                          Ajouter la dégradation
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Section Téléversement de photos justificatives */}
                  <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Camera className="w-4 h-4 text-slate-600" />
                        <span className="text-xs font-semibold text-slate-800">
                          Photos justificatives ({selectedPhotos.length})
                        </span>
                      </div>
                      <span className="text-xxs text-slate-400">
                        Formats acceptés : JPG, PNG, WebP (max 10 Mo)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="etat-photos-input"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 cursor-pointer shadow-2xs transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5 text-slate-500" />
                        <span>Sélectionner des photos</span>
                        <input
                          id="etat-photos-input"
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handlePhotoSelect}
                          className="sr-only"
                          disabled={isSubmittingEtat}
                        />
                      </label>
                      {selectedPhotos.length > 0 && (
                        <span className="text-xxs text-slate-500">
                          {selectedPhotos.length} photo{selectedPhotos.length > 1 ? 's' : ''} prête
                          {selectedPhotos.length > 1 ? 's' : ''} à être téléversée
                          {selectedPhotos.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>

                    {selectedPhotos.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {selectedPhotos.map((file, idx) => (
                          <div
                            key={`${file.name}-${idx}`}
                            className="flex items-center justify-between p-2 bg-white rounded-lg border border-slate-200 text-xxs shadow-2xs"
                          >
                            <div className="flex items-center gap-2 truncate pr-2">
                              <ImageIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span
                                className="font-medium text-slate-800 truncate"
                                title={file.name}
                              >
                                {file.name}
                              </span>
                              <span className="text-slate-400 shrink-0 font-mono">
                                ({formatFileSize(file.size)})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveSelectedPhoto(idx)}
                              disabled={isSubmittingEtat}
                              className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer disabled:opacity-50"
                              title="Retirer cette photo"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {photoUploadStatus && (
                    <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xxs text-blue-800 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
                      <span>{photoUploadStatus}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSubmittingEtat}
                      onClick={() => setIsCreateEtatOpen(false)}
                    >
                      Annuler
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={isSubmittingEtat}
                      onClick={handleCreateEtatDesLieux}
                      leftIcon={
                        isSubmittingEtat ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ClipboardCheck className="w-3.5 h-3.5" />
                        )
                      }
                    >
                      {isSubmittingEtat ? 'Enregistrement...' : "Valider l'état des lieux"}
                    </Button>
                  </div>
                </div>
              )}

              {/* Liste des états des lieux enregistrés */}
              {etatsDesLieuxError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                  <span>{etatsDesLieuxError}</span>
                </div>
              )}
              {isEtatsDesLieuxLoading ? (
                <div className="p-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                  <span>Chargement des états des lieux...</span>
                </div>
              ) : etatsDesLieux.length === 0 ? (
                <p className="text-xxs text-slate-400 italic">
                  Aucun état des lieux enregistré pour ce dossier.
                </p>
              ) : (
                <div className="space-y-3">
                  {etatsDesLieux.map(edl => {
                    const etatConfig = ETAT_GENERAL_CONFIG[edl.etat_general] || {
                      label: edl.etat_general,
                      badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
                    };

                    return (
                      <div
                        key={edl.id}
                        className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-xxs font-bold uppercase tracking-wider ${
                                edl.type === 'ENTREE'
                                  ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                  : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                              }`}
                            >
                              {edl.type === 'ENTREE'
                                ? "État des lieux d'entrée"
                                : 'État des lieux de sortie'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-xxs font-semibold border ${etatConfig.badgeClass}`}
                            >
                              {etatConfig.label}
                            </span>
                          </div>

                          <div className="text-xxs text-slate-500 flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              Réalisé le{' '}
                              {new Date(edl.date_realisation).toLocaleDateString('fr-FR')} à{' '}
                              {new Date(edl.date_realisation).toLocaleTimeString('fr-FR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        {edl.agent && (
                          <p className="text-xxs text-slate-500">
                            Agent assermenté :{' '}
                            <strong className="text-slate-800">
                              {edl.agent.prenom} {edl.agent.nom}
                            </strong>{' '}
                            ({edl.agent.email})
                          </p>
                        )}

                        {edl.commentaires && (
                          <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-xxs text-slate-700">
                            <span className="font-semibold text-slate-900 block mb-0.5">
                              Commentaires de l&apos;agent :
                            </span>
                            <p className="whitespace-pre-wrap">{edl.commentaires}</p>
                          </div>
                        )}

                        {/* Dégradations list */}
                        {edl.degradations && edl.degradations.length > 0 ? (
                          <div className="space-y-1.5 pt-1">
                            <span className="text-xxs font-bold text-rose-900 uppercase tracking-wider block">
                              Dégradations constatées ({edl.degradations.length})
                            </span>
                            <div className="space-y-1">
                              {edl.degradations.map(deg => (
                                <div
                                  key={deg.id}
                                  className="p-2 bg-rose-50/50 rounded-lg border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xxs"
                                >
                                  <div>
                                    <strong className="text-rose-950">{deg.element}</strong> :{' '}
                                    <span className="text-slate-700">{deg.description}</span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                        GRAVITE_BADGES[deg.gravite]?.badgeClass || 'bg-slate-100'
                                      }`}
                                    >
                                      {GRAVITE_BADGES[deg.gravite]?.label || deg.gravite}
                                    </span>
                                    {deg.cout_estime_centimes !== undefined && (
                                      <span className="font-mono text-slate-800 font-bold">
                                        {formatCentimesToEuros(deg.cout_estime_centimes)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xxs text-slate-400 italic">
                            Aucune dégradation constatée lors de cet état des lieux.
                          </p>
                        )}

                        {/* Photos justificatives rattachées */}
                        {edl.photos && edl.photos.length > 0 && (
                          <div className="space-y-1.5 pt-1 border-t border-slate-100">
                            <span className="text-xxs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1">
                              <Camera className="w-3.5 h-3.5 text-slate-400" />
                              Photos justificatives ({edl.photos.length})
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {edl.photos.map(ph => (
                                <a
                                  key={ph.id}
                                  href={`/api/documents/${ph.id}/download`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-xxs text-slate-700 flex items-center gap-1.5 transition-colors"
                                >
                                  <Download className="w-3 h-3 text-slate-400" />
                                  <span>{ph.nom_fichier}</span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </AdminLayout>
  );
}

function ReservationsManagementContentWrapper() {
  const searchParams = useSearchParams();
  const rawParam =
    searchParams.get('statut') ||
    searchParams.get('status') ||
    searchParams.get('filtre') ||
    searchParams.get('filter');

  return <ReservationsManagementContent key={rawParam ?? 'default'} rawStatusParam={rawParam} />;
}

export default function ReservationsManagementPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
        </div>
      }
    >
      <ReservationsManagementContentWrapper />
    </Suspense>
  );
}
