/**
 * =============================================================================
 * PubliLoc — Utilitaires d'export iCalendar (.ics) pour les réservations citoyennes
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : RFC 5545 (Internet Calendaring and Scheduling Core Object Specification)
 *
 * Règles et Contraintes Métier :
 * 1. Statuts éligibles exclusivement : VALIDEE et TERMINEE
 *    (exclut BROUILLON, EN_ATTENTE_INSTRUCTION, REFUSEE, ANNULEE_USAGER, ANNULEE_ADMIN)
 * 2. Contrôle d'accès strict : l'usager connecté ne peut exporter que ses propres réservations
 * 3. Encodage conforme RFC 5545 :
 *    - Horodatages UTC (YYYYMMDDTHHMMSSZ)
 *    - Échappement des caractères spéciaux (antislash, virgules, points-virgules, sauts de ligne)
 *    - Pliage des lignes longues (line folding à 75 octets max avec CRLF + espace)
 *    - Lieu complet : nom de la salle + adresse physique communale
 * =============================================================================
 */

export const ELIGIBLE_ICAL_STATUSES = ['VALIDEE', 'TERMINEE'] as const;
export type EligibleIcalStatus = (typeof ELIGIBLE_ICAL_STATUSES)[number];

export interface IcalRoomSlot {
  id?: string;
  roomId?: string;
  roomNom?: string;
  roomAdresse?: string;
  roomCodePostal?: string;
  roomVille?: string;
  dateDebut: string | Date;
  dateFin: string | Date;
}

export interface IcalCommuneConfig {
  nomCommune?: string;
  codePostal?: string;
}

export interface IcalReservation {
  id: string;
  reference: string;
  userId: string;
  titreEvenement: string;
  natureEvenement?: string;
  statut: string;
  reservationRooms: IcalRoomSlot[];
}

/**
 * Vérifie si un statut de réservation est éligible à l'export vers un agenda personnel.
 */
export function isReservationEligibleForIcal(statut: string): boolean {
  return ELIGIBLE_ICAL_STATUSES.includes(statut as EligibleIcalStatus);
}

/**
 * Valide le contrôle d'accès : la réservation doit appartenir à l'usager authentifié.
 */
export function validateReservationOwnership(reservation: IcalReservation, currentUserId: string): void {
  if (!currentUserId || !reservation.userId || reservation.userId !== currentUserId) {
    throw new Error(
      `Accès refusé : la réservation ${reservation.reference || reservation.id} n'appartient pas à l'usager authentifié.`
    );
  }
}

/**
 * Formate un objet Date ou une chaîne ISO en horodatage UTC iCalendar (YYYYMMDDTHHMMSSZ).
 */
export function formatIcalDateTime(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) {
    throw new Error(`Date invalide fournie pour l'export iCal : ${String(dateInput)}`);
  }

  const pad = (n: number) => String(n).padStart(2, '0');

  const year = d.getUTCFullYear();
  const month = pad(d.getUTCMonth() + 1);
  const day = pad(d.getUTCDate());
  const hours = pad(d.getUTCHours());
  const minutes = pad(d.getUTCMinutes());
  const seconds = pad(d.getUTCSeconds());

  return `${year}${month}${day}T${hours}${minutes}${seconds}Z`;
}

/**
 * Échappe une chaîne de texte selon les règles RFC 5545 section 3.3.11 :
 * - Antislash -> \\
 * - Point-virgule -> \;
 * - Virgule -> \,
 * - Saut de ligne -> \n
 */
export function escapeIcalText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n/g, '\\n')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\n');
}

/**
 * Applique le pliage de lignes RFC 5545 (Line Folding) :
 * Les lignes de plus de 75 octets doivent être découpées avec \r\n suivi d'un espace.
 */
export function foldIcalLine(line: string): string {
  if (line.length <= 75) {
    return line;
  }

  const parts: string[] = [];
  let remaining = line;

  // Première ligne : jusqu'à 75 caractères
  parts.push(remaining.slice(0, 75));
  remaining = remaining.slice(75);

  // Lignes suivantes : 74 caractères (car précédées d'un espace de continuation)
  while (remaining.length > 0) {
    parts.push(` ${remaining.slice(0, 74)}`);
    remaining = remaining.slice(74);
  }

  return parts.join('\r\n');
}

/**
 * Construit la chaîne de lieu complète (Nom de salle + Adresse).
 */
export function buildLocationString(
  slot: IcalRoomSlot,
  commune?: IcalCommuneConfig
): string {
  const nom = slot.roomNom || 'Salle municipale';
  const parts: string[] = [nom];

  if (slot.roomAdresse) {
    parts.push(slot.roomAdresse);
  }
  const cpVille = [
    slot.roomCodePostal || commune?.codePostal || '',
    slot.roomVille || commune?.nomCommune || '',
  ]
    .filter(Boolean)
    .join(' ');
  if (cpVille) {
    parts.push(cpVille);
  }

  return parts.join(', ');
}

/**
 * Génère le bloc VEVENT pour un créneau de réservation donné.
 */
