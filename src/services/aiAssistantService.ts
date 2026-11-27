/**
 * Resilient AI client: `sessionStorage` caching, strict normalisation of model
 * output and deterministic local fallback for every network failure.
 */
import {
  ANALYZE_ENDPOINT,
  FORECAST_HOUR_LIMIT,
  INPUT_LIMITS,
  PLAN_CACHE_PREFIX,
} from '../constants/airQualityConstants';
import type {
  AiPlan,
  AnalyzeRequest,
  CoachResponse,
  IndoorHack,
  LifestyleProfile,
  PlanSource,
  RoutineStep,
  SustainableSwap,
  Telemetry,
} from '../types/airQuality';
import { findHighestHours, findLowestHours, roundAqi } from '../utils/aqiMath';
import { buildFallbackCoachAnswer, buildFallbackPlan } from '../utils/fallbackEngine';
import {
  isIndoorHack,
  isRecord,
  isRoutineStep,
  isSustainableSwap,
  sanitizeTextInput,
  textWithFallback,
} from '../utils/validators';

/**
 * Stable, order-independent hash so equivalent lifestyle choices share a cached plan.
 * @param profile - Current lifestyle profile.
 * @returns A compact base-36 hash string.
 */
export function lifestyleHash(profile: LifestyleProfile): string {
  const canonical = [
    profile.mode,
    [...profile.vulnerabilities].sort().join(','),
    profile.commute,
    [...profile.home].sort().join(','),
    profile.budget,
  ].join('|');
  let hash = 2166136261;
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Build a `sessionStorage` key from city, rounded AQI and lifestyle choices.
 * @param telemetry - Current telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @returns A stable cache key.
 */
function planCacheKey(telemetry: Telemetry, profile: LifestyleProfile): string {
  return `${PLAN_CACHE_PREFIX}${telemetry.city.id}:${roundAqi(telemetry.current.usAqi)}:${lifestyleHash(profile)}`;
}

/**
 * Read and validate a cached plan.
 * @param key - Fully qualified cache key.
 * @returns The cached plan, or null when absent or malformed.
 */
function readCachedPlan(key: string): AiPlan | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed.summary !== 'string' || !Array.isArray(parsed.routine)) return null;
    return parsed as unknown as AiPlan;
  } catch {
    return null;
  }
}

/**
 * Persist a generated plan when storage is available.
 * @param key - Fully qualified cache key.
 * @param plan - Plan to cache.
 * @returns Nothing.
 */
function writeCachedPlan(key: string, plan: AiPlan): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(plan));
  } catch {
    // Cache is an optimisation only.
  }
}

/**
 * Apply a shared safe-text policy to a model-provided field.
 * @param value - Untrusted field value.
 * @param fallback - Value used when the field is missing or empty.
 * @param maxLength - Maximum length.
 * @returns A bounded string.
 */
function safeText(value: unknown, fallback: string, maxLength: number): string {
  return textWithFallback(value, fallback, maxLength);
}

/**
 * Filter a model-provided array with a strict runtime guard.
 * @param value - Untrusted array.
 * @param guard - Type guard for each entry.
 * @param fallback - Value used when no valid entries remain.
 * @returns A validated array.
 */
function normalizeList<T>(value: unknown, guard: (entry: unknown) => entry is T, fallback: T[]): T[] {
  const entries = Array.isArray(value) ? value.filter(guard) : [];
  return entries.length > 0 ? entries : fallback;
}

/**
 * Narrow an untrusted source identifier to a known `PlanSource`.
 * @param value - Untrusted source.
 * @param fallback - Source used for unknown values.
 * @returns A valid plan source.
 */
function safeSource(value: unknown, fallback: PlanSource): PlanSource {
  return value === 'gemini' || value === 'telemetry-engine' || value === 'client-fallback'
    ? value
    : fallback;
}

/**
 * Merge valid upstream fields onto the deterministic plan so the UI never sees malformed JSON.
 * @param payload - Parsed proxy response.
 * @param telemetry - Current telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @param fallbackSource - Source attributed when the payload omits one.
 * @returns A strictly shaped `AiPlan`.
 */
