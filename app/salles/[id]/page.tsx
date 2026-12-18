'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { Select } from '@/src/ui/components/Select';
import { Textarea } from '@/src/ui/components/Textarea';
import { StatusBadge } from '@/src/ui/components/StatusBadge';
import { Modal } from '@/src/ui/components/Modal';
import { Alert } from '@/src/ui/components/Alert';
import { RoomAvailabilityCalendar } from '@/src/ui/components/RoomAvailabilityCalendar';
import { useToast } from '@/src/ui/components/Toast';
import { apiClient } from '@/src/frontend/services/api-client';
import { useCommuneConfig, formatShortCommuneName } from '@/src/ui/commune/CommuneConfigProvider';
import {
  MapPin,
  CheckCircle2,
  Calendar,
  ShieldCheck,
  Info,
  ChevronLeft,
  AlertCircle,
  Loader2,
  Repeat,
} from 'lucide-react';

const RoomLocationMap = dynamic(() => import('@/src/frontend/components/rooms/RoomLocationMap'), {
  ssr: false,
  loading: () => (
    <div className="h-64 sm:h-72 w-full rounded-2xl bg-slate-100 border border-slate-200 animate-pulse flex items-center justify-center text-xs text-slate-400">
      Chargement de la carte OpenStreetMap...
    </div>
  ),
});

interface EquipmentData {
  id: string;
  code: string;
  nom: string;
  description: string | null;
  categorie: string;
  quantiteStock: number;
  quantiteEnMaintenance: number;
  quantiteDisponible: number;
  defaultRoomId: string | null;
  cautionUnitaireCentimes: number;
  actif: boolean;
}

function normalizeEquipment(e: any): EquipmentData {
  return {
    id: e.id,
    code: e.code,
    nom: e.nom,
    description: e.description ?? null,
    categorie: e.categorie,
    quantiteStock: Number(e.quantite_stock ?? e.quantiteStock ?? 0),
    quantiteEnMaintenance: Number(e.quantite_en_maintenance ?? e.quantiteEnMaintenance ?? 0),
    quantiteDisponible: Number(e.quantite_disponible ?? e.quantiteDisponible ?? 0),
    defaultRoomId: e.default_room_id ?? e.defaultRoomId ?? null,
    cautionUnitaireCentimes: Number(e.caution_unitaire_centimes ?? e.cautionUnitaireCentimes ?? 0),
    actif: Boolean(e.actif),
  };
}

interface RoomData {
  id: string;
  code: string;
  nom: string;
  description: string | null;
  adresse: string;
  codePostal: string;
  ville: string;
  latitude: number | null;
  longitude: number | null;
  capaciteDebout: number;
  capaciteAssise: number;
  surfaceM2: number;
  accesPmr: boolean;
  cuisineEquipee: boolean;
  climatisation: boolean;
  parking: boolean;
  sonoVideo: boolean;
  actif: boolean;
  photos?: Array<{
    id?: string;
    room_id?: string;
    document_id?: string;
    storage_uri?: string;
    legende?: string | null;
    is_principale?: boolean;
    ordre?: number;
  }>;
}

function inferNatureEvenement(
  eventName: string,
): 'MARIAGE' | 'ANNIVERSAIRE' | 'SPECTACLE' | 'REUNION' | 'CONGRES' | 'FESTIVITE' | 'AUTRE' {
  const lower = eventName.toLowerCase();
  if (lower.includes('mariage') || lower.includes('noce')) return 'MARIAGE';
  if (lower.includes('anniversaire')) return 'ANNIVERSAIRE';
  if (
    lower.includes('spectacle') ||
    lower.includes('concert') ||
    lower.includes('theatre') ||
    lower.includes('théâtre') ||
    lower.includes('danse')
  ) {
    return 'SPECTACLE';
  }
  if (
    lower.includes('reunion') ||
    lower.includes('réunion') ||
    lower.includes('assemblee') ||
    lower.includes('assemblée') ||
    lower.includes('ag')
  ) {
    return 'REUNION';
  }
  if (
    lower.includes('congres') ||
    lower.includes('congrès') ||
    lower.includes('seminaire') ||
    lower.includes('séminaire') ||
    lower.includes('colloque')
  ) {
    return 'CONGRES';
  }
  if (
    lower.includes('fete') ||
    lower.includes('fête') ||
    lower.includes('kermesse') ||
    lower.includes('gala') ||
    lower.includes('soiree') ||
    lower.includes('soirée') ||
    lower.includes('repas')
  ) {
    return 'FESTIVITE';
  }
  return 'AUTRE';
}

function normalizeRoom(r: any): RoomData {
  return {
    id: r.id,
    code: r.code,
    nom: r.nom,
    description: r.description,
    adresse: r.adresse,
    codePostal: r.code_postal ?? r.codePostal ?? '',
    ville: r.ville ?? '',
    latitude:
      r.latitude !== null && r.latitude !== undefined && !isNaN(Number(r.latitude))
        ? Number(r.latitude)
        : null,
    longitude:
      r.longitude !== null && r.longitude !== undefined && !isNaN(Number(r.longitude))
        ? Number(r.longitude)
        : null,
    capaciteDebout: Number(r.capacite_debout ?? r.capaciteDebout ?? 0),
    capaciteAssise: Number(r.capacite_assise ?? r.capaciteAssise ?? 0),
    surfaceM2: Number(r.surface_m2 ?? r.surfaceM2 ?? 0),
    accesPmr: Boolean(r.acces_pmr ?? r.accesPmr),
    cuisineEquipee: Boolean(r.cuisine_equipee ?? r.cuisineEquipee),
    climatisation: Boolean(r.climatisation),
    parking: Boolean(r.parking),
    sonoVideo: Boolean(r.sono_video ?? r.sonoVideo),
    actif: Boolean(r.actif),
    photos: r.photos || [],
  };
}

