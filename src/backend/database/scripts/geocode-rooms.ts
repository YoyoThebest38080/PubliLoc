/**
 * =============================================================================
 * PubliLoc — Script de géocodage des salles communales
 * API Adresse : api-adresse.data.gouv.fr (Base Adresse Nationale - BAN)
 *
 * Conception & Architecture : LTechnologie & Conseil
 *
 * Fonctionnement :
 * - Lit les salles en base de données dont la latitude/longitude est null
 * - Interroge l'API Adresse officielle française (gratuite, sans clé API)
 * - Met à jour les colonnes `latitude` et `longitude` de la table `rooms`
 * - Client HTTP injectable et simulable pour les tests unitaires
 * =============================================================================
 */

import { query, pingDatabase, closePool } from '../pool';
import { logger } from '../../utils/logger';

export interface GeocodingCoordinates {
  latitude: number;
  longitude: number;
}

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  label?: string;
  score?: number;
}

export interface IGeocodingHttpClient {
  fetchJson<T>(url: string): Promise<T>;
}

export interface ApiAdresseFeature {
  type: string;
  geometry: {
    type: string;
    coordinates: [number, number]; // [longitude, latitude]
  };
  properties: {
    label: string;
    score: number;
    postcode?: string;
    city?: string;
    context?: string;
    id?: string;
    name?: string;
  };
}

export interface ApiAdresseResponse {
  type: string;
  version?: string;
  features: ApiAdresseFeature[];
}

/**
 * Client HTTP par défaut basé sur fetch avec timeout
 */
export class FetchGeocodingHttpClient implements IGeocodingHttpClient {
  constructor(private timeoutMs: number = 8000) {}

  async fetchJson<T>(url: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PubliLoc-Geocoder/1.0 (+https://publiloc.fr)',
        },
      });

      if (!response.ok) {
        throw new Error(
          `API Adresse a retourné un statut HTTP ${response.status} ${response.statusText}`,
        );
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Service de géocodage via l'API Adresse du gouvernement
 */
export class GeocodingService {
  constructor(
    private httpClient: IGeocodingHttpClient = new FetchGeocodingHttpClient(),
    private baseUrl: string = 'https://api-adresse.data.gouv.fr/search/',
  ) {}

  async geocode(params: {
    adresse: string;
    code_postal?: string | null;
    ville?: string | null;
  }): Promise<GeocodeResult | null> {
    const adresse = (params.adresse || '').trim();
    if (!adresse) {
      return null;
    }

    const url = new URL(this.baseUrl);
    url.searchParams.set('q', adresse);
    if (params.code_postal?.trim()) {
      url.searchParams.set('postcode', params.code_postal.trim());
    }
    if (params.ville?.trim()) {
      url.searchParams.set('city', params.ville.trim());
    }
    url.searchParams.set('limit', '1');

    try {
      const data = await this.httpClient.fetchJson<ApiAdresseResponse>(url.toString());
      if (data?.features && data.features.length > 0) {
        const coords = this.extractCoordinates(data.features[0]);
        if (coords) return coords;
      }

      // Fallback si aucun résultat direct : recherche enrichie avec la commune
      if (params.ville && !adresse.toLowerCase().includes(params.ville.toLowerCase())) {
        const fallbackUrl = new URL(this.baseUrl);
        fallbackUrl.searchParams.set('q', `${adresse}, ${params.ville}`);
        if (params.code_postal?.trim()) {
          fallbackUrl.searchParams.set('postcode', params.code_postal.trim());
        }
        fallbackUrl.searchParams.set('limit', '1');

        const fallbackData = await this.httpClient.fetchJson<ApiAdresseResponse>(
          fallbackUrl.toString(),
        );
        if (fallbackData?.features && fallbackData.features.length > 0) {
          const fallbackCoords = this.extractCoordinates(fallbackData.features[0]);
          if (fallbackCoords) return fallbackCoords;
        }
      }

      return null;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`Échec géocodage pour "${adresse}": ${msg}`, {
        context: 'GeocodingService',
        meta: { adresse, error: msg },
      });
      throw new Error(`Erreur géocodage "${adresse}": ${msg}`);
    }
  }

  private extractCoordinates(feature: ApiAdresseFeature): GeocodeResult | null {
    if (
      !feature.geometry ||
      !Array.isArray(feature.geometry.coordinates) ||
      feature.geometry.coordinates.length < 2
    ) {
      return null;
    }

    // Standard GeoJSON : coordinates[0] = longitude, coordinates[1] = latitude
    const lon = Number(feature.geometry.coordinates[0]);
    const lat = Number(feature.geometry.coordinates[1]);

    if (isNaN(lat) || isNaN(lon)) {
      return null;
    }

    return {
      latitude: lat,
      longitude: lon,
      label: feature.properties?.label,
      score: feature.properties?.score,
    };
  }
}

