/**
 * =============================================================================
 * PubliLoc — Scanner Antivirus ClamAV (clamd daemon via TCP/Socket)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Implémente le protocole binaire standard ClamAV daemon (zINSTREAM) via TCP.
 *
 * Protocole INSTREAM :
 * 1. Connexion au démon clamd (host:port)
 * 2. Envoi de la commande 'zINSTREAM\0'
 * 3. Envoi des chunks sous la forme [taille chunk 4-octets big-endian][données]
 * 4. Envoi de [00 00 00 00] pour terminer le flux
 * 5. Lecture de la réponse :
 *    - 'stream: OK' -> Fichier sain
 *    - 'stream: <VirusName> FOUND' -> Fichier infecté
 *    - 'stream: ... ERROR' -> Erreur clamd
 *
 * Résilience (Fail-Closed) :
 * Si le démon ClamAV ne répond pas, refuse la connexion ou subit un timeout,
 * le scanner lève AntiVirusUnavailableError pour garantir qu'aucun fichier
 * n'échappe à la politique d'inspection.
 * =============================================================================
 */

import net from 'net';
import { IAntiVirusScanner, AntiVirusScanResult, AntiVirusScanOptions } from './antivirus.interface';
import { AntiVirusUnavailableError } from './antivirus.errors';
import { logger } from '../../utils/logger';

export interface ClamAvScannerOptions {
  host?: string;
  port?: number;
  timeoutMs?: number;
}

const DEFAULT_CLAMAV_HOST = '127.0.0.1';
const DEFAULT_CLAMAV_PORT = 3310;
const DEFAULT_CLAMAV_TIMEOUT_MS = 10000;
const CHUNK_SIZE = 64 * 1024; // 64 Ko par paquet réseau

export class ClamAvScanner implements IAntiVirusScanner {
  private readonly host: string;
  private readonly port: number;
  private readonly timeoutMs: number;

  constructor(options?: ClamAvScannerOptions) {
    this.host =
      options?.host ??
      process.env.CLAMAV_HOST ??
      DEFAULT_CLAMAV_HOST;

    const rawPort =
      options?.port ??
      (process.env.CLAMAV_PORT ? parseInt(process.env.CLAMAV_PORT, 10) : DEFAULT_CLAMAV_PORT);
    this.port = Number.isFinite(rawPort) ? rawPort : DEFAULT_CLAMAV_PORT;

    const rawTimeout =
      options?.timeoutMs ??
      (process.env.CLAMAV_TIMEOUT_MS
        ? parseInt(process.env.CLAMAV_TIMEOUT_MS, 10)
        : DEFAULT_CLAMAV_TIMEOUT_MS);
    this.timeoutMs = Number.isFinite(rawTimeout) ? rawTimeout : DEFAULT_CLAMAV_TIMEOUT_MS;
  }

