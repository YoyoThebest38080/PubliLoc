/**
 * =============================================================================
 * Tests Unitaires : generateConventionPdf
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérifie la validité du format PDF généré pour la convention :
 * - En-tête PDF 1.4 conforme
 * - Présence de la table xref et du marqueur EOF
 * - Présence des informations de réservation et mentions institutionnelles
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { generateConventionPdf } from '../../src/backend/modules/reservations/convention-pdf.generator';
import { ReservationWithDetails } from '../../src/backend/modules/reservations/reservations.types';

describe('generateConventionPdf Unit Tests', () => {
  const sampleReservation: ReservationWithDetails = {
    id: 'res-pdf-test-1',
    reference: 'RES-2026-PDF01',
    user_id: 'user-1',
    titre_evenement: 'Spectacle Musical de Printemps',
    nature_evenement: 'SPECTACLE',
    nombre_personnes_attendu: 150,
    statut: 'VALIDEE',
    date_expiration_option: null,
    motif_refus: null,
    motif_annulation: null,
    montant_total_ht_centimes: 35000,
    montant_total_ttc_centimes: 42000,
    caution_totale_centimes: 100000,
    statut_paiement: 'SOLDE_REGLE',
    statut_caution: 'RECUE_VALIDE',
    attestation_assurance_doc_id: 'doc-assurance-1',
    date_demande: new Date('2026-03-01T10:00:00Z'),
    date_decision: new Date('2026-03-05T14:30:00Z'),
    decision_par_user_id: 'manager-1',
    created_at: new Date('2026-03-01T10:00:00Z'),
    updated_at: new Date('2026-03-05T14:30:00Z'),
    demandeur: {
      email: 'assoc.musique@isle-dabeau.fr',
      nom: 'Martin',
      prenom: 'Sophie',
      telephone: '04 74 18 20 00',
      profile_type: 'ASSOCIATION_COMMUNALE',
      organisation_nom: 'Harmonie Municipale',
      ville: "L'Isle-d'Abeau",
      code_postal: '38080',
    },
    rooms: [
      {
        id: 'slot-1',
        reservation_id: 'res-pdf-test-1',
        room_id: 'room-1',
        room_nom: 'Salle Polyvalente des Nymphéas',
        room_code: 'NYMPHEAS',
        date_debut: new Date('2026-05-15T08:00:00Z'),
        date_fin: new Date('2026-05-15T23:00:00Z'),
        tariff_id: 'tariff-1',
        prix_ttc_centimes: 42000,
        caution_centimes: 100000,
        statut_creneau: 'CONFIRME',
        created_at: new Date('2026-03-01T10:00:00Z'),
      },
    ],
    equipments: [
      {
        id: 'eq-slot-1',
        reservation_id: 'res-pdf-test-1',
        equipment_id: 'eq-1',
        equipment_nom: 'Vidéoprojecteur HD',
        quantite: 1,
        date_debut: new Date('2026-05-15T08:00:00Z'),
        date_fin: new Date('2026-05-15T23:00:00Z'),
        tariff_id: 'tariff-eq-1',
        prix_unitaire_ttc_centimes: 0,
        prix_total_ttc_centimes: 0,
        statut_preparation: 'PREPARE',
        created_at: new Date('2026-03-01T10:00:00Z'),
      },
    ],
  };

  it('génère un Buffer PDF valide débutant par %PDF-1.4 et se terminant par %%EOF', () => {
    const pdf = generateConventionPdf(sampleReservation);

    assert.ok(Buffer.isBuffer(pdf), 'Le résultat doit être un Buffer');
    assert.ok(pdf.length > 500, 'Le PDF doit contenir un volume de données significatif');

    const str = pdf.toString('latin1');
    assert.ok(str.startsWith('%PDF-1.4'), 'Le document doit débuter par le header %PDF-1.4');
    assert.ok(str.trimEnd().endsWith('%%EOF'), 'Le document doit se terminer par %%EOF');
    assert.ok(str.includes('xref'), 'Le document doit comporter la table des références croisées');
    assert.ok(str.includes('/Type /Catalog'), 'Le document doit comporter le catalogue racine');
    assert.ok(str.includes('/Type /Page'), 'Le document doit comporter au moins une page');
  });

  it('inclut les informations essentielles de la convention et de la réservation', () => {
    const pdf = generateConventionPdf(sampleReservation);
    const str = pdf.toString('latin1');

    assert.ok(str.includes('CONV-RES-2026-PDF01'), 'Doit inclure la référence de convention');
    assert.ok(str.includes('RES-2026-PDF01'), 'Doit inclure la référence de réservation');
    assert.ok(str.includes('Harmonie Municipale'), 'Doit inclure le nom de l organisation');
    assert.ok(str.includes('Martin'), 'Doit inclure le nom du demandeur');
    assert.ok(str.includes('350.00 EUR'), 'Doit inclure le montant HT');
    assert.ok(str.includes('420.00 EUR'), 'Doit inclure le montant TTC');
    assert.ok(str.includes('1000.00 EUR'), 'Doit inclure la caution');
    assert.ok(
      str.includes('Spectacle Musical de Printemps'),
      'Doit inclure le titre de l evenement',
    );
    assert.ok(str.includes('Salle Polyvalente des Nympheas'), 'Doit inclure le nom de la salle');
  });
});
