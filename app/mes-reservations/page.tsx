'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import { Modal } from '@/src/ui/components/Modal';
import { useToast } from '@/src/ui/components/Toast';
import { SignatureCanvas, SignatureCanvasRef } from '@/src/ui/components/SignatureCanvas';
import { apiClient } from '@/src/frontend/services/api-client';
import { formatEventNature, formatCentimesToEuros } from '@/src/frontend/utils/format';
import {
  isReservationEligibleForIcal,
  generateReservationIcal,
  generateAllEligibleReservationsIcal,
  triggerIcalDownload,
  buildIcalFileName,
} from '@/src/frontend/utils/ical-export';
import { useCommuneConfig } from '@/src/ui/commune/CommuneConfigProvider';
import {
  Calendar,
  Clock,
  Download,
  Building2,
  Package,
  Plus,
  AlertCircle,
  Loader2,
  Receipt,
  FileCheck,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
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

interface CitizenEtatDesLieuxDetail {
  id: string;
  reservation_id: string;
  type: 'ENTREE' | 'SORTIE';
  date_realisation: string;
  etat_general: 'EXCELLENT' | 'BON' | 'SATISFAISANT' | 'DEGRADE' | 'MAUVAIS';
  commentaires: string | null;
  degradations: Array<{
    id: string;
    element: string;
    description: string;
    gravite: 'FAIBLE' | 'MOYENNE' | 'ELEVEE' | 'CRITIQUE';
  }>;
  agent?: {
    nom: string;
    prenom: string;
  };
  photos?: Array<{
    id: string;
    nom_fichier: string;
  }>;
}

interface NormalizedReservationRoom {
  id: string;
  reservationId: string;
  roomId: string;
  roomNom?: string;
  roomAdresse?: string;
  roomCodePostal?: string;
  roomVille?: string;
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
    roomAdresse: slot.room_adresse ?? slot.roomAdresse ?? undefined,
    roomCodePostal: slot.room_code_postal ?? slot.roomCodePostal ?? undefined,
    roomVille: slot.room_ville ?? slot.roomVille ?? undefined,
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
  };
}

