/**
 * =============================================================================
 * PubliLoc — Utilitaires d'export CSV pour le Tableau de Bord Administrateur
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Étape 15 (Complément Export CSV / Excel natif)
 *
 * Fonctionnalités :
 * 1. Échappement et encodage conforme RFC 4180 (gestion des virgules, points-virgules,
 *    guillemets doublés et sauts de ligne)
 * 2. Protection contre l'injection de formules CSV (=, +, -, @)
 * 3. Encodage UTF-8 avec Byte Order Mark (BOM \uFEFF) pour compatibilité native Excel/LibreOffice
 * 4. Séparateur point-virgule (;) adapté aux locales francophones
 * 5. Génération unitaire des 3 jeux de données :
 *    - Taux d'occupation par salle (GET /api/rooms/occupation)
 *    - Recettes et ventilation des revenus par salle (GET /api/reservations/revenus)
 *    - Palmarès et top des réservations (GET /api/rooms/top-reserved)
 * 6. Génération d'un rapport consolidé combiné pour transmission municipale / comptable
 * =============================================================================
 */

import {
  RoomsOccupationResponse,
  TopReservedRoomsResponse,
} from '@/src/backend/modules/rooms/rooms.types';
import { ReservationsRevenusResponse } from '@/src/backend/modules/reservations/reservations.types';

export const CSV_DELIMITER = ';';
export const UTF8_BOM = '\uFEFF';

export interface CsvExportOptions {
  periodLabel?: string;
  generatedAt?: string | Date;
}

/**
 * Échappe une valeur brute pour inclusion dans une cellule CSV conforme RFC 4180.
 * Double les guillemets et entoure de guillemets si la valeur contient le délimiteur,
 * des guillemets, ou un saut de ligne.
 * Neutralise également les risques d'injection de formule Excel (=, +, -, @).
 */
export function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  let str = String(value);

  // Protection contre l'injection de formule dans les tableurs
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // Si la chaîne contient des guillemets, le séparateur, ou des retours chariot
  if (
    str.includes('"') ||
    str.includes(CSV_DELIMITER) ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Formate un montant en centimes d'euros au format monétaire français (ex: 28000 -> "280,00 €").
 */
export function formatAmountEuros(centimes: number): string {
  if (isNaN(centimes)) return '0,00 €';
  const euros = centimes / 100;
  return `${euros.toFixed(2).replace('.', ',')} €`;
}

/**
 * Formate un ratio de pourcentage au format français avec 2 décimales (ex: 12.5 -> "12,50 %").
 */
export function formatPercentage(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || isNaN(rate)) {
    return 'N/A';
  }
  return `${Number(rate).toFixed(2).replace('.', ',')} %`;
}

/**
 * Formate une date ISO en chaîne lisible française JJ/MM/AAAA.
 */
function formatDateFr(isoDate: string | Date): string {
  try {
    const d = typeof isoDate === 'string' ? new Date(isoDate) : isoDate;
    if (isNaN(d.getTime())) return String(isoDate);
    return d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return String(isoDate);
  }
}

/**
 * Génère le fichier CSV pour les taux d'occupation des salles municipales.
 */
