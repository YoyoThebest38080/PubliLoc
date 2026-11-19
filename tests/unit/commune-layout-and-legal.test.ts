/**
 * =============================================================================
 * PubliLoc — Tests Unitaires : Configuration Communale, Layout & Pages Légales
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture :
 * 1. Rendu des pages légales et DTOs à partir de commune_config
 * 2. Contrôle RBAC d'accès et d'édition dans le back-office (ADMINISTRATEUR)
 * 3. Présence effective du contraste/thème dans la nouvelle position du Header
 * 4. Présence effective du badge d'accessibilité RGAA 4.1 dans le bloc du Footer
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { CommuneService } from '../../src/backend/modules/commune/commune.service';
import { CommuneRepository, AuditLogParams } from '../../src/backend/modules/commune/commune.repository';
import { CommuneController } from '../../src/backend/modules/commune/commune.controller';
import { CommuneConfigEntity } from '../../src/backend/modules/commune/commune.types';
import { ValidationError } from '../../src/backend/errors/app-error';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

const mockCommuneEntity: CommuneConfigEntity = {
  id: 1,
  nom_commune: "Ville de L'Isle-d'Abeau",
  code_postal: '38080',
  siret: '21380193400010',
  adresse: "12 Rue de l'Hôtel de Ville",
  telephone: '04 74 18 20 00',
  email_contact: 'gestion.salles@mairie-ida.fr',
  logo_doc_id: null,
  active_theme_id: 'lisledabeau',
  delai_min_reservation_jours: 15,
  delai_annulation_sans_frais_jours: 7,
  duree_validite_option_heures: 72,
  rgpd_duree_conservation_annees: 5,
  reglement_general_doc_id: 'doc-reglement-uuid',
  conditions_generales_texte: 'Conditions générales pour les salles.',
  mentions_legales_texte: "Mentions légales de l'Isle-d'Abeau.",
  horaires_accueil: [
    { jours: 'Lundi au Jeudi', heures: '8h30 - 12h00 & 13h30 - 17h30' },
    { jours: 'Vendredi', heures: '8h30 - 12h00 & 13h30 - 16h30' },
  ],
  horaires_remarques: 'Remise des clés le vendredi.',
  donnees_personnelles_texte: 'Information sur les données personnelles.',
  accessibilite_texte: "Engagement RGAA 4.1 de l'Isle-d'Abeau.",
  accessibilite_statut: 'partiellement_conforme',
};

describe('CommuneService — Rendu et Configuration', () => {
  it('getPublicConfig : expose les champs requis pour le Footer et les pages légales', async () => {
    const mockRepo = {
      getConfig: async () => ({ ...mockCommuneEntity }),
      updateConfig: async () => ({ ...mockCommuneEntity }),
      recordAuditLog: async () => {},
    } as unknown as CommuneRepository;

    const service = new CommuneService(mockRepo);
    const dto = await service.getPublicConfig();

    assert.strictEqual(dto.nomCommune, "Ville de L'Isle-d'Abeau");
    assert.strictEqual(dto.codePostal, '38080');
    assert.strictEqual(dto.telephone, '04 74 18 20 00');
    assert.strictEqual(dto.emailContact, 'gestion.salles@mairie-ida.fr');
    assert.strictEqual(dto.accessibiliteStatut, 'partiellement_conforme');
    assert.strictEqual(dto.mentionsLegalesTexte, "Mentions légales de l'Isle-d'Abeau.");
    assert.strictEqual(dto.donneesPersonnellesTexte, 'Information sur les données personnelles.');
    assert.strictEqual(dto.accessibiliteTexte, "Engagement RGAA 4.1 de l'Isle-d'Abeau.");
    assert.strictEqual(dto.conditionsGeneralesTexte, 'Conditions générales pour les salles.');
    assert.strictEqual(dto.reglementGeneralDocId, 'doc-reglement-uuid');
    assert.strictEqual(dto.horairesAccueil.length, 2);
    assert.strictEqual(dto.horairesAccueil[0].jours, 'Lundi au Jeudi');
  });

  it('updateConfig : valide le format du courriel et rejette une adresse erronée', async () => {
    const mockRepo = {
      getConfig: async () => ({ ...mockCommuneEntity }),
      updateConfig: async () => ({ ...mockCommuneEntity }),
      recordAuditLog: async () => {},
    } as unknown as CommuneRepository;

    const service = new CommuneService(mockRepo);

    await assert.rejects(
      async () => {
        await service.updateConfig(
          { emailContact: 'adresse-non-valide' },
          { userId: 'admin-uuid-1' }
        );
      },
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );
  });

  it('updateConfig : valide les créneaux d’horaires structurés', async () => {
    const mockRepo = {
      getConfig: async () => ({ ...mockCommuneEntity }),
      updateConfig: async () => ({ ...mockCommuneEntity }),
      recordAuditLog: async () => {},
    } as unknown as CommuneRepository;

    const service = new CommuneService(mockRepo);

    await assert.rejects(
      async () => {
        await service.updateConfig(
          {
            // @ts-expect-error test invalide
            horairesAccueil: [{ jours: 'Lundi' }], // manque heures
          },
          { userId: 'admin-uuid-1' }
        );
      },
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );
  });

  it('updateConfig : enregistre la modification et trace dans audit_logs', async () => {
    let recordedAudit: AuditLogParams | null = null;
    const mockRepo = {
      getConfig: async () => ({ ...mockCommuneEntity }),
      updateConfig: async () => ({
        ...mockCommuneEntity,
        horaires_remarques: 'Nouvelle consigne accueil',
      }),
      recordAuditLog: async (params: AuditLogParams) => {
        recordedAudit = params;
      },
    } as unknown as CommuneRepository;

    const service = new CommuneService(mockRepo);
    const updated = await service.updateConfig(
      { horairesRemarques: 'Nouvelle consigne accueil' },
      { userId: 'admin-123', correlationId: 'cid-admin-test' }
    );

    assert.strictEqual(updated.horairesRemarques, 'Nouvelle consigne accueil');
    assert(recordedAudit !== null);
    assert.strictEqual((recordedAudit as AuditLogParams).action, 'MODIF_CONFIG');
    assert.strictEqual((recordedAudit as AuditLogParams).entiteType, 'CONFIGURATION');
    assert.strictEqual((recordedAudit as AuditLogParams).userId, 'admin-123');
  });
});

describe('CommuneController — Contrôle RBAC', () => {
  it('GET /api/commune/config : accessible publiquement sans authentification', async () => {
    const mockRepo = {
      getConfig: async () => ({ ...mockCommuneEntity }),
      updateConfig: async () => ({ ...mockCommuneEntity }),
      recordAuditLog: async () => {},
    } as unknown as CommuneRepository;

    const controller = new CommuneController(new CommuneService(mockRepo));
    const req = new NextRequest('http://localhost:3000/api/commune/config');
    const res = await controller.getPublicConfig(req);

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.nomCommune, "Ville de L'Isle-d'Abeau");
  });

  it('GET /api/admin/commune-config : rejette les requêtes sans authentification', async () => {
    const controller = new CommuneController();
    const req = new NextRequest('http://localhost:3000/api/admin/commune-config');
    const res = await controller.getAdminConfig(req);

    assert.strictEqual(res.status, 401);
  });

  it('GET /api/admin/commune-config : rejette un profil non-administrateur (CITOYEN)', async () => {
    const token = authService.generateToken({
      sub: 'citoyen-user-1',
      email: 'citoyen@example.fr',
      role: USER_ROLES.CITOYEN,
      statut: 'ACTIF',
    }).token;

    const controller = new CommuneController();
    const req = new NextRequest('http://localhost:3000/api/admin/commune-config', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const res = await controller.getAdminConfig(req);

    assert.strictEqual(res.status, 403);
  });

  it('GET /api/admin/commune-config : autorise un ADMINISTRATEUR', async () => {
    const token = authService.generateToken({
      sub: 'admin-user-1',
      email: 'admin@publiloc.fr',
      role: USER_ROLES.ADMINISTRATEUR,
      statut: 'ACTIF',
    }).token;

    const mockRepo = {
      getConfig: async () => ({ ...mockCommuneEntity }),
      updateConfig: async () => ({ ...mockCommuneEntity }),
      recordAuditLog: async () => {},
    } as unknown as CommuneRepository;

    const controller = new CommuneController(new CommuneService(mockRepo));
    const req = new NextRequest('http://localhost:3000/api/admin/commune-config', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const res = await controller.getAdminConfig(req);

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.siret, '21380193400010');
  });
});

describe('Layout Public — Vérification de conformité Header et Footer', () => {
  it('Header.tsx : Le sélecteur de thème et le bouton contraste sont dans la barre de navigation principale', () => {
    const headerPath = path.join(process.cwd(), 'src/ui/layout/Header.tsx');
    const content = fs.readFileSync(headerPath, 'utf8');

    // Vérifie l'absence de l'ancienne barre supérieure institutionnelle
    assert.ok(
      !content.includes('Top Institutional Bar'),
      "L'ancienne barre supérieure institutionnelle ne doit plus être présente"
    );

    // Vérifie la présence des identifiants et contrôles dans la navbar principale
    assert.ok(
      content.includes('id="btn-high-contrast-toggle"'),
      'Le bouton de contraste élevé doit être présent dans le Header'
    );
    assert.ok(
      content.includes('id="btn-theme-selector-trigger"'),
      'Le sélecteur de thème doit être présent dans le Header'
    );
    assert.ok(
      content.includes('Outils d\'accessibilité & Thèmes'),
      'Les contrôles d’accessibilité sont relocalisés au niveau de la barre principale'
    );
  });

  it('Footer.tsx : Le badge RGAA 4.1 est relocalisé dans le bloc principal et la palette est harmonisée', () => {
    const footerPath = path.join(process.cwd(), 'src/ui/layout/Footer.tsx');
    const content = fs.readFileSync(footerPath, 'utf8');

    // Vérifie l'absence de l'ancienne bannière supérieure
    assert.ok(
      !content.includes('Top Banner: RGAA and Republic Statement'),
      "L'ancienne bannière institutionnelle ne doit plus être présente"
    );

    // Vérifie la présence du badge d'accessibilité RGAA 4.1 dans le Footer
    assert.ok(
      content.includes('Accessibilité :'),
      'Le texte d’accessibilité doit être présent'
    );
    assert.ok(
      content.includes('RGAA 4.1'),
      'La mention RGAA 4.1 doit être présente'
    );

    // Vérifie que les données proviennent de l’API /api/commune/config
    assert.ok(
      content.includes('/api/commune/config'),
      'Le Footer doit interroger l’endpoint /api/commune/config'
    );

    // Vérifie l’harmonisation visuelle (palette claire)
    assert.ok(
      content.includes('bg-slate-50'),
      'Le Footer doit utiliser la palette claire (bg-slate-50)'
    );
  });

  it('Pages Légales : Les 4 pages obligatoires existent et sont alimentées par commune_config', () => {
    const pages = [
      'app/mentions-legales/page.tsx',
      'app/donnees-personnelles/page.tsx',
      'app/accessibilite/page.tsx',
      'app/reglement-interieur/page.tsx',
    ];

    for (const p of pages) {
      const fullPath = path.join(process.cwd(), p);
      assert.ok(fs.existsSync(fullPath), `Le fichier ${p} doit exister.`);
      const content = fs.readFileSync(fullPath, 'utf8');
      assert.ok(
        content.includes('/api/commune/config'),
        `${p} doit consommer les données de /api/commune/config`
      );
    }
  });

  it('Mon Compte : Le déclencheur d’export RGPD citoyen est présent', () => {
    const monComptePath = path.join(process.cwd(), 'app/mon-compte/page.tsx');
    const content = fs.readFileSync(monComptePath, 'utf8');

    assert.ok(
      content.includes('/api/users/me/export'),
      'La page /mon-compte doit comporter un appel vers /api/users/me/export'
    );
    assert.ok(
      content.includes('btn-export-rgpd-me'),
      'Le bouton d’export RGPD doit être présent'
    );
  });
});
