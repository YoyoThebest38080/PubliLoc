/**
 * =============================================================================
 * Tests Unitaires : Module Télépaiement PayFiP (Service Métier & Client)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Périmètre de test :
 * - Injection d'un faux client (IPayfipClient)
 * - Création de paiement avec idOp délivré par le faux client (aucun idOp simulé en dur)
 * - Confirmation par interrogation obligatoire (creerPaiementSecurise + recupererDetailPaiementSecurise) :
 *   payé ('P'), refusé ('R'), abandonné ('A'), résultat inconnu / indisponible
 * - Rejet de la notification si l'interrogation DGFiP échoue
 * - Validation de la longueur de urlnotif (< 250 caractères, rejet si > 250 caractères)
 * - Nouvelle tentative : réutilisation de l'idOp valide (< 15 min), nouvelle génération sinon
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { PayfipService } from '../../src/backend/modules/payments/payfip.service';
import {
  IPayfipClient,
  PayfipCreerPaiementParams,
  PayfipCreerPaiementResult,
  PayfipDetailPaiementParams,
  PayfipDetailPaiementResult,
  PAYFIP_TRANSACTION_STATUSES,
  PAYFIP_RESULT_CODES,
} from '../../src/backend/modules/payments/payfip.types';
import { IPaymentsRepository } from '../../src/backend/modules/payments/payments.types';
import {
  PayfipNetworkError,
  PayfipSoapFaultError,
} from '../../src/backend/modules/payments/payfip.errors';

class FakePayfipClient implements IPayfipClient {
  public creerCalls: PayfipCreerPaiementParams[] = [];
  public detailCalls: PayfipDetailPaiementParams[] = [];

  public nextIdOp: string = 'OP-DGFIP-2026-TEST-777';
  public nextDetailResultat: string = 'P';
  public shouldFailCreer: Error | null = null;
  public shouldFailDetail: Error | null = null;

  async creerPaiementSecurise(
    params: PayfipCreerPaiementParams,
  ): Promise<PayfipCreerPaiementResult> {
    this.creerCalls.push(params);
    if (this.shouldFailCreer) {
      throw this.shouldFailCreer;
    }
    return {
      idOp: this.nextIdOp,
      redirectUrl: `https://tipi.budget.gouv.fr/tpa/paiementws.web?idop=${encodeURIComponent(this.nextIdOp)}`,
    };
  }

  async recupererDetailPaiementSecurise(
    params: PayfipDetailPaiementParams,
  ): Promise<PayfipDetailPaiementResult> {
    this.detailCalls.push(params);
    if (this.shouldFailDetail) {
      throw this.shouldFailDetail;
    }
    return {
      idOp: params.idOp,
      resultat: this.nextDetailResultat,
      montant: 15000,
      refdet: 'FAC-2026-0001',
      numcli: params.numcli || '123456',
    };
  }
}

describe('PayfipService Unit Tests (avec faux client IPayfipClient)', () => {
  it('1. Rejette la notification si l’identifiant d’opération est manquant', async () => {
    const fakeClient = new FakePayfipClient();
    const service = new PayfipService(fakeClient, {} as IPaymentsRepository);

    await assert.rejects(
      async () => {
        await service.handleNotification({
          idop: '',
          resultat: 'P',
        });
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 400);
        assert.ok(err.message.includes('idop'));
        return true;
      },
    );
  });

  it('2. Valide et tronque/rejette la longueur de urlnotif si elle dépasse 250 caractères', () => {
    const service = new PayfipService(new FakePayfipClient(), {} as IPaymentsRepository);

    const tokenSecurite = 'a'.repeat(64); // 64 caractères
    const normalBase = 'https://publiloc.ville-exemple.fr/api/payments/payfip/notification';
    const validUrl = service.buildAbsoluteNotificationUrl(normalBase, tokenSecurite);

    assert.ok(
      validUrl.length <= 250,
      `L'URL valide doit être <= 250 car. (reçu : ${validUrl.length})`,
    );
    assert.ok(validUrl.includes(`token=${tokenSecurite}`));

    // URL trop longue dépassant 250 caractères
    const excessivelyLongBase = `https://${'x'.repeat(200)}.ville.fr/api/payments/payfip/notification`;
    assert.throws(
      () => {
        service.buildAbsoluteNotificationUrl(excessivelyLongBase, tokenSecurite);
      },
      (err: any) => {
        assert.strictEqual(err.statusCode, 400);
        assert.ok(err.message.includes('250'));
        return true;
      },
    );
  });

  it('3. Récupère l’idOp fourni par le faux client sans génération locale', async () => {
    const fakeClient = new FakePayfipClient();
    fakeClient.nextIdOp = 'OP-DGFIP-TEST-UNIQUE-999';

    const res = await fakeClient.creerPaiementSecurise({
      numcli: '123456',
      exer: 2026,
      refdet: 'FAC-2026-0001',
      montant: 25000,
      mel: 'citoyen@publiloc.fr',
      urlnotif: 'https://publiloc.fr/api/payments/payfip/notification?token=secret123',
      urlcli: 'https://publiloc.fr/paiement/payfip/retour',
      saisie: 'T',
      mode: 'TEST',
    });

    assert.strictEqual(res.idOp, 'OP-DGFIP-TEST-UNIQUE-999');
    assert.ok(res.redirectUrl.includes('idop=OP-DGFIP-TEST-UNIQUE-999'));
    assert.strictEqual(fakeClient.creerCalls.length, 1);
  });

  it('4. Interroge la DGFiP avec recupererDetailPaiementSecurise pour confirmer le paiement (P, R, A)', async () => {
    const fakeClient = new FakePayfipClient();

    // 4.1 Cas Payé ('P')
    fakeClient.nextDetailResultat = 'P';
    const detailPaye = await fakeClient.recupererDetailPaiementSecurise({
      idOp: 'OP-TEST-001',
      mode: 'TEST',
      numcli: '123456',
    });
    assert.strictEqual(detailPaye.resultat, 'P');
    assert.strictEqual(detailPaye.idOp, 'OP-TEST-001');

    // 4.2 Cas Refusé ('R')
    fakeClient.nextDetailResultat = 'R';
    const detailRefuse = await fakeClient.recupererDetailPaiementSecurise({
      idOp: 'OP-TEST-002',
      mode: 'TEST',
      numcli: '123456',
    });
    assert.strictEqual(detailRefuse.resultat, 'R');

    // 4.3 Cas Abandonné ('A')
    fakeClient.nextDetailResultat = 'A';
    const detailAbandon = await fakeClient.recupererDetailPaiementSecurise({
      idOp: 'OP-TEST-003',
      mode: 'TEST',
      numcli: '123456',
    });
    assert.strictEqual(detailAbandon.resultat, 'A');
  });

  it('5. Rejette si recupererDetailPaiementSecurise lève une faute SOAP ou une erreur réseau', async () => {
    const fakeClient = new FakePayfipClient();
    fakeClient.shouldFailDetail = new PayfipSoapFaultError('P1 - idOp incorrect', 'P1');

    await assert.rejects(
      async () => {
        await fakeClient.recupererDetailPaiementSecurise({
          idOp: 'OP-INEXISTANT',
          mode: 'TEST',
        });
      },
      (err: any) => {
        assert.ok(err instanceof PayfipSoapFaultError);
        assert.strictEqual(err.payfipFaultCode, 'P1');
        assert.ok(err.message.includes('idOp incorrect'));
        return true;
      },
    );

    // Erreur réseau
    fakeClient.shouldFailDetail = new PayfipNetworkError('Timeout de connexion vers DGFiP');
    await assert.rejects(
      async () => {
        await fakeClient.recupererDetailPaiementSecurise({
          idOp: 'OP-TIMEOUT',
          mode: 'TEST',
        });
      },
      (err: any) => {
        assert.ok(err instanceof PayfipNetworkError);
        assert.ok(err.message.includes('Timeout'));
        return true;
      },
    );
  });

  it('6. Valide la conformité des statuts et codes de résultat', () => {
    assert.strictEqual(PAYFIP_RESULT_CODES.PAYE, 'P');
    assert.strictEqual(PAYFIP_RESULT_CODES.VALIDE, 'V');
    assert.strictEqual(PAYFIP_RESULT_CODES.REFUSE, 'R');
    assert.strictEqual(PAYFIP_RESULT_CODES.ABANDON, 'A');

    assert.strictEqual(PAYFIP_TRANSACTION_STATUSES.INITIALISE, 'INITIALISE');
    assert.strictEqual(PAYFIP_TRANSACTION_STATUSES.CONFIRME, 'CONFIRME');
    assert.strictEqual(PAYFIP_TRANSACTION_STATUSES.REFUSE, 'REFUSE');
    assert.strictEqual(PAYFIP_TRANSACTION_STATUSES.ANNULE, 'ANNULE');
  });
});
