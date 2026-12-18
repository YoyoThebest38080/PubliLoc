/**
 * =============================================================================
 * PubliLoc — Générateur de Convention PDF
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Génération déterministe d'un fichier PDF minimal conforme à la norme PDF 1.4,
 * sans dépendance externe lourde ni moteur de rendu graphique tiers.
 * =============================================================================
 */

import { ReservationWithDetails } from './reservations.types';

export interface ConventionCommuneInfo {
  nomCommune?: string;
  codePostal?: string;
  adresse?: string;
  siret?: string;
  telephone?: string;
  emailContact?: string;
}

function sanitizeForPdf(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // conversion des accents pour affichage universel Type1 Helvetica
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatDateFr(date: Date | string | null | undefined): string {
  if (!date) return 'Non renseignee';
  try {
    const d = new Date(date);
    if (isNaN(d.getTime())) return 'Date invalide';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return String(date);
  }
}

function formatCents(cents: number | null | undefined): string {
  const val = (cents ?? 0) / 100;
  return `${val.toFixed(2)} EUR`;
}

/**
 * Génère le flux binaire d'un document PDF A4 récapitulant les informations
 * officielles de la convention d'occupation temporaire validée.
 */
export function generateConventionPdf(
  reservation: ReservationWithDetails,
  commune?: ConventionCommuneInfo,
): Buffer {
  const streamLines: string[] = [];

  // Bannière d'en-tête (fond bleu pastel, liseré bleu institutionnel)
  streamLines.push('0.94 0.96 0.98 rg 45 745 505 60 re f');
  streamLines.push('0.15 0.35 0.65 RG 1.5 w 45 745 505 60 re s');

  const headerCommuneTitle = (
    commune?.nomCommune?.trim() || 'COLLECTIVITE TERRITORIALE'
  ).toUpperCase();
  const refLine = commune?.siret?.trim()
    ? `Reference convention : CONV-${reservation.reference} | SIRET : ${commune.siret.trim()}`
    : `Reference convention : CONV-${reservation.reference}`;

  // Titres institutionnels
  streamLines.push(
    `BT /F1 13 Tf 0.1 0.25 0.55 rg 60 782 Td (${sanitizeForPdf(headerCommuneTitle)}) Tj ET`,
  );
  streamLines.push(
    `BT /F1 10.5 Tf 0.15 0.25 0.45 rg 60 766 Td (${sanitizeForPdf(
      "CONVENTION D'OCCUPATION TEMPORAIRE DE SALLE MUNICIPALE",
    )}) Tj ET`,
  );
  streamLines.push(`BT /F2 8.5 Tf 0.3 0.35 0.4 rg 60 752 Td (${sanitizeForPdf(refLine)}) Tj ET`);

  let y = 720;

  const addSectionTitle = (title: string) => {
    y -= 14;
    streamLines.push(`0.15 0.35 0.65 RG 0.8 w 45 ${y - 3} m 550 ${y - 3} l S`);
    streamLines.push(`BT /F1 10.5 Tf 0.15 0.3 0.6 rg 45 ${y} Td (${sanitizeForPdf(title)}) Tj ET`);
    y -= 16;
  };

  const addField = (label: string, value: string | number | null | undefined) => {
    streamLines.push(
      `BT /F1 9 Tf 0.25 0.25 0.25 rg 55 ${y} Td (${sanitizeForPdf(`${label} :`)}) Tj ET`,
    );
    streamLines.push(
      `BT /F2 9 Tf 0.1 0.1 0.1 rg 210 ${y} Td (${sanitizeForPdf(String(value ?? ''))}) Tj ET`,
    );
    y -= 14;
  };

  // 1. Informations de réservation
  addSectionTitle('1. INFORMATIONS GENERALES DE LA RESERVATION');
  addField('Reference de reservation', reservation.reference);
  addField("Titre de l'evenement", reservation.titre_evenement || 'Non precise');
  addField("Nature de l'evenement", reservation.nature_evenement || 'AUTRE');
  addField(
    'Nombre de personnes attendu',
    reservation.nombre_personnes_attendu
      ? String(reservation.nombre_personnes_attendu)
      : 'Non renseigne',
  );
  addField('Date de demande initiale', formatDateFr(reservation.date_demande));
  addField('Date de validation officielle', formatDateFr(reservation.date_decision || new Date()));
  addField('Statut administratif', reservation.statut || 'VALIDEE');

  // 2. Identification du demandeur
  addSectionTitle('2. BENEFICIAIRE (DEMANDEUR)');
  const demandeurNomComplet =
    `${reservation.demandeur?.prenom || ''} ${reservation.demandeur?.nom || ''}`.trim() ||
    'Identite non renseignee';
  addField('Nom et prenom', demandeurNomComplet);
  if (reservation.demandeur?.organisation_nom) {
    addField('Organisme / Structure', reservation.demandeur.organisation_nom);
  }
  addField('Type de profil', reservation.demandeur?.profile_type || 'CITOYEN');
  addField('Adresse courriel', reservation.demandeur?.email || 'Non renseignee');
  addField('Telephone de contact', reservation.demandeur?.telephone || 'Non renseigne');
  if (reservation.demandeur?.ville) {
    addField(
      'Commune de residence',
      `${reservation.demandeur?.code_postal || ''} ${reservation.demandeur.ville}`.trim(),
    );
  }

  // 3. Salles et créneaux
  addSectionTitle('3. SALLES ET CRENEAUX ATTRIBUES');
  if (reservation.rooms && reservation.rooms.length > 0) {
    reservation.rooms.forEach((room, index) => {
      const roomNom = room.room_nom || room.room_code || `Salle #${index + 1}`;
      addField(`Salle ${index + 1}`, roomNom);
      addField(
        'Creneau reserve',
        `Du ${formatDateFr(room.date_debut)} au ${formatDateFr(room.date_fin)}`,
      );
      addField('Tarif creneau TTC', formatCents(room.prix_ttc_centimes));
      if (room.caution_centimes) {
        addField('Caution associee', formatCents(room.caution_centimes));
      }
    });
  } else {
    addField('Salle', 'Aucun creneau specifie');
  }

  // Équipements réservés (si applicables)
  if (reservation.equipments && reservation.equipments.length > 0) {
    reservation.equipments.forEach((eq, index) => {
      addField(
        `Equipement ${index + 1}`,
        `${eq.equipment_nom || 'Materiel'} (Qte : ${eq.quantite}) - ${formatCents(eq.prix_total_ttc_centimes)}`,
      );
    });
  }

  // 4. Conditions financières
  addSectionTitle('4. CONDITIONS FINANCIERES ET CAUTION');
  addField('Montant total HT', formatCents(reservation.montant_total_ht_centimes));
  addField('Montant total TTC', formatCents(reservation.montant_total_ttc_centimes));
  addField('Depot de garantie (Caution)', formatCents(reservation.caution_totale_centimes));
  addField('Statut du reglement', reservation.statut_paiement || 'EN_ATTENTE');
  addField('Statut de la caution', reservation.statut_caution || 'NON_DEPOSEE');

  // 5. Dispositions légales et engagements
  addSectionTitle('5. ENGAGEMENTS ET DISPOSITIONS REGLEMENTAIRES');
  streamLines.push(
    `BT /F2 8 Tf 0.25 0.25 0.25 rg 45 ${y} Td (${sanitizeForPdf(
      "La presente convention constitue le titre formel d'autorisation d'occupation temporaire des locaux communaux.",
    )}) Tj ET`,
  );
  y -= 11;
  streamLines.push(
    `BT /F2 8 Tf 0.25 0.25 0.25 rg 45 ${y} Td (${sanitizeForPdf(
      "Le demandeur atteste avoir pris connaissance du reglement interieur et s'engage a restituer les lieux en parfait etat.",
    )}) Tj ET`,
  );
  y -= 11;
  streamLines.push(
    `BT /F2 8 Tf 0.25 0.25 0.25 rg 45 ${y} Td (${sanitizeForPdf(
      "En cas d'annulation ou de degradation, les dispositions tarifaires et retenues de caution s'appliqueront de plein droit.",
    )}) Tj ET`,
  );
  y -= 22;

  // Pied de page / Signature électronique
  streamLines.push(`0.8 0.8 0.8 RG 0.5 w 45 ${y} m 550 ${y} l S`);
  y -= 12;
  streamLines.push(
    `BT /F1 8.5 Tf 0.15 0.3 0.6 rg 45 ${y} Td (${sanitizeForPdf(
      `PubliLoc - Plateforme municipale de reservation | Document certifie le ${new Date().toLocaleDateString('fr-FR')}`,
    )}) Tj ET`,
  );
  streamLines.push(
    `BT /F2 8 Tf 0.4 0.4 0.4 rg 410 ${y} Td (${sanitizeForPdf(
      `Convention CONV-${reservation.reference}`,
    )}) Tj ET`,
  );

  // Construction de la structure PDF 1.4
  const streamBody = streamLines.join('\n');
  const streamLength = Buffer.byteLength(streamBody, 'latin1');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n`,
    `4 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
  ];

  let body = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'latin1');
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (const off of offsets) {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(body + xref + trailer, 'latin1');
}
