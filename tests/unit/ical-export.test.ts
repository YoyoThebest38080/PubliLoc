/**
 * =============================================================================
 * Tests Unitaires : Export iCalendar (.ics) des Réservations Citoyennes
 *
 * Couverture complète :
 * 1. Structure iCalendar RFC 5545 valide (en-têtes VCALENDAR, blocs VEVENT)
 * 2. Horodatages UTC (DTSTART, DTEND, DTSTAMP au format YYYYMMDDTHHMMSSZ)
 * 3. Échappement des caractères spéciaux (virgules, points-virgules, antislashs, sauts de ligne)
 * 4. Pliage des lignes longues (Line folding <= 75 octets)
 * 5. Présence du nom de la salle et de l'adresse communale dans LOCATION
 * 6. Périmètre strict des statuts éligibles (VALIDEE, TERMINEE autorisés ; autres rejetés)
 * 7. Contrôle d'accès RBAC usager (rejet des réservations d'un tiers)
 * 8. Export global multi-réservations éligibles
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  formatIcalDateTime,
  escapeIcalText,
  foldIcalLine,
  buildLocationString,
  isReservationEligibleForIcal,
  validateReservationOwnership,
  generateReservationIcal,
  generateAllEligibleReservationsIcal,
  buildIcalFileName,
  IcalReservation,
} from '../../src/frontend/utils/ical-export';

describe('iCalendar Export Unit Tests (RFC 5545)', () => {
  const currentUserId = 'user-citoyen-123';
  const otherUserId = 'user-hacker-999';

  const validReservation: IcalReservation = {
    id: 'res-uuid-1',
    reference: 'RES-2026-0042',
    userId: currentUserId,
    titreEvenement: 'Assemblée Générale Annuelle, Section Sportive',
    natureEvenement: 'REUNION',
    statut: 'VALIDEE',
    reservationRooms: [
      {
        id: 'slot-uuid-1',
        roomId: 'room-uuid-1',
        roomNom: 'Salle Polyvalente "Le Manège"',
        roomAdresse: '12 Avenue des Lilas',
        roomCodePostal: '38080',
        roomVille: "L'Isle-d'Abeau",
        dateDebut: '2026-10-15T09:00:00.000Z',
        dateFin: '2026-10-15T18:00:00.000Z',
      },
    ],
  };

  describe('1. Formatage des dates et horodatages UTC', () => {
    it('devrait convertir une chaîne ISO en horodatage UTC YYYYMMDDTHHMMSSZ', () => {
      const utcStr = formatIcalDateTime('2026-10-15T09:30:00.000Z');
      assert.strictEqual(utcStr, '20261015T093000Z');
    });

    it('devrait convertir un objet Date JavaScript en horodatage UTC YYYYMMDDTHHMMSSZ', () => {
      const d = new Date(Date.UTC(2026, 11, 31, 23, 59, 59));
      const utcStr = formatIcalDateTime(d);
      assert.strictEqual(utcStr, '20261231T235959Z');
    });

    it('devrait lever une erreur si la date est invalide', () => {
      assert.throws(() => {
        formatIcalDateTime('date-invalide');
      }, /Date invalide/);
    });
  });

  describe('2. Échappement de texte et pliage de lignes (RFC 5545)', () => {
    it('devrait échapper les virgules, points-virgules, antislashs et sauts de ligne', () => {
      const input = 'Texte avec, virgule; point-virgule\\ antislash\net saut de ligne';
      const escaped = escapeIcalText(input);
      assert.strictEqual(
        escaped,
        'Texte avec\\, virgule\\; point-virgule\\\\ antislash\\net saut de ligne',
      );
    });

    it('devrait replier (line fold) les lignes dépassant 75 octets avec CRLF + espace', () => {
      const longLine =
        'SUMMARY:Ceci est une description exceptionnellement longue qui dépasse largement la limite autorisée par le standard RFC 5545';
      const folded = foldIcalLine(longLine);

      assert.ok(folded.includes('\r\n '));
      const lines = folded.split('\r\n');
      assert.ok(lines[0].length <= 75);
      assert.ok(lines[1].startsWith(' '));
    });

    it('ne devrait pas replier les lignes courtes (<= 75 octets)', () => {
      const shortLine = 'SUMMARY:Réunion municipale';
      assert.strictEqual(foldIcalLine(shortLine), shortLine);
    });
  });

  describe('3. Construction du lieu (Nom de la salle et adresse)', () => {
    it("devrait combiner le nom de la salle, l'adresse, le code postal et la ville", () => {
      const location = buildLocationString(validReservation.reservationRooms[0]);
      assert.strictEqual(
        location,
        'Salle Polyvalente "Le Manège", 12 Avenue des Lilas, 38080 L\'Isle-d\'Abeau',
      );
    });

    it("devrait gérer l'absence d'adresse détaillée avec repli sur la configuration communale transmise", () => {
      const location = buildLocationString(
        {
          roomNom: 'Salle du Conseil',
          dateDebut: '2026-10-15T09:00:00.000Z',
          dateFin: '2026-10-15T12:00:00.000Z',
        },
        { codePostal: '69001', nomCommune: 'Ville de Lyon' },
      );
      assert.strictEqual(location, 'Salle du Conseil, 69001 Ville de Lyon');

      const locationWithoutCommune = buildLocationString({
        roomNom: 'Salle du Conseil',
        dateDebut: '2026-10-15T09:00:00.000Z',
        dateFin: '2026-10-15T12:00:00.000Z',
      });
      assert.strictEqual(locationWithoutCommune, 'Salle du Conseil');
    });
  });

  describe('4. Périmètre strict des statuts éligibles', () => {
    it('devrait autoriser le statut VALIDEE', () => {
      assert.strictEqual(isReservationEligibleForIcal('VALIDEE'), true);
    });

    it('devrait autoriser le statut TERMINEE', () => {
      assert.strictEqual(isReservationEligibleForIcal('TERMINEE'), true);
    });

    it('devrait exclure formellement tous les autres statuts', () => {
      const nonEligibleStatuses = [
        'BROUILLON',
        'EN_ATTENTE_INSTRUCTION',
        'REFUSEE',
        'ANNULEE_USAGER',
        'ANNULEE_ADMIN',
        'OPTION_EXPIREE',
        'EN_ATTENTE_PAIEMENT',
      ];

      for (const st of nonEligibleStatuses) {
        assert.strictEqual(
          isReservationEligibleForIcal(st),
          false,
          `Le statut ${st} ne doit pas être éligible à l'export iCal`,
        );
      }
    });

    it('devrait refuser de générer un fichier .ics pour une réservation non éligible', () => {
      const unconfirmedReservation: IcalReservation = {
        ...validReservation,
        statut: 'EN_ATTENTE_INSTRUCTION',
      };

      assert.throws(() => {
        generateReservationIcal(unconfirmedReservation, currentUserId);
      }, /n'est pas éligible à l'export calendrier/);
    });
  });

  describe("5. Contrôle d'accès RBAC et étanchéité des données usager", () => {
    it("devrait autoriser l'usager propriétaire de la réservation", () => {
      assert.doesNotThrow(() => {
        validateReservationOwnership(validReservation, currentUserId);
      });
    });

    it("devrait rejeter une tentative d'export d'une réservation appartenant à un tiers", () => {
      assert.throws(() => {
        validateReservationOwnership(validReservation, otherUserId);
      }, /Accès refusé : la réservation RES-2026-0042 n'appartient pas à l'usager authentifié/);
    });

    it("devrait rejeter un export si aucun identifiant usager n'est fourni", () => {
      assert.throws(() => {
        validateReservationOwnership(validReservation, '');
      }, /Accès refusé/);
    });
  });

  describe("6. Génération complète d'un fichier .ics individuel", () => {
    it('devrait produire un document iCalendar conforme RFC 5545 avec toutes les métadonnées requises', () => {
      const ics = generateReservationIcal(validReservation, currentUserId, {
        nomCommune: 'Commune de Valmont',
        codePostal: '69100',
      });

      // Structure globale VCALENDAR
      assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
      assert.ok(
        ics.includes('PRODID:-//PubliLoc//Gestion Salles Communales Commune de Valmont//FR\r\n'),
      );
      assert.ok(ics.includes('VERSION:2.0\r\n'));
      assert.ok(ics.includes('CALSCALE:GREGORIAN\r\n'));
      assert.ok(ics.includes('METHOD:PUBLISH\r\n'));
      assert.ok(ics.includes('X-WR-TIMEZONE:Europe/Paris\r\n'));
      assert.ok(ics.endsWith('END:VCALENDAR\r\n'));

      // Bloc VEVENT
      assert.ok(ics.includes('BEGIN:VEVENT\r\n'));
      assert.ok(ics.includes('UID:publiloc-RES-2026-0042-slot-uuid-1@publiloc.fr\r\n'));
      assert.ok(ics.includes('DTSTART:20261015T090000Z\r\n'));
      assert.ok(ics.includes('DTEND:20261015T180000Z\r\n'));
      assert.ok(ics.includes('STATUS:CONFIRMED\r\n'));

      // Vérification du résumé et du lieu (après dépliage RFC 5545)
      const unfoldedIcs = ics.replace(/\r\n /g, '');
      assert.ok(unfoldedIcs.includes('Salle Polyvalente'));
      assert.ok(unfoldedIcs.includes('12 Avenue des Lilas'));
      assert.ok(unfoldedIcs.includes("38080 L'Isle-d'Abeau"));
    });

    it("devrait générer un VEVENT distinct pour chaque créneau d'une réservation multi-salles", () => {
      const multiSlotReservation: IcalReservation = {
        ...validReservation,
        reservationRooms: [
          {
            id: 'slot-1',
            roomNom: 'Salle A',
            dateDebut: '2026-10-15T09:00:00.000Z',
            dateFin: '2026-10-15T12:00:00.000Z',
          },
          {
            id: 'slot-2',
            roomNom: 'Salle B',
            dateDebut: '2026-10-15T14:00:00.000Z',
            dateFin: '2026-10-15T18:00:00.000Z',
          },
        ],
      };

      const ics = generateReservationIcal(multiSlotReservation, currentUserId);
      const veventCount = (ics.match(/BEGIN:VEVENT/g) || []).length;
      assert.strictEqual(veventCount, 2, 'Deux événements VEVENT doivent être générés');
    });

    it('devrait lever une erreur si la réservation ne contient aucun créneau', () => {
      const emptySlotsReservation: IcalReservation = {
        ...validReservation,
        reservationRooms: [],
      };

      assert.throws(() => {
        generateReservationIcal(emptySlotsReservation, currentUserId);
      }, /ne comporte aucun créneau/);
    });
  });

  describe("7. Export global de toutes les réservations éligibles de l'usager", () => {
    it("devrait inclure toutes les réservations VALIDEE et TERMINEE de l'usager et filtrer les autres", () => {
      const mixedReservations: IcalReservation[] = [
        validReservation, // VALIDEE, appartient à l'usager -> INCLUS
        {
          id: 'res-uuid-2',
          reference: 'RES-2026-0043',
          userId: currentUserId,
          titreEvenement: 'Fête de clôture',
          statut: 'TERMINEE',
          reservationRooms: [
            {
              id: 'slot-uuid-3',
              roomNom: 'Gymnase Municipal',
              dateDebut: '2026-11-20T10:00:00.000Z',
              dateFin: '2026-11-20T16:00:00.000Z',
            },
          ],
        }, // TERMINEE, appartient à l'usager -> INCLUS
        {
          id: 'res-uuid-3',
          reference: 'RES-2026-0044',
          userId: currentUserId,
          titreEvenement: 'Demande en cours',
          statut: 'EN_ATTENTE_INSTRUCTION',
          reservationRooms: [
            {
              roomNom: 'Salle des Fêtes',
              dateDebut: '2026-12-01T10:00:00.000Z',
              dateFin: '2026-12-01T18:00:00.000Z',
            },
          ],
        }, // EN_ATTENTE -> EXCLU
        {
          id: 'res-uuid-4',
          reference: 'RES-2026-0045',
          userId: otherUserId, // Tiers -> EXCLU
          titreEvenement: 'Réservation pirate',
          statut: 'VALIDEE',
          reservationRooms: [
            {
              roomNom: 'Salle Municipale',
              dateDebut: '2026-12-05T10:00:00.000Z',
              dateFin: '2026-12-05T18:00:00.000Z',
            },
          ],
        },
      ];

      const ics = generateAllEligibleReservationsIcal(mixedReservations, currentUserId);

      // Doit contenir les 2 réservations éligibles
      assert.ok(ics.includes('RES-2026-0042'));
      assert.ok(ics.includes('RES-2026-0043'));

      // Ne doit PAS contenir la demande en cours ni la réservation du tiers
      assert.ok(!ics.includes('RES-2026-0044'));
      assert.ok(!ics.includes('RES-2026-0045'));

      const veventCount = (ics.match(/BEGIN:VEVENT/g) || []).length;
      assert.strictEqual(veventCount, 2);
    });

    it("devrait lever une erreur si aucune réservation éligible n'est trouvée pour l'usager", () => {
      const nonEligibleList: IcalReservation[] = [
        {
          ...validReservation,
          statut: 'REFUSEE',
        },
      ];

      assert.throws(() => {
        generateAllEligibleReservationsIcal(nonEligibleList, currentUserId);
      }, /Aucune réservation validée ou terminée éligible/);
    });
  });

  describe('8. Construction du nom de fichier .ics', () => {
    it('devrait générer un nom de fichier pour une réservation individuelle', () => {
      const fileName = buildIcalFileName('reservation', 'RES-2026-0042');
      assert.strictEqual(fileName, 'publiloc-reservation-res-2026-0042.ics');
    });

    it("devrait générer un nom de fichier horodaté pour l'export global", () => {
      const fileName = buildIcalFileName('global');
      assert.ok(fileName.startsWith('publiloc-mes-reservations-'));
      assert.ok(fileName.endsWith('.ics'));
    });
  });
});