export function generateOccupationCsv(
  data: RoomsOccupationResponse,
  options?: CsvExportOptions,
): string {
  const period =
    options?.periodLabel ?? `Du ${formatDateFr(data.dateDebut)} au ${formatDateFr(data.dateFin)}`;
  const dateExport = formatDateFr(options?.generatedAt ?? new Date());

  const lines: string[] = [
    // Bloc d'en-tête de métadonnées
    `Rapport${CSV_DELIMITER}Taux d'occupation des salles communales`,
    `Période d'analyse${CSV_DELIMITER}${escapeCsvValue(period)}`,
    `Date d'export${CSV_DELIMITER}${dateExport}`,
    `Nombre de salles actives${CSV_DELIMITER}${data.sallesCount}`,
    `Total heures de la période${CSV_DELIMITER}${data.totalHeuresPeriode} h`,
    `Taux d'occupation moyen communal${CSV_DELIMITER}${formatPercentage(data.tauxOccupationMoyen)}`,
    '',
    // En-têtes du tableau
    [
      'Code',
      'Nom de la salle',
      'Capacité assise',
      'Capacité debout',
      'Créneaux occupés',
      'Heures occupées (h)',
      'Heures disponibles (h)',
      "Taux d'occupation",
    ].join(CSV_DELIMITER),
  ];

  // Lignes de données
  for (const salle of data.salles) {
    const row = [
      escapeCsvValue(salle.roomCode),
      escapeCsvValue(salle.roomNom),
      salle.capaciteAssise,
      salle.capaciteDebout,
      salle.creneauxOccupesCount,
      salle.heuresOccupees,
      salle.heuresDisponibles,
      formatPercentage(salle.tauxOccupation),
    ];
    lines.push(row.join(CSV_DELIMITER));
  }

  return lines.join('\r\n');
}

/**
 * Génère le fichier CSV pour les recettes et revenus financiers des réservations.
 */
export function generateRevenusCsv(
  data: ReservationsRevenusResponse,
  options?: CsvExportOptions,
): string {
  const period =
    options?.periodLabel ?? `Du ${formatDateFr(data.dateDebut)} au ${formatDateFr(data.dateFin)}`;
  const dateExport = formatDateFr(options?.generatedAt ?? new Date());
  const prevPeriod = `Du ${formatDateFr(data.dateDebutPrecedente)} au ${formatDateFr(data.dateFinPrecedente)}`;

  const lines: string[] = [
    // Bloc d'en-tête de métadonnées
    `Rapport${CSV_DELIMITER}Recettes financières des réservations de salles`,
    `Période d'analyse${CSV_DELIMITER}${escapeCsvValue(period)}`,
    `Date d'export${CSV_DELIMITER}${dateExport}`,
    `Total encaissé TTC${CSV_DELIMITER}${formatAmountEuros(data.totalEncaisseTtcCentimes)}`,
    `Période de comparaison${CSV_DELIMITER}${escapeCsvValue(prevPeriod)}`,
    `Total période précédente TTC${CSV_DELIMITER}${formatAmountEuros(data.totalEncaissePrecedentTtcCentimes)}`,
    `Tendance période précédente${CSV_DELIMITER}${formatPercentage(data.tendancePourcentage)}`,
    `Nombre de réservations payées${CSV_DELIMITER}${data.reservationsPayeesCount}`,
    '',
    // En-têtes du tableau
    [
      'Code',
      'Nom de la salle',
      'Réservations payées',
      'Recettes TTC (€)',
      'Part des recettes',
    ].join(CSV_DELIMITER),
  ];

  // Lignes de données
  for (const salle of data.repartitionParSalle) {
    const row = [
      escapeCsvValue(salle.roomCode),
      escapeCsvValue(salle.roomNom),
      salle.reservationsPayeesCount,
      formatAmountEuros(salle.montantTotalTtcCentimes),
      formatPercentage(salle.partPourcentage),
    ];
    lines.push(row.join(CSV_DELIMITER));
  }

  return lines.join('\r\n');
}

/**
 * Génère le fichier CSV pour le palmarès / top des salles les plus réservées.
 */