export default function RoomDetailPage() {
  const params = useParams();
  const toast = useToast();
  const { commune } = useCommuneConfig();
  const shortCommuneName = formatShortCommuneName(commune.nomCommune);

  const codeOrId = (params?.id as string) || '';

  const [room, setRoom] = useState<RoomData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activePhotoUri, setActivePhotoUri] = useState<string | null>(null);
  const [roomPhotos, setRoomPhotos] = useState<
    Array<{
      id: string;
      uri: string;
      legende: string;
      isPrincipale: boolean;
    }>
  >([]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [applicantType, setApplicantType] = useState('Particulier résident');
  const [eventName, setEventName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('23:00');
  const [attendees, setAttendees] = useState('80');
  const [comments, setComments] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdReservation, setCreatedReservation] = useState<{
    id: string;
    reference: string;
    isSeries?: boolean;
    occurrencesCount?: number;
    conflictsCount?: number;
  } | null>(null);
  const [submitError, setSubmitError] = useState<{
    title: string;
    message: string;
    link?: { href: string; label: string };
  } | null>(null);

  // Configuration de récurrence (Série)
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceFreq, setRecurrenceFreq] = useState<'HEBDOMADAIRE' | 'MENSUELLE'>(
    'HEBDOMADAIRE',
  );
  const [recurrenceInterval, setRecurrenceInterval] = useState(1);
  const [recurrenceCount, setRecurrenceCount] = useState(4);
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');
  const [recurrenceEndType, setRecurrenceEndType] = useState<'count' | 'date'>('count');
  const [recurrenceConflictMode, setRecurrenceConflictMode] = useState<
    'IGNORER_CONFLITS' | 'TOUT_OU_RIEN'
  >('IGNORER_CONFLITS');

  const [roomEquipments, setRoomEquipments] = useState<EquipmentData[]>([]);
  const [isEquipmentsLoading, setIsEquipmentsLoading] = useState<boolean>(true);
  const [equipmentsError, setEquipmentsError] = useState<string | null>(null);

  const [tariffs, setTariffs] = useState<{
    residentDayPrice: number | null;
    residentHourPrice: number | null;
    extDayPrice: number | null;
    cautionPrice: number | null;
  }>({
    residentDayPrice: null,
    residentHourPrice: null,
    extDayPrice: null,
    cautionPrice: null,
  });
  const [isTariffsLoading, setIsTariffsLoading] = useState<boolean>(true);
  const [tariffsError, setTariffsError] = useState<string | null>(null);

  // État des disponibilités réelles (créneaux réservés et dates indisponibles)
  const [unavailableDates, setUnavailableDates] = useState<string[]>([]);
  const [isAvailabilityLoading, setIsAvailabilityLoading] = useState<boolean>(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);

  const loadAvailabilityForRoom = async (targetRoomId: string) => {
    setIsAvailabilityLoading(true);
    setAvailabilityError(null);
    try {
      const res = await apiClient.get<{
        roomId: string;
        roomNom: string;
        actif: boolean;
        unavailableDates: string[];
      }>(`/api/rooms/${targetRoomId}/disponibilites`);

      if (res.success && res.data) {
        setUnavailableDates(res.data.unavailableDates || []);
      } else {
        setAvailabilityError(res.error?.message || 'Erreur de chargement des disponibilités');
      }
    } catch {
      setAvailabilityError('Impossible de charger les disponibilités');
    } finally {
      setIsAvailabilityLoading(false);
    }
  };

  // Validation d'indisponibilité sur la période choisie (startDate -> endDate)
  const periodValidation = useMemo(() => {
    if (!startDate) {
      return { hasConflict: false, conflictingDates: [], totalDays: 0, isInvalidRange: false };
    }

    const todayIso = new Date().toISOString().split('T')[0];
    const end = endDate || startDate;

    if (end < startDate) {
      return {
        hasConflict: true,
        conflictingDates: [startDate],
        totalDays: 0,
        isInvalidRange: true,
      };
    }

    const unavailSet = new Set(unavailableDates);
    const [y1, m1, d1] = startDate.split('-').map(n => parseInt(n, 10));
    const [y2, m2, d2] = end.split('-').map(n => parseInt(n, 10));

    const startD = new Date(y1, m1 - 1, d1);
    const endD = new Date(y2, m2 - 1, d2);

    const conflicting: string[] = [];
    let count = 0;
    const curr = new Date(startD);

    while (curr.getTime() <= endD.getTime()) {
      count++;
      const y = curr.getFullYear();
      const m = String(curr.getMonth() + 1).padStart(2, '0');
      const d = String(curr.getDate()).padStart(2, '0');
      const dStr = `${y}-${m}-${d}`;

      if (dStr < todayIso || unavailSet.has(dStr) || (room && !room.actif)) {
        conflicting.push(dStr);
      }

      curr.setDate(curr.getDate() + 1);
    }

    return {
      hasConflict: conflicting.length > 0,
      conflictingDates: conflicting,
      totalDays: count,
      isInvalidRange: false,
    };
  }, [startDate, endDate, unavailableDates, room]);

  const isPeriodBlocked =
    (!isRecurring && (periodValidation.hasConflict || periodValidation.isInvalidRange)) ||
    (room !== null && !room.actif);

  // Prévisualisation interactive des occurrences de la série
  const previewOccurrences = useMemo(() => {
    if (!isRecurring || !startDate) return [];
    const occurrences: Array<{
      index: number;
      dateDebutStr: string;
      dateFinStr: string;
      displayDate: string;
      hasConflict: boolean;
    }> = [];

    const baseStart = new Date(`${startDate}T${startTime || '09:00'}:00`);
    const baseEnd = new Date(`${endDate || startDate}T${endTime || '23:00'}:00`);
    if (isNaN(baseStart.getTime()) || isNaN(baseEnd.getTime())) return [];

    const durationMs = Math.max(0, baseEnd.getTime() - baseStart.getTime());
    const maxCount = recurrenceEndType === 'count' ? Math.min(recurrenceCount || 4, 52) : 52;
    const limitDate =
      recurrenceEndType === 'date' && recurrenceEndDate
        ? new Date(`${recurrenceEndDate}T23:59:59`)
        : null;

    let curr = new Date(baseStart);
    let count = 0;
    const unavailSet = new Set(unavailableDates);
    const todayIso = new Date().toISOString().split('T')[0];

    while (count < maxCount) {
      if (limitDate && curr.getTime() > limitDate.getTime()) break;
      const occEnd = new Date(curr.getTime() + durationMs);
      const isoDateOnly = curr.toISOString().split('T')[0];
      const hasConflict = isoDateOnly < todayIso || unavailSet.has(isoDateOnly);

      occurrences.push({
        index: count + 1,
        dateDebutStr: curr.toISOString(),
        dateFinStr: occEnd.toISOString(),
        displayDate: curr.toLocaleDateString('fr-FR', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        hasConflict,
      });

      count++;
      if (recurrenceFreq === 'HEBDOMADAIRE') {
        curr = new Date(curr.getTime() + 7 * 24 * 60 * 60 * 1000 * (recurrenceInterval || 1));
      } else {
        const nextMonth = new Date(curr);
        nextMonth.setMonth(nextMonth.getMonth() + (recurrenceInterval || 1));
        curr = nextMonth;
      }
    }
    return occurrences;
  }, [
    isRecurring,
    startDate,
    endDate,
    startTime,
    endTime,
    recurrenceFreq,
    recurrenceInterval,
    recurrenceCount,
    recurrenceEndDate,
    recurrenceEndType,
    unavailableDates,
  ]);

  const loadTariffsForRoom = async (targetRoomId: string) => {
    setIsTariffsLoading(true);
    setTariffsError(null);
    const today = new Date().toISOString().split('T')[0];

    try {
      const [resDayRes, resHourRes, extDayRes] = await Promise.all([
        apiClient.get<any[]>(
          `/api/tariffs/rooms/${targetRoomId}?userProfileType=PARTICULIER_RESIDENT&uniteTarification=JOURNEE&date=${today}`,
        ),
        apiClient.get<any[]>(
          `/api/tariffs/rooms/${targetRoomId}?userProfileType=PARTICULIER_RESIDENT&uniteTarification=HEURE&date=${today}`,
        ),
        apiClient.get<any[]>(
          `/api/tariffs/rooms/${targetRoomId}?userProfileType=PARTICULIER_EXTERIEUR&uniteTarification=JOURNEE&date=${today}`,
        ),
      ]);

      let residentDayPrice: number | null = null;
      let residentHourPrice: number | null = null;
      let extDayPrice: number | null = null;
      let cautionPrice: number | null = null;

      if (resDayRes.success && Array.isArray(resDayRes.data) && resDayRes.data.length > 0) {
        const t = resDayRes.data[0];
        const centimes = t.prix_ttc_centimes ?? t.prixTtcCentimes ?? 0;
        residentDayPrice = centimes / 100;
        const cautionCentimes = t.caution_centimes ?? t.cautionCentimes ?? 0;
        cautionPrice = cautionCentimes / 100;
      }

      if (resHourRes.success && Array.isArray(resHourRes.data) && resHourRes.data.length > 0) {
        const t = resHourRes.data[0];
        const centimes = t.prix_ttc_centimes ?? t.prixTtcCentimes ?? 0;
        residentHourPrice = centimes / 100;
      }

      if (extDayRes.success && Array.isArray(extDayRes.data) && extDayRes.data.length > 0) {
        const t = extDayRes.data[0];
        const centimes = t.prix_ttc_centimes ?? t.prixTtcCentimes ?? 0;
        extDayPrice = centimes / 100;
        if (cautionPrice === null) {
          const cautionCentimes = t.caution_centimes ?? t.cautionCentimes ?? 0;
          cautionPrice = cautionCentimes / 100;
        }
      }

      setTariffs({
        residentDayPrice,
        residentHourPrice,
        extDayPrice,
        cautionPrice,
      });
    } catch {
      setTariffsError('Erreur de communication avec le serveur');
    } finally {
      setIsTariffsLoading(false);
    }
  };

  const loadEquipmentsForRoom = async (targetRoomId: string) => {
    setIsEquipmentsLoading(true);
    setEquipmentsError(null);
    try {
      const eqRes = await apiClient.get<any[]>('/api/equipment');
      if (eqRes.success && Array.isArray(eqRes.data)) {
        const matching = eqRes.data
          .map(normalizeEquipment)
          .filter(eq => eq.defaultRoomId === targetRoomId && eq.actif);
        setRoomEquipments(matching);
      } else {
        setEquipmentsError(eqRes.error?.message || 'Impossible de charger le matériel rattaché');
      }
    } catch {
      setEquipmentsError('Erreur de communication avec le serveur');
    } finally {
      setIsEquipmentsLoading(false);
    }
  };

  const loadPhotosForRoom = async (targetRoomId: string) => {
    try {
      const res = await apiClient.get<
        Array<{
          id: string;
          storage_uri?: string;
          storageUri?: string;
          legende?: string | null;
          is_principale?: boolean;
          isPrincipale?: boolean;
        }>
      >(`/api/rooms/${targetRoomId}/photos`);

      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        const mapped = res.data.map((p, idx) => ({
          id: p.id || `photo-${idx}`,
          uri:
            p.storage_uri ||
            p.storageUri ||
            'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80',
          legende: p.legende || '',
          isPrincipale: Boolean(p.is_principale ?? p.isPrincipale),
        }));
        setRoomPhotos(mapped);
      }
    } catch {
      // Ignorer l'erreur silencieusement : les photos de base restent affichées via room.photos
    }
  };

  const loadRoom = () => {
    if (!codeOrId) return;
    setIsLoading(true);
    setError(null);

    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        codeOrId,
      );

    const resolveAndFetch = async () => {
      try {
        let targetId = codeOrId;
        if (!isUuid) {
          const listRes = await apiClient.get<any[]>('/api/rooms');
          if (listRes.success && Array.isArray(listRes.data)) {
            const match = listRes.data.find((r: any) => r.code === codeOrId);
            if (match) {
              targetId = match.id;
            } else {
              setError('Salle municipale introuvable ou inactive');
              setIsLoading(false);
              return;
            }
          } else {
            setError(listRes.error?.message || 'Erreur lors de la recherche de la salle');
            setIsLoading(false);
            return;
          }
        }

        const res = await apiClient.get<any>(`/api/rooms/${targetId}`);
        if (res.success && res.data) {
          setRoom(normalizeRoom(res.data));
          loadPhotosForRoom(targetId);
          loadEquipmentsForRoom(targetId);
          loadTariffsForRoom(targetId);
          loadAvailabilityForRoom(targetId);
        } else {
          setError(res.error?.message || 'Salle municipale introuvable ou inactive');
        }
      } catch {
        setError('Erreur de communication avec le serveur');
      } finally {
        setIsLoading(false);
      }
    };

    resolveAndFetch();
  };

  useEffect(() => {
    let isMounted = true;
    if (!codeOrId) return;

    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        codeOrId,
      );

    const fetchInitial = async () => {
      try {
        let targetId = codeOrId;
        if (!isUuid) {
          const listRes = await apiClient.get<any[]>('/api/rooms');
          if (!isMounted) return;
          if (listRes.success && Array.isArray(listRes.data)) {
            const match = listRes.data.find((r: any) => r.code === codeOrId);
            if (match) {
              targetId = match.id;
            } else {
              setError('Salle municipale introuvable ou inactive');
              setIsLoading(false);
              return;
            }
          } else {
            setError(listRes.error?.message || 'Erreur lors de la recherche de la salle');
            setIsLoading(false);
            return;
          }
        }

        const res = await apiClient.get<any>(`/api/rooms/${targetId}`);
        if (!isMounted) return;
        if (res.success && res.data) {
          setRoom(normalizeRoom(res.data));
          loadPhotosForRoom(targetId);
          loadTariffsForRoom(targetId);
          loadAvailabilityForRoom(targetId);

          // Fetch active attached equipment from real API
          setIsEquipmentsLoading(true);
          setEquipmentsError(null);
          try {
            const eqRes = await apiClient.get<any[]>('/api/equipment');
            if (!isMounted) return;
            if (eqRes.success && Array.isArray(eqRes.data)) {
              const matching = eqRes.data
                .map(normalizeEquipment)
                .filter(eq => eq.defaultRoomId === targetId && eq.actif);
              setRoomEquipments(matching);
            } else {
              setEquipmentsError(
                eqRes.error?.message || 'Impossible de charger le matériel rattaché',
              );
            }
          } catch {
            if (isMounted) setEquipmentsError('Erreur de communication avec le serveur');
          } finally {
            if (isMounted) setIsEquipmentsLoading(false);
          }
        } else {
          setError(res.error?.message || 'Salle municipale introuvable ou inactive');
        }
      } catch {
        if (isMounted) setError('Erreur de communication avec le serveur');
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchInitial();

    return () => {
      isMounted = false;
    };
  }, [codeOrId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room) return;

    setSubmitError(null);

    const trimmedTitle = eventName.trim();
    if (!trimmedTitle || trimmedTitle.length < 3) {
      setSubmitError({
        title: "Intitulé de l'événement obligatoire",
        message: "L'intitulé de l'événement doit comporter au moins 3 caractères.",
      });
      return;
    }

    if (!startDate) {
      setSubmitError({
        title: 'Date de début requise',
        message: 'Veuillez sélectionner une date de début pour votre réservation.',
      });
      return;
    }

    const sDate = startDate;
    const eDate = endDate || startDate;
    const sTime = startTime || '09:00';
    const eTime = endTime || '23:00';

    const startDateTime = new Date(`${sDate}T${sTime}:00`);
    const endDateTime = new Date(`${eDate}T${eTime}:00`);

    if (isNaN(startDateTime.getTime()) || isNaN(endDateTime.getTime())) {
      setSubmitError({
        title: 'Dates non valides',
        message: 'Veuillez renseigner des dates et horaires valides.',
      });
      return;
    }

    if (endDateTime.getTime() <= startDateTime.getTime()) {
      setSubmitError({
        title: 'Créneau non valide',
        message:
          'La date et heure de fin doivent être strictement postérieures à la date et heure de début.',
      });
      return;
    }

    // Vérification stricte des disponibilités : alerte et blocage si journée indisponible
    if (isPeriodBlocked) {
      const datesFormatted = periodValidation.conflictingDates
        .map(d => {
          const parts = d.split('-');
          return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : d;
        })
        .join(', ');

      setSubmitError({
        title: 'Alerte : Réservation bloquée',
        message: `La période demandée contient ${periodValidation.conflictingDates.length} journée(s) non disponible(s) (${datesFormatted}). La réservation est strictement bloquée.`,
      });
      toast.error('Réservation bloquée', 'La période choisie contient des journées indisponibles.');
      return;
    }

    const attendeesNum = attendees ? parseInt(attendees, 10) : undefined;
    const correlationId = crypto.randomUUID();

    const payload: any = {
      titreEvenement: trimmedTitle,
      natureEvenement: inferNatureEvenement(trimmedTitle),
      nombrePersonnesAttendu: attendeesNum && attendeesNum > 0 ? attendeesNum : undefined,
      creneaux: [
        {
          roomId: room.id,
          dateDebut: startDateTime.toISOString(),
          dateFin: endDateTime.toISOString(),
          uniteTarification: 'JOURNEE',
        },
      ],
      equipements: [],
      ...(isRecurring
        ? {
            recurrence: {
              frequence: recurrenceFreq,
              intervalle: recurrenceInterval || 1,
              ...(recurrenceEndType === 'count' ? { nombreOccurrences: recurrenceCount || 4 } : {}),
              ...(recurrenceEndType === 'date' && recurrenceEndDate
                ? { dateFinSerie: new Date(`${recurrenceEndDate}T23:59:59`).toISOString() }
                : {}),
              modeConflit: recurrenceConflictMode,
            },
          }
        : {}),
    };

    setIsSubmitting(true);

    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-correlation-id': correlationId,
        },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });

      const json = await res.json();

      if (res.status === 201 && json.success && json.data) {
        const isSeries = Boolean(json.data.isSeries || json.data.serie);
        const reference = isSeries
          ? json.data.serie?.reference || json.data.reference
          : json.data.reference || `RES-${new Date().getFullYear()}-000000`;
        const occurrencesCount = json.data.occurrencesCreees
          ? json.data.occurrencesCreees.length
          : isSeries
            ? (json.data.serie?.occurrences_creees ?? 1)
            : 1;
        const conflictsCount = json.data.occurrencesEnConflit
          ? json.data.occurrencesEnConflit.length
          : 0;

        setCreatedReservation({
          id: json.data.id || json.data.serie?.id,
          reference,
          isSeries,
          occurrencesCount,
          conflictsCount,
        });
        toast.success(
          isSeries ? 'Série enregistrée avec succès' : 'Demande enregistrée avec succès',
          isSeries
            ? `Votre série a été créée sous la référence ${reference} (${occurrencesCount} occurrence(s)).`
            : `Votre dossier d'option a été transmis sous la référence ${reference}.`,
        );
      } else if (res.status === 409) {
        const errorMsg = json.error?.message || 'Un conflit de créneau empêche la réservation.';
        setSubmitError({
          title: 'Conflit de disponibilité',
          message: errorMsg,
        });
        toast.error('Conflit détecté', errorMsg);
      } else if (res.status === 400) {
        const isProfileIncomplete =
          typeof json.error?.message === 'string' &&
          (json.error.message.toLowerCase().includes('profil') ||
            json.error.message.toLowerCase().includes('incomplet'));

        const errorMsg = isProfileIncomplete
          ? "Votre profil utilisateur est incomplet. Veuillez compléter l'ensemble de vos coordonnées (nom, prénom, téléphone, adresse) sur votre espace Mon Compte avant de pouvoir effectuer une réservation."
          : json.error?.message ||
            'Certaines informations de votre demande sont incomplètes ou non conformes.';

        setSubmitError({
          title: isProfileIncomplete ? 'Profil usager incomplet' : 'Demande non valide',
          message: errorMsg,
          link: isProfileIncomplete
            ? { href: '/mon-compte', label: 'Compléter mon profil sur Mon Compte' }
            : undefined,
        });

        toast.error(isProfileIncomplete ? 'Profil incomplet' : 'Demande non valide', errorMsg);
      } else if (res.status === 401) {
        const errorMsg =
          'Vous devez être connecté à votre compte usager pour effectuer une demande de réservation.';
        setSubmitError({
          title: 'Connexion requise',
          message: errorMsg,
          link: { href: '/connexion', label: 'Se connecter à mon compte' },
        });
        toast.error('Connexion requise', errorMsg);
      } else if (res.status === 409) {
        const errorMsg =
          "Ce créneau n'est plus disponible pour cette salle municipale. Veuillez sélectionner un autre créneau.";
        setSubmitError({
          title: 'Créneau indisponible',
          message: errorMsg,
        });
        toast.error('Créneau indisponible', errorMsg);
      } else {
        const errorMsg =
          "Une erreur est survenue lors de l'enregistrement de votre demande. Veuillez réessayer ultérieurement.";
        setSubmitError({
          title: 'Erreur',
          message: errorMsg,
        });
        toast.error('Erreur', errorMsg);
      }
    } catch {
      const errorMsg =
        'Une erreur réseau est survenue lors de la communication avec le serveur. Veuillez vérifier votre connexion et réessayer.';
      setSubmitError({
        title: 'Erreur réseau',
        message: errorMsg,
      });
      toast.error('Erreur réseau', errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <PublicLayout
        breadcrumbs={[
          { label: 'Salles & Espaces', href: '/salles' },
          { label: 'Chargement...', isCurrent: true },
        ]}
      >
        <div className="space-y-8 animate-pulse">
          <div>
            <div className="h-4 bg-slate-200 rounded w-44 mb-6" />
          </div>
          <div className="flex flex-col lg:flex-row justify-between gap-6 pb-6 border-b border-slate-200">
            <div className="space-y-3">
              <div className="h-5 bg-slate-200 rounded w-28" />
              <div className="h-8 bg-slate-300 rounded w-72 sm:w-96" />
              <div className="h-4 bg-slate-200 rounded w-64" />
            </div>
            <div className="h-11 bg-slate-200 rounded-xl w-60" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-4">
              <div className="h-80 sm:h-96 bg-slate-200 rounded-2xl" />
              <div className="h-32 bg-slate-100 rounded-2xl" />
            </div>
            <div className="h-96 bg-slate-100 rounded-2xl" />
          </div>
        </div>
      </PublicLayout>
    );
  }

  if (error || !room) {
    return (
      <PublicLayout
        breadcrumbs={[
          { label: 'Salles & Espaces', href: '/salles' },
          { label: 'Erreur', isCurrent: true },
        ]}
      >
        <div className="max-w-xl mx-auto my-12 p-8 bg-white rounded-3xl border border-slate-200 text-center space-y-6 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">Salle municipale indisponible</h1>
            <p className="text-sm text-slate-600">
              {error ||
                'La salle demandée est introuvable ou n’est pas ouverte à la réservation publique.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button variant="outline" onClick={loadRoom}>
              Réessayer
            </Button>
            <Link href="/salles">
              <Button leftIcon={<ChevronLeft className="w-4 h-4" />}>
                Retour aux salles municipales
              </Button>
            </Link>
          </div>
        </div>
      </PublicLayout>
    );
  }

  // Build photos list from real API (/api/rooms/[id]/photos), room.photos, or default placeholder
  const apiPhotos =
    roomPhotos.length > 0
      ? roomPhotos
      : room.photos && room.photos.length > 0
        ? room.photos.map((p, idx) => ({
            id: p.id || `photo-${idx}`,
            uri:
              p.storage_uri ||
              'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80',
            legende: p.legende || room.nom,
            isPrincipale: Boolean(p.is_principale),
          }))
        : [
            {
              id: 'default-photo',
              uri: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80',
              legende: room.nom,
              isPrincipale: true,
            },
          ];

  const mainPhoto =
    activePhotoUri || apiPhotos.find(p => p.isPrincipale)?.uri || apiPhotos[0]?.uri || '';
  const secondaryPhotos = apiPhotos.filter(p => p.uri !== mainPhoto);

  return (
    <PublicLayout
      breadcrumbs={[
        { label: 'Salles & Espaces', href: '/salles' },
        { label: room.nom, isCurrent: true },
      ]}
    >
      <div className="space-y-8">
        {/* Back link */}
        <div>
          <Link
            href="/salles"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Retour à la liste des salles</span>
          </Link>
        </div>

        {/* Hero header */}
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pb-6 border-b border-slate-200">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <StatusBadge status={room.actif ? 'disponible' : 'maintenance'} />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Code : {room.code}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {room.nom}
            </h1>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                {room.adresse}, {room.codePostal} {room.ville}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <Button
              size="lg"
              onClick={() => {
                setSubmitError(null);
                setCreatedReservation(null);
                setIsModalOpen(true);
                if (room?.id) {
                  loadAvailabilityForRoom(room.id);
                }
              }}
              leftIcon={<Calendar className="w-4 h-4" />}
            >
              Faire une demande de réservation
            </Button>
          </div>
        </div>

        {/* Gallery & Main info */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Photos (Left 2 cols) */}
          <div className="lg:col-span-2 space-y-4">
            <div className="relative h-80 sm:h-96 w-full rounded-2xl overflow-hidden border border-slate-200 shadow-2xs">
              {mainPhoto && (
                <Image
                  src={mainPhoto}
                  alt={room.nom}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 66vw"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              )}
            </div>

            {secondaryPhotos.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                {secondaryPhotos.map((item, idx) => (
                  <button
                    key={item.id || idx}
                    type="button"
                    aria-label={`Afficher la photo ${item.legende || idx + 2} de ${room.nom}`}
                    onClick={() => setActivePhotoUri(item.uri)}
                    className="relative h-24 rounded-xl overflow-hidden border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))]"
                  >
                    <Image
                      src={item.uri}
                      alt={item.legende || `${room.nom} vue ${idx + 2}`}
                      fill
                      sizes="33vw"
                      referrerPolicy="no-referrer"
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Description */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 space-y-3 shadow-2xs">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Présentation du lieu
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {room.description || `Espace communal mis à disposition par ${commune.nomCommune}.`}
              </p>
            </div>

            {/* Inclusions / Equipments */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 space-y-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 tracking-tight">
                  Équipements et mobilier rattachés
                </h2>
                {isEquipmentsLoading && <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />}
              </div>

              {isEquipmentsLoading ? (
                <div className="space-y-2 animate-pulse">
                  <div className="h-4 bg-slate-200 rounded w-2/3" />
                  <div className="h-4 bg-slate-100 rounded w-1/2" />
                </div>
              ) : equipmentsError ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center justify-between gap-3">
                  <span>{equipmentsError}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => room && loadEquipmentsForRoom(room.id)}
                  >
                    Réessayer
                  </Button>
                </div>
              ) : roomEquipments.length > 0 ? (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 list-none p-0 m-0">
                  {roomEquipments.map(eq => (
                    <li key={eq.id} className="flex items-center gap-2 text-xs text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        {eq.nom} ({eq.quantiteDisponible} dispo)
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  Mobilier standard disponible sur réservation logistique. Contactez le service
                  fêtes et cérémonies.
                </p>
              )}
            </div>

            {/* Localisation OpenStreetMap (Dégradation propre si absence de coordonnées) */}
            {room.latitude !== null && room.longitude !== null && (
              <div
                id="room-location-section"
                className="bg-white rounded-2xl p-6 border border-slate-200/80 space-y-4 shadow-2xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[var(--theme-primary)]" />
                    <h2 className="text-base font-bold text-slate-900 tracking-tight">
                      Localisation &amp; Plan d&apos;accès
                    </h2>
                  </div>
                  <span className="text-xxs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200">
                    OpenStreetMap
                  </span>
                </div>

                <p className="text-xs text-slate-600">
                  {room.adresse}, {room.codePostal} {room.ville}
                </p>

                <div className="h-64 sm:h-72 w-full rounded-xl overflow-hidden border border-slate-200 relative z-0">
                  <RoomLocationMap
                    latitude={room.latitude}
                    longitude={room.longitude}
                    roomNom={room.nom}
                    adresse={room.adresse}
                    codePostal={room.codePostal}
                    ville={room.ville}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Pricing & Key specs (Right col) */}
          <div className="space-y-6">
            {/* Specs card */}
            <Card>
              <CardHeader>
                <CardTitle as="h2">Fiche technique</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3.5 text-xs divide-y divide-slate-100">
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Capacité assise max</span>
                  <strong className="text-slate-900 font-bold">{room.capaciteAssise} pers.</strong>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Capacité debout (cocktail)</span>
                  <strong className="text-slate-900 font-bold">{room.capaciteDebout} pers.</strong>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Surface utile</span>
                  <strong className="text-slate-900 font-bold">{room.surfaceM2} m²</strong>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Accessibilité PMR</span>
                  <span
                    className={`font-semibold inline-flex items-center gap-1 ${room.accesPmr ? 'text-emerald-700' : 'text-slate-500'}`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{room.accesPmr ? 'Conforme' : 'Non accessible'}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Cuisine équipée</span>
                  <span className="font-semibold text-slate-800">
                    {room.cuisineEquipee ? 'Oui' : 'Non'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Sonorisation &amp; Vidéo</span>
                  <span className="font-semibold text-slate-800">
                    {room.sonoVideo ? 'Installée' : 'Non équipée'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Climatisation</span>
                  <span className="font-semibold text-slate-800">
                    {room.climatisation ? 'Oui' : 'Non'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-slate-500">Parking attenant</span>
                  <span className="font-semibold text-slate-800">
                    {room.parking ? 'Disponible' : 'Non'}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Pricing card */}
            <Card className="border-[var(--theme-primary-border)] bg-[var(--theme-primary-light)]/20">
              <CardHeader className="bg-[var(--theme-primary)] text-white">
                <CardTitle className="text-white">Tarifs votés (Année 2026)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {isTariffsLoading ? (
                  <div className="space-y-3 p-3">
                    <div className="flex items-center gap-2 text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-primary)]" />
                      <span>Chargement de la grille tarifaire...</span>
                    </div>
                  </div>
                ) : tariffsError ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center justify-between gap-3">
                    <span>{tariffsError}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => room && loadTariffsForRoom(room.id)}
                    >
                      Réessayer
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="p-3 bg-white rounded-xl border border-slate-200">
                      <p className="text-xxs font-bold text-[var(--theme-primary)] uppercase">
                        Résidents {shortCommuneName} &amp; Assos
                      </p>
                      <div className="flex items-baseline justify-between mt-1">
                        {tariffs.residentDayPrice !== null ? (
                          <>
                            <span className="text-xl font-black text-slate-900">
                              {tariffs.residentDayPrice} €
                            </span>
                            <span className="text-slate-500 text-xxs">par journée (8h-23h)</span>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500 italic">
                            tarif non disponible pour ce profil
                          </span>
                        )}
                      </div>
                      {tariffs.residentHourPrice !== null && tariffs.residentHourPrice > 0 && (
                        <p className="text-xxs text-slate-500 mt-1">
                          Tarif horaire : {tariffs.residentHourPrice} €/h
                        </p>
                      )}
                    </div>

                    <div className="p-3 bg-white rounded-xl border border-slate-200">
                      <p className="text-xxs font-bold text-slate-600 uppercase">
                        Extérieurs &amp; Entreprises
                      </p>
                      <div className="flex items-baseline justify-between mt-1">
                        {tariffs.extDayPrice !== null ? (
                          <>
                            <span className="text-xl font-bold text-slate-800">
                              {tariffs.extDayPrice} €
                            </span>
                            <span className="text-slate-500 text-xxs">par journée</span>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500 italic">
                            tarif non disponible pour ce profil
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-slate-600 text-xxs pt-1">
                      <span>Caution demandée :</span>
                      {tariffs.cautionPrice !== null ? (
                        <strong className="text-slate-900 font-bold">
                          {tariffs.cautionPrice > 0
                            ? `${tariffs.cautionPrice} € (chèque)`
                            : 'Aucune caution requise'}
                        </strong>
                      ) : (
                        <span className="text-slate-500 italic">Non renseignée</span>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Reservation Request Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSubmitError(null);
          setCreatedReservation(null);
        }}
        title={
          createdReservation
            ? 'Confirmation de votre demande'
            : `Demande de réservation - ${room.nom}`
        }
        description={
          createdReservation
            ? 'Votre demande préliminaire a été prise en compte par le service Fêtes et Cérémonies.'
            : 'Remplissez ce formulaire préliminaire pour bloquer une option de réservation.'
        }
        size="lg"
      >
        {createdReservation ? (
          <div className="py-4 space-y-5 text-center">
            <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto border border-emerald-200">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">
                {createdReservation.isSeries
                  ? 'Série de réservations récurrentes enregistrée !'
                  : "Demande d'option transmise avec succès"}
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                {createdReservation.isSeries ? (
                  <>
                    Votre série récurrente pour la salle{' '}
                    <strong className="text-slate-800">{room.nom}</strong> a bien été initialisée
                    avec{' '}
                    <strong className="text-emerald-700">
                      {createdReservation.occurrencesCount} séance(s)
                    </strong>{' '}
                    créée(s).
                    {Boolean(
                      createdReservation.conflictsCount && createdReservation.conflictsCount > 0,
                    ) && (
                      <span className="block text-amber-700 font-medium mt-1">
                        {createdReservation.conflictsCount} date(s) en conflit ont été ignorées
                        selon vos préférences.
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    Votre demande de réservation pour la salle{' '}
                    <strong className="text-slate-800">{room.nom}</strong> a bien été enregistrée et
                    est transmise à l&apos;instruction.
                  </>
                )}
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 max-w-sm mx-auto text-center space-y-1">
              <span className="text-xxs text-slate-500 uppercase tracking-wider font-bold block">
                Référence de dossier
              </span>
              <span className="text-lg font-mono font-extrabold text-slate-900 tracking-wider block">
                {createdReservation.reference}
              </span>
              <span className="text-xxs text-amber-700 font-medium block">
                Statut : En attente d&apos;instruction
              </span>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 text-left flex items-start gap-2.5 max-w-md mx-auto">
              <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <p>
                Vous recevrez une notification lorsque votre dossier sera instruit par les services
                municipaux. Vous pouvez suivre son avancement depuis votre espace usager.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsModalOpen(false);
                  setSubmitError(null);
                  setCreatedReservation(null);
                }}
              >
                Fermer
              </Button>
              <Link href="/mes-reservations">
                <Button size="sm">Consulter mes réservations</Button>
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {submitError && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <p className="font-semibold text-rose-900">{submitError.title}</p>
                  <p className="text-rose-800">{submitError.message}</p>
                  {submitError.link && (
                    <div className="pt-1.5">
                      <Link
                        href={submitError.link.href}
                        className="inline-flex items-center font-bold text-rose-900 underline hover:text-rose-950"
                      >
                        {submitError.link.label} &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Qualité du demandeur"
                isRequired
                value={applicantType}
                onChange={e => setApplicantType(e.target.value)}
                options={[
                  {
                    value: 'Particulier résident',
                    label: `Particulier résidant à ${shortCommuneName}`,
                  },
                  { value: 'Association loi 1901', label: 'Association communale loi 1901' },
                  { value: 'Entreprise', label: 'Entreprise / Professionnel' },
                  { value: 'Particulier extérieur', label: 'Particulier extérieur' },
                ]}
              />

              <Input
                label="Intitulé de l'événement"
                placeholder="Ex: Assemblée générale, Anniversaire..."
                isRequired
                value={eventName}
                onChange={e => setEventName(e.target.value)}
              />
            </div>

            {/* Alerte explicite si la période sélectionnée contient des jours indisponibles */}
            {periodValidation.hasConflict && (
              <Alert
                variant="error"
                title="Alerte : Période indisponible — Réservation bloquée"
                className="shadow-xs"
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-rose-950 font-medium">
                    La période sélectionnée (du {startDate} au {endDate || startDate}) contient{' '}
                    <strong>
                      {periodValidation.conflictingDates.length} journée(s) non disponible(s)
                    </strong>{' '}
                    :
                  </p>
                  <div className="flex flex-wrap gap-1.5 py-0.5">
                    {periodValidation.conflictingDates.map(d => (
                      <span
                        key={d}
                        className="inline-flex items-center px-2 py-0.5 rounded-md text-xxs font-bold bg-rose-200 text-rose-900 border border-rose-300"
                      >
                        {d} (déjà occupée / réservée)
                      </span>
                    ))}
                  </div>
                  <p className="text-xxs text-rose-800">
                    Cette salle municipale n&apos;est pas disponible sur l&apos;ensemble de ces
                    dates. La transmission de votre demande est <strong>strictement bloquée</strong>
                    . Veuillez sélectionner une période entièrement libre dans le calendrier
                    ci-dessous.
                  </p>
                </div>
              </Alert>
            )}

            {/* Calendrier interactif de consultation des disponibilités et de sélection des dates */}
            <div className="space-y-1.5" role="group" aria-labelledby="label-calendrier-dispo">
              <span
                id="label-calendrier-dispo"
                className="block text-xs font-semibold text-slate-900"
              >
                Disponibilités &amp; sélection des dates (début et fin)
              </span>
              {availabilityError && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>{availabilityError}</span>
                </div>
              )}
              <RoomAvailabilityCalendar
                unavailableDates={unavailableDates}
                startDate={startDate}
                endDate={endDate}
                onSelectRange={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                  setSubmitError(null);
                }}
                isLoading={isAvailabilityLoading}
                roomActif={room.actif}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                type="date"
                label="Date de début"
                isRequired
                value={startDate}
                onChange={e => {
                  setStartDate(e.target.value);
                  setSubmitError(null);
                }}
                error={
                  periodValidation.conflictingDates.includes(startDate)
                    ? 'Date de début indisponible'
                    : undefined
                }
              />
              <Input
                type="date"
                label="Date de fin"
                isRequired
                value={endDate}
                onChange={e => {
                  setEndDate(e.target.value);
                  setSubmitError(null);
                }}
                error={
                  periodValidation.conflictingDates.includes(endDate)
                    ? 'Date de fin indisponible'
                    : periodValidation.isInvalidRange
                      ? 'Doit être postérieure ou égale à la date de début'
                      : undefined
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                type="time"
                label="Heure de début"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
              />
              <Input
                type="time"
                label="Heure de restitution"
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
              />
              <Input
                type="number"
                label="Participants prévus"
                value={attendees}
                onChange={e => setAttendees(e.target.value)}
              />
            </div>

            <Textarea
              label="Besoins matériels complémentaires ou précisions"
              placeholder="Ex : souhait de disposer du vidéoprojecteur mobile et de 10 tables pliantes..."
              value={comments}
              onChange={e => setComments(e.target.value)}
              rows={3}
            />

            {/* Option de récurrence (Série de réservations) */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={e => setIsRecurring(e.target.checked)}
                  className="w-4 h-4 rounded-sm border-slate-300 text-[var(--theme-primary)] focus:ring-[var(--theme-primary)]"
                />
                <div className="flex items-center gap-2">
                  <Repeat className="w-4 h-4 text-[var(--theme-primary)]" aria-hidden="true" />
                  <span className="text-xs font-bold text-slate-900">
                    Demande récurrente (série d&apos;occurrences régulières)
                  </span>
                </div>
              </label>

              {isRecurring && (
                <div className="space-y-4 pt-2 border-t border-slate-200/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Fréquence des séances
                      </label>
                      <select
                        value={recurrenceFreq}
                        onChange={e => setRecurrenceFreq(e.target.value as any)}
                        className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
                      >
                        <option value="HEBDOMADAIRE">Toutes les semaines (Hebdomadaire)</option>
                        <option value="MENSUELLE">Tous les mois (Mensuelle)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Intervalle (toutes les N{' '}
                        {recurrenceFreq === 'HEBDOMADAIRE' ? 'semaines' : 'mois'})
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={52}
                        value={recurrenceInterval}
                        onChange={e =>
                          setRecurrenceInterval(Math.max(1, parseInt(e.target.value, 10) || 1))
                        }
                        className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-primary)]"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Limite de la série
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer text-xs transition-colors ${
                          recurrenceEndType === 'count'
                            ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)]/5 font-semibold text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="recurrenceEndType"
                          checked={recurrenceEndType === 'count'}
                          onChange={() => setRecurrenceEndType('count')}
                          className="w-3.5 h-3.5"
                        />
                        <span>Nombre d&apos;occurrences :</span>
                        <input
                          type="number"
                          min={2}
                          max={52}
                          value={recurrenceCount}
                          disabled={recurrenceEndType !== 'count'}
                          onChange={e =>
                            setRecurrenceCount(
                              Math.max(2, Math.min(52, parseInt(e.target.value, 10) || 2)),
                            )
                          }
                          className="w-16 h-7 px-2 text-xs bg-white border border-slate-300 rounded-md ml-auto"
                        />
                      </label>

                      <label
                        className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer text-xs transition-colors ${
                          recurrenceEndType === 'date'
                            ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)]/5 font-semibold text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="recurrenceEndType"
                          checked={recurrenceEndType === 'date'}
                          onChange={() => setRecurrenceEndType('date')}
                          className="w-3.5 h-3.5"
                        />
                        <span>Jusqu&apos;au :</span>
                        <input
                          type="date"
                          value={recurrenceEndDate}
                          disabled={recurrenceEndType !== 'date'}
                          onChange={e => setRecurrenceEndDate(e.target.value)}
                          className="w-32 h-7 px-2 text-xs bg-white border border-slate-300 rounded-md ml-auto"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Gestion des conflits de créneau
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <label
                        className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2 ${
                          recurrenceConflictMode === 'IGNORER_CONFLITS'
                            ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)]/5 text-slate-900 font-medium'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="conflictMode"
                          checked={recurrenceConflictMode === 'IGNORER_CONFLITS'}
                          onChange={() => setRecurrenceConflictMode('IGNORER_CONFLITS')}
                          className="w-3.5 h-3.5 mt-0.5"
                        />
                        <div>
                          <strong className="block text-slate-900">Ignorer les conflits</strong>
                          <span className="text-xxs text-slate-500">
                            Crée toutes les dates libres et signale celles en conflit.
                          </span>
                        </div>
                      </label>

                      <label
                        className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2 ${
                          recurrenceConflictMode === 'TOUT_OU_RIEN'
                            ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)]/5 text-slate-900 font-medium'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="conflictMode"
                          checked={recurrenceConflictMode === 'TOUT_OU_RIEN'}
                          onChange={() => setRecurrenceConflictMode('TOUT_OU_RIEN')}
                          className="w-3.5 h-3.5 mt-0.5"
                        />
                        <div>
                          <strong className="block text-slate-900">Tout ou rien</strong>
                          <span className="text-xxs text-slate-500">
                            N&apos;enregistre aucune séance si une seule est indisponible.
                          </span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Récapitulatif interactif des occurrences */}
                  {previewOccurrences.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900">
                          Récapitulatif des {previewOccurrences.length} séances prévues :
                        </span>
                        <span className="text-xxs text-slate-500">
                          {previewOccurrences.filter(o => !o.hasConflict).length} disponible(s),{' '}
                          {previewOccurrences.filter(o => o.hasConflict).length} conflit(s)
                        </span>
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1.5 p-2 bg-white rounded-xl border border-slate-200 text-xs">
                        {previewOccurrences.map(occ => (
                          <div
                            key={occ.index}
                            className={`flex items-center justify-between p-1.5 rounded-lg border text-xxs ${
                              occ.hasConflict
                                ? 'bg-rose-50 border-rose-200 text-rose-800'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            }`}
                          >
                            <span className="font-semibold">
                              Séance {occ.index} &bull; {occ.displayDate} ({startTime} - {endTime})
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                                occ.hasConflict
                                  ? 'bg-rose-200 text-rose-900'
                                  : 'bg-emerald-200 text-emerald-900'
                              }`}
                            >
                              {occ.hasConflict ? 'Indisponible' : 'Disponible'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                Cette démarche constitue une option. Elle sera formellement validée après
                vérification du justificatif de domicile et réception de la convention signée.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                onClick={() => {
                  setIsModalOpen(false);
                  setSubmitError(null);
                }}
              >
                Annuler
              </Button>
              <Button
                type="submit"
                size="sm"
                isLoading={isSubmitting}
                disabled={
                  isSubmitting ||
                  (!isRecurring && (isPeriodBlocked || !startDate)) ||
                  (isRecurring &&
                    (!startDate ||
                      previewOccurrences.length === 0 ||
                      (recurrenceConflictMode === 'TOUT_OU_RIEN' &&
                        previewOccurrences.some(o => o.hasConflict))))
                }
                className={
                  (!isRecurring && isPeriodBlocked) ||
                  (isRecurring &&
                    recurrenceConflictMode === 'TOUT_OU_RIEN' &&
                    previewOccurrences.some(o => o.hasConflict))
                    ? 'bg-rose-100 text-rose-700 hover:bg-rose-100 border border-rose-300 cursor-not-allowed opacity-80'
                    : undefined
                }
              >
                {!isRecurring && isPeriodBlocked
                  ? 'Réservation bloquée (créneau indisponible)'
                  : isRecurring &&
                      recurrenceConflictMode === 'TOUT_OU_RIEN' &&
                      previewOccurrences.some(o => o.hasConflict)
                    ? 'Série bloquée (conflit en mode tout-ou-rien)'
                    : isRecurring
                      ? `Transmettre la série (${previewOccurrences.length} séance(s))`
                      : 'Transmettre ma demande'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </PublicLayout>
  );
}
