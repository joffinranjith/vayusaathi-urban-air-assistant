/**
 * Open-Meteo clients with session caching and graceful stale-data fallback.
 */
import {
  AIR_QUALITY_URL,
  CACHE_TTL_MS,
  CITY_PRESETS,
  FORECAST_HOUR_LIMIT,
  GEOCODING_URL,
  SEARCH_MIN_QUERY_LENGTH,
  SEARCH_RESULT_LIMIT,
  TELEMETRY_CACHE_PREFIX,
} from '../constants/airQualityConstants';
import type { City, Telemetry } from '../types/airQuality';
import {
  finiteNumber,
  isValidAirQualityResponse,
  isValidGeocodingResponse,
  toCity,
  type AirQualityPayload,
} from '../utils/validators';

/** Re-exported so existing imports keep working after centralisation. */
export { CITY_PRESETS };

interface CachedTelemetry {
  fetchedAt: number;
  telemetry: Telemetry;
}

interface SearchCacheEntry {
  expiresAt: number;
  cities: City[];
}

const searchCache = new Map<string, SearchCacheEntry>();

/**
 * Read a cached telemetry snapshot from `sessionStorage`.
 * @param key - Fully qualified cache key.
 * @returns The cached value, or null when storage is unavailable or malformed.
 */
function readStorage(key: string): CachedTelemetry | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedTelemetry;
    if (typeof parsed.fetchedAt !== 'number' || !parsed.telemetry) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Write a telemetry snapshot to `sessionStorage` when storage is available.
 * @param key - Fully qualified cache key.
 * @param value - Snapshot to persist.
 * @returns Nothing.
 */
function writeStorage(key: string, value: CachedTelemetry): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private mode; the app still works without caching.
  }
}

/**
 * Normalise a validated Open-Meteo response into the shared Telemetry type.
 * @param city - City the request was made for.
 * @param data - Validated (or empty) API payload.
 * @param fetchedAt - Timestamp assigned to this snapshot.
 * @returns A complete telemetry object.
 */
function toTelemetry(city: City, data: AirQualityPayload, fetchedAt: number): Telemetry {
  const current = data.current ?? {};
  const hourly = data.hourly ?? {};
  const times = hourly.time ?? [];
  const pm25Series = hourly.pm2_5 ?? [];
  const aqiSeries = hourly.us_aqi ?? [];
  return {
    city,
    fetchedAt,
    current: {
      time: current.time ?? new Date().toISOString(),
      usAqi: finiteNumber(current.us_aqi),
      pm25: finiteNumber(current.pm2_5),
      pm10: finiteNumber(current.pm10),
      nitrogenDioxide: finiteNumber(current.nitrogen_dioxide),
      ozone: finiteNumber(current.ozone),
      carbonMonoxide: finiteNumber(current.carbon_monoxide),
    },
    hourly: {
      time: times,
      pm25: times.map((_, index) => finiteNumber(pm25Series[index])),
      usAqi: times.map((_, index) => finiteNumber(aqiSeries[index])),
    },
  };
}

/**
 * Build the air-quality request URL for a city.
 * @param city - City with latitude and longitude.
 * @returns A fully encoded Open-Meteo URL.
 */
function airQualityUrl(city: City): string {
  const params = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    current: 'us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide',
    hourly: 'pm2_5,us_aqi',
    timezone: 'auto',
    forecast_days: '1',
  });
  return `${AIR_QUALITY_URL}?${params.toString()}`;
}

/**
 * Search Open-Meteo geocoding, debounced by the component and cached in memory.
 * @param query - Free-form city name.
 * @param signal - Optional abort signal.
 * @returns Matching cities (empty for queries shorter than two characters).
 */
export async function searchCities(query: string, signal?: AbortSignal): Promise<City[]> {
  const trimmed = query.trim();
  if (trimmed.length < SEARCH_MIN_QUERY_LENGTH) return [];
  const key = trimmed.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.cities;

  const url = `${GEOCODING_URL}?name=${encodeURIComponent(trimmed)}&count=${SEARCH_RESULT_LIMIT}&language=en&format=json`;
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`City search failed (${response.status}).`);
  const payload: unknown = await response.json();
  const data = isValidGeocodingResponse(payload) ? payload : {};
  const cities = (data.results ?? [])
    .map(toCity)
    .filter((city): city is City => city !== null);
  searchCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, cities });
  return cities;
}

/**
 * Fetch live telemetry, falling back to a stale cached snapshot on network failure.
 * @param city - Selected city.
 * @param signal - Optional abort signal.
 * @returns Fresh or stale telemetry for the city.
 */
export async function fetchTelemetry(city: City, signal?: AbortSignal): Promise<Telemetry> {
  const key = `${TELEMETRY_CACHE_PREFIX}${city.id}`;
  const cached = readStorage(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.telemetry;

  try {
    const response = await fetch(airQualityUrl(city), {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Live air quality unavailable (${response.status}).`);
    const payload: unknown = await response.json();
    const data = isValidAirQualityResponse(payload) ? payload : {};
    const telemetry = toTelemetry(city, data, Date.now());
    writeStorage(key, { fetchedAt: telemetry.fetchedAt, telemetry });
    return telemetry;
  } catch (error) {
    if (cached) return { ...cached.telemetry, stale: true };
    throw error instanceof Error ? error : new Error('Unable to load live air quality data.');
  }
}

/**
 * Build a `City` from browser geolocation coordinates.
 * @param latitude - Device latitude.
 * @param longitude - Device longitude.
 * @returns A city object labelled 'My Location'.
 */
export function cityFromCoordinates(latitude: number, longitude: number): City {
  return {
    id: `geo-${latitude.toFixed(3)}-${longitude.toFixed(3)}`,
    name: 'My Location',
    latitude,
    longitude,
    country: '',
  };
}

/**
 * Format a timestamp in the user's locale for the live-data status line.
 * @param timestamp - Epoch milliseconds.
 * @returns A local `HH:MM` string, or 'just now' for invalid input.
 */
export function formatUpdatedTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'just now';
  }
}

/** Re-exported forecast horizon so callers do not hardcode 24. */
export { FORECAST_HOUR_LIMIT };
