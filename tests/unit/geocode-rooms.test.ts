/**
 * =============================================================================
 * Tests Unitaires : Script & Service de géocodage des salles (API Adresse BAN)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Vérifications :
 * - Inversion rigoureuse GeoJSON [lon, lat] vers latitude/longitude
 * - Formatage des paramètres d'appel vers api-adresse.data.gouv.fr
 * - Dégradation sans erreur si adresse introuvable ou coordonnées invalides
 * - Simulation HTTP totale sans solliciter le réseau externe
 * - Traitement par lot avec mise à jour SQL simulée
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  GeocodingService,
  IGeocodingHttpClient,
  ApiAdresseResponse,
  geocodeRoomsInDatabase,
} from '../../src/backend/database/scripts/geocode-rooms';

/**
 * Client HTTP simulé en mémoire pour les tests unitaires
 */
class MockGeocodingHttpClient implements IGeocodingHttpClient {
  public requestedUrls: string[] = [];
  public responsesByQuery: Record<string, ApiAdresseResponse> = {};
  public shouldFailWithStatus?: number;
  public shouldThrowNetworkError?: boolean;

  async fetchJson<T>(url: string): Promise<T> {
    this.requestedUrls.push(url);

    if (this.shouldThrowNetworkError) {
      throw new Error('Connexion réseau interrompue (mock)');
    }

    if (this.shouldFailWithStatus) {
      throw new Error(`API Adresse a retourné un statut HTTP ${this.shouldFailWithStatus}`);
    }

    const parsedUrl = new URL(url);
    const q = parsedUrl.searchParams.get('q') || '';

    // Recherche par correspondance clé
    for (const [key, response] of Object.entries(this.responsesByQuery)) {
      if (q.toLowerCase().includes(key.toLowerCase())) {
        return response as T;
      }
    }

    // Réponse vide par défaut
    return {
      type: 'FeatureCollection',
      features: [],
    } as T;
  }
}

