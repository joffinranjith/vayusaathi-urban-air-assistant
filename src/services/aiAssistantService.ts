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

const PLAN_CACHE_PREFIX = 'vayusaathi:plan:';
const ANALYZE_ENDPOINT = '/api/analyze';

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function text(value: unknown, fallback: string, maxLength = 600): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, maxLength) : fallback;
}

/** Stable, order-independent hash so equivalent lifestyle choices share a cached plan. */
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

function planCacheKey(telemetry: Telemetry, profile: LifestyleProfile): string {
  return `${PLAN_CACHE_PREFIX}${telemetry.city.id}:${roundAqi(telemetry.current.usAqi)}:${lifestyleHash(profile)}`;
}

function readCachedPlan(key: string): AiPlan | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AiPlan;
    return typeof parsed.summary === 'string' && Array.isArray(parsed.routine) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedPlan(key: string, plan: AiPlan): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(plan));
  } catch {
    // Cache is an optimisation only.
  }
}

function isRoutineStep(value: unknown): value is RoutineStep {
  const item = record(value);
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.impact === 'string' &&
    typeof item.exposureReductionPct === 'number'
  );
}

function isIndoorHack(value: unknown): value is IndoorHack {
  const item = record(value);
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.costInr === 'number' &&
    typeof item.pm25ReductionPct === 'number'
  );
}

function isSwap(value: unknown): value is SustainableSwap {
  const item = record(value);
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.pm25GramsPerMonth === 'number' &&
    typeof item.co2KgPerMonth === 'number'
  );
}

function safeSource(value: unknown, fallback: PlanSource): PlanSource {
  return value === 'gemini' || value === 'telemetry-engine' || value === 'client-fallback'
    ? value
    : fallback;
}

/** Merge any valid upstream fields onto the deterministic plan so the UI never sees malformed JSON. */
export function normalizePlan(
  payload: unknown,
  telemetry: Telemetry,
  profile: LifestyleProfile,
  fallbackSource: PlanSource = 'client-fallback',
): AiPlan {
  const base = buildFallbackPlan(telemetry, profile);
  const raw = record(payload);
  const nested = raw.plan !== undefined ? record(raw.plan) : raw;
  const source = safeSource(raw.source ?? nested.source, fallbackSource);
  const routine = Array.isArray(nested.routine)
    ? (nested.routine.filter(isRoutineStep) as RoutineStep[])
    : [];
  const hacks = Array.isArray(nested.hacks) ? (nested.hacks.filter(isIndoorHack) as IndoorHack[]) : [];
  const swaps = Array.isArray(nested.swaps) ? (nested.swaps.filter(isSwap) as SustainableSwap[]) : [];
  return {
    source,
    cityName: text(nested.cityName, base.cityName, 80),
    generatedAt: text(nested.generatedAt, base.generatedAt, 40),
    summary: text(nested.summary, base.summary, 700),
    conditionsInsight: text(nested.conditionsInsight, base.conditionsInsight, 1400),
    routine: routine.length > 0 ? routine : base.routine,
    hacks: hacks.length > 0 ? hacks : base.hacks,
    swaps: swaps.length > 0 ? swaps : base.swaps,
    notice: typeof nested.notice === 'string' ? text(nested.notice, '', 200) : base.notice,
  };
}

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
      time: telemetry.hourly.time.slice(0, 24),
      pm25: telemetry.hourly.pm25.slice(0, 24),
    },
    profile,
  };
}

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
    const plan: AiPlan = {
      ...buildFallbackPlan(telemetry, profile),
      source: 'client-fallback',
      notice: 'Using offline telemetry engine — live server was unreachable.',
    };
    return plan;
  }
}

export async function askCoach(
  question: string,
  telemetry: Telemetry,
  profile: LifestyleProfile,
  signal?: AbortSignal,
): Promise<CoachResponse> {
  const cleanQuestion = question.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 500);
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
    const payload = record(await response.json());
    const answer = text(payload.answer, '', 1400);
    if (!answer) throw new Error('Empty coach answer.');
    return { source: safeSource(payload.source, 'gemini'), answer };
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      source: 'client-fallback',
      answer: buildFallbackCoachAnswer(cleanQuestion, telemetry, profile),
    };
  }
}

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