  /**
   * Analyse le contenu binaire d'un document téléversé via le daemon clamd.
   */
  async scan(buffer: Buffer, options?: AntiVirusScanOptions): Promise<AntiVirusScanResult> {
    const startTime = Date.now();
    const correlationId = options?.correlationId;
    const filename = options?.filename || 'document';

    logger.info("Début de l'analyse antivirus du document", {
      context: 'ClamAvScanner.scan',
      correlationId,
      meta: {
        filename,
        mimeType: options?.mimeType,
        sizeBytes: buffer.length,
        scannerHost: this.host,
        scannerPort: this.port,
      },
    });

    return new Promise<AntiVirusScanResult>((resolve, reject) => {
      let isSettled = false;
      const socket = new net.Socket();
      let responseData = '';

      const cleanup = () => {
        socket.removeAllListeners();
        socket.destroy();
      };

      const failUnavailable = (err: Error) => {
        if (isSettled) return;
        isSettled = true;
        cleanup();

        logger.error("Indisponibilité ou échec de communication avec le démon ClamAV", {
          context: 'ClamAvScanner.scan',
          correlationId,
          error: err,
          meta: {
            filename,
            host: this.host,
            port: this.port,
            timeoutMs: this.timeoutMs,
          },
        });

        reject(
          new AntiVirusUnavailableError(
            `Le service d'analyse antivirus (${this.host}:${this.port}) est temporairement indisponible. Par mesure de sécurité, le téléversement du document ne peut être validé.`,
            { originalError: err.message }
          )
        );
      };

      socket.setTimeout(this.timeoutMs);

      socket.on('timeout', () => {
        failUnavailable(
          new Error(`Délai d'attente dépassé (${this.timeoutMs} ms) lors de l'analyse ClamAV`)
        );
      });

      socket.on('error', (err) => {
        failUnavailable(err);
      });

      socket.connect(this.port, this.host, () => {
        // Envoi de la commande INSTREAM terminée par NULL (zINSTREAM)
        socket.write('zINSTREAM\0', (err) => {
          if (err) {
            failUnavailable(err);
            return;
          }

          try {
            // Découpage et envoi du buffer par blocs préfixés par la taille (4 octets big-endian)
            let offset = 0;
            while (offset < buffer.length) {
              const currentChunkSize = Math.min(CHUNK_SIZE, buffer.length - offset);
              const chunk = buffer.subarray(offset, offset + currentChunkSize);

              const sizeHeader = Buffer.alloc(4);
              sizeHeader.writeUInt32BE(chunk.length, 0);

              socket.write(sizeHeader);
              socket.write(chunk);

              offset += currentChunkSize;
            }

            // Marqueur de fin de flux : bloc de taille 0
            const zeroHeader = Buffer.alloc(4);
            zeroHeader.writeUInt32BE(0, 0);
            socket.write(zeroHeader);
          } catch (streamErr: unknown) {
            failUnavailable(
              streamErr instanceof Error ? streamErr : new Error(String(streamErr))
            );
          }
        });
      });

      socket.on('data', (chunk) => {
        responseData += chunk.toString('utf8');
      });

      socket.on('end', () => {
        if (isSettled) return;
        isSettled = true;
        cleanup();

        const durationMs = Date.now() - startTime;
        const cleanedResponse = responseData.replace(/\0/g, '').trim();

        logger.info("Réponse de l'analyse antivirus reçue", {
          context: 'ClamAvScanner.scan',
          correlationId,
          meta: {
            filename,
            durationMs,
            rawResponse: cleanedResponse,
          },
        });

        // Cas 1 : Fichier sain (ex: "stream: OK")
        if (cleanedResponse.includes('stream: OK') || cleanedResponse === 'OK') {
          resolve({
            isClean: true,
            scanner: 'ClamAV',
            durationMs,
          });
          return;
        }

        // Cas 2 : Malware détecté (ex: "stream: Eicar-Signature FOUND")
        const foundMatch = cleanedResponse.match(/stream:\s*(.+?)\s+FOUND/i);
        if (foundMatch) {
          const virusName = foundMatch[1];
          logger.warn("Menace virale détectée dans le document téléversé", {
            context: 'ClamAvScanner.scan',
            correlationId,
            meta: {
              filename,
              virusName,
              durationMs,
            },
          });

          resolve({
            isClean: false,
            virusName,
            scanner: 'ClamAV',
            durationMs,
          });
          return;
        }

        // Cas 3 : Erreur retournée par ClamAV (ex: "stream: ... ERROR")
        failUnavailable(
          new Error(`Réponse anormale du démon ClamAV: ${cleanedResponse || '(vide)'}`)
        );
      });
    });
  }

  /**
   * Vérifie la disponibilité du démon ClamAV via la commande PING.
   */
  async ping(): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const socket = new net.Socket();
      socket.setTimeout(2000);

      const cleanup = () => {
        socket.removeAllListeners();
        socket.destroy();
      };

      socket.on('timeout', () => {
        cleanup();
        resolve(false);
      });

      socket.on('error', () => {
        cleanup();
        resolve(false);
      });

      socket.connect(this.port, this.host, () => {
        socket.write('zPING\0');
      });

      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8').replace(/\0/g, '').trim();
        cleanup();
        resolve(text.includes('PONG'));
      });
    });
  }
}
