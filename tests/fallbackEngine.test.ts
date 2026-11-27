import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LifestyleProfile, Telemetry } from '../src/types/airQuality';
import { buildFallbackCoachAnswer, buildFallbackPlan, DEFAULT_PROFILE } from '../src/utils/fallbackEngine';
import { handler } from '../netlify/functions/analyze';

function makeTelemetry(aqi = 186, pm25 = 95): Telemetry {
  const hourlyPm25 = [140, 120, 110, 90, 60, 45, 50, 35, 70, 105, 150, 160];
  const time = hourlyPm25.map((_, index) => `2026-01-15T${String(index).padStart(2, '0')}:00`);
  return {
    city: { id: 'delhi', name: 'New Delhi', latitude: 28.6, longitude: 77.2, country: 'India' },
    fetchedAt: Date.parse('2026-01-15T09:00:00Z'),
    current: {
      time: '2026-01-15T09:00',
      usAqi: aqi,
      pm25,
      pm10: 160,
      nitrogenDioxide: 62,
      ozone: 44,
      carbonMonoxide: 1100,
    },
    hourly: { time, pm25: hourlyPm25, usAqi: hourlyPm25.map(() => aqi) },
  };
}

describe('buildFallbackPlan', () => {
  const telemetry = makeTelemetry();

  it('produces a complete, deterministic, quantified plan', () => {
    const first = buildFallbackPlan(telemetry, DEFAULT_PROFILE);
    const second = buildFallbackPlan(telemetry, DEFAULT_PROFILE);

    expect(first).toEqual(second);
    expect(first.source).toBe('telemetry-engine');
    expect(first.cityName).toBe('New Delhi');
    expect(first.routine.map((step) => step.phase)).toEqual([
      'early-morning',
      'midday',
      'evening-peak',
      'night-recovery',
    ]);
    expect(first.routine.every((step) => step.impact.includes('%') && step.exposureReductionPct > 0)).toBe(true);
    expect(first.hacks.length).toBeGreaterThanOrEqual(3);
    expect(first.hacks.every((hack) => hack.pm25ReductionPct > 0 && hack.costInr >= 0)).toBe(true);
    expect(first.swaps).toHaveLength(6);
    expect(first.swaps.every((swap) => swap.pm25GramsPerMonth > 0 && swap.co2KgPerMonth > 0)).toBe(true);
    expect(first.summary).toMatch(/cigarette-equivalents per day/);
    expect(first.conditionsInsight).toContain('New Delhi');
  });

  it('tailors routine reasoning to vulnerabilities, commute and home setup', () => {
    const profile: LifestyleProfile = {
      ...DEFAULT_PROFILE,
      vulnerabilities: ['young-children', 'asthma'],
      commute: 'two-wheeler',
      home: ['solid-fuel'],
    };
    const plan = buildFallbackPlan(telemetry, profile);

    expect(plan.routine[0].reasoning).toContain('young children');
    expect(plan.routine[0].reasoning).toContain('asthma or respiratory sensitivity');
    expect(plan.routine[2].reasoning).toContain('two-wheeler');
    expect(plan.routine[3].reasoning).toContain('Solid fuel');
    expect(plan.hacks.find((hack) => hack.id === 'hack-kitchen-exhaust')?.mechanism).toContain('solid-fuel');
  });

  it('honours the budget tier and stays honest about plants', () => {
    const zeroCost = buildFallbackPlan(telemetry, { ...DEFAULT_PROFILE, budget: 'zero-cost' });
    expect(zeroCost.hacks.length).toBeGreaterThan(0);
    expect(zeroCost.hacks.every((hack) => hack.tier === 'zero-cost' && hack.costInr === 0)).toBe(true);

    const allTiers = buildFallbackPlan(telemetry, { ...DEFAULT_PROFILE, budget: 'all' });
    const plants = allTiers.hacks.find((hack) => hack.id === 'hack-plants-honesty');
    expect(plants?.scienceNote).toMatch(/mechanical filtration/);
    expect(plants?.pm25ReductionPct).toBeLessThan(10);
  });

  it('amplifies community-scale impact and includes RWA framing', () => {
    const family = buildFallbackPlan(telemetry, { ...DEFAULT_PROFILE, mode: 'family' });
    const community = buildFallbackPlan(telemetry, { ...DEFAULT_PROFILE, mode: 'community' });
    expect(community.summary).toContain('RWA');
    expect(community.swaps[1].pm25GramsPerMonth).toBeGreaterThan(family.swaps[1].pm25GramsPerMonth);
    expect(family.summary).toContain('family household');
  });

  it('uses the cleanest forecast hour in the midday routine', () => {
    // 7 AM (index 7) is the cleanest hour in this fixture.
    const plan = buildFallbackPlan(telemetry, DEFAULT_PROFILE);
    expect(plan.routine[1].title).toContain('7 AM');
    expect(plan.notice).toContain('7 AM');
  });
});

