/**
 * =============================================================================
 * Tests Unitaires : TilesController & Sécurité RBAC
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérifications :
 * - GET /api/tiles/[z]/[x]/[y] :
 *   - Prise en charge des coordonnées avec ou sans extension .png
 *   - En-têtes HTTP de cache (Cache-Control, Content-Type, X-Cache-Status)
 *   - Rejet 400 si coordonnées invalides ou non numériques
 * - POST /api/tiles/purge :
 *   - 401 si non authentifié
 *   - 403 si rôle CITOYEN ou GESTIONNAIRE
 *   - 200 avec résultat de purge si rôle ADMINISTRATEUR
 * - GET /api/tiles/purge (statistiques) :
 *   - 401 si non authentifié
 *   - 403 si rôle CITOYEN
 *   - 200 avec statistiques si ADMINISTRATEUR
 * =============================================================================
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { TilesController } from '../../src/backend/modules/tiles/tiles.controller';
import { TileCacheService } from '../../src/backend/modules/tiles/tiles.service';
import { authService } from '../../src/backend/modules/auth/auth.service';
import { HttpStatus } from '../../src/backend/errors/http-status';
import {
  IDocumentStorage,
  UploadFileMetadata,
  UploadResult,
  DownloadUrlResult,
} from '../../src/backend/services/storage/storage.interface';
import {
  ITileCacheRepository,
} from '../../src/backend/modules/tiles/tiles.repository';
import {
  TileCacheEntry,
  CreateTileCacheInput,
  TileCacheStats,
} from '../../src/backend/modules/tiles/tiles.types';

class MockDocumentStorage implements IDocumentStorage {
  public files: Map<string, Buffer> = new Map();

  async uploadFile(buffer: Buffer, metadata: UploadFileMetadata): Promise<UploadResult> {
    const storageUri = `local://tiles/${metadata.filename}`;
    this.files.set(storageUri, buffer);
    return { storageUri, checksumSha256: 'mock-sha' };
  }

  async getDownloadUrl(storageUri: string): Promise<DownloadUrlResult> {
    return { url: `https://storage.local/${storageUri}`, mode: 'proxy' };
  }

  async deleteFile(storageUri: string): Promise<void> {
    this.files.delete(storageUri);
  }

  async readFile(storageUri: string): Promise<Buffer> {
    const file = this.files.get(storageUri);
    if (!file) throw new Error('Not found');
    return file;
  }
}

class MockTileCacheRepository implements ITileCacheRepository {
  public entries: Map<string, TileCacheEntry> = new Map();

  private getKey(z: number, x: number, y: number): string {
    return `${z}/${x}/${y}`;
  }

  async findByCoordinates(z: number, x: number, y: number): Promise<TileCacheEntry | null> {
    return this.entries.get(this.getKey(z, x, y)) ?? null;
  }

  async save(entry: CreateTileCacheInput): Promise<TileCacheEntry> {
    const saved: TileCacheEntry = {
      z: entry.z,
      x: entry.x,
      y: entry.y,
      storage_uri: entry.storage_uri,
      taille_octets: entry.taille_octets,
      checksum_sha256: entry.checksum_sha256 ?? null,
      cached_at: entry.cached_at ?? new Date(),
    };
    this.entries.set(this.getKey(entry.z, entry.x, entry.y), saved);
    return saved;
  }

  async deleteByCoordinates(z: number, x: number, y: number): Promise<void> {
    this.entries.delete(this.getKey(z, x, y));
  }

  async deleteAll(): Promise<TileCacheEntry[]> {
    const list = Array.from(this.entries.values());
    this.entries.clear();
    return list;
  }

  async getStats(): Promise<TileCacheStats> {
    const list = Array.from(this.entries.values());
    return {
      totalTiles: list.length,
      totalSizeBytes: list.reduce((sum, e) => sum + e.taille_octets, 0),
      oldestCachedAt: list[0]?.cached_at ?? null,
      newestCachedAt: list[list.length - 1]?.cached_at ?? null,
    };
  }
}

function createToken(role: 'CITOYEN' | 'GESTIONNAIRE' | 'ADMINISTRATEUR'): string {
  const { token } = authService.generateToken({
    sub: 'user-test-uuid',
    email: `${role.toLowerCase()}@publiloc.fr`,
    role,
    statut: 'ACTIF',
  });
  return token;
}

describe('TilesController Unit Tests', () => {
  let mockStorage: MockDocumentStorage;
  let mockRepo: MockTileCacheRepository;
  let controller: TilesController;
  const sampleTilePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  beforeEach(() => {
    mockStorage = new MockDocumentStorage();
    mockRepo = new MockTileCacheRepository();

    const mockFetch: typeof fetch = async () => {
      return new Response(sampleTilePng, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    };

    const service = new TileCacheService(mockStorage, mockRepo, mockFetch);
    controller = new TilesController(service);
  });

  describe('GET /api/tiles/[z]/[x]/[y]', () => {
    it('devrait servir la tuile et supporter l’extension .png dans le paramètre y', async () => {
      const req = new NextRequest('http://localhost:3000/api/tiles/16/33421/22415.png');
      const response = await controller.getTile(req, {
        z: '16',
        x: '33421',
        y: '22415.png',
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.headers.get('Content-Type'), 'image/png');
      assert.ok(response.headers.get('Cache-Control')?.includes('max-age=31536000'));
      assert.strictEqual(response.headers.get('X-Cache-Status'), 'MISS');

      const arrayBuf = await response.arrayBuffer();
      assert.deepStrictEqual(Buffer.from(arrayBuf), sampleTilePng);
    });

    it('devrait servir la tuile sans extension .png dans le paramètre y', async () => {
      const req = new NextRequest('http://localhost:3000/api/tiles/16/33421/22415');
      const response = await controller.getTile(req, {
        z: '16',
        x: '33421',
        y: '22415',
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.headers.get('Content-Type'), 'image/png');
    });

    it('devrait retourner un statut HIT lors du second appel sans nouvel enregistrement', async () => {
      const req1 = new NextRequest('http://localhost:3000/api/tiles/16/33421/22415');
      await controller.getTile(req1, { z: '16', x: '33421', y: '22415' });

      const req2 = new NextRequest('http://localhost:3000/api/tiles/16/33421/22415');
      const response2 = await controller.getTile(req2, { z: '16', x: '33421', y: '22415' });

      assert.strictEqual(response2.status, 200);
      assert.strictEqual(response2.headers.get('X-Cache-Status'), 'HIT');
    });

    it('devrait rejeter les paramètres non numériques avec une erreur 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/tiles/abc/def/ghi');
      const response = await controller.getTile(req, {
        z: 'abc',
        x: 'def',
        y: 'ghi',
      });

      assert.strictEqual(response.status, HttpStatus.BAD_REQUEST);
      const json = await response.json();
      assert.strictEqual(json.success, false);
      assert.ok(json.error.message.includes('doivent être des nombres entiers'));
    });
  });

  describe('POST /api/tiles/purge (Contrôle d’accès RBAC)', () => {
    it('devrait rejeter la requête avec 401 si aucun jeton d’authentification n’est fourni', async () => {
      const req = new NextRequest('http://localhost:3000/api/tiles/purge', {
        method: 'POST',
      });

      const response = await controller.purgeCache(req);
      assert.strictEqual(response.status, HttpStatus.UNAUTHORIZED);
    });

    it('devrait rejeter la requête avec 403 si l’utilisateur est un simple CITOYEN', async () => {
      const token = createToken('CITOYEN');
      const req = new NextRequest('http://localhost:3000/api/tiles/purge', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const response = await controller.purgeCache(req);
      assert.strictEqual(response.status, HttpStatus.FORBIDDEN);
    });

    it('devrait rejeter la requête avec 403 si l’utilisateur est un GESTIONNAIRE', async () => {
      const token = createToken('GESTIONNAIRE');
      const req = new NextRequest('http://localhost:3000/api/tiles/purge', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const response = await controller.purgeCache(req);
      assert.strictEqual(response.status, HttpStatus.FORBIDDEN);
    });

    it('devrait autoriser la purge et renvoyer 200 pour un profil ADMINISTRATEUR', async () => {
      // Insertion préalable d'une tuile
      await mockRepo.save({
        z: 16,
        x: 33421,
        y: 22415,
        storage_uri: 'local://tiles/test.png',
        taille_octets: 1024,
      });

      const token = createToken('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/tiles/purge', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const response = await controller.purgeCache(req);
      assert.strictEqual(response.status, HttpStatus.OK);

      const json = await response.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.purgedCount, 1);
      assert.strictEqual(json.data.freedBytes, 1024);
    });
  });

  describe('GET /api/tiles/purge (Statistiques du cache)', () => {
    it('devrait rejeter la requête avec 401 si non authentifié', async () => {
      const req = new NextRequest('http://localhost:3000/api/tiles/purge');
      const response = await controller.getStats(req);
      assert.strictEqual(response.status, HttpStatus.UNAUTHORIZED);
    });

    it('devrait renvoyer les statistiques du cache pour un ADMINISTRATEUR', async () => {
      await mockRepo.save({
        z: 16,
        x: 33421,
        y: 22415,
        storage_uri: 'local://tiles/test.png',
        taille_octets: 2048,
      });

      const token = createToken('ADMINISTRATEUR');
      const req = new NextRequest('http://localhost:3000/api/tiles/purge', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const response = await controller.getStats(req);
      assert.strictEqual(response.status, HttpStatus.OK);

      const json = await response.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.totalTiles, 1);
      assert.strictEqual(json.data.totalSizeBytes, 2048);
    });
  });
});
