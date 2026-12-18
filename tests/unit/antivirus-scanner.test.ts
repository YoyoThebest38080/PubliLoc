/**
 * =============================================================================
 * Tests Unitaires : Scanner Antivirus ClamAV & Résilience (Fail-Closed)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérifie le comportement de ClamAvScanner :
 * - Analyse d'un buffer sain via protocole clamd zINSTREAM
 * - Détection et extraction du nom de menace sur fichier infecté
 * - Résilience et Fail-Closed lors d'indisponibilité ou timeout
 * - Vérification du statut de santé (ping)
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import net from 'net';
import {
  ClamAvScanner,
  AntiVirusInfectedError,
  AntiVirusUnavailableError,
} from '../../src/backend/services/antivirus';
import { HttpStatus } from '../../src/backend/errors/http-status';
import { ValidationError, AppError } from '../../src/backend/errors/app-error';

describe('AntiVirus Scanner Unit Tests', () => {
  describe('ClamAvScanner avec daemon TCP simulé', () => {
    it('devrait retourner isClean: true lorsque ClamAV renvoie "stream: OK"', async () => {
      let receivedCommand = false;
      let serverReceivedBytes = 0;

      const server = net.createServer(socket => {
        socket.on('data', data => {
          const str = data.toString('utf8');
          if (str.includes('zINSTREAM')) {
            receivedCommand = true;
          }
          serverReceivedBytes += data.length;
          // Dès réception du flux, on renvoie "stream: OK\0"
          socket.write('stream: OK\0');
          socket.end();
        });
      });

      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
      const address = server.address() as net.AddressInfo;

      try {
        const scanner = new ClamAvScanner({
          host: '127.0.0.1',
          port: address.port,
          timeoutMs: 3000,
        });

        const testBuffer = Buffer.from('PDF saint et propre sans code malveillant');
        const result = await scanner.scan(testBuffer, { filename: 'document_sain.pdf' });

        assert.strictEqual(result.isClean, true);
        assert.strictEqual(result.scanner, 'ClamAV');
        assert.strictEqual(result.virusName, undefined);
        assert.strictEqual(receivedCommand, true);
        assert.ok(serverReceivedBytes > 0);
      } finally {
        server.close();
      }
    });

    it('devrait retourner isClean: false et extraire le nom du virus sur "stream: <Nom> FOUND"', async () => {
      const server = net.createServer(socket => {
        socket.on('data', () => {
          socket.write('stream: Eicar-Test-Signature FOUND\0');
          socket.end();
        });
      });

      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
      const address = server.address() as net.AddressInfo;

      try {
        const scanner = new ClamAvScanner({
          host: '127.0.0.1',
          port: address.port,
          timeoutMs: 3000,
        });

        const infectedBuffer = Buffer.from(
          'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
        );
        const result = await scanner.scan(infectedBuffer, { filename: 'eicar.com' });

        assert.strictEqual(result.isClean, false);
        assert.strictEqual(result.scanner, 'ClamAV');
        assert.strictEqual(result.virusName, 'Eicar-Test-Signature');
      } finally {
        server.close();
      }
    });

    it('devrait lever AntiVirusUnavailableError (Fail-Closed) si le port est fermé / refus de connexion', async () => {
      // Port arbitraire inutilisé garanti fermé (par exemple 64998)
      const scanner = new ClamAvScanner({
        host: '127.0.0.1',
        port: 64998,
        timeoutMs: 1000,
      });

      const buffer = Buffer.from('Test de résilience');

      await assert.rejects(
        async () => {
          await scanner.scan(buffer);
        },
        (err: unknown) => {
          assert.ok(err instanceof AntiVirusUnavailableError);
          assert.strictEqual(err.statusCode, HttpStatus.SERVICE_UNAVAILABLE);
          assert.strictEqual(err.code, 'ANTIVIRUS_UNAVAILABLE');
          assert.match(err.message, /temporairement indisponible/);
          return true;
        },
      );
    });

    it('devrait lever AntiVirusUnavailableError en cas de timeout socket', async () => {
      // Serveur qui accepte la connexion mais ne répond jamais
      const server = net.createServer(() => {
        // Ne répond rien volontairement pour déclencher le timeout
      });

      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
      const address = server.address() as net.AddressInfo;

      try {
        const scanner = new ClamAvScanner({
          host: '127.0.0.1',
          port: address.port,
          timeoutMs: 200, // Timeout court de 200ms
        });

        const buffer = Buffer.from('Test de timeout');

        await assert.rejects(
          async () => {
            await scanner.scan(buffer);
          },
          (err: unknown) => {
            assert.ok(err instanceof AntiVirusUnavailableError);
            assert.match(err.message, /temporairement indisponible/);
            return true;
          },
        );
      } finally {
        server.close();
      }
    });

    it('devrait répondre true à ping() si le daemon renvoie PONG et false sinon', async () => {
      const server = net.createServer(socket => {
        socket.on('data', data => {
          if (data.toString('utf8').includes('zPING')) {
            socket.write('PONG\0');
            socket.end();
          }
        });
      });

      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
      const address = server.address() as net.AddressInfo;

      try {
        const scanner = new ClamAvScanner({
          host: '127.0.0.1',
          port: address.port,
        });

        const isAlive = await scanner.ping();
        assert.strictEqual(isAlive, true);

        // Sur un port inaccessible
        const deadScanner = new ClamAvScanner({
          host: '127.0.0.1',
          port: 64997,
        });
        const isDead = await deadScanner.ping();
        assert.strictEqual(isDead, false);
      } finally {
        server.close();
      }
    });
  });

  describe('Classes d’erreurs AntiVirus', () => {
    it('AntiVirusInfectedError doit hériter de ValidationError et renvoyer HTTP 422', () => {
      const err = new AntiVirusInfectedError('Exploit.PDF.Malicious');
      assert.ok(err instanceof ValidationError);
      assert.ok(err instanceof AppError);
      assert.strictEqual(err.statusCode, HttpStatus.UNPROCESSABLE_ENTITY);
      assert.strictEqual(err.code, 'VALIDATION_ERROR');
      assert.strictEqual(err.virusName, 'Exploit.PDF.Malicious');
      assert.match(err.message, /Exploit\.PDF\.Malicious/);
    });

    it('AntiVirusUnavailableError doit hériter de AppError et renvoyer HTTP 503', () => {
      const err = new AntiVirusUnavailableError();
      assert.ok(err instanceof AppError);
      assert.strictEqual(err.statusCode, HttpStatus.SERVICE_UNAVAILABLE);
      assert.strictEqual(err.code, 'ANTIVIRUS_UNAVAILABLE');
      assert.match(err.message, /temporairement indisponible/);
    });
  });
});