export function generateTopRoomsCsv(
  data: TopReservedRoomsResponse,
  options?: CsvExportOptions,
): string {
  const period =
    options?.periodLabel ?? `Du ${formatDateFr(data.dateDebut)} au ${formatDateFr(data.dateFin)}`;
  const dateExport = formatDateFr(options?.generatedAt ?? new Date());

  const lines: string[] = [
    // Bloc d'en-tête de métadonnées
    `Rapport${CSV_DELIMITER}Classement des salles les plus réservées (Top Salles)`,
    `Période d'analyse${CSV_DELIMITER}${escapeCsvValue(period)}`,
    `Date d'export${CSV_DELIMITER}${dateExport}`,
    `Total salles actives recensées${CSV_DELIMITER}${data.totalSallesActives}`,
    '',
    // En-têtes du tableau
    [
      'Rang',
      'Code',
      'Nom de la salle',
      'Surface (m²)',
      'Capacité assise',
      'Capacité debout',
      'Réservations enregistrées',
      "Créneaux d'occupation",
    ].join(CSV_DELIMITER),
  ];

  const sallesToExport =
    data.allSalles && data.allSalles.length > 0 ? data.allSalles : data.topSalles;

  sallesToExport.forEach((salle, index) => {
    const rank = index + 1;
    const row = [
      `#${rank}`,
      escapeCsvValue(salle.roomCode),
      escapeCsvValue(salle.roomNom),
      salle.surfaceM2,
      salle.capaciteAssise,
      salle.capaciteDebout,
      salle.reservationsCount,
      salle.creneauxCount,
    ];
    lines.push(row.join(CSV_DELIMITER));
  });

  return lines.join('\r\n');
}

/**
 * Génère un rapport de synthèse complet consolidé regroupant les 3 sections
 * (Occupation, Revenus financiers et Palmarès top réservations).
 * Idéal pour transmission au conseil municipal ou audit de fin d'exercice.
 */
export function generateCombinedDashboardCsv(
  occupation: RoomsOccupationResponse,
  revenus: ReservationsRevenusResponse,
  top: TopReservedRoomsResponse,
  options?: CsvExportOptions,
): string {
  const period =
    options?.periodLabel ??
    `Du ${formatDateFr(occupation.dateDebut)} au ${formatDateFr(occupation.dateFin)}`;
  const dateExport = formatDateFr(options?.generatedAt ?? new Date());

  const sections: string[] = [
    // Titre Général du Rapport
    `RÉPUBLIQUE FRANÇAISE${CSV_DELIMITER}PUBLILOC — GESTION DU PATRIMOINE COMMUNAL`,
    `RAPPORT DE SYNTHÈSE DU TABLEAU DE BORD ADMINISTRATEUR`,
    `Période analysée${CSV_DELIMITER}${escapeCsvValue(period)}`,
    `Date de génération${CSV_DELIMITER}${dateExport}`,
    `Destinataire${CSV_DELIMITER}Direction Générale des Services / Conseil Municipal`,
    '',
    '========================================================================================',
    `1. TAUX D'OCCUPATION DES SALLES MUNICIPALES`,
    '========================================================================================',
    generateOccupationCsv(occupation, options),
    '',
    '========================================================================================',
    `2. RECETTES ET REVENUS FINANCIERS DES RÉSERVATIONS`,
    '========================================================================================',
    generateRevenusCsv(revenus, options),
    '',
    '========================================================================================',
    `3. PALMARÈS ET TOP DES SALLES LES PLUS RÉSERVÉES`,
    '========================================================================================',
    generateTopRoomsCsv(top, options),
  ];

  return sections.join('\r\n');
}

/**
 * Déclenche le téléchargement côté client d'un fichier CSV encodé en UTF-8 avec BOM.
 */
export function triggerCsvDownload(csvContent: string, fileName: string): void {
  // Ajoute le BOM UTF-8 (\uFEFF) pour garantir une ouverture parfaite sous Excel / LibreOffice
  const contentWithBom = `${UTF8_BOM}${csvContent}`;
  const blob = new Blob([contentWithBom], { type: 'text/csv;charset=utf-8;' });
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
 * Génère un nom de fichier horodaté et standardisé pour l'export.
 */
export function buildExportFileName(prefix: string, periodLabel?: string): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  const cleanPeriod = (periodLabel || 'periode')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `publiloc-${prefix}-${cleanPeriod}-${dateStr}.csv`;
}
