/**
 * =============================================================================
 * Tests Unitaires : RGPD Data Export (GET /api/users/me/export)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Article 15 (Droit d'accès) et Article 20 (Portabilité) du RGPD
 *
 * Vérifie :
 * - Exhaustivité du périmètre exporté (compte, profil, réservations, documents, signatures)
 * - Aucune fuite d'informations sensibles (ex: password_hash jamais retourné)
 * - Étanchéité absolue : un usager n'accède qu'à ses propres données
 * - Refus d'accès sans authentification valide
 * - Format JSON structuré avec métadonnées et en-têtes sécurisés
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { AuthService } from '../../src/backend/modules/auth/auth.service';
import { AuthController } from '../../src/backend/modules/auth/auth.controller';
import { IAuthRepository, UserWithProfile } from '../../src/backend/modules/auth/auth.repository';
import { IReservationsRepository } from '../../src/backend/modules/reservations/reservations.types';
import { IDocumentsRepository } from '../../src/backend/modules/documents/documents.repository';
import { ISignaturesRepository } from '../../src/backend/modules/signatures/signatures.repository';
import { NotFoundError, UnauthorizedError } from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

describe('RGPD Export Unit Tests (Phase 17)', () => {
  const userId1 = randomUUID();
  const userId2 = randomUUID();

  const mockUser1: UserWithProfile = {
    user: {
      id: userId1,
      email: 'usager1@ville-test.fr',
      password_hash: '$2a$12$SuperSecretHashedPasswordNeverExported',
      franceconnect_sub: null,
      role_id: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date('2026-01-10T10:00:00Z'),
      consent_rgpd_version: 'v1.0',
      last_login_at: new Date('2026-09-15T08:30:00Z'),
      anonymized_at: null,
      created_at: new Date('2026-01-10T10:00:00Z'),
      updated_at: new Date('2026-01-10T10:00:00Z'),
    },
    profile: {
      user_id: userId1,
      profile_type: 'PARTICULIER_RESIDENT',
      nom: 'Dupont',
      prenom: 'Jean',
      organisation_nom: null,
      numero_siret: null,
      telephone: '0601020304',
      adresse_ligne1: '10 Rue des Fleurs',
      adresse_ligne2: 'Bâtiment B',
      code_postal: '38080',
      ville: "L'Isle-d'Abeau",
      justificatif_domicile_valide: true,
      justificatif_domicile_doc_id: 'doc-dom-1',
      justificatif_domicile_date: new Date('2026-01-10T10:00:00Z'),
      created_at: new Date('2026-01-10T10:00:00Z'),
      updated_at: new Date('2026-01-10T10:00:00Z'),
    },
  };

  const mockUser2: UserWithProfile = {
    user: {
      id: userId2,
      email: 'usager2@ville-test.fr',
      password_hash: '$2a$12$AnotherSecretHashedPassword',
      franceconnect_sub: null,
      role_id: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
      must_change_password: false,
      consent_rgpd_at: new Date('2026-02-01T12:00:00Z'),
      consent_rgpd_version: 'v1.0',
      last_login_at: null,
      anonymized_at: null,
      created_at: new Date('2026-02-01T12:00:00Z'),
      updated_at: new Date('2026-02-01T12:00:00Z'),
    },
    profile: undefined,
  };

  const mockReservations = [
    {
      id: 'res-1',
      reference: 'RES-2026-000001',
      user_id: userId1,
      titre_evenement: 'Anniversaire 30 ans',
      nature_evenement: 'FETE_PRIVEE' as const,
      nombre_personnes_attendu: 50,
      statut: 'VALIDEE' as const,
      date_expiration_option: null,
      motif_refus: null,
      motif_annulation: null,
      montant_total_ht_centimes: 12000,
      montant_total_ttc_centimes: 14400,
      caution_totale_centimes: 50000,
      statut_paiement: 'PAYE' as const,
      statut_caution: 'RECUE_VALIDE' as const,
      attestation_assurance_doc_id: 'doc-assur-1',
      date_demande: new Date('2026-03-01T10:00:00Z'),
      date_decision: new Date('2026-03-02T14:00:00Z'),
      decision_par_user_id: 'admin-1',
      created_at: new Date('2026-03-01T10:00:00Z'),
      updated_at: new Date('2026-03-02T14:00:00Z'),
      rooms: [
        {
          id: 'slot-1',
          reservation_id: 'res-1',
          room_id: 'room-1',
          room_nom: 'Grande Salle Polyvalente',
          room_code: 'GSP',
          date_debut: new Date('2026-05-10T14:00:00Z'),
          date_fin: new Date('2026-05-10T23:00:00Z'),
          tariff_id: 'tariff-1',
          prix_ttc_centimes: 14400,
          caution_centimes: 50000,
          statut_creneau: 'CONFIRME' as const,
          created_at: new Date('2026-03-01T10:00:00Z'),
        },
      ],
      equipments: [
        {
          id: 'eq-slot-1',
          reservation_id: 'res-1',
          equipment_id: 'eq-1',
          equipment_nom: 'Vidéoprojecteur HD',
          equipment_code: 'VP-01',
          quantite: 1,
          date_debut: new Date('2026-05-10T14:00:00Z'),
          date_fin: new Date('2026-05-10T23:00:00Z'),
          tariff_id: null,
          prix_unitaire_ttc_centimes: 0,
          prix_total_ttc_centimes: 0,
          statut_preparation: 'PREPARE' as const,
          created_at: new Date('2026-03-01T10:00:00Z'),
        },
      ],
    },
  ];

  const mockDocuments = [
    {
      id: 'doc-assur-1',
      reference: 'DOC-2026-ASSUR01',
      type: 'ATTESTATION_ASSURANCE' as const,
      nom_fichier: 'assurance_habitation_2026.pdf',
      mime_type: 'application/pdf',
      taille_octets: 154200,
      checksum_sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      storage_uri: 'local://documents/doc-assur-1.pdf',
      statut_verification: 'VALIDE' as const,
      metadata: { originalName: 'assurance.pdf' },
      uploader_user_id: userId1,
      created_at: new Date('2026-03-01T10:05:00Z'),
      updated_at: new Date('2026-03-02T11:00:00Z'),
    },
  ];

  const mockSignatures = [
    {
      id: 'sig-1',
      document_id: 'doc-convention-1',
      signed_by_user_id: userId1,
      role_signataire: 'USAGER' as const,
      date_signature: new Date('2026-03-02T15:30:00Z'),
      ip_signataire: '192.168.1.50',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      methode_signature: 'VALIDATION_FORMELLE' as const,
      signature_hash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
      certificat_reference: null,
      created_at: new Date('2026-03-02T15:30:00Z'),
      signer_email: 'usager1@ville-test.fr',
      signer_nom: 'Dupont',
      signer_prenom: 'Jean',
    },
  ];

  const mockAuthRepo: IAuthRepository = {
    findByEmail: async email => {
      if (email === mockUser1.user.email) return mockUser1;
      if (email === mockUser2.user.email) return mockUser2;
      return null;
    },
    findById: async id => {
      if (id === userId1) return mockUser1;
      if (id === userId2) return mockUser2;
      return null;
    },
    createUser: async () => mockUser1,
    updateLastLogin: async () => {},
    updatePassword: async () => mockUser1,
    roleExists: async () => true,
  };

  const mockReservationsRepo: Partial<IReservationsRepository> = {
    findByUserId: async uid => {
      if (uid === userId1) {
        return { items: mockReservations as any, total: mockReservations.length };
      }
      return { items: [], total: 0 };
    },
  };

  const mockDocumentsRepo: Partial<IDocumentsRepository> = {
    findAll: async filters => {
      if (filters?.uploader_user_id === userId1) {
        return mockDocuments;
      }
      return [];
    },
  };

  const mockSignaturesRepo: Partial<ISignaturesRepository> = {
    findBySignedByUserId: async uid => {
      if (uid === userId1) {
        return mockSignatures;
      }
      return [];
    },
  };

  const service = new AuthService(
    mockAuthRepo,
    mockReservationsRepo as any,
    mockDocumentsRepo as any,
    mockSignaturesRepo as any,
  );

  const controller = new AuthController(service);

  describe('Service: exportUserData', () => {
    it("devrait consolider l'intégralité des données personnelles de l'usager sans fuite de mot de passe", async () => {
      const data = await service.exportUserData(userId1);

      // Métadonnées
      assert.strictEqual(data.exportMetadata.requestedByUserId, userId1);
      assert.ok(data.exportMetadata.generatedAt);
      assert.ok(data.exportMetadata.rgpdArticle.includes('15'));

      // Compte : pas de mot de passe
      assert.strictEqual(data.account.id, userId1);
      assert.strictEqual(data.account.email, 'usager1@ville-test.fr');
      assert.strictEqual((data.account as any).password_hash, undefined);
      assert.strictEqual((data.account as any).password, undefined);

      // Profil
      assert.ok(data.profile);
      assert.strictEqual(data.profile?.nom, 'Dupont');
      assert.strictEqual(data.profile?.prenom, 'Jean');
      assert.strictEqual(data.profile?.telephone, '0601020304');
      assert.strictEqual(data.profile?.ville, "L'Isle-d'Abeau");

      // Réservations
      assert.strictEqual(data.reservations.length, 1);
      assert.strictEqual(data.reservations[0].reference, 'RES-2026-000001');
      assert.strictEqual(data.reservations[0].rooms.length, 1);
      assert.strictEqual(data.reservations[0].rooms[0].roomNom, 'Grande Salle Polyvalente');
      assert.strictEqual(data.reservations[0].equipments.length, 1);

      // Documents
      assert.strictEqual(data.documents.length, 1);
      assert.strictEqual(data.documents[0].nomFichier, 'assurance_habitation_2026.pdf');

      // Signatures
      assert.strictEqual(data.signatures.length, 1);
      assert.strictEqual(data.signatures[0].methodeSignature, 'VALIDATION_FORMELLE');
      assert.strictEqual(data.signatures[0].ipSignataire, '192.168.1.50');
    });

    it('devrait retourner un profil null et des listes vides pour un usager sans historique', async () => {
      const data = await service.exportUserData(userId2);

      assert.strictEqual(data.account.id, userId2);
      assert.strictEqual(data.account.email, 'usager2@ville-test.fr');
      assert.strictEqual(data.profile, null);
      assert.strictEqual(data.reservations.length, 0);
      assert.strictEqual(data.documents.length, 0);
      assert.strictEqual(data.signatures.length, 0);
    });

    it('devrait rejeter avec NotFoundError si l’utilisateur est introuvable', async () => {
      await assert.rejects(
        async () => {
          await service.exportUserData(randomUUID());
        },
        (err: unknown) => {
          assert.ok(err instanceof NotFoundError);
          return true;
        },
      );
    });
  });

  describe('Controller: exportMe (GET /api/users/me/export)', () => {
    it('devrait retourner 200 OK avec le payload consolidé et les en-têtes sécurisés pour l’usager authentifié', async () => {
      const { token } = service.generateToken({
        sub: userId1,
        email: 'usager1@ville-test.fr',
        role: USER_ROLES.CITOYEN,
        statut: 'ACTIF',
      });

      const req = new NextRequest('http://localhost:3000/api/users/me/export', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
          'user-agent': 'TestAgent/1.0',
        },
      });

      const res = await controller.exportMe(req);
      assert.strictEqual(res.status, 200);

      // En-têtes RGPD
      assert.strictEqual(
        res.headers.get('cache-control'),
        'private, no-cache, no-store, must-revalidate',
      );
      assert.strictEqual(
        res.headers.get('content-disposition'),
        `attachment; filename="export-rgpd-${userId1}.json"`,
      );

      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.account.id, userId1);
      assert.strictEqual(json.data.reservations.length, 1);
      assert.strictEqual(json.data.documents.length, 1);
      assert.strictEqual(json.data.signatures.length, 1);
    });

    it('devrait refuser avec 401 Unauthorized si aucun jeton d’authentification n’est fourni', async () => {
      const req = new NextRequest('http://localhost:3000/api/users/me/export', {
        method: 'GET',
      });

      const res = await controller.exportMe(req);
      assert.strictEqual(res.status, 401);
      const json = await res.json();
      assert.strictEqual(json.success, false);
    });

    it('étanchéité stricte : un usager B ne peut jamais recevoir les données de l’usager A', async () => {
      const { token } = service.generateToken({
        sub: userId2,
        email: 'usager2@ville-test.fr',
        role: USER_ROLES.CITOYEN,
        statut: 'ACTIF',
      });

      const req = new NextRequest('http://localhost:3000/api/users/me/export', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      const res = await controller.exportMe(req);
      assert.strictEqual(res.status, 200);
      const json = await res.json();

      // Vérification absolue : seules les données de userId2 sont renvoyées
      assert.strictEqual(json.data.account.id, userId2);
      assert.strictEqual(json.data.reservations.length, 0); // aucune réservation de user1
      assert.strictEqual(json.data.documents.length, 0); // aucun document de user1
      assert.strictEqual(json.data.signatures.length, 0); // aucune signature de user1
    });
  });
});