describe('GeocodingService & geocode-rooms Script Unit Tests', () => {
  it('extrait correctement latitude et longitude en respectant le format GeoJSON [lon, lat]', async () => {
    const mockHttp = new MockGeocodingHttpClient();
    mockHttp.responsesByQuery['12 Avenue du Bourg'] = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [5.23161, 45.622222], // [lon, lat]
          },
          properties: {
            label: '12 Avenue du Bourg 38080 L’Isle-d’Abeau',
            score: 0.95,
          },
        },
      ],
    };

    const service = new GeocodingService(mockHttp);
    const result = await service.geocode({
      adresse: '12 Avenue du Bourg',
      code_postal: '38080',
      ville: "L'Isle-d'Abeau",
    });

    assert.ok(result !== null);
    assert.strictEqual(result.latitude, 45.622222);
    assert.strictEqual(result.longitude, 5.23161);
    assert.strictEqual(result.label, '12 Avenue du Bourg 38080 L’Isle-d’Abeau');
    assert.strictEqual(result.score, 0.95);

    // Vérifier l'URL appelée
    assert.strictEqual(mockHttp.requestedUrls.length, 1);
    const calledUrl = new URL(mockHttp.requestedUrls[0]);
    assert.strictEqual(calledUrl.searchParams.get('q'), '12 Avenue du Bourg');
    assert.strictEqual(calledUrl.searchParams.get('postcode'), '38080');
    assert.strictEqual(calledUrl.searchParams.get('city'), "L'Isle-d'Abeau");
    assert.strictEqual(calledUrl.searchParams.get('limit'), '1');
  });

  it('renvoie null immédiatement si l adresse est vide sans appel réseau', async () => {
    const mockHttp = new MockGeocodingHttpClient();
    const service = new GeocodingService(mockHttp);

    const result = await service.geocode({
      adresse: '   ',
      code_postal: '38080',
      ville: "L'Isle-d'Abeau",
    });

    assert.strictEqual(result, null);
    assert.strictEqual(mockHttp.requestedUrls.length, 0);
  });

  it('tente une recherche enrichie (fallback) si la première recherche ne renvoie aucun résultat', async () => {
    const mockHttp = new MockGeocodingHttpClient();
    // Le premier appel q='Chemin de Chasse' renverra vide, mais le fallback 'Chemin de Chasse, L\'Isle-d\'Abeau' renverra une feature
    mockHttp.responsesByQuery['Chemin de Chasse,'] = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [5.243955, 45.621264],
          },
          properties: {
            label: 'Chemin de Chasse 38080 L’Isle-d’Abeau',
            score: 0.88,
          },
        },
      ],
    };

    const service = new GeocodingService(mockHttp);
    const result = await service.geocode({
      adresse: 'Chemin de Chasse',
      code_postal: '38080',
      ville: "L'Isle-d'Abeau",
    });

    assert.ok(result !== null);
    assert.strictEqual(result.latitude, 45.621264);
    assert.strictEqual(result.longitude, 5.243955);
    assert.strictEqual(mockHttp.requestedUrls.length, 2);
  });

  it('renvoie null si aucune feature n est trouvée après fallback', async () => {
    const mockHttp = new MockGeocodingHttpClient();
    const service = new GeocodingService(mockHttp);

    const result = await service.geocode({
      adresse: 'Adresse Inconnue Introuvable 99999',
      code_postal: '38080',
      ville: "L'Isle-d'Abeau",
    });

    assert.strictEqual(result, null);
  });

  it('lève une erreur descriptive si le service HTTP échoue', async () => {
    const mockHttp = new MockGeocodingHttpClient();
    mockHttp.shouldFailWithStatus = 503;
    const service = new GeocodingService(mockHttp);

    await assert.rejects(
      async () => {
        await service.geocode({
          adresse: '12 Avenue du Bourg',
          code_postal: '38080',
          ville: "L'Isle-d'Abeau",
        });
      },
      (err: Error) => {
        assert.ok(err.message.includes('503'));
        return true;
      },
    );
  });

  it('geocodeRoomsInDatabase met à jour les salles et gère les erreurs sans bloquer le reste', async () => {
    const mockHttp = new MockGeocodingHttpClient();
    mockHttp.responsesByQuery['12 Avenue du Bourg'] = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [5.23161, 45.622222] },
          properties: { label: '12 Avenue du Bourg', score: 0.9 },
        },
      ],
    };
    // Gymnase aura une erreur réseau simulée
    mockHttp.responsesByQuery['Impasse des Écureuils'] = {
      type: 'FeatureCollection',
      features: [], // introuvable
    };

    const service = new GeocodingService(mockHttp);

    // Mock DB
    const roomsInDb = [
      {
        id: 'room-1',
        code: 'salle-1',
        nom: 'Salle des Nymphéas',
        adresse: '12 Avenue du Bourg',
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        latitude: null,
        longitude: null,
      },
      {
        id: 'room-2',
        code: 'salle-2',
        nom: 'Gymnase Inconnu',
        adresse: 'Impasse des Écureuils',
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        latitude: null,
        longitude: null,
      },
    ];

    const executedUpdates: Array<{ sql: string; values: any[] }> = [];

    const mockPoolClient = {
      query: async (text: string, params?: any[]) => {
        if (text.includes('SELECT')) {
          return { rows: roomsInDb } as any;
        }
        if (text.includes('UPDATE rooms')) {
          executedUpdates.push({ sql: text, values: params || [] });
          return { rows: [] } as any;
        }
        return { rows: [] } as any;
      },
    };

    const result = await geocodeRoomsInDatabase({
      service,
      poolClient: mockPoolClient as any,
    });

    assert.strictEqual(result.total, 2);
    assert.strictEqual(result.updated, 1);
    assert.strictEqual(result.failed, 1);

    // Vérifier l'UPDATE sur la salle 1
    assert.strictEqual(executedUpdates.length, 1);
    assert.strictEqual(executedUpdates[0].values[0], 45.622222);
    assert.strictEqual(executedUpdates[0].values[1], 5.23161);
    assert.strictEqual(executedUpdates[0].values[2], 'room-1');
  });

  it('geocodeRoomsInDatabase ignore les salles déjà géocodées si forceAll est faux', async () => {
    const mockHttp = new MockGeocodingHttpClient();
    const service = new GeocodingService(mockHttp);

    const roomsInDb = [
      {
        id: 'room-1',
        code: 'salle-1',
        nom: 'Salle Déjà Géocodée',
        adresse: '12 Avenue du Bourg',
        code_postal: '38080',
        ville: "L'Isle-d'Abeau",
        latitude: 45.62,
        longitude: 5.23,
      },
    ];

    const executedUpdates: any[] = [];
    const mockPoolClient = {
      query: async (text: string, params?: any[]) => {
        if (text.includes('SELECT')) {
          return { rows: roomsInDb } as any;
        }
        if (text.includes('UPDATE')) {
          executedUpdates.push(params);
          return { rows: [] } as any;
        }
        return { rows: [] } as any;
      },
    };

    const result = await geocodeRoomsInDatabase({
      service,
      forceAll: false,
      poolClient: mockPoolClient as any,
    });

    assert.strictEqual(result.total, 1);
    assert.strictEqual(result.skipped, 1);
    assert.strictEqual(result.updated, 0);
    assert.strictEqual(executedUpdates.length, 0);
  });
});
