/**
 * =============================================================================
 * Tests Unitaires : Paramétrage Communal Dynamique & Non-régression
 *
 * Vérifie que :
 * 1. Les conventions PDF utilisent dynamiquement la configuration communale
 * 2. L'export iCal utilise dynamiquement la configuration communale
 * 3. Les schémas de salles n'injectent plus de code postal/ville en dur
 * 4. Le User-Agent OSM est générique
 * 5. Aucune référence territoriale codée en dur (L'Isle-d'Abeau, 38080,
 *    21380193400010, 04 74 18 20 00, mairie-ida.fr) ne subsiste dans le code
 *    applicatif actif (hors fichiers protégés, migrations historiques et seeds démo)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { generateConventionPdf } from '../../src/backend/modules/reservations/convention-pdf.generator';
import { ReservationWithDetails } from '../../src/backend/modules/reservations/reservations.types';
import {
  buildLocationString,
  generateReservationIcal,
  IcalReservation,
} from '../../src/frontend/utils/ical-export';
import { createRoomSchema } from '../../src/backend/modules/rooms/rooms.schemas';
import { OSM_USER_AGENT } from '../../src/backend/modules/tiles/tiles.service';
import { formatShortCommuneName } from '../../src/ui/commune/CommuneConfigProvider';

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '.next', 'migrations', 'scripts'].includes(entry.name)) {
        continue;
      }
      collectSourceFiles(full, acc);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Paramétrage communal dynamique (commune_config)', () => {
  it('generateConventionPdf : utilise le nom et le SIRET transmis depuis commune_config', () => {
    const reservation: ReservationWithDetails = {
      id: 'res-dyn-1',
      reference: 'RES-2026-DYN01',
      user_id: 'user-1',
      titre_evenement: 'Réunion Associative',
      nature_evenement: 'REUNION',
      nombre_personnes_attendu: 40,
      statut: 'VALIDEE',
      date_expiration_option: null,
      motif_refus: null,
      motif_annulation: null,
      montant_total_ht_centimes: 10000,
      montant_total_ttc_centimes: 12000,
      caution_totale_centimes: 50000,
      statut_paiement: 'SOLDE_REGLE',
      statut_caution: 'RECUE_VALIDE',
      attestation_assurance_doc_id: null,
      date_demande: new Date('2026-04-01T10:00:00Z'),
      date_decision: new Date('2026-04-02T14:00:00Z'),
      decision_par_user_id: 'manager-1',
      created_at: new Date('2026-04-01T10:00:00Z'),
      updated_at: new Date('2026-04-02T14:00:00Z'),
      demandeur: {
        email: 'usager@example.fr',
        nom: 'Durand',
        prenom: 'Claire',
        telephone: '06 00 00 00 00',
        profile_type: 'PARTICULIER_RESIDENT',
        organisation_nom: null,
        ville: 'Testville',
        code_postal: '69002',
      },
      rooms: [],
      equipments: [],
    };

    const pdfWithCommune = generateConventionPdf(reservation, {
      nomCommune: 'Commune de Testville',
      siret: '12345678900014',
    }).toString('latin1');

    assert.ok(pdfWithCommune.includes('COMMUNE DE TESTVILLE'));
    assert.ok(pdfWithCommune.includes('SIRET : 12345678900014'));
    assert.ok(!pdfWithCommune.includes('ISLE-D'));

    const pdfWithoutCommune = generateConventionPdf(reservation).toString('latin1');
    assert.ok(pdfWithoutCommune.includes('COLLECTIVITE TERRITORIALE'));
    assert.ok(!pdfWithoutCommune.includes('ISLE-D'));
  });

  it('export iCal : utilise les informations de commune transmises sans repli codé en dur', () => {
    const reservation: IcalReservation = {
      id: 'res-ical-1',
      reference: 'RES-2026-IC01',
      userId: 'user-42',
      titreEvenement: 'Atelier Citoyen',
      statut: 'VALIDEE',
      reservationRooms: [
        {
          id: 'slot-1',
          roomNom: 'Salle des Fêtes',
          dateDebut: '2026-10-10T08:00:00.000Z',
          dateFin: '2026-10-10T12:00:00.000Z',
        },
      ],
    };

    const ics = generateReservationIcal(reservation, 'user-42', {
      nomCommune: 'Ville de Clairmont',
      codePostal: '63000',
    });

    assert.ok(ics.includes('PRODID:-//PubliLoc//Gestion Salles Communales Ville de Clairmont//FR'));
    assert.ok(ics.replace(/\r\n /g, '').includes('63000 Ville de Clairmont'));
    assert.ok(!ics.includes('38080'));
    assert.ok(!ics.includes('Isle-d'));

    assert.strictEqual(
      buildLocationString(reservation.reservationRooms[0], {
        nomCommune: 'Clairmont',
        codePostal: '63000',
      }),
      'Salle des Fêtes, 63000 Clairmont',
    );
  });

  it('createRoomSchema : ne force pas un code postal ou une ville codés en dur', () => {
    const parsed = createRoomSchema.parse({
      code: 'SALLE_DYN',
      nom: 'Salle Dynamique',
      adresse: '1 Place de la Mairie',
      surface_m2: 120,
      capacite_assise: 80,
    });

    assert.strictEqual(parsed.code_postal, undefined);
    assert.strictEqual(parsed.ville, undefined);
  });

  it('OSM_USER_AGENT et formatShortCommuneName : neutres et dynamiques', () => {
    assert.ok(!/isle[- ]?d['’]?abeau/i.test(OSM_USER_AGENT));
    assert.strictEqual(formatShortCommuneName('Ville de Clairmont'), 'Clairmont');
    assert.strictEqual(formatShortCommuneName('Mairie de Valmont'), 'Valmont');
    assert.strictEqual(formatShortCommuneName("Commune d'Annecy"), 'Annecy');
    assert.strictEqual(formatShortCommuneName('Lyon'), 'Lyon');
  });

  it('garde-fou statique : aucune référence territoriale codée en dur dans app/ et src/ actifs', () => {
    const root = process.cwd();
    const files = [
      ...collectSourceFiles(path.join(root, 'app')),
      ...collectSourceFiles(path.join(root, 'src')),
    ];

    const ignoredRelativePaths = new Set([
      'app/layout.tsx', // Fichier App Router par défaut protégé
      'src/backend/modules/auth/quick-login.config.ts', // Comptes démo hors production
    ]);

    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: "L'Isle-d'Abeau", regex: /isle[- ]d['’\- ]?abeau/i },
      { label: 'Code postal 38080', regex: /\b38080\b/ },
      { label: 'SIRET 21380193400010', regex: /21380193400010/ },
      { label: 'Téléphone 04 74 18 20 00', regex: /04\s*74\s*18\s*20\s*00/ },
      { label: 'Domaine mairie-ida.fr', regex: /mairie-ida\.fr/i },
    ];

    const violations: string[] = [];

    for (const file of files) {
      const rel = path.relative(root, file).replace(/\\/g, '/');
      if (ignoredRelativePaths.has(rel)) continue;

      const content = fs.readFileSync(file, 'utf8');
      for (const { label, regex } of forbiddenPatterns) {
        if (regex.test(content)) {
          violations.push(`${rel} contient encore « ${label} »`);
        }
      }
    }

    assert.deepStrictEqual(
      violations,
      [],
      `Références communales codées en dur détectées :\n${violations.join('\n')}`,
    );
  });
});
