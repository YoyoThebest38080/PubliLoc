/**
 * =============================================================================
 * Tests Unitaires — Utilitaires de Calcul du Calendrier Public (Étape 6)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture :
 * - Calcul du nombre de jours pour mois de 28, 29, 30 et 31 jours
 * - Alignement de grille sur semaine européenne (Lundi = premier jour)
 * - Remplissage des jours décalés du mois précédent
 * - Navigation mois précédent / mois suivant avec franchissement d'année (Décembre <-> Janvier)
 * - Formatage de l'en-tête et génération des plages ISO pour l'API
 * - Détection des week-ends
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getDaysInMonth,
  getMonthStartOffset,
  getPreviousMonthPaddedDays,
  isWeekendDay,
  navigateMonth,
  canNavigatePrev,
  canNavigateNext,
  formatMonthHeader,
  getMonthApiDateRange,
  CALENDAR_MIN_DATE,
  CALENDAR_MAX_DATE,
} from '../../src/frontend/utils/calendar';

describe('Utilitaires du Calendrier Public (src/frontend/utils/calendar)', () => {
  describe('1. Calcul du nombre de jours dans le mois (getDaysInMonth)', () => {
    it('Mois de 28 jours : Février en année non-bissextile (2026)', () => {
      // Mois 1 = Février (0-indexé)
      const days = getDaysInMonth(2026, 1);
      assert.strictEqual(days, 28);
    });

    it('Mois de 29 jours : Février en année bissextile (2024)', () => {
      const days = getDaysInMonth(2024, 1);
      assert.strictEqual(days, 29);
    });

    it('Mois de 30 jours : Avril, Juin, Septembre, Novembre 2026', () => {
      assert.strictEqual(getDaysInMonth(2026, 3), 30, 'Avril 2026 doit avoir 30 jours');
      assert.strictEqual(getDaysInMonth(2026, 5), 30, 'Juin 2026 doit avoir 30 jours');
      assert.strictEqual(getDaysInMonth(2026, 8), 30, 'Septembre 2026 doit avoir 30 jours');
      assert.strictEqual(getDaysInMonth(2026, 10), 30, 'Novembre 2026 doit avoir 30 jours');
    });

    it('Mois de 31 jours : Janvier, Mars, Mai, Juillet, Août, Octobre, Décembre 2026', () => {
      assert.strictEqual(getDaysInMonth(2026, 0), 31, 'Janvier 2026 doit avoir 31 jours');
      assert.strictEqual(getDaysInMonth(2026, 2), 31, 'Mars 2026 doit avoir 31 jours');
      assert.strictEqual(getDaysInMonth(2026, 6), 31, 'Juillet 2026 doit avoir 31 jours');
      assert.strictEqual(getDaysInMonth(2026, 9), 31, 'Octobre 2026 doit avoir 31 jours');
      assert.strictEqual(getDaysInMonth(2026, 11), 31, 'Décembre 2026 doit avoir 31 jours');
    });
  });

  describe('2. Alignement de la grille calendaire et décalages (getMonthStartOffset & getPreviousMonthPaddedDays)', () => {
    it('Premier jour = Lundi (offset 0, aucun jour précédent à afficher)', () => {
      // Juin 2026 commence un Lundi (1er Juin 2026 = Lundi)
      const offset = getMonthStartOffset(2026, 5);
      assert.strictEqual(offset, 0);

      const padded = getPreviousMonthPaddedDays(2026, 5);
      assert.deepStrictEqual(padded, []);
    });

    it('Premier jour = Mardi (offset 1, 1 jour précédent affiché)', () => {
      // Septembre 2026 commence un Mardi (1er Septembre 2026 = Mardi, août a 31 jours)
      const offset = getMonthStartOffset(2026, 8);
      assert.strictEqual(offset, 1);

      const padded = getPreviousMonthPaddedDays(2026, 8);
      assert.deepStrictEqual(padded, [31]);
    });

    it('Premier jour = Jeudi (offset 3, 3 jours précédents affichés)', () => {
      // Janvier 2026 commence un Jeudi (1er Janvier 2026 = Jeudi, décembre a 31 jours)
      const offset = getMonthStartOffset(2026, 0);
      assert.strictEqual(offset, 3);

      const padded = getPreviousMonthPaddedDays(2026, 0);
      assert.deepStrictEqual(padded, [29, 30, 31]);
    });

    it('Premier jour = Dimanche (offset 6, 6 jours précédents affichés après un mois de 28 jours)', () => {
      // Mars 2026 commence un Dimanche (1er Mars 2026 = Dimanche, février 2026 a 28 jours)
      const offset = getMonthStartOffset(2026, 2);
      assert.strictEqual(offset, 6);

      const padded = getPreviousMonthPaddedDays(2026, 2);
      assert.deepStrictEqual(padded, [23, 24, 25, 26, 27, 28]);
    });

    it('Alignement correct pour un mois de 28 jours (Février 2026)', () => {
      // 1er Février 2026 = Dimanche (offset 6)
      const offset = getMonthStartOffset(2026, 1);
      assert.strictEqual(offset, 6);
      const padded = getPreviousMonthPaddedDays(2026, 1);
      // Janvier a 31 jours
      assert.deepStrictEqual(padded, [26, 27, 28, 29, 30, 31]);
    });

    it('Alignement correct pour un mois de 30 jours (Novembre 2026)', () => {
      // 1er Novembre 2026 = Dimanche (offset 6)
      const offset = getMonthStartOffset(2026, 10);
      assert.strictEqual(offset, 6);
      const padded = getPreviousMonthPaddedDays(2026, 10);
      // Octobre a 31 jours
      assert.deepStrictEqual(padded, [26, 27, 28, 29, 30, 31]);
    });

    it('Alignement correct pour un mois de 31 jours (Août 2026)', () => {
      // 1er Août 2026 = Samedi (offset 5)
      const offset = getMonthStartOffset(2026, 7);
      assert.strictEqual(offset, 5);
      const padded = getPreviousMonthPaddedDays(2026, 7);
      // Juillet a 31 jours
      assert.deepStrictEqual(padded, [27, 28, 29, 30, 31]);
    });
  });

  describe('3. Navigation mois précédent / mois suivant et franchissement d’année (navigateMonth)', () => {
    it('Navigation mois suivant standard dans la même année (Mars -> Avril 2026)', () => {
      const start = new Date(2026, 2, 1); // Mars 2026
      const next = navigateMonth(start, 'next');

      assert.strictEqual(next.getFullYear(), 2026);
      assert.strictEqual(next.getMonth(), 3); // Avril
    });

    it('Navigation mois précédent standard dans la même année (Octobre -> Septembre 2026)', () => {
      const start = new Date(2026, 9, 1); // Octobre 2026
      const prev = navigateMonth(start, 'prev');

      assert.strictEqual(prev.getFullYear(), 2026);
      assert.strictEqual(prev.getMonth(), 8); // Septembre
    });

    it('Changement d’année : Décembre 2026 vers Janvier 2027 (mois suivant)', () => {
      const dec = new Date(2026, 11, 1); // Décembre 2026
      const jan = navigateMonth(dec, 'next');

      assert.strictEqual(jan.getFullYear(), 2027, 'L’année doit être incrémentée à 2027');
      assert.strictEqual(jan.getMonth(), 0, 'Le mois doit être Janvier (0)');
    });

    it('Changement d’année : Janvier 2027 vers Décembre 2026 (mois précédent)', () => {
      const jan = new Date(2027, 0, 1); // Janvier 2027
      const dec = navigateMonth(jan, 'prev');

      assert.strictEqual(dec.getFullYear(), 2026, 'L’année doit être décrémentée à 2026');
      assert.strictEqual(dec.getMonth(), 11, 'Le mois doit être Décembre (11)');
    });

    it('Multiples franchissements d’années consécutifs', () => {
      let date = new Date(2025, 10, 1); // Novembre 2025
      // Avance de 14 mois -> Janvier 2027
      for (let i = 0; i < 14; i++) {
        date = navigateMonth(date, 'next');
      }
      assert.strictEqual(date.getFullYear(), 2027);
      assert.strictEqual(date.getMonth(), 0);

      // Recule de 14 mois -> Novembre 2025
      for (let i = 0; i < 14; i++) {
        date = navigateMonth(date, 'prev');
      }
      assert.strictEqual(date.getFullYear(), 2025);
      assert.strictEqual(date.getMonth(), 10);
    });
  });

  describe('4. Bornes de navigation (canNavigatePrev & canNavigateNext)', () => {
    it('Autorise la navigation dans la plage nominale (2026)', () => {
      const midDate = new Date(2026, 8, 1);
      assert.strictEqual(canNavigatePrev(midDate), true);
      assert.strictEqual(canNavigateNext(midDate), true);
    });

    it('Désactive le bouton précédent lorsqu’on atteint la borne minimale (Janvier 2024)', () => {
      const atMinDate = new Date(CALENDAR_MIN_DATE.getFullYear(), CALENDAR_MIN_DATE.getMonth(), 1);
      assert.strictEqual(canNavigatePrev(atMinDate), false);
      assert.strictEqual(canNavigateNext(atMinDate), true);
    });

    it('Désactive le bouton suivant lorsqu’on atteint la borne maximale (Décembre 2035)', () => {
      const atMaxDate = new Date(CALENDAR_MAX_DATE.getFullYear(), CALENDAR_MAX_DATE.getMonth(), 1);
      assert.strictEqual(canNavigateNext(atMaxDate), false);
      assert.strictEqual(canNavigatePrev(atMaxDate), true);
    });
  });

  describe('5. Formatage de l’en-tête (formatMonthHeader)', () => {
    it('Formate correctement les mois de l’année avec majuscule initiale', () => {
      assert.strictEqual(formatMonthHeader(new Date(2026, 8, 1)), 'Septembre 2026');
      assert.strictEqual(formatMonthHeader(new Date(2026, 9, 1)), 'Octobre 2026');
      assert.strictEqual(formatMonthHeader(new Date(2026, 11, 1)), 'Décembre 2026');
      assert.strictEqual(formatMonthHeader(new Date(2027, 0, 1)), 'Janvier 2027');
      assert.strictEqual(formatMonthHeader(new Date(2026, 1, 1)), 'Février 2026');
    });
  });

  describe('6. Génération des plages API (getMonthApiDateRange)', () => {
    it('Plage correcte pour Février 2026 (mois de 28 jours)', () => {
      const range = getMonthApiDateRange(new Date(2026, 1, 1));
      assert.strictEqual(range.year, 2026);
      assert.strictEqual(range.monthIndex, 1);
      assert.strictEqual(range.monthPrefix, '2026-02');
      assert.strictEqual(range.daysInMonth, 28);
      assert.strictEqual(range.dateDebut, '2026-02-01T00:00:00.000Z');
      assert.strictEqual(range.dateFin, '2026-02-28T23:59:59.999Z');
    });

    it('Plage correcte pour Septembre 2026 (mois de 30 jours)', () => {
      const range = getMonthApiDateRange(new Date(2026, 8, 1));
      assert.strictEqual(range.monthPrefix, '2026-09');
      assert.strictEqual(range.daysInMonth, 30);
      assert.strictEqual(range.dateDebut, '2026-09-01T00:00:00.000Z');
      assert.strictEqual(range.dateFin, '2026-09-30T23:59:59.999Z');
    });

    it('Plage correcte pour Janvier 2027 (mois de 31 jours)', () => {
      const range = getMonthApiDateRange(new Date(2027, 0, 1));
      assert.strictEqual(range.monthPrefix, '2027-01');
      assert.strictEqual(range.daysInMonth, 31);
      assert.strictEqual(range.dateDebut, '2027-01-01T00:00:00.000Z');
      assert.strictEqual(range.dateFin, '2027-01-31T23:59:59.999Z');
    });
  });

  describe('7. Calcul des week-ends (isWeekendDay)', () => {
    it('Identifie le samedi et le dimanche comme week-end', () => {
      // 5 Septembre 2026 = Samedi, 6 Septembre 2026 = Dimanche
      assert.strictEqual(isWeekendDay(2026, 8, 5), true);
      assert.strictEqual(isWeekendDay(2026, 8, 6), true);
    });

    it('Identifie les jours de semaine (Lundi à Vendredi) comme non-week-end', () => {
      // Du Lundi 31 août / Mardi 1er Septembre au Vendredi 4 Septembre 2026
      assert.strictEqual(isWeekendDay(2026, 8, 1), false, 'Mardi 1er Septembre');
      assert.strictEqual(isWeekendDay(2026, 8, 2), false, 'Mercredi 2 Septembre');
      assert.strictEqual(isWeekendDay(2026, 8, 3), false, 'Jeudi 3 Septembre');
      assert.strictEqual(isWeekendDay(2026, 8, 4), false, 'Vendredi 4 Septembre');
      assert.strictEqual(isWeekendDay(2026, 8, 7), false, 'Lundi 7 Septembre');
    });
  });
});
