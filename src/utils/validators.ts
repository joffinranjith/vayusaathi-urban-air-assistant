/**
 * Shared runtime guards and sanitizers for untrusted external payloads.
 *
 * The browser and the serverless function both consume Open-Meteo JSON and
 * user-supplied strings. Centralising these checks keeps their behaviour
 * identical and prevents malformed or malicious values from reaching the UI.
 */
import {
  CITY_PRESETS,
  INPUT_LIMITS,
  REQUEST_LIMITS,
} from '../constants/airQualityConstants';
import type { AnalyzeRequest, City, SustainableSwap, IndoorHack, RoutineStep } from '../types/airQuality';

/** Shape returned by the Open-Meteo air-quality endpoint (all fields optional). */
export interface AirQualityPayload {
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

/** Shape returned by the Open-Meteo geocoding endpoint. */
export interface GeocodingPayload {
  results?: Array<{
    id?: number | string;
    name?: string;
    latitude?: number;
    longitude?: number;
    country?: string;
    admin1?: string;
  }>;
}

/** Options controlling how aggressively free-form text is normalised. */
export interface SanitizeOptions {
  /** Collapse runs of whitespace (server-side prompts) instead of preserving them. */
  collapseWhitespace?: boolean;
}

/**
 * Narrow an unknown value to a plain string-keyed record.
 * @param value - Value to inspect.
 * @returns True when the value is a non-null object (including arrays).
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Remove control characters, optionally collapse whitespace, trim and cap length.
 * @param value - Untrusted input of any type.
 * @param maxLength - Maximum number of characters in the result.
 * @param options - Set `collapseWhitespace` for prompt-bound text.
 * @returns A safe, bounded string (empty when the input is not a string).
 */
export function sanitizeTextInput(value: unknown, maxLength: number, options?: SanitizeOptions): string {
  if (typeof value !== 'string') return '';
  // Control characters must be stripped (not merely escaped) before display.
  // eslint-disable-next-line no-control-regex
  const withoutControls = value.replace(/[\u0000-\u001F\u007F]/g, ' ');
  const normalised = options?.collapseWhitespace === true ? withoutControls.replace(/\s+/g, ' ') : withoutControls;
  return normalised.trim().slice(0, maxLength);
}

/**
 * Narrow an untrusted string to a member of an allowed enum set.
 * @param value - Untrusted value.
 * @param allowed - Set of accepted values.
 * @param fallback - Value used when the input is not allowed.
 * @returns A permitted enum member.
 */
export function enumValue<T extends string>(value: unknown, allowed: ReadonlySet<T>, fallback: T): T {
  return typeof value === 'string' && allowed.has(value as T) ? (value as T) : fallback;
}

/**
 * Sanitise untrusted text and fall back when the result is empty.
 * @param value - Untrusted field value.
 * @param fallback - Value used when the input is missing or empty.
 * @param maxLength - Maximum number of characters in the result.
 * @param options - Optional whitespace-collapse behaviour.
 * @returns A safe, bounded string.
 */
export function textWithFallback(
  value: unknown,
  fallback: string,
  maxLength: number,
  options?: SanitizeOptions,
): string {
  return sanitizeTextInput(value, maxLength, options) || fallback;
}

/**
 * Coerce an untrusted value into a finite number without clamping it.
 * @param value - Untrusted number or numeric string.
 * @param fallback - Value used for non-finite input.
 * @returns A finite number.
 */
export function finiteNumber(value: unknown, fallback = 0): number {
  const candidate = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(candidate) ? candidate : fallback;
}

/**
 * Coerce an untrusted value into a finite number inside a closed range.
 * @param value - Untrusted number or numeric string.
 * @param min - Lower bound.
 * @param max - Upper bound.
 * @param fallback - Value used for non-finite input.
 * @returns A finite, bounded number.
 */
export function boundedNumber(value: unknown, min: number, max: number, fallback = 0): number {
  const candidate = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(candidate)) return fallback;
  return Math.min(max, Math.max(min, candidate));
}

/**
 * Sanitise and bound an array of strings.
 * @param value - Untrusted value.
 * @param maxItems - Maximum number of returned entries.
 * @param maxLength - Maximum length of each entry.
 * @param options - Whitespace handling passed to `sanitizeTextInput`.
 * @returns An array of non-empty, bounded strings.
 */
export function boundedStringArray(
  value: unknown,
  maxItems: number,
  maxLength: number,
  options?: SanitizeOptions,
): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => sanitizeTextInput(entry, maxLength, options))
    .filter((entry) => entry.length > 0)
    .slice(0, maxItems);
}

/**
 * Bound an array of numbers and clamp each entry.
 * @param value - Untrusted value.
 * @param maxItems - Maximum number of returned entries.
 * @param min - Lower bound per entry.
 * @param max - Upper bound per entry.
 * @returns An array of finite, bounded numbers.
 */
export function boundedNumberArray(value: unknown, maxItems: number, min = 0, max = 2000): number[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, maxItems).map((entry) => boundedNumber(entry, min, max));
}

/**
 * Validate a single numeric field that may arrive as a number or numeric string.
 * @param value - Untrusted field value.
 * @returns True when the value is finite.
 */
export function isFiniteNumeric(value: unknown): boolean {
  return (typeof value === 'number' || typeof value === 'string') && Number.isFinite(Number(value));
}

/**
 * Type guard for an Open-Meteo air-quality response.
 * @param value - Parsed JSON payload.
 * @returns True when `current`/`hourly` (when present) have the expected shapes.
 */