describe('buildFallbackCoachAnswer', () => {
  const telemetry = makeTelemetry();

  it('grounds ventilation advice in live values and the cleanest hour', () => {
    const answer = buildFallbackCoachAnswer('When should we ventilate?', telemetry, DEFAULT_PROFILE);
    expect(answer).toContain('New Delhi');
    expect(answer).toContain('95');
    expect(answer).toContain('7 AM');
  });

  it('is scientifically honest about indoor plants', () => {
    const answer = buildFallbackCoachAnswer('Do snake plants remove smog?', telemetry, DEFAULT_PROFILE);
    expect(answer.toLowerCase()).toContain('trace vocs');
    expect(answer).toMatch(/MERV-13/);
  });

  it('returns useful general guidance for unknown questions', () => {
    const answer = buildFallbackCoachAnswer('Tell me something helpful', telemetry, DEFAULT_PROFILE);
    expect(answer).toContain('US AQI 186');
  });
});

describe('Netlify analyze function hardening and fallback', () => {
  const validPayload = {
    kind: 'plan',
    cityName: 'New Delhi',
    aqi: 186,
    pm25: 95,
    pm10: 160,
    no2: 62,
    ozone: 44,
    carbonMonoxide: 1100,
    safeHours: ['2026-01-15T07:00'],
    peakHours: ['2026-01-15T11:00'],
    hourly: {
      time: ['2026-01-15T07:00', '2026-01-15T11:00'],
      pm25: [35, 160],
    },
    profile: DEFAULT_PROFILE,
  };

  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects non-POST requests with 405 and an Allow header', async () => {
    const response = await handler({ httpMethod: 'GET', body: null });
    expect(response.statusCode).toBe(405);
    expect(response.headers.Allow).toBe('POST');
  });

  it('rejects bodies larger than 15 KB', async () => {
    const response = await handler({ httpMethod: 'POST', body: JSON.stringify({ ...validPayload, cityName: 'x'.repeat(16000) }) });
    expect(response.statusCode).toBe(413);
  });

  it('rejects malformed JSON with 400', async () => {
    const response = await handler({ httpMethod: 'POST', body: '{not json' });
    expect(response.statusCode).toBe(400);
  });

  it('returns a complete telemetry-engine plan with HTTP 200 when no key is configured', async () => {
    const response = await handler({ httpMethod: 'POST', body: JSON.stringify(validPayload) });
    expect(response.statusCode).toBe(200);
    expect(response.headers['Cache-Control']).toBe('no-store');
    const body = JSON.parse(response.body) as { source: string; routine: unknown[]; hacks: unknown[]; swaps: unknown[] };
    expect(body.source).toBe('telemetry-engine');
    expect(body.routine).toHaveLength(4);
    expect(body.hacks.length).toBeGreaterThan(0);
    expect(body.swaps.length).toBeGreaterThan(0);
  });

  it('returns a grounded coach fallback answer', async () => {
    const response = await handler({
      httpMethod: 'POST',
      body: JSON.stringify({ ...validPayload, kind: 'coach', question: 'When should I ventilate?' }),
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body) as { source: string; answer: string };
    expect(body.source).toBe('telemetry-engine');
    expect(body.answer).toContain('New Delhi');
  });
});