function generateVEvent(
  reservation: IcalReservation,
  slot: IcalRoomSlot,
  slotIndex: number,
  nowUtcStr: string,
  commune?: IcalCommuneConfig
): string[] {
  const uid = `publiloc-${reservation.reference}-${slot.id || slotIndex}@publiloc.fr`;
  const dtStart = formatIcalDateTime(slot.dateDebut);
  const dtEnd = formatIcalDateTime(slot.dateFin);

  const summary = `Réservation : ${reservation.titreEvenement || 'Occupation de salle'}${
    slot.roomNom ? ` (${slot.roomNom})` : ''
  }`;

  const communeLabel = commune?.nomCommune?.trim() || 'Collectivité';
  const description = [
    `Réservation municipale confirmée : ${reservation.reference}`,
    `Nature de l'événement : ${reservation.natureEvenement || 'Non spécifiée'}`,
    `Statut : ${reservation.statut === 'VALIDEE' ? 'Validée' : 'Terminée'}`,
    `${communeLabel} — Service Gestion des Salles`,
  ].join('\n');

  const location = buildLocationString(slot, commune);

  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowUtcStr}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcalText(summary)}`,
    `DESCRIPTION:${escapeIcalText(description)}`,
    `LOCATION:${escapeIcalText(location)}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'CATEGORIES:Réservation municipale,PubliLoc',
    'END:VEVENT',
  ];

  return lines.map(foldIcalLine);
}

/**
 * Génère le contenu d'un fichier .ics pour une réservation citoyenne individuelle.
 */
export function generateReservationIcal(
  reservation: IcalReservation,
  currentUserId: string,
  commune?: IcalCommuneConfig
): string {
  // 1. Contrôle d'accès RBAC usager
  validateReservationOwnership(reservation, currentUserId);

  // 2. Contrôle d'éligibilité du statut
  if (!isReservationEligibleForIcal(reservation.statut)) {
    throw new Error(
      `La réservation ${reservation.reference} au statut "${reservation.statut}" n'est pas éligible à l'export calendrier. Seules les réservations validées ou terminées peuvent être exportées.`
    );
  }

  // 3. Vérification de la présence de créneaux
  const slots = reservation.reservationRooms || [];
  if (slots.length === 0) {
    throw new Error(
      `La réservation ${reservation.reference} ne comporte aucun créneau de salle à exporter.`
    );
  }

  const nowUtcStr = formatIcalDateTime(new Date());
  const prodEntity = commune?.nomCommune?.trim()
    ? `Gestion Salles Communales ${commune.nomCommune.trim()}`
    : 'Gestion Salles Communales';

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    `PRODID:-//PubliLoc//${prodEntity}//FR`,
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcalText(`Réservation ${reservation.reference} - ${reservation.titreEvenement}`)}`,
    'X-WR-TIMEZONE:Europe/Paris',
  ];

  slots.forEach((slot, index) => {
    const veventLines = generateVEvent(reservation, slot, index, nowUtcStr, commune);
    lines.push(...veventLines);
  });

  lines.push('END:VCALENDAR');

  return lines.join('\r\n') + '\r\n';
}

/**
 * Génère le contenu d'un fichier .ics global regroupant toutes les réservations
 * éligibles (VALIDEE, TERMINEE) de l'usager connecté.
 */
export function generateAllEligibleReservationsIcal(
  reservations: IcalReservation[],
  currentUserId: string,
  commune?: IcalCommuneConfig
): string {
  if (!currentUserId) {
    throw new Error('Authentification requise pour exporter le calendrier des réservations.');
  }

  // Filtrage strict : usager connecté + statuts VALIDEE ou TERMINEE
  const eligibleReservations = reservations.filter(
    (r) => r.userId === currentUserId && isReservationEligibleForIcal(r.statut)
  );

  if (eligibleReservations.length === 0) {
    throw new Error(
      'Aucune réservation validée ou terminée éligible à l\'export calendrier n\'a été trouvée.'
    );
  }

  const nowUtcStr = formatIcalDateTime(new Date());
  const prodEntity = commune?.nomCommune?.trim()
    ? `Gestion Salles Communales ${commune.nomCommune.trim()}`
    : 'Gestion Salles Communales';

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    `PRODID:-//PubliLoc//${prodEntity}//FR`,
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Mes Réservations Communales — PubliLoc',
    'X-WR-TIMEZONE:Europe/Paris',
  ];

  let totalSlotsExported = 0;

  for (const reservation of eligibleReservations) {
    const slots = reservation.reservationRooms || [];
    slots.forEach((slot, index) => {
      const veventLines = generateVEvent(reservation, slot, index, nowUtcStr, commune);
      lines.push(...veventLines);
      totalSlotsExported++;
    });
  }

  if (totalSlotsExported === 0) {
    throw new Error(
      'Aucun créneau de salle trouvé parmi vos réservations validées ou terminées.'
    );
  }

  lines.push('END:VCALENDAR');

  return lines.join('\r\n') + '\r\n';
}

/**
 * Déclenche le téléchargement côté client du fichier .ics dans le navigateur.
 */
export function triggerIcalDownload(icalContent: string, fileName: string): void {
  const blob = new Blob([icalContent], { type: 'text/calendar;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Construit un nom de fichier normalisé pour l'export iCal.
 */
export function buildIcalFileName(type: 'reservation' | 'global', reference?: string): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  if (type === 'reservation' && reference) {
    const cleanRef = reference.toLowerCase().replace(/[^a-z0-9\-]/g, '');
    return `publiloc-reservation-${cleanRef}.ics`;
  }
  return `publiloc-mes-reservations-${dateStr}.ics`;
}