export default function MyReservationsPage() {
  const toast = useToast();
  const { commune } = useCommuneConfig();
  const [reservations, setReservations] = useState<NormalizedReservation[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedForCancel, setSelectedForCancel] = useState<NormalizedReservation | null>(null);
  const [motifAnnulation, setMotifAnnulation] = useState<string>('');
  const [isCancelling, setIsCancelling] = useState<boolean>(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [invoicesByReservation, setInvoicesByReservation] = useState<Record<string, any[]>>({});
  const [conventionsByReservation, setConventionsByReservation] = useState<Record<string, any>>({});
  const [signaturesByDocument, setSignaturesByDocument] = useState<Record<string, any[]>>({});
  const [etatsDesLieuxByReservation, setEtatsDesLieuxByReservation] = useState<
    Record<string, CitizenEtatDesLieuxDetail[]>
  >({});
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  // État de l'acquittement formel et signature manuscrite
  const [selectedForSigning, setSelectedForSigning] = useState<{
    doc: any;
    reservation: NormalizedReservation;
  } | null>(null);
  const [isSigning, setIsSigning] = useState<boolean>(false);
  const [signingError, setSigningError] = useState<string | null>(null);
  const [signatureMethod, setSignatureMethod] = useState<'TRACE_MANUSCRIT' | 'VALIDATION_FORMELLE'>(
    'TRACE_MANUSCRIT',
  );
  const [isTraceValid, setIsTraceValid] = useState<boolean>(false);
  const signatureCanvasRef = useRef<SignatureCanvasRef | null>(null);

  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);

  const handlePayOnline = async (invoiceId: string) => {
    try {
      setPayingInvoiceId(invoiceId);
      const res = await fetch('/api/payments/payfip/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice_id: invoiceId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(
          'Échec de l’initiation',
          data.message || 'Impossible d’initier le télépaiement PayFiP.',
        );
        setPayingInvoiceId(null);
        return;
      }
      if (data.data?.redirectUrl) {
        window.location.assign(data.data.redirectUrl);
      }
    } catch {
      toast.error('Erreur réseau', 'Erreur de connexion au service PayFiP.');
      setPayingInvoiceId(null);
    }
  };

  const fetchInvoices = useCallback(() => {
    apiClient
      .get<any[]>('/api/invoices')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const map: Record<string, any[]> = {};
          for (const inv of res.data) {
            const resId = inv.reservation_id || inv.reservationId;
            if (resId) {
              if (!map[resId]) map[resId] = [];
              map[resId].push(inv);
            }
          }
          setInvoicesByReservation(map);
        }
      })
      .catch(() => {
        // Silently keep empty invoices on error
      });
  }, []);

  const fetchConventions = useCallback(() => {
    apiClient
      .get<any[]>('/api/documents?type=CONVENTION')
      .then(async res => {
        if (res.success && Array.isArray(res.data)) {
          const map: Record<string, any> = {};
          for (const doc of res.data) {
            const resId = doc.metadata?.reservation_id || doc.metadata?.reservationId;
            const resRef =
              doc.metadata?.reservation_reference || doc.metadata?.reservationReference;
            if (resId) map[resId] = doc;
            if (resRef) map[resRef] = doc;
            if (doc.reference && doc.reference.startsWith('CONV-')) {
              const cleanRef = doc.reference.replace(/^CONV-/, '');
              map[cleanRef] = doc;
            }
          }
          setConventionsByReservation(map);

          // Récupération des signatures rattachées pour chaque convention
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
          setSignaturesByDocument(sigMap);
        }
      })
      .catch(() => {
        // Silently keep empty on error
      });
  }, []);

  const fetchReservations = useCallback(() => {
    apiClient
      .get<any[]>('/api/reservations?limit=50')
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const normalized = res.data.map((item: any) => normalizeReservation(item));
          setReservations(normalized);

          // Récupération des états des lieux pour les réservations VALIDEE ou TERMINEE
          const eligibleReservations = normalized.filter(
            r => r.statut === 'VALIDEE' || r.statut === 'TERMINEE',
          );
          if (eligibleReservations.length > 0) {
            Promise.all(
              eligibleReservations.map(async r => {
                try {
                  const edlRes = await apiClient.get<CitizenEtatDesLieuxDetail[]>(
                    `/api/etats-des-lieux?reservation_id=${r.id}`,
                  );
                  if (edlRes.success && Array.isArray(edlRes.data)) {
                    return { id: r.id, data: edlRes.data };
                  }
                } catch {
                  // Silently ignore
                }
                return { id: r.id, data: [] };
              }),
            ).then(results => {
              const edlMap: Record<string, CitizenEtatDesLieuxDetail[]> = {};
              for (const item of results) {
                if (item.data.length > 0) {
                  edlMap[item.id] = item.data;
                }
              }
              setEtatsDesLieuxByReservation(edlMap);
            });
          } else {
            setEtatsDesLieuxByReservation({});
          }
        } else {
          setError(res.error?.message || 'Impossible de récupérer vos réservations.');
        }
      })
      .catch(() => {
        setError('Erreur réseau lors du chargement de vos réservations.');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  const handleRetry = () => {
    setIsLoading(true);
    setError(null);
    fetchReservations();
    fetchInvoices();
    fetchConventions();
  };

  useEffect(() => {
    fetchReservations();
    fetchInvoices();
    fetchConventions();
  }, [fetchReservations, fetchInvoices, fetchConventions]);

  useEffect(() => {
    apiClient
      .get<any>('/api/auth/me')
      .then(res => {
        if (res.success && res.data) {
          setCurrentUserId(res.data.id || res.data.sub || null);
        }
      })
      .catch(() => {});
  }, []);

  const handleConfirmAcquittement = async () => {
    if (!selectedForSigning) return;

    const docId = selectedForSigning.doc.id;
    let payload: Record<string, any>;

    if (signatureMethod === 'TRACE_MANUSCRIT') {
      const traceData = signatureCanvasRef.current?.toDataURL('image/png');
      if (!traceData || signatureCanvasRef.current?.isEmpty()) {
        setSigningError(
          'Veuillez apposer un tracé manuscrit valide avant de confirmer la signature.',
        );
        return;
      }
      payload = {
        role_signataire: 'USAGER',
        methode_signature: 'TRACE_MANUSCRIT',
        trace_image: traceData,
      };
    } else {
      payload = {
        role_signataire: 'USAGER',
        methode_signature: 'VALIDATION_FORMELLE',
      };
    }

    setIsSigning(true);
    setSigningError(null);

    const response = await apiClient.post<any>(`/api/documents/${docId}/signatures`, payload);

    setIsSigning(false);

    if (response.success) {
      toast.success(
        signatureMethod === 'TRACE_MANUSCRIT' ? 'Signature enregistrée' : 'Acquittement validé',
        signatureMethod === 'TRACE_MANUSCRIT'
          ? "Votre signature manuscrite de la convention d'occupation a bien été enregistrée et rattachée au document."
          : "Votre acquittement formel de la convention d'occupation a bien été enregistré.",
      );
      setSelectedForSigning(null);
      fetchConventions();
    } else {
      setSigningError(
        response.error?.message ||
          "Une erreur est survenue lors de l'enregistrement de votre signature.",
      );
    }
  };

  const handleDownload = (res: NormalizedReservation) => {
    toast.info(
      'Téléchargement convention',
      `Génération de la convention de mise à disposition pour la référence ${res.reference}...`,
    );
  };

  const handleExportIcal = (res: NormalizedReservation) => {
    try {
      const userId = currentUserId || res.userId;
      const icsContent = generateReservationIcal(res, userId, {
        nomCommune: commune.nomCommune,
        codePostal: commune.codePostal,
      });
      const fileName = buildIcalFileName('reservation', res.reference);
      triggerIcalDownload(icsContent, fileName);
      toast.success(
        'Export calendrier réussi',
        `Le fichier calendrier (.ics) pour la réservation ${res.reference} a été téléchargé.`,
      );
    } catch (err: any) {
      toast.error(
        'Erreur export calendrier',
        err.message || "Impossible d'exporter la réservation.",
      );
    }
  };

  const handleExportAllIcal = () => {
    try {
      const userId = currentUserId || reservations[0]?.userId;
      if (!userId) {
        toast.error('Export calendrier impossible', 'Identifiant usager introuvable.');
        return;
      }
      const icsContent = generateAllEligibleReservationsIcal(reservations, userId, {
        nomCommune: commune.nomCommune,
        codePostal: commune.codePostal,
      });
      const fileName = buildIcalFileName('global');
      triggerIcalDownload(icsContent, fileName);
      toast.success(
        'Export calendrier global réussi',
        "L'ensemble de vos réservations validées et terminées a été exporté au format .ics.",
      );
    } catch (err: any) {
      toast.error(
        'Erreur export calendrier',
        err.message || "Impossible d'exporter les réservations.",
      );
    }
  };

  const handleConfirmCancel = async () => {
    if (!selectedForCancel) return;
    setIsCancelling(true);
    setCancelError(null);

    try {
      const res = await apiClient.patch<any>(`/api/reservations/${selectedForCancel.id}/annuler`, {
        motifAnnulation: motifAnnulation.trim() || undefined,
      });

      if (res.success) {
        setReservations(prev =>
          prev.map(r => {
            if (r.id !== selectedForCancel.id) return r;
            return {
              ...r,
              statut: 'ANNULEE_USAGER',
              motifAnnulation: motifAnnulation.trim() || null,
              reservationRooms: r.reservationRooms.map(slot => ({
                ...slot,
                statutCreneau: 'ANNULE',
              })),
            };
          }),
        );
        setSelectedForCancel(null);
        setMotifAnnulation('');
        toast.success(
          'Réservation annulée',
          'Votre demande d’annulation a bien été enregistrée et le créneau communal a été libéré.',
        );
      } else {
        const errMsg = res.error?.message || 'Erreur lors de l’annulation de la réservation.';
        setCancelError(errMsg);
        toast.error('Échec de l’annulation', errMsg);
      }
    } catch {
      const errMsg = 'Erreur réseau lors de la communication avec le serveur communal.';
      setCancelError(errMsg);
      toast.error('Erreur réseau', errMsg);
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <PublicLayout
      breadcrumbs={[
        { label: 'Espace Usager', href: '/mon-compte' },
        { label: 'Mes réservations', href: '/mes-reservations', isCurrent: true },
      ]}
    >
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Mes Réservations &amp; Demandes d&apos;Espaces
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Suivez l&apos;état d&apos;instruction de vos dossiers auprès du service gestionnaire (
              {commune.nomCommune}).
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {reservations.some(r => isReservationEligibleForIcal(r.statut)) && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportAllIcal}
                leftIcon={<Calendar className="w-4 h-4 text-emerald-600" aria-hidden="true" />}
                title="Exporter toutes vos réservations validées au format iCalendar (.ics)"
              >
                Exporter mon agenda (.ics)
              </Button>
            )}
            <Link href="/salles">
              <Button size="sm" leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                Nouvelle demande de salle
              </Button>
            </Link>
          </div>
        </div>

        {/* Global Error Banner */}
        {error && (
          <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-900 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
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

        {/* Reservations list */}
        {isLoading ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 flex flex-col items-center justify-center space-y-3">
            <Loader2
              className="w-7 h-7 animate-spin text-[var(--theme-primary)]"
              aria-hidden="true"
            />
            <p className="text-xs text-slate-500">Chargement de vos dossiers de réservation...</p>
          </div>
        ) : (
          <div className="space-y-4">
            {reservations.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-slate-500">
                  <p>Vous n&apos;avez aucune réservation enregistrée.</p>
                </CardContent>
              </Card>
            ) : (
              reservations.map(res => {
                const roomsNames = res.reservationRooms
                  .map(slot => slot.roomNom)
                  .filter(Boolean)
                  .join(', ');

                const firstSlot = res.reservationRooms[0];
                const lastSlot = res.reservationRooms[res.reservationRooms.length - 1];

                const dateDisplay = firstSlot
                  ? `Du ${new Date(firstSlot.dateDebut).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })} au ${new Date(lastSlot.dateFin).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
                  : 'Dates non renseignées';

                const timeDisplay = firstSlot
                  ? `${new Date(firstSlot.dateDebut).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} - ${new Date(lastSlot.dateFin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                  : '';

                const materialsList = res.reservationEquipments.map(eq => {
                  return `${eq.quantite}x ${eq.equipmentNom || 'Équipement'}`;
                });

                const isCancelled =
                  res.statut === 'ANNULEE_USAGER' ||
                  res.statut === 'ANNULEE_ADMIN' ||
                  res.statut === 'REFUSEE';

                const convention =
                  conventionsByReservation[res.id] || conventionsByReservation[res.reference];
                const signatures = convention ? signaturesByDocument[convention.id] || [] : [];
                const userSig = signatures.find(
                  s =>
                    s.role_signataire === 'USAGER' ||
                    (currentUserId && s.signed_by_user_id === currentUserId),
                );
                const isAcquitted = Boolean(userSig);
                const signatureDate =
                  userSig?.date_signature || userSig?.dateSignature || userSig?.created_at;

                return (
                  <Card key={res.id} className="hover:border-slate-300 transition-colors">
                    <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-6">
                      {/* Left details */}
                      <div className="space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xxs font-mono font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                            {res.reference}
                          </span>
                          <StatusBadge status={res.statut.toLowerCase() as any} size="sm" />
                          <span className="text-xxs text-slate-400">&bull;</span>
                          <span className="text-xxs text-slate-500 font-medium">
                            {formatEventNature(res.natureEvenement)}
                          </span>
                        </div>

                        <h2 className="text-base font-bold text-slate-900 tracking-tight">
                          {res.titreEvenement}
                        </h2>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                          <div className="flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                            <span className="font-semibold text-slate-800">
                              {roomsNames || 'Salle municipale'}
                              {res.reservationRooms.length > 1 && (
                                <span className="text-xxs text-slate-500 font-normal ml-1">
                                  ({res.reservationRooms.length} créneaux)
                                </span>
                              )}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                            <span>{dateDisplay}</span>
                          </div>

                          {timeDisplay && (
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                              <span>{timeDisplay}</span>
                            </div>
                          )}
                        </div>

                        {materialsList.length > 0 && (
                          <div className="flex items-center gap-2 pt-1 text-xxs text-slate-600">
                            <Package
                              className="w-3.5 h-3.5 text-slate-500 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Matériel affecté : {materialsList.join(', ')}</span>
                          </div>
                        )}

                        {res.motifRefus && (
                          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xxs text-rose-800">
                            <strong>Motif du refus :</strong> {res.motifRefus}
                          </div>
                        )}

                        {res.motifAnnulation && (
                          <div className="p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-xxs text-slate-600">
                            <strong>Motif d&apos;annulation :</strong> {res.motifAnnulation}
                          </div>
                        )}
                      </div>

                      {/* Right financial & actions */}
                      <div className="flex flex-col sm:flex-row md:flex-col items-start sm:items-center md:items-end justify-between gap-3 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100 shrink-0">
                        <div className="text-right">
                          <span className="text-xxs text-slate-400 block">Tarif voté communal</span>
                          {(() => {
                            const tariffInfo = getTariffDisplay(res);
                            return (
                              <strong
                                className={`text-lg font-extrabold block ${
                                  tariffInfo.isDetermined
                                    ? 'text-slate-900'
                                    : 'text-slate-500 font-medium text-sm'
                                }`}
                              >
                                {tariffInfo.label}
                              </strong>
                            );
                          })()}
                          <span className="text-xxs text-slate-400 block">
                            Caution : {formatCentimesToEuros(res.cautionTotaleCentimes)} (
                            {res.statutCaution.toLowerCase()})
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap justify-end">
                          {isReservationEligibleForIcal(res.statut) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleExportIcal(res)}
                              leftIcon={<Calendar className="w-3.5 h-3.5 text-emerald-600" />}
                              title="Ajouter cette réservation à votre agenda personnel (Google Calendar, Outlook, Apple Calendar...)"
                            >
                              Ajouter à mon agenda (.ics)
                            </Button>
                          )}

                          {convention ? (
                            <a
                              href={`/api/documents/${convention.id}/download`}
                              download={convention.nom_fichier || `convention-${res.reference}.pdf`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
                              title="Télécharger la convention de mise à disposition"
                            >
                              <Download className="w-3.5 h-3.5 text-slate-500" />
                              Convention
                            </a>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDownload(res)}
                              leftIcon={<Download className="w-3.5 h-3.5" />}
                            >
                              Convention
                            </Button>
                          )}

                          {res.statut === 'VALIDEE' && convention && !isAcquitted && (
                            <Button
                              variant="primary"
                              size="sm"
                              className="bg-amber-600 hover:bg-amber-700 text-white border-amber-600 cursor-pointer"
                              onClick={() => {
                                setSelectedForSigning({ doc: convention, reservation: res });
                                setSigningError(null);
                              }}
                              leftIcon={<FileCheck className="w-3.5 h-3.5" />}
                            >
                              Acquitter
                            </Button>
                          )}

                          {!isCancelled && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                              onClick={() => {
                                setSelectedForCancel(res);
                                setMotifAnnulation('');
                                setCancelError(null);
                              }}
                            >
                              Annuler
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>

                    {/* Section Convention d'occupation et Acquittement */}
                    {res.statut === 'VALIDEE' && convention && (
                      <div className="px-5 py-3.5 bg-slate-50/90 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className={`p-2 rounded-lg shrink-0 ${
                              isAcquitted
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {isAcquitted ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <FileCheck className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-slate-900">
                                Convention d&apos;occupation :{' '}
                                {convention.reference || `CONV-${res.reference}`}
                              </span>
                              {isAcquitted ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xxs font-semibold text-emerald-800">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                  Acquittée{' '}
                                  {signatureDate
                                    ? `le ${new Date(signatureDate).toLocaleDateString('fr-FR')}`
                                    : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xxs font-semibold text-amber-900">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                  Acquittement formel requis
                                </span>
                              )}
                            </div>
                            <p className="text-xxs text-slate-500 mt-0.5">
                              {isAcquitted
                                ? 'Votre acquittement électronique formel a été horodaté et certifié. La convention est définitivement actée.'
                                : 'La convention municipale a été délivrée suite à la validation. Veuillez procéder à votre acquittement formel pour parachever le dossier.'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <a
                            href={`/api/documents/${convention.id}/download`}
                            download={convention.nom_fichier || `convention-${res.reference}.pdf`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5 text-slate-500" />
                            Télécharger PDF
                          </a>
                          {!isAcquitted && (
                            <Button
                              variant="primary"
                              size="sm"
                              className="bg-amber-600 hover:bg-amber-700 text-white border-amber-600 cursor-pointer"
                              onClick={() => {
                                setSelectedForSigning({ doc: convention, reservation: res });
                                setSigningError(null);
                              }}
                              leftIcon={<FileCheck className="w-3.5 h-3.5" />}
                            >
                              Acquitter la convention
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Facturation associée (lecture seule) */}
                    {invoicesByReservation[res.id] && invoicesByReservation[res.id].length > 0 && (
                      <div className="px-5 pb-4 pt-3 bg-slate-50/70 border-t border-slate-100 rounded-b-xl space-y-2">
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Receipt className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-xxs font-bold uppercase tracking-wider text-slate-600">
                            Facturation &amp; Échéances
                          </span>
                          <span className="text-xxs text-slate-400">
                            ({invoicesByReservation[res.id].length} facture
                            {invoicesByReservation[res.id].length > 1 ? 's' : ''})
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {invoicesByReservation[res.id].map(inv => {
                            const montantTtc = Number(
                              inv.montant_ttc_centimes ?? inv.montantTtcCentimes ?? 0,
                            );
                            const echeance = inv.date_echeance || inv.dateEcheance;
                            return (
                              <div
                                key={inv.id}
                                className="p-3 bg-white rounded-lg border border-slate-200/80 shadow-2xs flex flex-col justify-between gap-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                                    {inv.reference}
                                  </span>
                                  <InvoiceStatusBadge statut={inv.statut} />
                                </div>
                                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                                  <span className="text-slate-500 text-xxs">
                                    Échéance :{' '}
                                    {echeance
                                      ? new Date(echeance).toLocaleDateString('fr-FR')
                                      : '-'}
                                  </span>
                                  <strong className="text-slate-900 font-bold text-xs">
                                    {formatCentimesToEuros(montantTtc)} TTC
                                  </strong>
                                </div>
                                {(inv.statut === 'EMISE' || inv.statut === 'EN_RETARD') && (
                                  <div className="pt-2 border-t border-slate-100 flex justify-end">
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      className="w-full text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                                      disabled={payingInvoiceId === inv.id}
                                      onClick={() => handlePayOnline(inv.id)}
                                    >
                                      {payingInvoiceId === inv.id ? (
                                        <>
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                          <span>Redirection vers PayFiP...</span>
                                        </>
                                      ) : (
                                        <>
                                          <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>Payer en ligne (PayFiP)</span>
                                        </>
                                      )}
                                    </Button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* États des lieux d'entrée et de sortie (consultation citoyenne stricte en lecture seule) */}
                    {(res.statut === 'VALIDEE' || res.statut === 'TERMINEE') &&
                      etatsDesLieuxByReservation[res.id] &&
                      etatsDesLieuxByReservation[res.id].length > 0 && (
                        <div className="px-5 pb-4 pt-3 bg-slate-50/80 border-t border-slate-100 rounded-b-xl space-y-3">
                          <div className="flex items-center gap-1.5 text-slate-700">
                            <ClipboardCheck className="w-3.5 h-3.5 text-slate-500" />
                            <span className="text-xxs font-bold uppercase tracking-wider text-slate-600">
                              États des lieux contradictoires
                            </span>
                            <span className="text-xxs text-slate-400">
                              ({etatsDesLieuxByReservation[res.id].length} constat
                              {etatsDesLieuxByReservation[res.id].length > 1 ? 's' : ''})
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {etatsDesLieuxByReservation[res.id].map(edl => {
                              const etatConfig = ETAT_GENERAL_CONFIG[edl.etat_general] || {
                                label: edl.etat_general,
                                badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
                              };
                              const isEntree = edl.type === 'ENTREE';

                              return (
                                <div
                                  key={edl.id}
                                  className="p-3.5 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2.5 flex flex-col justify-between"
                                >
                                  <div className="space-y-2">
                                    {/* Header EDL */}
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <span
                                        className={`px-2 py-0.5 rounded text-xxs font-bold uppercase tracking-wider border ${
                                          isEntree
                                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                                            : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                        }`}
                                      >
                                        {isEntree
                                          ? "État des lieux d'entrée"
                                          : 'État des lieux de sortie'}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded text-xxs font-semibold border ${etatConfig.badgeClass}`}
                                      >
                                        {etatConfig.label}
                                      </span>
                                    </div>

                                    {/* Date & Agent */}
                                    <div className="flex items-center gap-1.5 text-xxs text-slate-500">
                                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      <span>
                                        Réalisé le{' '}
                                        {new Date(edl.date_realisation).toLocaleDateString(
                                          'fr-FR',
                                          {
                                            day: '2-digit',
                                            month: '2-digit',
                                            year: 'numeric',
                                          },
                                        )}{' '}
                                        à{' '}
                                        {new Date(edl.date_realisation).toLocaleTimeString(
                                          'fr-FR',
                                          {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          },
                                        )}
                                      </span>
                                    </div>

                                    {edl.agent && (
                                      <p className="text-xxs text-slate-500">
                                        Dressé par l&apos;agent municipal :{' '}
                                        <strong className="text-slate-700">
                                          {edl.agent.prenom} {edl.agent.nom}
                                        </strong>
                                      </p>
                                    )}

                                    {/* Commentaires */}
                                    {edl.commentaires && (
                                      <div className="p-2 bg-slate-50 rounded-lg border border-slate-100 text-xxs text-slate-600">
                                        <span className="font-semibold text-slate-700 block mb-0.5">
                                          Observations :
                                        </span>
                                        <p className="whitespace-pre-wrap">{edl.commentaires}</p>
                                      </div>
                                    )}

                                    {/* Dégradations relevées */}
                                    {edl.degradations && edl.degradations.length > 0 ? (
                                      <div className="space-y-1.5 pt-1 border-t border-slate-100">
                                        <span className="text-xxs font-bold text-rose-900 uppercase tracking-wider block">
                                          Dégradations relevées ({edl.degradations.length})
                                        </span>
                                        <div className="space-y-1">
                                          {edl.degradations.map(deg => (
                                            <div
                                              key={deg.id}
                                              className="p-2 bg-rose-50/60 rounded-lg border border-rose-200/80 flex items-start justify-between gap-2 text-xxs"
                                            >
                                              <div className="space-y-0.5">
                                                <strong className="text-rose-950 font-semibold">
                                                  {deg.element}
                                                </strong>
                                                <p className="text-slate-700">{deg.description}</p>
                                              </div>
                                              <span
                                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 border ${
                                                  GRAVITE_BADGES[deg.gravite]?.badgeClass ||
                                                  'bg-slate-100 text-slate-700 border-slate-200'
                                                }`}
                                              >
                                                {GRAVITE_BADGES[deg.gravite]?.label || deg.gravite}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    ) : (
                                      <p className="text-xxs text-slate-400 italic pt-1 border-t border-slate-100">
                                        Aucune dégradation constatée.
                                      </p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                  </Card>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Modal for cancellation */}
      {selectedForCancel && (
        <Modal
          isOpen={Boolean(selectedForCancel)}
          onClose={() => {
            if (!isCancelling) {
              setSelectedForCancel(null);
              setMotifAnnulation('');
              setCancelError(null);
            }
          }}
          title="Demande d'annulation de réservation"
          size="md"
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <Button
                variant="outline"
                size="sm"
                disabled={isCancelling}
                onClick={() => {
                  setSelectedForCancel(null);
                  setMotifAnnulation('');
                  setCancelError(null);
                }}
              >
                Conserver la réservation
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={isCancelling}
                isLoading={isCancelling}
                onClick={handleConfirmCancel}
              >
                {isCancelling ? 'Annulation...' : "Confirmer l'annulation"}
              </Button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            {cancelError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{cancelError}</span>
              </div>
            )}
            <p className="text-slate-600">
              Êtes-vous certain de vouloir annuler votre réservation{' '}
              <strong className="text-slate-900">{selectedForCancel.titreEvenement}</strong>{' '}
              (référence{' '}
              <span className="font-mono font-bold text-slate-800">
                {selectedForCancel.reference}
              </span>
              ) ? Cette démarche libérera les créneaux communaux et annulera les réservations
              associées.
            </p>
            <div>
              <label
                htmlFor="motif-annulation-input"
                className="block font-medium text-slate-700 mb-1"
              >
                Motif de l&apos;annulation (optionnel) :
              </label>
              <textarea
                id="motif-annulation-input"
                value={motifAnnulation}
                onChange={e => setMotifAnnulation(e.target.value)}
                placeholder="Précisez la raison de votre annulation (ex : report d'événement, imprévu familial...)"
                rows={3}
                maxLength={1000}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-ring,var(--theme-primary))]"
              />
              <span className="text-xxs text-slate-500">
                {motifAnnulation.length} / 1000 caractères
              </span>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal for convention acquittement / signature */}
      {selectedForSigning && (
        <Modal
          isOpen={Boolean(selectedForSigning)}
          onClose={() => {
            if (!isSigning) {
              setSelectedForSigning(null);
              setSigningError(null);
              setIsTraceValid(false);
            }
          }}
          title={
            signatureMethod === 'TRACE_MANUSCRIT'
              ? "Signature manuscrite de la convention d'occupation"
              : "Acquittement formel de la convention d'occupation"
          }
          size="md"
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <Button
                variant="outline"
                size="sm"
                disabled={isSigning}
                onClick={() => {
                  setSelectedForSigning(null);
                  setSigningError(null);
                  setIsTraceValid(false);
                }}
              >
                Annuler
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isSigning || (signatureMethod === 'TRACE_MANUSCRIT' && !isTraceValid)}
                isLoading={isSigning}
                onClick={handleConfirmAcquittement}
                className="bg-amber-600 hover:bg-amber-700 text-white border-amber-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSigning
                  ? 'Enregistrement...'
                  : signatureMethod === 'TRACE_MANUSCRIT'
                    ? 'Valider et apposer la signature'
                    : "Confirmer l'acquittement formel"}
              </Button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            {signingError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{signingError}</span>
              </div>
            )}

            {/* Sélecteur de méthode de signature */}
            <div
              role="tablist"
              aria-label="Mode de signature de la convention"
              className="flex rounded-xl bg-slate-100 p-1 border border-slate-200"
            >
              <button
                role="tab"
                type="button"
                aria-selected={signatureMethod === 'TRACE_MANUSCRIT'}
                onClick={() => {
                  setSignatureMethod('TRACE_MANUSCRIT');
                  setSigningError(null);
                }}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer text-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] ${
                  signatureMethod === 'TRACE_MANUSCRIT'
                    ? 'bg-white text-slate-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Tracé manuscrit (tactile / souris)
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={signatureMethod === 'VALIDATION_FORMELLE'}
                onClick={() => {
                  setSignatureMethod('VALIDATION_FORMELLE');
                  setSigningError(null);
                }}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer text-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] ${
                  signatureMethod === 'VALIDATION_FORMELLE'
                    ? 'bg-white text-slate-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Acquittement formel (double-clic)
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Document :</span>
                <span className="font-mono font-bold text-slate-800">
                  {selectedForSigning.doc.reference || selectedForSigning.doc.nom_fichier}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Réservation :</span>
                <span className="font-semibold text-slate-800">
                  {selectedForSigning.reservation.reference} —{' '}
                  {selectedForSigning.reservation.titreEvenement}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Méthode retenue :</span>
                <span className="font-medium text-slate-700">
                  {signatureMethod === 'TRACE_MANUSCRIT'
                    ? 'Tracé manuscrit capturé'
                    : 'Validation formelle certifiée'}
                </span>
              </div>
            </div>

            {/* Zone de capture manuscrite */}
            {signatureMethod === 'TRACE_MANUSCRIT' && (
              <div className="space-y-1" role="group" aria-labelledby="label-signature-manuscrite">
                <span
                  id="label-signature-manuscrite"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Votre signature manuscrite :
                </span>
                <SignatureCanvas
                  ref={signatureCanvasRef}
                  onValidityChange={setIsTraceValid}
                  disabled={isSigning}
                  height={150}
                />
              </div>
            )}

            <p className="text-slate-600 leading-relaxed">
              En confirmant cet acte de signature, vous attestez sur l&apos;honneur avoir pris
              connaissance et accepter l&apos;ensemble des clauses et conditions particulières de la
              présente convention municipale d&apos;occupation ainsi que le règlement général des
              salles de la commune.
            </p>
            <p className="text-xxs text-slate-400 italic">
              Conformément aux règles administratives, cet acte est horodaté et rattaché de façon
              probante à votre compte usager avec calcul d&apos;empreinte SHA-256.
            </p>
          </div>
        </Modal>
      )}
    </PublicLayout>
  );
}
