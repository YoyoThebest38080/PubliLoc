/**
 * =============================================================================
 * Tests Unitaires : TileCacheService (Gestion et persistance des tuiles OSM)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérifications :
 * - Validation stricte des coordonnées Slippy Map OSM (zoom 0..19, x/y valides)
 * - Respect de la politique d'utilisation OSM : User-Agent obligatoire
 * - Comportement du cache :
 *   - HIT (< 1 an) : Lecture pure, AUCUN effet de bord en écriture
 *   - MISS : Sollicitation OSM, persistance IDocumentStorage et enregistrement base
 *   - EXPIRÉ (>= 1 an) : Rafraîchissement automatique
 *   - Dégradation gracieuse en cas d'erreur réseau OSM si tuile expirée disponible
 * - Purge manuelle par ADMINISTRATEUR avec suppression physique sur IDocumentStorage
 * =============================================================================
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  TileCacheService,
  OSM_USER_AGENT,
  TILE_CACHE_TTL_MS,
} from '../../src/backend/modules/tiles/tiles.service';
import { ITileCacheRepository } from '../../src/backend/modules/tiles/tiles.repository';
import {
  TileCacheEntry,
  CreateTileCacheInput,
  TileCacheStats,
} from '../../src/backend/modules/tiles/tiles.types';
import {
  IDocumentStorage,
  UploadFileMetadata,
  UploadResult,
  DownloadUrlResult,
} from '../../src/backend/services/storage/storage.interface';
import { ValidationError, AppError } from '../../src/backend/errors/app-error';

// Mock du stockage en mémoire pour IDocumentStorage
class MockDocumentStorage implements IDocumentStorage {
  public files: Map<string, Buffer> = new Map();
  public uploadCalls: Array<{ buffer: Buffer; metadata: UploadFileMetadata }> = [];
  public deleteCalls: string[] = [];

  async uploadFile(buffer: Buffer, metadata: UploadFileMetadata): Promise<UploadResult> {
    this.uploadCalls.push({ buffer, metadata });
    const storageUri = `local://tiles/${metadata.filename}`;
    this.files.set(storageUri, buffer);
    return {
      storageUri,
      checksumSha256: 'mock-sha256',
    };
  }

  async getDownloadUrl(storageUri: string): Promise<DownloadUrlResult> {
    return {
      url: `https://storage.local/${storageUri}`,
      mode: 'proxy',
    };
  }

  async deleteFile(storageUri: string): Promise<void> {
    this.deleteCalls.push(storageUri);
    this.files.delete(storageUri);
  }

  async readFile(storageUri: string): Promise<Buffer> {
    const file = this.files.get(storageUri);
    if (!file) {
      throw new Error(`File not found: ${storageUri}`);
    }
    return file;
  }
}

// Mock du repository de métadonnées pour ITileCacheRepository
class MockTileCacheRepository implements ITileCacheRepository {
  public entries: Map<string, TileCacheEntry> = new Map();
  public saveCalls: CreateTileCacheInput[] = [];
  public deleteCalls: Array<{ z: number; x: number; y: number }> = [];

  private getKey(z: number, x: number, y: number): string {
    return `${z}/${x}/${y}`;
  }

  async findByCoordinates(z: number, x: number, y: number): Promise<TileCacheEntry | null> {
    return this.entries.get(this.getKey(z, x, y)) ?? null;
  }

  async save(entry: CreateTileCacheInput): Promise<TileCacheEntry> {
    this.saveCalls.push(entry);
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
    this.deleteCalls.push({ z, x, y });
    this.entries.delete(this.getKey(z, x, y));
  }

  async deleteAll(): Promise<TileCacheEntry[]> {
    const list = Array.from(this.entries.values());
    this.entries.clear();
    return list;
  }

  async getStats(): Promise<TileCacheStats> {
    const list = Array.from(this.entries.values());
    const totalTiles = list.length;
    const totalSizeBytes = list.reduce((sum, e) => sum + e.taille_octets, 0);
    let oldestCachedAt: Date | null = null;
    let newestCachedAt: Date | null = null;
    for (const e of list) {
      if (!oldestCachedAt || e.cached_at < oldestCachedAt) oldestCachedAt = e.cached_at;
      if (!newestCachedAt || e.cached_at > newestCachedAt) newestCachedAt = e.cached_at;
    }
    return { totalTiles, totalSizeBytes, oldestCachedAt, newestCachedAt };
  }
}

describe('TileCacheService Unit Tests', () => {
  let mockStorage: MockDocumentStorage;
  let mockRepo: MockTileCacheRepository;
  let fetchedUrls: Array<{ url: string; headers: Record<string, string> }>;
  let mockFetch: typeof fetch;

  const sampleTilePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); // PNG header signature

  beforeEach(() => {
    mockStorage = new MockDocumentStorage();
    mockRepo = new MockTileCacheRepository();
    fetchedUrls = [];

    mockFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      const headers = (init?.headers as Record<string, string>) || {};
      fetchedUrls.push({ url: urlStr, headers });

      return new Response(sampleTilePng, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    };
  });

  describe('Validation des coordonnées Slippy Map', () => {
    it('devrait rejeter un zoom z négatif ou supérieur à 19', () => {
      const service = new TileCacheService(mockStorage, mockRepo, mockFetch);

      assert.throws(() => service.validateCoordinates(-1, 0, 0), ValidationError);
      assert.throws(() => service.validateCoordinates(20, 0, 0), ValidationError);
      assert.throws(() => service.validateCoordinates(1.5, 0, 0), ValidationError);
    });

    it('devrait rejeter des coordonnées x ou y en dehors de la grille 2^z', () => {
      const service = new TileCacheService(mockStorage, mockRepo, mockFetch);

      // Pour z=2, la grille va de 0 à 3 inclus (2^2 = 4)
      assert.doesNotThrow(() => service.validateCoordinates(2, 0, 0));
      assert.doesNotThrow(() => service.validateCoordinates(2, 3, 3));

      assert.throws(() => service.validateCoordinates(2, 4, 0), ValidationError);
      assert.throws(() => service.validateCoordinates(2, 0, 4), ValidationError);
      assert.throws(() => service.validateCoordinates(2, -1, 0), ValidationError);
    });
  });

  describe('Politique OpenStreetMap : User-Agent et Requêtage', () => {
    it('devrait toujours envoyer l’en-tête User-Agent conforme lors des appels OSM', async () => {
      const service = new TileCacheService(mockStorage, mockRepo, mockFetch);

      const result = await service.getTile(16, 33421, 22415);

      assert.strictEqual(result.fromCache, false);
      assert.strictEqual(fetchedUrls.length, 1);
      assert.strictEqual(fetchedUrls[0].url, 'https://tile.openstreetmap.org/16/33421/22415.png');
      assert.strictEqual(fetchedUrls[0].headers['User-Agent'], OSM_USER_AGENT);
      assert.ok(OSM_USER_AGENT.includes('PubliLoc'));
      assert.ok(OSM_USER_AGENT.includes('technique@publiloc.fr'));
    });
  });

  describe('Cache HIT : Lecture pure sans effet de bord en écriture', () => {
    it('devrait servir la tuile depuis le cache si elle est présente et âgée de moins de 1 an', async () => {
      const service = new TileCacheService(mockStorage, mockRepo, mockFetch);

      // Pré-remplissage du cache avec une tuile récente (10 jours)
      const tenDaysAgo = new Date(Date.now() - 10 * 24 * 3600 * 1000);
      const uri = 'local://tiles/osm_tile_16_33421_22415.png';
      mockStorage.files.set(uri, sampleTilePng);
      await mockRepo.save({
        z: 16,
        x: 33421,
        y: 22415,
        storage_uri: uri,
        taille_octets: sampleTilePng.length,
        checksum_sha256: 'mock-sha256',
        cached_at: tenDaysAgo,
      });

      // Réinitialisation des traceurs
      mockStorage.uploadCalls = [];
      mockStorage.deleteCalls = [];
      mockRepo.saveCalls = [];
      fetchedUrls = [];

      // Appel de lecture
      const result = await service.getTile(16, 33421, 22415);

      assert.strictEqual(result.fromCache, true);
      assert.strictEqual(result.cachedAt.getTime(), tenDaysAgo.getTime());
      assert.deepStrictEqual(result.buffer, sampleTilePng);

      // Règle d'or : AUCUN effet de bord en écriture lors de la lecture en cache
      assert.strictEqual(fetchedUrls.length, 0, 'Aucun appel réseau ne doit être émis');
      assert.strictEqual(
        mockStorage.uploadCalls.length,
        0,
        'Aucun upload de stockage ne doit avoir lieu',
      );
      assert.strictEqual(
        mockStorage.deleteCalls.length,
        0,
        'Aucune suppression de stockage ne doit avoir lieu',
      );
      assert.strictEqual(
        mockRepo.saveCalls.length,
        0,
        'Aucune écriture en base de données ne doit avoir lieu',
      );
    });
  });

  describe('Cache MISS : Téléchargement et persistance sur IDocumentStorage', () => {
    it('devrait télécharger depuis OSM, persister sur IDocumentStorage et enregistrer en base', async () => {
      const service = new TileCacheService(mockStorage, mockRepo, mockFetch);

      const result = await service.getTile(16, 33421, 22415);

      assert.strictEqual(result.fromCache, false);
      assert.deepStrictEqual(result.buffer, sampleTilePng);

      // Vérification du stockage physique
      assert.strictEqual(mockStorage.uploadCalls.length, 1);
      assert.strictEqual(
        mockStorage.uploadCalls[0].metadata.filename,
        'osm_tile_16_33421_22415.png',
      );
      assert.strictEqual(mockStorage.uploadCalls[0].metadata.documentType, 'OSM_TILE');
      assert.strictEqual(mockStorage.uploadCalls[0].metadata.customMetadata?.tileZ, '16');

      // Vérification de la persistance en base
      const entryInRepo = await mockRepo.findByCoordinates(16, 33421, 22415);
      assert.ok(entryInRepo !== null);
      assert.strictEqual(entryInRepo?.z, 16);
      assert.strictEqual(entryInRepo?.x, 33421);
      assert.strictEqual(entryInRepo?.y, 22415);
      assert.strictEqual(entryInRepo?.taille_octets, sampleTilePng.length);
    });
  });

  describe('Expiration annuelle du cache (TTL = 1 an)', () => {
    it('devrait rafraîchir la tuile depuis OSM lorsque l’entrée en cache a plus de 1 an', async () => {
      const service = new TileCacheService(mockStorage, mockRepo, mockFetch);

      // Entrée vieille de 370 jours (> 365 jours)
      const expiredDate = new Date(Date.now() - 370 * 24 * 3600 * 1000);
      const oldUri = 'local://tiles/old_tile.png';
      mockStorage.files.set(oldUri, sampleTilePng);
      await mockRepo.save({
        z: 16,
        x: 33421,
        y: 22415,
        storage_uri: oldUri,
        taille_octets: sampleTilePng.length,
        checksum_sha256: 'old-sha',
        cached_at: expiredDate,
      });

      fetchedUrls = [];
      mockStorage.uploadCalls = [];

      const result = await service.getTile(16, 33421, 22415);

      // Doit avoir été re-téléchargée
      assert.strictEqual(result.fromCache, false);
      assert.strictEqual(fetchedUrls.length, 1);
      assert.strictEqual(mockStorage.uploadCalls.length, 1);

      // La nouvelle date de mise en cache doit être actuelle
      const updatedEntry = await mockRepo.findByCoordinates(16, 33421, 22415);
      assert.ok(updatedEntry!.cached_at.getTime() > expiredDate.getTime());
    });

    it('devrait servir la tuile expirée en dégradation gracieuse si OSM est temporairement inaccessible', async () => {
      const failingFetch: typeof fetch = async () => {
        throw new Error('Network timeout reaching OSM');
      };

      const service = new TileCacheService(mockStorage, mockRepo, failingFetch);

      const expiredDate = new Date(Date.now() - 400 * 24 * 3600 * 1000);
      const uri = 'local://tiles/osm_tile_16_33421_22415.png';
      mockStorage.files.set(uri, sampleTilePng);
      await mockRepo.save({
        z: 16,
        x: 33421,
        y: 22415,
        storage_uri: uri,
        taille_octets: sampleTilePng.length,
        cached_at: expiredDate,
      });

      const result = await service.getTile(16, 33421, 22415);

      assert.strictEqual(result.fromCache, true);
      assert.deepStrictEqual(result.buffer, sampleTilePng);
    });
  });

  describe('Purge intégrale du cache de tuiles', () => {
    it('devrait supprimer tous les fichiers sur IDocumentStorage et vider la base', async () => {
      const service = new TileCacheService(mockStorage, mockRepo, mockFetch);

      // Enregistrement de 3 tuiles
      for (let i = 1; i <= 3; i++) {
        const uri = `local://tiles/tile_${i}.png`;
        mockStorage.files.set(uri, sampleTilePng);
        await mockRepo.save({
          z: 16,
          x: 33420 + i,
          y: 22415,
          storage_uri: uri,
          taille_octets: 1024 * i,
          cached_at: new Date(),
        });
      }

      const purgeResult = await service.purgeCache();

      assert.strictEqual(purgeResult.purgedCount, 3);
      assert.strictEqual(purgeResult.freedBytes, 1024 + 2048 + 3072);

      // Le stockage physique doit avoir été nettoyé
      assert.strictEqual(mockStorage.deleteCalls.length, 3);
      assert.strictEqual(mockStorage.files.size, 0);

      // Le repository doit être vide
      const stats = await service.getStats();
      assert.strictEqual(stats.totalTiles, 0);
      assert.strictEqual(stats.totalSizeBytes, 0);
    });
  });
});
