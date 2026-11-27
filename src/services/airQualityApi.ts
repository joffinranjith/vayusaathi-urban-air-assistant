import type { City, Telemetry } from '../types/airQuality';

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_PREFIX = 'vayusaathi:aq:';

export const CITY_PRESETS: readonly City[] = [
  { id: 'delhi', name: 'New Delhi', latitude: 28.6139, longitude: 77.209, country: 'India', admin1: 'Delhi' },
  { id: 'gurugram', name: 'Gurugram', latitude: 28.4595, longitude: 77.0266, country: 'India', admin1: 'Haryana' },
  { id: 'kolkata', name: 'Kolkata', latitude: 22.5726, longitude: 88.3639, country: 'India', admin1: 'West Bengal' },
  { id: 'mumbai', name: 'Mumbai', latitude: 19.076, longitude: 72.8777, country: 'India', admin1: 'Maharashtra' },
  { id: 'bengaluru', name: 'Bengaluru', latitude: 12.9716, longitude: 77.5946, country: 'India', admin1: 'Karnataka' },
];

interface GeocodingResult {
  id?: number | string;
  name?: string;
  latitude?: number;
  longitude?: number;
  country?: string;
  admin1?: string;
}

interface GeocodingResponse {
  results?: GeocodingResult[];
}

interface AirQualityResponse {
  current?: {
    time?: string;
    us_aqi?: number;
    pm2_5?: number;
    pm10?: number;
    nitrogen_dioxide?: number;
    ozone?: number;
    carbon_monoxide?: number;
  };
  hourly?: {
    time?: string[];
    pm2_5?: number[];
    us_aqi?: number[];
  };
}

interface CachedTelemetry {
  fetchedAt: number;
  telemetry: Telemetry;
}

const searchCache = new Map<string, { expiresAt: number; cities: City[] }>();

function finite(value: unknown, fallback = 0): number {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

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

function writeStorage(key: string, value: CachedTelemetry): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private mode; the app still works without caching.
  }
}

function toCity(result: GeocodingResult): City | null {
  if (!result.name || typeof result.latitude !== 'number' || typeof result.longitude !== 'number') {
    return null;
  }
  return {
    id: String(result.id ?? `${result.latitude}-${result.longitude}`),
    name: result.name,
    latitude: result.latitude,
    longitude: result.longitude,
    country: result.country ?? '',
    admin1: result.admin1,
  };
}

/** Debounced by the component; cached in-memory for 10 minutes. */
export async function searchCities(query: string, signal?: AbortSignal): Promise<City[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const key = trimmed.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.cities;

  const url = `${GEOCODING_URL}?name=${encodeURIComponent(trimmed)}&count=5&language=en&format=json`;
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`City search failed (${response.status}).`);
  const data = (await response.json()) as GeocodingResponse;
  const cities = (data.results ?? []).map(toCity).filter((city): city is City => city !== null);
  searchCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, cities });
  return cities;
}

export async function fetchTelemetry(city: City, signal?: AbortSignal): Promise<Telemetry> {
  const key = `${CACHE_PREFIX}${city.id}`;
  const cached = readStorage(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.telemetry;

  const params = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    current: 'us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide',
    hourly: 'pm2_5,us_aqi',
    timezone: 'auto',
    forecast_days: '1',
  });
  try {
    const response = await fetch(`${AIR_QUALITY_URL}?${params.toString()}`, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Live air quality unavailable (${response.status}).`);
    const data = (await response.json()) as AirQualityResponse;
    const current = data.current ?? {};
    const hourly = data.hourly ?? {};
    const times = hourly.time ?? [];
    const pm25Series = hourly.pm2_5 ?? [];
    const aqiSeries = hourly.us_aqi ?? [];
    const telemetry: Telemetry = {
      city,
      fetchedAt: Date.now(),
      current: {
        time: current.time ?? new Date().toISOString(),
        usAqi: finite(current.us_aqi),
        pm25: finite(current.pm2_5),
        pm10: finite(current.pm10),
        nitrogenDioxide: finite(current.nitrogen_dioxide),
        ozone: finite(current.ozone),
        carbonMonoxide: finite(current.carbon_monoxide),
      },
      hourly: {
        time: times,
        pm25: times.map((_, index) => finite(pm25Series[index])),
        usAqi: times.map((_, index) => finite(aqiSeries[index])),
      },
    };
    writeStorage(key, { fetchedAt: telemetry.fetchedAt, telemetry });
    return telemetry;
  } catch (error) {
    if (cached) return { ...cached.telemetry, stale: true };
    throw error instanceof Error ? error : new Error('Unable to load live air quality data.');
  }
}

export function cityFromCoordinates(latitude: number, longitude: number): City {
  return {
    id: `geo-${latitude.toFixed(3)}-${longitude.toFixed(3)}`,
    name: 'My Location',
    latitude,
    longitude,
    country: '',
  };
}

export function formatUpdatedTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'just now';
  }
}