export function isValidAirQualityResponse(value: unknown): value is AirQualityPayload {
  if (!isRecord(value)) return false;
  if (value.current !== undefined) {
    if (!isRecord(value.current)) return false;
    const current = value.current;
    const numericFields = ['us_aqi', 'pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'carbon_monoxide'] as const;
    if (numericFields.some((field) => current[field] !== undefined && !isFiniteNumeric(current[field]))) {
      return false;
    }
    if (current.time !== undefined && typeof current.time !== 'string') return false;
  }
  if (value.hourly !== undefined) {
    if (!isRecord(value.hourly)) return false;
    const time = value.hourly.time;
    const pm25 = value.hourly.pm2_5;
    const aqi = value.hourly.us_aqi;
    if (time !== undefined && (!Array.isArray(time) || time.some((entry) => typeof entry !== 'string'))) return false;
    if (pm25 !== undefined && (!Array.isArray(pm25) || pm25.some((entry) => !isFiniteNumeric(entry)))) return false;
    if (aqi !== undefined && (!Array.isArray(aqi) || aqi.some((entry) => !isFiniteNumeric(entry)))) return false;
  }
  return true;
}

/**
 * Type guard for an Open-Meteo geocoding response.
 * @param value - Parsed JSON payload.
 * @returns True when the payload has a results array of location-like objects.
 */
export function isValidGeocodingResponse(value: unknown): value is GeocodingPayload {
  if (!isRecord(value) || !Array.isArray(value.results)) return false;
  return value.results.every((entry) => isRecord(entry));
}

/**
 * Normalise a geocoding result into the shared `City` shape.
 * @param value - One result from the geocoding API.
 * @returns A `City`, or null when coordinates or name are missing.
 */
export function toCity(value: unknown): City | null {
  if (!isRecord(value)) return null;
  const name = sanitizeTextInput(value.name, INPUT_LIMITS.cityName);
  if (!name || !isFiniteNumeric(value.latitude) || !isFiniteNumeric(value.longitude)) return null;
  const latitude = Number(value.latitude);
  const longitude = Number(value.longitude);
  const providedId = typeof value.id === 'string' || typeof value.id === 'number' ? String(value.id) : '';
  return {
    id: providedId || `${latitude}-${longitude}`,
    name,
    latitude,
    longitude,
    country: typeof value.country === 'string' ? value.country : '',
    admin1: typeof value.admin1 === 'string' ? value.admin1 : undefined,
  };
}

/**
 * Validate a client-side routine step from a generated plan.
 * @param value - Untrusted array entry.
 * @returns True when all fields required by the UI are present with the right types.
 */
export function isRoutineStep(value: unknown): value is RoutineStep {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.impact === 'string' &&
    typeof value.exposureReductionPct === 'number'
  );
}

/**
 * Validate the smaller routine shape accepted by the serverless proxy.
 * @param value - Untrusted array entry.
 * @returns True when id, title and impact are strings.
 */
export function hasRoutineShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && typeof value.title === 'string' && typeof value.impact === 'string';
}

/**
 * Validate a client-side indoor hack from a generated plan.
 * @param value - Untrusted array entry.
 * @returns True when all fields required by the UI are present with the right types.
 */
export function isIndoorHack(value: unknown): value is IndoorHack {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.costInr === 'number' &&
    typeof value.pm25ReductionPct === 'number'
  );
}

/**
 * Validate the smaller hack shape accepted by the serverless proxy.
 * @param value - Untrusted array entry.
 * @returns True when title is a string and costInr is a number.
 */
export function hasHackShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.title === 'string' && typeof value.costInr === 'number';
}

/**
 * Validate a client-side sustainable swap from a generated plan.
 * @param value - Untrusted array entry.
 * @returns True when all fields required by the UI are present with the right types.
 */
export function isSustainableSwap(value: unknown): value is SustainableSwap {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.pm25GramsPerMonth === 'number' &&
    typeof value.co2KgPerMonth === 'number'
  );
}

/**
 * Validate the smaller swap shape accepted by the serverless proxy.
 * @param value - Untrusted array entry.
 * @returns True when title is a string and pm25GramsPerMonth is a number.
 */
export function hasSwapShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.title === 'string' && typeof value.pm25GramsPerMonth === 'number';
}

/**
 * Validate a fully formed `/api/analyze` request after sanitisation.
 * @param value - Untrusted value.
 * @returns True when the request can be safely processed.
 */
export function isValidAnalyzeRequest(value: unknown): value is AnalyzeRequest {
  if (!isRecord(value)) return false;
  if (value.kind !== 'plan' && value.kind !== 'coach') return false;
  if (!sanitizeTextInput(value.cityName, INPUT_LIMITS.cityName)) return false;
  const numericFields = ['aqi', 'pm25', 'pm10', 'no2', 'ozone', 'carbonMonoxide'] as const;
  if (numericFields.some((field) => typeof value[field] !== 'number' || !Number.isFinite(value[field]))) return false;
  if (!isRecord(value.hourly) || !Array.isArray(value.hourly.time) || !Array.isArray(value.hourly.pm25)) return false;
  if (value.hourly.time.length > REQUEST_LIMITS.hourlyHours || value.hourly.pm25.length > REQUEST_LIMITS.hourlyHours) return false;
  return isRecord(value.profile);
}

/** Expose the canonical preset names for callers that need a lightweight reference list. */
export const PRESET_CITY_NAMES: readonly string[] = CITY_PRESETS.map((city) => city.name);