export function normalizePlan(
  payload: unknown,
  telemetry: Telemetry,
  profile: LifestyleProfile,
  fallbackSource: PlanSource = 'client-fallback',
): AiPlan {
  const base = buildFallbackPlan(telemetry, profile);
  const raw = isRecord(payload) ? payload : {};
  // A present-but-invalid `plan` object falls back to empty fields, as before.
  const nested = raw.plan !== undefined ? (isRecord(raw.plan) ? raw.plan : {}) : raw;
  const source = safeSource(raw.source ?? nested.source, fallbackSource);
  return {
    source,
    cityName: safeText(nested.cityName, base.cityName, INPUT_LIMITS.cityName),
    generatedAt: safeText(nested.generatedAt, base.generatedAt, INPUT_LIMITS.generatedAt),
    summary: safeText(nested.summary, base.summary, INPUT_LIMITS.summary),
    conditionsInsight: safeText(nested.conditionsInsight, base.conditionsInsight, INPUT_LIMITS.conditionsInsight),
    routine: normalizeList<RoutineStep>(nested.routine, isRoutineStep, base.routine),
    hacks: normalizeList<IndoorHack>(nested.hacks, isIndoorHack, base.hacks),
    swaps: normalizeList<SustainableSwap>(nested.swaps, isSustainableSwap, base.swaps),
    notice: typeof nested.notice === 'string' ? safeText(nested.notice, '', INPUT_LIMITS.notice) : base.notice,
  };
}

/**
 * Build the sanitised `/api/analyze` request body.
 * @param telemetry - Current telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @returns A bounded `AnalyzeRequest`.
 */
function buildRequest(telemetry: Telemetry, profile: LifestyleProfile): AnalyzeRequest {
  const lowest = findLowestHours(telemetry.hourly);
  const highest = findHighestHours(telemetry.hourly);
  return {
    kind: 'plan',
    cityName: telemetry.city.name,
    aqi: roundAqi(telemetry.current.usAqi),
    pm25: telemetry.current.pm25,
    pm10: telemetry.current.pm10,
    no2: telemetry.current.nitrogenDioxide,
    ozone: telemetry.current.ozone,
    carbonMonoxide: telemetry.current.carbonMonoxide,
    safeHours: lowest.map((entry) => entry.time),
    peakHours: highest.map((entry) => entry.time),
    hourly: {
      time: telemetry.hourly.time.slice(0, FORECAST_HOUR_LIMIT),
      pm25: telemetry.hourly.pm25.slice(0, FORECAST_HOUR_LIMIT),
    },
    profile,
  };
}

/**
 * Request a tailored plan, using the session cache and falling back offline.
 * @param telemetry - Current telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @param signal - Optional abort signal.
 * @returns A normalised plan from Gemini, cache or the telemetry engine.
 */
export async function requestPlan(
  telemetry: Telemetry,
  profile: LifestyleProfile,
  signal?: AbortSignal,
): Promise<AiPlan> {
  const key = planCacheKey(telemetry, profile);
  const cached = readCachedPlan(key);
  if (cached) return cached;

  try {
    const response = await fetch(ANALYZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(buildRequest(telemetry, profile)),
      signal,
    });
    if (!response.ok) throw new Error(`Plan service returned ${response.status}.`);
    const payload: unknown = await response.json();
    const plan = normalizePlan(payload, telemetry, profile, 'gemini');
    writeCachedPlan(key, plan);
    return plan;
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      ...buildFallbackPlan(telemetry, profile),
      source: 'client-fallback',
      notice: 'Using offline telemetry engine — live server was unreachable.',
    };
  }
}

/**
 * Ask the Air Coach a grounded question, with a deterministic offline answer.
 * @param question - Raw user question.
 * @param telemetry - Current telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @param signal - Optional abort signal.
 * @returns A coach response with its source attribution.
 */
export async function askCoach(
  question: string,
  telemetry: Telemetry,
  profile: LifestyleProfile,
  signal?: AbortSignal,
): Promise<CoachResponse> {
  const cleanQuestion = sanitizeTextInput(question, INPUT_LIMITS.question);
  if (!cleanQuestion) return { source: 'client-fallback', answer: 'Please enter a question.' };
  const request: AnalyzeRequest = { ...buildRequest(telemetry, profile), kind: 'coach', question: cleanQuestion };
  try {
    const response = await fetch(ANALYZE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!response.ok) throw new Error(`Coach service returned ${response.status}.`);
    const payload: unknown = await response.json();
    const answer = safeText(isRecord(payload) ? payload.answer : '', '', INPUT_LIMITS.coachAnswer);
    if (!answer) throw new Error('Empty coach answer.');
    return { source: safeSource(isRecord(payload) ? payload.source : undefined, 'gemini'), answer };
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      source: 'client-fallback',
      answer: buildFallbackCoachAnswer(cleanQuestion, telemetry, profile),
    };
  }
}

/**
 * Clear all cached plans from the current browser session.
 * @returns Nothing.
 */
export function clearPlanCache(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(PLAN_CACHE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Ignore storage failures.
  }
}