export interface GeocodeRoomsOptions {
  service?: GeocodingService;
  forceAll?: boolean;
  poolClient?: { query: typeof query };
  onProgress?: (
    roomNom: string,
    status: 'updated' | 'skipped' | 'failed',
    details?: string,
  ) => void;
}

export interface GeocodeRoomsResult {
  total: number;
  updated: number;
  skipped: number;
  failed: number;
  rooms: Array<{
    id: string;
    code: string;
    nom: string;
    status: 'updated' | 'skipped' | 'failed';
    latitude?: number | null;
    longitude?: number | null;
    label?: string;
    error?: string;
  }>;
}

/**
 * Parcourt les salles en base de données et met à jour leurs coordonnées géographiques
 */
export async function geocodeRoomsInDatabase(
  options: GeocodeRoomsOptions = {},
): Promise<GeocodeRoomsResult> {
  const geocoder = options.service || new GeocodingService();
  const dbQuery = options.poolClient?.query || query;
  const forceAll = options.forceAll ?? false;

  const sql = forceAll
    ? `SELECT id, code, nom, adresse, code_postal, ville, latitude::float as latitude, longitude::float as longitude FROM rooms ORDER BY nom ASC`
    : `SELECT id, code, nom, adresse, code_postal, ville, latitude::float as latitude, longitude::float as longitude FROM rooms WHERE latitude IS NULL OR longitude IS NULL ORDER BY nom ASC`;

  const { rows } = await dbQuery<{
    id: string;
    code: string;
    nom: string;
    adresse: string;
    code_postal: string | null;
    ville: string | null;
    latitude: number | null;
    longitude: number | null;
  }>(sql);

  const result: GeocodeRoomsResult = {
    total: rows.length,
    updated: 0,
    skipped: 0,
    failed: 0,
    rooms: [],
  };

  for (const room of rows) {
    // Si déjà géocodé et non forcé
    if (!forceAll && room.latitude !== null && room.longitude !== null) {
      result.skipped++;
      result.rooms.push({
        id: room.id,
        code: room.code,
        nom: room.nom,
        status: 'skipped',
        latitude: room.latitude,
        longitude: room.longitude,
      });
      options.onProgress?.(room.nom, 'skipped', 'Coordonnées déjà présentes');
      continue;
    }

    try {
      const geo = await geocoder.geocode({
        adresse: room.adresse,
        code_postal: room.code_postal,
        ville: room.ville,
      });

      if (!geo) {
        result.failed++;
        result.rooms.push({
          id: room.id,
          code: room.code,
          nom: room.nom,
          status: 'failed',
          error: 'Adresse non reconnue par le service national de géocodage',
        });
        options.onProgress?.(room.nom, 'failed', 'Adresse non reconnue');
        continue;
      }

      await dbQuery(
        `UPDATE rooms SET latitude = $1, longitude = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
        [geo.latitude, geo.longitude, room.id],
      );

      result.updated++;
      result.rooms.push({
        id: room.id,
        code: room.code,
        nom: room.nom,
        status: 'updated',
        latitude: geo.latitude,
        longitude: geo.longitude,
        label: geo.label,
      });
      options.onProgress?.(
        room.nom,
        'updated',
        `${geo.latitude}, ${geo.longitude} (${geo.label || ''})`,
      );
    } catch (err: unknown) {
      result.failed++;
      const errorMsg = err instanceof Error ? err.message : String(err);
      result.rooms.push({
        id: room.id,
        code: room.code,
        nom: room.nom,
        status: 'failed',
        error: errorMsg,
      });
      options.onProgress?.(room.nom, 'failed', errorMsg);
    }
  }

  return result;
}

export async function main() {
  console.log('--- PUBLILOC GEOCODING CLI (API ADRESSE DATA.GOUV.FR) ---');
  const ping = await pingDatabase();
  if (!ping.ok) {
    console.error(`Connexion PostgreSQL échouée: ${ping.error}`);
    process.exit(1);
  }

  console.log('Connexion BDD validée. Démarrage du géocodage...');
  const force = process.argv.includes('--force');
  const result = await geocodeRoomsInDatabase({
    forceAll: force,
    onProgress: (nom, status, details) => {
      const icon = status === 'updated' ? '✓' : status === 'skipped' ? '⊘' : '✗';
      console.log(`  ${icon} [${status.toUpperCase()}] ${nom}: ${details || ''}`);
    },
  });

  console.log(
    `\nBilan géocodage : ${result.updated} mise(s) à jour, ${result.skipped} ignorée(s), ${result.failed} échec(s) sur ${result.total} salle(s).`,
  );
  await closePool();
}

const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('geocode-rooms.ts') || process.argv[1].endsWith('geocode-rooms.js'));

if (isDirectExecution) {
  main().catch(async err => {
    console.error('Erreur non gérée lors du géocodage:', err);
    await closePool();
    process.exit(1);
  });
}
