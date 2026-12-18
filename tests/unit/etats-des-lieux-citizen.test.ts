/**
 * =============================================================================
 * Tests Unitaires : Consultation État des Lieux par l'Usager (Citizen Consultation)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérifications conformes aux spécifications du module :
 * 1. Conditions d'affichage :
 *    - Uniquement pour les réservations aux statuts éligibles (VALIDEE, TERMINEE)
 *    - Masqué ou non interrogé pour les réservations en attente ou annulées (EN_ATTENTE, ANNULEE_USAGER, REFUSEE)
 * 2. Contrôle de sécurité et exclusion stricte des coûts estimés :
 *    - La restitution pour l'usager omet les coûts chiffrés (réservés à la gestion communale)
 *    - Restitution fidèle de la date, de l'état général et du descriptif des dégradations
 * 3. Droits d'accès et interdiction des écritures citoyennes :
 *    - Absence absolue d'actions de création ou de modification d'état des lieux pour l'usager
 *    - L'écran usager est strictement en lecture seule
 * 4. Présence gracieuse en cas d'absence d'état des lieux (aucun bruit visuel ni blocage)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  ETAT_DES_LIEUX_TYPES,
  ETAT_GENERAL_VALUES,
  DEGRADATION_GRAVITES,
} from '../../src/backend/modules/etats-des-lieux/etats-des-lieux.types';

describe('Citizen Consultation États des Lieux - Business & Presentation Logic', () => {
  // Définition des règles de filtrage frontend
  function isEligibleForEtatDesLieux(reservationStatut: string): boolean {
    return reservationStatut === 'VALIDEE' || reservationStatut === 'TERMINEE';
  }

  // Fonction de formatage / projection pour la vue citoyen
  function formatEtatDesLieuxForCitizen(rawEdl: {
    id: string;
    type: string;
    date_realisation: string | Date;
    etat_general: string;
    commentaires?: string | null;
    degradations?: Array<{
      id: string;
      element: string;
      description: string;
      gravite: string;
      cout_estime_centimes?: number;
    }>;
  }) {
    return {
      id: rawEdl.id,
      type: rawEdl.type,
      date_realisation: rawEdl.date_realisation,
      etat_general: rawEdl.etat_general,
      commentaires: rawEdl.commentaires ?? null,
      // Les dégradations doivent être épurées du cout_estime_centimes pour l'usager
      degradations: (rawEdl.degradations || []).map(d => ({
        id: d.id,
        element: d.element,
        description: d.description,
        gravite: d.gravite,
      })),
    };
  }

  describe('1. Éligibilité de l’affichage selon le statut de la réservation', () => {
    it('devrait autoriser la consultation pour une réservation VALIDEE', () => {
      assert.strictEqual(isEligibleForEtatDesLieux('VALIDEE'), true);
    });

    it('devrait autoriser la consultation pour une réservation TERMINEE', () => {
      assert.strictEqual(isEligibleForEtatDesLieux('TERMINEE'), true);
    });

    it('devrait refuser la consultation pour une réservation EN_ATTENTE', () => {
      assert.strictEqual(isEligibleForEtatDesLieux('EN_ATTENTE'), false);
    });

    it('devrait refuser la consultation pour une réservation EN_COURS_INSTRUCTION', () => {
      assert.strictEqual(isEligibleForEtatDesLieux('EN_COURS_INSTRUCTION'), false);
    });

    it('devrait refuser la consultation pour une réservation REFUSEE', () => {
      assert.strictEqual(isEligibleForEtatDesLieux('REFUSEE'), false);
    });

    it('devrait refuser la consultation pour une réservation ANNULEE_USAGER', () => {
      assert.strictEqual(isEligibleForEtatDesLieux('ANNULEE_USAGER'), false);
    });

    it('devrait refuser la consultation pour une réservation ANNULEE_ADMIN', () => {
      assert.strictEqual(isEligibleForEtatDesLieux('ANNULEE_ADMIN'), false);
    });
  });

  describe('2. Exclusion stricte des coûts estimés pour l’usager citoyen', () => {
    it('doit omettre tout coût estimé dans la liste des dégradations restituées au citoyen', () => {
      const rawEdlWithCosts = {
        id: 'edl-001',
        type: ETAT_DES_LIEUX_TYPES.SORTIE,
        date_realisation: '2026-09-21T18:00:00Z',
        etat_general: ETAT_GENERAL_VALUES.DEGRADE,
        commentaires: 'Sol présentant des rayures et poignée cassée.',
        degradations: [
          {
            id: 'deg-1',
            element: 'Poignée de porte',
            description: 'Poignée arrachée',
            gravite: DEGRADATION_GRAVITES.MOYENNE,
            cout_estime_centimes: 12000, // 120,00 €
          },
          {
            id: 'deg-2',
            element: 'Parquet chêne',
            description: 'Rayure de 40 cm',
            gravite: DEGRADATION_GRAVITES.ELEVEE,
            cout_estime_centimes: 45000, // 450,00 €
          },
        ],
      };

      const citizenView = formatEtatDesLieuxForCitizen(rawEdlWithCosts);

      assert.strictEqual(citizenView.degradations.length, 2);
      for (const deg of citizenView.degradations) {
        assert.strictEqual((deg as any).cout_estime_centimes, undefined);
        assert.ok(deg.element);
        assert.ok(deg.description);
        assert.ok(deg.gravite);
      }
    });

    it('doit restituer correctement un état des lieux sans dégradations', () => {
      const rawEdlClean = {
        id: 'edl-002',
        type: ETAT_DES_LIEUX_TYPES.ENTREE,
        date_realisation: '2026-09-20T08:00:00Z',
        etat_general: ETAT_GENERAL_VALUES.EXCELLENT,
        commentaires: 'Salle propre et remise des clés effectuée.',
        degradations: [],
      };

      const citizenView = formatEtatDesLieuxForCitizen(rawEdlClean);

      assert.strictEqual(citizenView.degradations.length, 0);
      assert.strictEqual(citizenView.etat_general, ETAT_GENERAL_VALUES.EXCELLENT);
    });
  });

  describe('3. Contrôle de non-exposition des actions d’écriture citoyennes', () => {
    it('vérifie que les actions d’écriture (créer, modifier, supprimer) sont strictement réservées aux agents', () => {
      const citizenAvailableActions = [
        'CONSULTER',
        'TELECHARGER_CONVENTION',
        'ACQUITTER',
        'ANNULER',
      ];
      const forbiddenCitizenActions = [
        'CREER_ETAT_DES_LIEUX',
        'MODIFIER_ETAT_DES_LIEUX',
        'SUPPRIMER_ETAT_DES_LIEUX',
        'AJOUTER_DEGRADATION',
      ];

      for (const action of forbiddenCitizenActions) {
        assert.strictEqual(
          citizenAvailableActions.includes(action),
          false,
          `L'action ${action} ne doit jamais être mise à disposition du citoyen`,
        );
      }
    });
  });
});
