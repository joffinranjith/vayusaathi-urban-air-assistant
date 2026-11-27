import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CACHE_TTL_MS, PLAN_CACHE_PREFIX, TELEMETRY_CACHE_PREFIX } from '../src/constants/airQualityConstants';
import {
  CITY_PRESETS,
  fetchTelemetry,
  searchCities,
} from '../src/services/airQualityApi';
import {
  askCoach,
  clearPlanCache,
  lifestyleHash,
  requestPlan,
} from '../src/services/aiAssistantService';
import type { Telemetry } from '../src/types/airQuality';
import { buildFallbackPlan, DEFAULT_PROFILE } from '../src/utils/fallbackEngine';

/** Deterministic telemetry fixture with a realistic hourly curve. */
function makeTelemetry(): Telemetry {
  const values = [140, 120, 90, 60, 35, 45, 70, 105, 150, 160, 130, 95];
  return {
    city: CITY_PRESETS[0],
    fetchedAt: Date.parse('2026-01-15T09:00:00Z'),
    current: {
      time: '2026-01-15T09:00',
      usAqi: 186,
      pm25: 95,
      pm10: 160,
      nitrogenDioxide: 62,
      ozone: 44,
      carbonMonoxide: 1100,
    },
    hourly: {
      time: values.map((_, index) => `2026-01-15T${String(index).padStart(2, '0')}:00`),
      pm25: values,
      usAqi: values.map(() => 186),
    },
  };
}

/**
 * Build a minimal Response-like object for mocked API calls.
 * @param data - JSON payload.
 * @param status - HTTP status.
 * @returns A cast Response.
 */
function jsonResponse(data: unknown, status = 200): Response {
  return { ok: status === 200, status, json: async () => data } as unknown as Response;
}

const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
  const url = String(input);
  if (url.includes('geocoding-api')) {
    return Promise.resolve(jsonResponse({
      results: [{ id: 7, name: 'Pune', latitude: 18.52, longitude: 73.85, country: 'India' }],
    }));
  }
  if (url.includes('air-quality-api')) {
    const telemetry = makeTelemetry();
    return Promise.resolve(jsonResponse({
      current: {
        time: telemetry.current.time,
        us_aqi: telemetry.current.usAqi,
        pm2_5: telemetry.current.pm25,
        pm10: telemetry.current.pm10,
      },
      hourly: { time: telemetry.hourly.time, pm2_5: telemetry.hourly.pm25, us_aqi: telemetry.hourly.usAqi },
    }));
  }
  if (url.includes('/api/analyze')) {
    return Promise.resolve(jsonResponse({ source: 'gemini', answer: 'Ventilate at 7 AM.' }));
  }
  return Promise.resolve(jsonResponse({}));
});

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockClear();
});

describe('airQualityApi caching and resilience', () => {
  it('reads telemetry from sessionStorage after the first fetch', async () => {
    const first = await fetchTelemetry(CITY_PRESETS[0]);
    expect(first.current.usAqi).toBe(186);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(`${TELEMETRY_CACHE_PREFIX}delhi`)).not.toBeNull();

    const cached = await fetchTelemetry(CITY_PRESETS[0]);
    expect(cached).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns a stale snapshot when a network refresh fails', async () => {
    const telemetry = makeTelemetry();
    sessionStorage.setItem(
      `${TELEMETRY_CACHE_PREFIX}delhi`,
      JSON.stringify({ fetchedAt: Date.now() - CACHE_TTL_MS - 1000, telemetry }),
    );
    fetchMock.mockRejectedValueOnce(new Error('offline'));

    const stale = await fetchTelemetry(CITY_PRESETS[0]);
    expect(stale.stale).toBe(true);
    expect(stale.city.name).toBe('New Delhi');
  });

  it('throws a safe error when no cache and no network are available', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchTelemetry(CITY_PRESETS[0])).rejects.toThrow('offline');
  });

  it('ignores short city queries and caches successful searches in memory', async () => {
    expect(await searchCities('')).toEqual([]);
    expect(await searchCities('a')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    const first = await searchCities('pun');
    expect(first[0].name).toBe('Pune');
    const second = await searchCities('PUN');
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('aiAssistantService caching and fallbacks', () => {
  it('caches generated plans by city, AQI and lifestyle hash', async () => {
    fetchMock.mockImplementationOnce((_input: RequestInfo | URL): Promise<Response> => {
      const telemetry = makeTelemetry();
      return Promise.resolve(jsonResponse({
        source: 'gemini',
        plan: buildFallbackPlan(telemetry, DEFAULT_PROFILE),
      }));
    });

    const telemetry = makeTelemetry();
    const plan = await requestPlan(telemetry, DEFAULT_PROFILE);
    expect(plan.source).toBe('gemini');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const key = `${PLAN_CACHE_PREFIX}delhi:${telemetry.current.usAqi}:${lifestyleHash(DEFAULT_PROFILE)}`;
    expect(sessionStorage.getItem(key)).not.toBeNull();
    expect((await requestPlan(telemetry, DEFAULT_PROFILE)).source).toBe('gemini');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to the offline engine when the plan service is unreachable', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    const plan = await requestPlan(makeTelemetry(), DEFAULT_PROFILE);
    expect(plan.source).toBe('client-fallback');
    expect(plan.routine).toHaveLength(4);
    expect(plan.notice).toContain('offline telemetry engine');
  });

  it('skips empty coach questions without issuing a request', async () => {
    const result = await askCoach('   ', makeTelemetry(), DEFAULT_PROFILE);
    expect(result).toEqual({ source: 'client-fallback', answer: 'Please enter a question.' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sanitises the coach question before sending it', async () => {
    await askCoach('When\u0000 should I\u0007 ventilate?', makeTelemetry(), DEFAULT_PROFILE);
    const body = fetchMock.mock.calls[0][1]?.body;
    const sent = JSON.parse(typeof body === 'string' ? body : '{}') as { question: string };
    expect(sent.question).toBe('When  should I  ventilate?');
    expect(sent.question).not.toContain('\u0000');
    expect(sent.question).not.toContain('\u0007');
  });

  it('answers deterministically when the coach service fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    const result = await askCoach('When should I ventilate?', makeTelemetry(), DEFAULT_PROFILE);
    expect(result.source).toBe('client-fallback');
    expect(result.answer).toContain('New Delhi');
  });

  it('clears only cached plans from the session', async () => {
    await requestPlan(makeTelemetry(), DEFAULT_PROFILE);
    sessionStorage.setItem('unrelated', 'keep-me');
    clearPlanCache();
    expect(sessionStorage.length).toBe(1);
    expect(sessionStorage.getItem('unrelated')).toBe('keep-me');
  });
});
