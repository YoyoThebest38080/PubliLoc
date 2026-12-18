/**
 * =============================================================================
 * Tests Unitaires : Export CSV du Tableau de Bord Administrateur
 *
 * Couverture complète :
 * 1. Échappement des caractères spéciaux (virgules, points-virgules, guillemets, sauts de ligne)
 * 2. Protection contre l'injection de formules tableur (=, +, -, @)
 * 3. Formatage des montants monétaires en euros et des pourcentages
 * 4. Génération du CSV d'occupation par salle (en-têtes, métadonnées, lignes)
 * 5. Génération du CSV des revenus par salle (en-têtes, comparaison N-1, montants)
 * 6. Génération du CSV du palmarès / top des salles (classement, caractéristiques)
 * 7. Génération du rapport de synthèse combiné
 * 8. Construction du nom de fichier standardisé
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  escapeCsvValue,
  formatAmountEuros,
  formatPercentage,
  generateOccupationCsv,
  generateRevenusCsv,
  generateTopRoomsCsv,
  generateCombinedDashboardCsv,
  buildExportFileName,
  CSV_DELIMITER,
  UTF8_BOM,
} from '../../src/frontend/utils/dashboard-csv-export';
import {
  RoomsOccupationResponse,
  TopReservedRoomsResponse,
} from '../../src/backend/modules/rooms/rooms.types';
import { ReservationsRevenusResponse } from '../../src/backend/modules/reservations/reservations.types';

describe('Dashboard CSV Exporter Unit Tests', () => {
  describe('1. Échappement et sécurité des valeurs CSV (RFC 4180)', () => {
    it('devrait retourner une chaîne vide pour les valeurs null ou undefined', () => {
      assert.strictEqual(escapeCsvValue(null), '');
      assert.strictEqual(escapeCsvValue(undefined), '');
    });

    it('devrait préserver les chaînes simples et les nombres sans délimiteur', () => {
      assert.strictEqual(escapeCsvValue('Salle des Fêtes'), 'Salle des Fêtes');
      assert.strictEqual(escapeCsvValue(42), '42');
      assert.strictEqual(escapeCsvValue(true), 'true');
    });

    it('devrait entourer de guillemets les chaînes contenant le point-virgule délimiteur', () => {
      const input = 'Salle Polyvalente; Annexe Nord';
      const escaped = escapeCsvValue(input);
      assert.strictEqual(escaped, '"Salle Polyvalente; Annexe Nord"');
    });

    it('devrait doubler les guillemets internes et entourer la valeur de guillemets', () => {
      const input = 'Salle "Victor Hugo"';
      const escaped = escapeCsvValue(input);
      assert.strictEqual(escaped, '"Salle ""Victor Hugo"""');
    });

    it('devrait échapper et entourer les chaînes contenant des sauts de ligne', () => {
      const input = 'Ligne 1\nLigne 2\r\nLigne 3';
      const escaped = escapeCsvValue(input);
      assert.ok(escaped.startsWith('"'));
      assert.ok(escaped.endsWith('"'));
      assert.ok(escaped.includes('\n'));
    });

    it('devrait neutraliser les injections de formules de tableur (=, +, -, @)', () => {
      assert.strictEqual(escapeCsvValue('=SOMME(A1:A10)'), "'=SOMME(A1:A10)");
      assert.strictEqual(escapeCsvValue('+12345'), "'+12345");
      assert.strictEqual(escapeCsvValue('-500'), "'-500");
      assert.strictEqual(escapeCsvValue('@cmd'), "'@cmd");
    });
  });

  describe('2. Formatage des montants et des pourcentages', () => {
    it('devrait convertir les centimes en euros avec virgule française et symbole €', () => {
      assert.strictEqual(formatAmountEuros(0), '0,00 €');
      assert.strictEqual(formatAmountEuros(150), '1,50 €');
      assert.strictEqual(formatAmountEuros(28000), '280,00 €');
      assert.strictEqual(formatAmountEuros(1234567), '12345,67 €');
    });

    it('devrait formater les pourcentages avec 2 décimales et le symbole %', () => {
      assert.strictEqual(formatPercentage(0), '0,00 %');
      assert.strictEqual(formatPercentage(12.5), '12,50 %');
      assert.strictEqual(formatPercentage(86.6666), '86,67 %');
      assert.strictEqual(formatPercentage(null), 'N/A');
      assert.strictEqual(formatPercentage(undefined), 'N/A');
    });
  });

  describe("3. Génération du CSV d'occupation par salle", () => {
    const mockOccupationData: RoomsOccupationResponse = {
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
      totalHeuresPeriode: 720,
      sallesCount: 2,
      tauxOccupationMoyen: 24.5,
      salles: [
        {
          roomId: 'room-1',
          roomNom: 'Salle des Fêtes "Grand Siècle"',
          roomCode: 'SDF-01',
          capaciteDebout: 200,
          capaciteAssise: 120,
          heuresDisponibles: 720,
          heuresOccupees: 180,
          tauxOccupation: 25.0,
          creneauxOccupesCount: 8,
        },
        {
          roomId: 'room-2',
          roomNom: 'Salle Polyvalente; Annexe B',
          roomCode: 'SP-02',
          capaciteDebout: 100,
          capaciteAssise: 60,
          heuresDisponibles: 720,
          heuresOccupees: 172.8,
          tauxOccupation: 24.0,
          creneauxOccupesCount: 5,
        },
      ],
    };

    it('devrait inclure le bloc de métadonnées et les en-têtes de colonnes', () => {
      const csv = generateOccupationCsv(mockOccupationData, { periodLabel: 'Septembre 2026' });

      assert.ok(csv.includes(`Rapport${CSV_DELIMITER}Taux d'occupation des salles communales`));
      assert.ok(csv.includes(`Période d'analyse${CSV_DELIMITER}Septembre 2026`));
      assert.ok(csv.includes(`Taux d'occupation moyen communal${CSV_DELIMITER}24,50 %`));
      assert.ok(
        csv.includes(
          "Code;Nom de la salle;Capacité assise;Capacité debout;Créneaux occupés;Heures occupées (h);Heures disponibles (h);Taux d'occupation",
        ),
      );
    });

    it('devrait formater correctement chaque salle avec échappement des guillemets et points-virgules', () => {
      const csv = generateOccupationCsv(mockOccupationData);

      // Vérification salle 1 : guillemets doublés
      assert.ok(
        csv.includes('SDF-01;"Salle des Fêtes ""Grand Siècle""";120;200;8;180;720;25,00 %'),
      );

      // Vérification salle 2 : point-virgule entouré de guillemets
      assert.ok(csv.includes('SP-02;"Salle Polyvalente; Annexe B";60;100;5;172.8;720;24,00 %'));
    });
  });

  describe('4. Génération du CSV des recettes et revenus par salle', () => {
    const mockRevenusData: ReservationsRevenusResponse = {
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
      dateDebutPrecedente: '2026-08-01T00:00:00.000Z',
      dateFinPrecedente: '2026-08-31T23:59:59.999Z',
      dureeJours: 30,
      totalEncaisseTtcCentimes: 54000,
      totalEncaisseTtcEuros: 540.0,
      totalEncaissePrecedentTtcCentimes: 36000,
      totalEncaissePrecedentTtcEuros: 360.0,
      tendancePourcentage: 50.0,
      reservationsPayeesCount: 4,
      repartitionParSalle: [
        {
          roomId: 'room-1',
          roomNom: 'Salle des Fêtes',
          roomCode: 'SDF-01',
          montantTotalTtcCentimes: 36000,
          montantTotalTtcEuros: 360.0,
          reservationsPayeesCount: 3,
          partPourcentage: 66.67,
        },
        {
          roomId: 'room-2',
          roomNom: 'Salle du Conseil, Mairie',
          roomCode: 'SC-02',
          montantTotalTtcCentimes: 18000,
          montantTotalTtcEuros: 180.0,
          reservationsPayeesCount: 1,
          partPourcentage: 33.33,
        },
      ],
    };

    it('devrait inclure les métadonnées financières et comparatives N-1', () => {
      const csv = generateRevenusCsv(mockRevenusData);

      assert.ok(
        csv.includes(`Rapport${CSV_DELIMITER}Recettes financières des réservations de salles`),
      );
      assert.ok(csv.includes(`Total encaissé TTC${CSV_DELIMITER}540,00 €`));
      assert.ok(csv.includes(`Total période précédente TTC${CSV_DELIMITER}360,00 €`));
      assert.ok(csv.includes(`Tendance période précédente${CSV_DELIMITER}50,00 %`));
      assert.ok(csv.includes(`Nombre de réservations payées${CSV_DELIMITER}4`));
    });

    it('devrait ventiler les recettes par salle avec montants en euros et pourcentages', () => {
      const csv = generateRevenusCsv(mockRevenusData);

      assert.ok(
        csv.includes('Code;Nom de la salle;Réservations payées;Recettes TTC (€);Part des recettes'),
      );
      assert.ok(csv.includes('SDF-01;Salle des Fêtes;3;360,00 €;66,67 %'));
      assert.ok(csv.includes('SC-02;Salle du Conseil, Mairie;1;180,00 €;33,33 %'));
    });
  });

  describe('5. Génération du CSV du palmarès / Top des salles', () => {
    const mockTopRoomsData: TopReservedRoomsResponse = {
      dateDebut: '2026-09-01T00:00:00.000Z',
      dateFin: '2026-09-30T23:59:59.999Z',
      totalSallesActives: 3,
      limit: 5,
      topSalles: [
        {
          roomId: 'room-1',
          roomNom: 'Salle Jean Moulin',
          roomCode: 'SJM-01',
          capaciteDebout: 150,
          capaciteAssise: 80,
          surfaceM2: 120,
          reservationsCount: 12,
          creneauxCount: 18,
        },
        {
          roomId: 'room-2',
          roomNom: 'Dojo Municipal',
          roomCode: 'DOJO-02',
          capaciteDebout: 60,
          capaciteAssise: 30,
          surfaceM2: 95,
          reservationsCount: 7,
          creneauxCount: 10,
        },
      ],
      allSalles: [
        {
          roomId: 'room-1',
          roomNom: 'Salle Jean Moulin',
          roomCode: 'SJM-01',
          capaciteDebout: 150,
          capaciteAssise: 80,
          surfaceM2: 120,
          reservationsCount: 12,
          creneauxCount: 18,
        },
        {
          roomId: 'room-2',
          roomNom: 'Dojo Municipal',
          roomCode: 'DOJO-02',
          capaciteDebout: 60,
          capaciteAssise: 30,
          surfaceM2: 95,
          reservationsCount: 7,
          creneauxCount: 10,
        },
        {
          roomId: 'room-3',
          roomNom: 'Salle des Associations',
          roomCode: 'SDA-03',
          capaciteDebout: 40,
          capaciteAssise: 25,
          surfaceM2: 50,
          reservationsCount: 0,
          creneauxCount: 0,
        },
      ],
    };

    it('devrait inclure le classement avec rang (#1, #2...) et métriques complètes', () => {
      const csv = generateTopRoomsCsv(mockTopRoomsData);

      assert.ok(
        csv.includes(
          `Rapport${CSV_DELIMITER}Classement des salles les plus réservées (Top Salles)`,
        ),
      );
      assert.ok(
        csv.includes(
          "Rang;Code;Nom de la salle;Surface (m²);Capacité assise;Capacité debout;Réservations enregistrées;Créneaux d'occupation",
        ),
      );

      assert.ok(csv.includes('#1;SJM-01;Salle Jean Moulin;120;80;150;12;18'));
      assert.ok(csv.includes('#2;DOJO-02;Dojo Municipal;95;30;60;7;10'));
      assert.ok(csv.includes('#3;SDA-03;Salle des Associations;50;25;40;0;0'));
    });
  });

  describe('6. Génération du rapport de synthèse combiné', () => {
    it('devrait fusionner les 3 sections distinctes dans un même document structuré', () => {
      const mockOcc: RoomsOccupationResponse = {
        dateDebut: '2026-09-01T00:00:00.000Z',
        dateFin: '2026-09-30T23:59:59.999Z',
        totalHeuresPeriode: 720,
        sallesCount: 1,
        tauxOccupationMoyen: 10.0,
        salles: [
          {
            roomId: 'r1',
            roomNom: 'Salle A',
            roomCode: 'SA',
            capaciteDebout: 50,
            capaciteAssise: 30,
            heuresDisponibles: 720,
            heuresOccupees: 72,
            tauxOccupation: 10.0,
            creneauxOccupesCount: 3,
          },
        ],
      };

      const mockRev: ReservationsRevenusResponse = {
        dateDebut: '2026-09-01T00:00:00.000Z',
        dateFin: '2026-09-30T23:59:59.999Z',
        dateDebutPrecedente: '2026-08-01T00:00:00.000Z',
        dateFinPrecedente: '2026-08-31T23:59:59.999Z',
        dureeJours: 30,
        totalEncaisseTtcCentimes: 10000,
        totalEncaisseTtcEuros: 100.0,
        totalEncaissePrecedentTtcCentimes: 5000,
        totalEncaissePrecedentTtcEuros: 50.0,
        tendancePourcentage: 100.0,
        reservationsPayeesCount: 1,
        repartitionParSalle: [
          {
            roomId: 'r1',
            roomNom: 'Salle A',
            roomCode: 'SA',
            montantTotalTtcCentimes: 10000,
            montantTotalTtcEuros: 100.0,
            reservationsPayeesCount: 1,
            partPourcentage: 100.0,
          },
        ],
      };

      const mockTop: TopReservedRoomsResponse = {
        dateDebut: '2026-09-01T00:00:00.000Z',
        dateFin: '2026-09-30T23:59:59.999Z',
        totalSallesActives: 1,
        limit: 5,
        topSalles: [
          {
            roomId: 'r1',
            roomNom: 'Salle A',
            roomCode: 'SA',
            capaciteDebout: 50,
            capaciteAssise: 30,
            surfaceM2: 45,
            reservationsCount: 1,
            creneauxCount: 3,
          },
        ],
        allSalles: [],
      };

      const combined = generateCombinedDashboardCsv(mockOcc, mockRev, mockTop, {
        periodLabel: 'Mois de septembre 2026',
      });

      assert.ok(combined.includes('RAPPORT DE SYNTHÈSE DU TABLEAU DE BORD ADMINISTRATEUR'));
      assert.ok(combined.includes("1. TAUX D'OCCUPATION DES SALLES MUNICIPALES"));
      assert.ok(combined.includes('2. RECETTES ET REVENUS FINANCIERS DES RÉSERVATIONS'));
      assert.ok(combined.includes('3. PALMARÈS ET TOP DES SALLES LES PLUS RÉSERVÉES'));
      assert.ok(combined.includes('SA;Salle A'));
    });
  });

  describe('7. Construction standardisée du nom de fichier', () => {
    it('devrait assainir le nom de fichier avec la date et le préfixe', () => {
      const fileName = buildExportFileName('occupation', 'T3 2026 (Trimestre en cours)');
      assert.ok(fileName.startsWith('publiloc-occupation-t3-2026-trimestre-en-cours-'));
      assert.ok(fileName.endsWith('.csv'));
    });
  });
});
