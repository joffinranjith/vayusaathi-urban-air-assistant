import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CITY_PRESETS } from '../src/constants/airQualityConstants';
import { useAirQualityPlan } from '../src/hooks/useAirQualityPlan';
import type { LifestyleProfile, Telemetry } from '../src/types/airQuality';
import { buildFallbackPlan, DEFAULT_PROFILE } from '../src/utils/fallbackEngine';

/** Build the telemetry shape returned by the mocked Open-Meteo client. */
function makeTelemetry(cityName = 'New Delhi'): Telemetry {
  const hourlyPm25 = [140, 120, 110, 90, 60, 45, 50, 35, 70, 105, 150, 160];
  const time = hourlyPm25.map((_, index) => `2026-01-15T${String(index).padStart(2, '0')}:00`);
  return {
    city: { id: cityName === 'Gurugram' ? 'gurugram' : 'delhi', name: cityName, latitude: 28.6, longitude: 77.2, country: 'India' },
    fetchedAt: Date.now(),
    current: {
      time: '2026-01-15T09:00',
      usAqi: 186,
      pm25: 95,
      pm10: 160,
      nitrogenDioxide: 62,
      ozone: 44,
      carbonMonoxide: 1100,
    },
    hourly: { time, pm25: hourlyPm25, usAqi: hourlyPm25.map(() => 186) },
  };
}

/**
 * Build a minimal Response-like object for mocked fetches.
 * @param data - JSON payload.
 * @returns A cast Response.
 */
function jsonResponse(data: unknown): Response {
  return { ok: true, status: 200, json: async () => data } as unknown as Response;
}

/** Mutable failure switches used by individual recovery tests. */
let failAir = false;
let failPlan = false;

const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input);
  if (url.includes('air-quality-api')) {
    if (failAir) return Promise.reject(new Error('air offline'));
    const telemetry = makeTelemetry(url.includes('28.4595') ? 'Gurugram' : 'New Delhi');
    return Promise.resolve(jsonResponse({
      current: {
        time: telemetry.current.time,
        us_aqi: telemetry.current.usAqi,
        pm2_5: telemetry.current.pm25,
        pm10: telemetry.current.pm10,
        nitrogen_dioxide: telemetry.current.nitrogenDioxide,
        ozone: telemetry.current.ozone,
        carbon_monoxide: telemetry.current.carbonMonoxide,
      },
      hourly: { time: telemetry.hourly.time, pm2_5: telemetry.hourly.pm25, us_aqi: telemetry.hourly.usAqi },
    }));
  }
  if (url.includes('/api/analyze')) {
    if (failPlan) return Promise.reject(new Error('plan offline'));
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>;
    } catch {
      payload = {};
    }
    const cityName = String(payload.cityName ?? 'New Delhi');
    const profile = (payload.profile ?? DEFAULT_PROFILE) as LifestyleProfile;
    return Promise.resolve(jsonResponse({
      ...buildFallbackPlan(makeTelemetry(cityName), profile),
      source: 'telemetry-engine',
    }));
  }
  return Promise.resolve(jsonResponse({}));
});

beforeEach(() => {
  sessionStorage.clear();
  failAir = false;
  failPlan = false;
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useAirQualityPlan', () => {
  it('loads New Delhi telemetry and a tailored plan on mount', async () => {
    const { result } = renderHook(() => useAirQualityPlan());

    expect(result.current.city.name).toBe('New Delhi');
    expect(result.current.telemetryLoading).toBe(true);
    await waitFor(() => expect(result.current.telemetry?.city.name).toBe('New Delhi'));
    await waitFor(() => expect(result.current.plan?.routine).toHaveLength(4));
    expect(result.current.telemetryError).toBe('');
    expect(result.current.planError).toBe('');
    expect(result.current.plan?.source).toBe('telemetry-engine');
  });

  it('refetches telemetry and the plan when the city changes', async () => {
    const { result } = renderHook(() => useAirQualityPlan());
    await waitFor(() => expect(result.current.plan?.cityName).toBe('New Delhi'));

    act(() => result.current.setCity(CITY_PRESETS[1]));

    expect(result.current.city.name).toBe('Gurugram');
    await waitFor(() => expect(result.current.telemetry?.city.name).toBe('Gurugram'));
    await waitFor(() => expect(result.current.plan?.cityName).toBe('Gurugram'));
  });

  it('regenerates the plan when lifestyle choices change', async () => {
    const { result } = renderHook(() => useAirQualityPlan());
    await waitFor(() => expect(result.current.plan?.summary).toContain('family household'));

    act(() => result.current.setProfile((current) => ({ ...current, mode: 'community' })));

    await waitFor(() => expect(result.current.plan?.summary).toContain('RWA'));
    expect(result.current.profile.mode).toBe('community');
  });

  it('recovers from a failed plan request with the regenerate action', async () => {
    failPlan = true;
    const { result } = renderHook(() => useAirQualityPlan());
    await waitFor(() => expect(result.current.plan?.source).toBe('client-fallback'));
    expect(result.current.plan?.notice).toContain('offline telemetry engine');

    failPlan = false;
    act(() => result.current.regeneratePlan());

    await waitFor(() => expect(result.current.plan?.source).toBe('telemetry-engine'));
    expect(result.current.plan?.notice).not.toContain('offline telemetry engine');
    expect(result.current.planError).toBe('');
  });

  it('surfaces a telemetry error and recovers when another city is selected', async () => {
    failAir = true;
    const { result } = renderHook(() => useAirQualityPlan());
    await waitFor(() => expect(result.current.telemetryError).toBe('air offline'));

    failAir = false;
    act(() => result.current.setCity(CITY_PRESETS[1]));

    await waitFor(() => expect(result.current.telemetry?.city.name).toBe('Gurugram'));
    expect(result.current.telemetryError).toBe('');
  });

  it('reuses sessionStorage telemetry and plan caches on a fresh mount', async () => {
    const first = renderHook(() => useAirQualityPlan());
    await waitFor(() => expect(first.result.current.plan).not.toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(2);

    first.unmount();
    const second = renderHook(() => useAirQualityPlan());
    await waitFor(() => expect(second.result.current.plan).not.toBeNull());

    expect(second.result.current.telemetry?.city.name).toBe('New Delhi');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('toggles completed steps and controls both dialogs', async () => {
    const { result } = renderHook(() => useAirQualityPlan());
    await waitFor(() => expect(result.current.plan).not.toBeNull());

    act(() => result.current.toggleCompleted('routine-early-morning'));
    expect(result.current.completedIds).toEqual(['routine-early-morning']);
    act(() => result.current.toggleCompleted('routine-early-morning'));
    expect(result.current.completedIds).toEqual([]);

    act(() => result.current.setCoachOpen(true));
    act(() => result.current.setCardOpen(true));
    expect(result.current.coachOpen).toBe(true);
    expect(result.current.cardOpen).toBe(true);

    act(() => result.current.closeCoach());
    act(() => result.current.closeCard());
    expect(result.current.coachOpen).toBe(false);
    expect(result.current.cardOpen).toBe(false);
  });
});
