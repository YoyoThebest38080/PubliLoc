/**
 * =============================================================================
 * Tests Unitaires : Module Gabarit de Facturation (InvoiceTemplateService)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Règles de validation CDC & Migration 005
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { InvoiceTemplateService } from '../../src/backend/modules/invoice-template/invoice-template.service';
import { IInvoiceTemplateRepository } from '../../src/backend/modules/invoice-template/invoice-template.repository';
import {
  InvoiceTemplateConfigEntity,
  UpdateInvoiceTemplateInput,
} from '../../src/backend/modules/invoice-template/invoice-template.types';
import {
  BadRequestError,
  NotFoundError,
  ValidationError,
} from '../../src/backend/errors/app-error';
import { USER_ROLES } from '../../src/backend/modules/auth/auth.types';

const mockDefaultEntity: InvoiceTemplateConfigEntity = {
  id: 1,
  nom_entite: "Commune de L'Isle-d'Abeau",
  adresse_ligne1: "12 Rue de l'Hôtel de Ville",
  adresse_ligne2: null,
  code_postal: '38080',
  ville: "L'Isle-d'Abeau",
  siret: '21380193400010',
  email_contact: 'contact@mairie-ida.fr',
  telephone_contact: '04 74 18 20 00',
  iban_masque: null,
  mentions_legales_pied_page: null,
  logo_document_id: null,
  updated_at: new Date('2026-09-14T08:00:00.000Z'),
};

const mockAdminUser = {
  sub: '00000000-0000-0000-0000-000000000001',
  email: 'admin.test@publiloc.fr',
  role: USER_ROLES.ADMINISTRATEUR,
  statut: 'ACTIF' as const,
};

describe('InvoiceTemplateService — Tests Unitaires', () => {
  it('Lecture réussie : retourne le DTO camelCase correspondant à l’entité en base', async () => {
    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => ({ ...mockDefaultEntity }),
      updateTemplateConfig: async () => ({ ...mockDefaultEntity }),
      documentExists: async () => false,
      recordAuditLog: async () => {},
    };

    const service = new InvoiceTemplateService(mockRepo);
    const result = await service.getTemplateConfig('test-cid');

    assert.strictEqual(result.id, 1);
    assert.strictEqual(result.nomEntite, "Commune de L'Isle-d'Abeau");
    assert.strictEqual(result.adresseLigne1, "12 Rue de l'Hôtel de Ville");
    assert.strictEqual(result.codePostal, '38080');
    assert.strictEqual(result.ville, "L'Isle-d'Abeau");
    assert.strictEqual(result.siret, '21380193400010');
    assert.strictEqual(result.emailContact, 'contact@mairie-ida.fr');
    assert.strictEqual(result.telephoneContact, '04 74 18 20 00');
    assert.strictEqual(result.logoDocumentId, null);
    assert.strictEqual(result.updatedAt, '2026-09-14T08:00:00.000Z');
  });

  it('Lecture : lève NotFoundError si la configuration (id = 1) est absente', async () => {
    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => null,
      updateTemplateConfig: async () => ({ ...mockDefaultEntity }),
      documentExists: async () => false,
      recordAuditLog: async () => {},
    };

    const service = new InvoiceTemplateService(mockRepo);

    await assert.rejects(
      async () => service.getTemplateConfig('test-cid'),
      (err: unknown) => {
        assert(err instanceof NotFoundError);
        assert.match((err as NotFoundError).message, /Gabarit de facturation introuvable/);
        return true;
      }
    );
  });

  it('Modification réussie : met à jour les champs et retourne le DTO actualisé', async () => {
    let capturedFields: Partial<InvoiceTemplateConfigEntity> = {};
    let auditRecorded = false;

    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => ({ ...mockDefaultEntity }),
      updateTemplateConfig: async (fields) => {
        capturedFields = fields;
        return {
          ...mockDefaultEntity,
          ...fields,
          updated_at: new Date('2026-09-14T09:00:00.000Z'),
        };
      },
      documentExists: async () => false,
      recordAuditLog: async () => {
        auditRecorded = true;
      },
    };

    const service = new InvoiceTemplateService(mockRepo);

    const updatePayload: UpdateInvoiceTemplateInput = {
      nomEntite: 'Mairie de L’Isle-d’Abeau (Direction Générale)',
      adresseLigne1: '14 Rue de l’Hôtel de Ville',
      adresseLigne2: 'Bâtiment B - Étage 2',
      codePostal: '38081',
      ville: 'L’Isle d’Abeau Cedex',
      siret: '21380193400028',
      emailContact: 'comptabilite@mairie-ida.fr',
      telephoneContact: '04 74 18 20 50',
      ibanMasque: 'FR76 **** **** **** **** 1234',
      mentionsLegalesPiedPage: 'TVA non applicable, art. 260 B du CGI.',
    };

    const result = await service.updateTemplateConfig(updatePayload, {
      adminUser: mockAdminUser,
    });

    assert.strictEqual(capturedFields.nom_entite, 'Mairie de L’Isle-d’Abeau (Direction Générale)');
    assert.strictEqual(capturedFields.siret, '21380193400028');
    assert.strictEqual(capturedFields.iban_masque, 'FR76 **** **** **** **** 1234');
    assert.strictEqual(result.siret, '21380193400028');
    assert.strictEqual(result.adresseLigne2, 'Bâtiment B - Étage 2');
    assert.strictEqual(result.mentionsLegalesPiedPage, 'TVA non applicable, art. 260 B du CGI.');
    assert.strictEqual(auditRecorded, true);
  });

  it('Rejet d’un SIRET mal formé : lève ValidationError si la longueur est différente de 14 chiffres', async () => {
    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => ({ ...mockDefaultEntity }),
      updateTemplateConfig: async () => ({ ...mockDefaultEntity }),
      documentExists: async () => false,
      recordAuditLog: async () => {},
    };

    const service = new InvoiceTemplateService(mockRepo);

    // Trop court (13 chiffres)
    await assert.rejects(
      async () =>
        service.updateTemplateConfig(
          { siret: '1234567890123' },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        assert.match(
          JSON.stringify((err as ValidationError).details),
          /Le numéro SIRET doit être composé d’exactement 14 chiffres/
        );
        return true;
      }
    );

    // Caractères non numériques
    await assert.rejects(
      async () =>
        service.updateTemplateConfig(
          { siret: '2138019340001A' },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );

    // Trop long (15 chiffres)
    await assert.rejects(
      async () =>
        service.updateTemplateConfig(
          { siret: '213801934000100' },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );
  });

  it('Rejet d’un logoDocumentId inexistant : lève BadRequestError avec message explicite d’invitation au téléversement préalable', async () => {
    const nonExistentUuid = 'a1b2c3d4-e5f6-4a8b-9c0d-1e2f3a4b5c6d';

    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => ({ ...mockDefaultEntity }),
      updateTemplateConfig: async () => ({ ...mockDefaultEntity }),
      documentExists: async (docId) => {
        assert.strictEqual(docId, nonExistentUuid);
        return false; // Document inexistant
      },
      recordAuditLog: async () => {},
    };

    const service = new InvoiceTemplateService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateTemplateConfig(
          { logoDocumentId: nonExistentUuid },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof BadRequestError);
        assert.match(
          (err as BadRequestError).message,
          /Le document spécifié pour le logo .* est introuvable\. Veuillez téléverser le document au préalable par un autre moyen/
        );
        return true;
      }
    );
  });

  it('Acceptation d’un logoDocumentId valide existant en base', async () => {
    const validUuid = '11111111-1111-4111-a111-111111111111';

    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => ({ ...mockDefaultEntity }),
      updateTemplateConfig: async (fields) => ({
        ...mockDefaultEntity,
        ...fields,
      }),
      documentExists: async (docId) => docId === validUuid,
      recordAuditLog: async () => {},
    };

    const service = new InvoiceTemplateService(mockRepo);

    const result = await service.updateTemplateConfig(
      { logoDocumentId: validUuid },
      { adminUser: mockAdminUser }
    );

    assert.strictEqual(result.logoDocumentId, validUuid);
  });

  it('Rejet si aucun champ n’est fourni pour la mise à jour (payload vide)', async () => {
    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => ({ ...mockDefaultEntity }),
      updateTemplateConfig: async () => ({ ...mockDefaultEntity }),
      documentExists: async () => false,
      recordAuditLog: async () => {},
    };

    const service = new InvoiceTemplateService(mockRepo);

    await assert.rejects(
      async () => service.updateTemplateConfig({}, { adminUser: mockAdminUser }),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );
  });

  it('Rejet si un champ obligatoire est fourni vide (ex: nomEntite = "")', async () => {
    const mockRepo: IInvoiceTemplateRepository = {
      getTemplateConfig: async () => ({ ...mockDefaultEntity }),
      updateTemplateConfig: async () => ({ ...mockDefaultEntity }),
      documentExists: async () => false,
      recordAuditLog: async () => {},
    };

    const service = new InvoiceTemplateService(mockRepo);

    await assert.rejects(
      async () =>
        service.updateTemplateConfig(
          { nomEntite: '   ' },
          { adminUser: mockAdminUser }
        ),
      (err: unknown) => {
        assert(err instanceof ValidationError);
        return true;
      }
    );
  });
});
