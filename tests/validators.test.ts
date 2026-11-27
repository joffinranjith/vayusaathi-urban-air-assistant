import { describe, expect, it } from 'vitest';
import { CITY_PRESETS, INPUT_LIMITS } from '../src/constants/airQualityConstants';
import type { AnalyzeRequest } from '../src/types/airQuality';
import { DEFAULT_PROFILE } from '../src/utils/fallbackEngine';
import {
  boundedNumber,
  boundedNumberArray,
  boundedStringArray,
  hasHackShape,
  hasRoutineShape,
  hasSwapShape,
  isFiniteNumeric,
  isIndoorHack,
  isRecord,
  isRoutineStep,
  isValidAirQualityResponse,
  isValidAnalyzeRequest,
  isValidGeocodingResponse,
  isSustainableSwap,
  sanitizeTextInput,
  toCity,
} from '../src/utils/validators';

describe('sanitizeTextInput', () => {
  it('rejects non-strings and strips control characters', () => {
    expect(sanitizeTextInput(null, 20)).toBe('');
    expect(sanitizeTextInput(42, 20)).toBe('');
    expect(sanitizeTextInput('New\u0000Delhi\u007F', 20)).toBe('New Delhi');
  });

  it('optionally collapses whitespace and always caps length', () => {
    const raw = '  New  Delhi  ';
    expect(sanitizeTextInput(raw, 80)).toBe('New  Delhi');
    expect(sanitizeTextInput(raw, 80, { collapseWhitespace: true })).toBe('New Delhi');
    expect(sanitizeTextInput('abcdef', 3)).toBe('abc');
    expect(sanitizeTextInput('   ', 80)).toBe('');
  });
});

describe('numeric and array guards', () => {
  it('clamps bounded numbers and tolerates numeric strings', () => {
    expect(boundedNumber(999, 0, 500)).toBe(500);
    expect(boundedNumber(-20, 0, 500)).toBe(0);
    expect(boundedNumber('186', 0, 500)).toBe(186);
    expect(boundedNumber('abc', 0, 500, 12)).toBe(12);
    expect(isFiniteNumeric('95')).toBe(true);
    expect(isFiniteNumeric(Number.NaN)).toBe(false);
  });

  it('bounds arrays and drops empty or invalid entries', () => {
    expect(boundedStringArray(['a', '', null, '  b  '], 2, 10)).toEqual(['a', 'b']);
    expect(boundedStringArray('not-an-array', 2, 10)).toEqual([]);
    expect(boundedNumberArray([1, 9999, -3, 'bad'], 3, 0, 100)).toEqual([1, 100, 0]);
    expect(isRecord({})).toBe(true);
    expect(isRecord(null)).toBe(false);
  });
});

describe('Open-Meteo response guards', () => {
  it('accepts a complete valid payload and numeric-string variants', () => {
    expect(isValidAirQualityResponse({
      current: { time: '2026-01-15T09:00', us_aqi: 186, pm2_5: 95, pm10: 160 },
      hourly: { time: ['2026-01-15T09:00'], pm2_5: [95], us_aqi: [186] },
    })).toBe(true);
    expect(isValidAirQualityResponse({ current: { us_aqi: '186' } })).toBe(true);
  });

  it('rejects malformed, malicious and non-object payloads', () => {
    expect(isValidAirQualityResponse(null)).toBe(false);
    expect(isValidAirQualityResponse('air')).toBe(false);
    expect(isValidAirQualityResponse({ current: 'bad' })).toBe(false);
    expect(isValidAirQualityResponse({ current: { us_aqi: 'drop table' } })).toBe(false);
    expect(isValidAirQualityResponse({ hourly: { time: 'not-an-array' } })).toBe(false);
    expect(isValidAirQualityResponse({ hourly: { pm2_5: ['bad'] } })).toBe(false);
  });

  it('validates geocoding results and normalises cities safely', () => {
    expect(isValidGeocodingResponse({ results: [] })).toBe(true);
    expect(isValidGeocodingResponse({ results: null })).toBe(false);
    expect(isValidGeocodingResponse({ results: ['bad'] })).toBe(false);

    const city = toCity({ id: 7, name: 'Pune', latitude: 18.52, longitude: 73.85, country: 'India' });
    expect(city).toMatchObject({ id: '7', name: 'Pune', latitude: 18.52 });
    expect(toCity({ name: 'Nowhere', latitude: 'bad', longitude: 0 })).toBeNull();
    expect(toCity({ name: '  Kolkata\u0000', latitude: 22.57, longitude: 88.36 })?.name).toBe('Kolkata');
  });
});

describe('plan entry guards', () => {
  it('distinguishes strict client shapes from permissive server shapes', () => {
    const step = { id: 's1', title: 'Title', impact: '10%', exposureReductionPct: 10 };
    const hack = { id: 'h1', title: 'Hack', costInr: 0, pm25ReductionPct: 10 };
    const swap = { id: 'w1', title: 'Swap', pm25GramsPerMonth: 10, co2KgPerMonth: 2 };

    expect(isRoutineStep(step)).toBe(true);
    expect(hasRoutineShape({ id: 's1', title: 'Title', impact: '10%' })).toBe(true);
    expect(isRoutineStep({ id: 's1', title: 'Title', impact: '10%' })).toBe(false);
    expect(isIndoorHack(hack)).toBe(true);
    expect(hasHackShape({ title: 'Hack', costInr: 0 })).toBe(true);
    expect(isSustainableSwap(swap)).toBe(true);
    expect(hasSwapShape({ title: 'Swap', pm25GramsPerMonth: 10 })).toBe(true);
    expect(isIndoorHack({ title: 'Hack' })).toBe(false);
  });

  it('validates a well-formed analyze request and rejects malformed ones', () => {
    const valid: AnalyzeRequest = {
      kind: 'plan',
      cityName: CITY_PRESETS[0].name,
      aqi: 186,
      pm25: 95,
      pm10: 160,
      no2: 62,
      ozone: 44,
      carbonMonoxide: 1100,
      safeHours: ['07:00'],
      peakHours: ['18:00'],
      hourly: { time: ['07:00'], pm25: [35] },
      profile: DEFAULT_PROFILE,
    };
    expect(isValidAnalyzeRequest(valid)).toBe(true);
    expect(isValidAnalyzeRequest({ ...valid, kind: 'unknown' })).toBe(false);
    expect(isValidAnalyzeRequest({ ...valid, cityName: '   ' })).toBe(false);
    expect(isValidAnalyzeRequest({ ...valid, aqi: Number.NaN })).toBe(false);
    expect(isValidAnalyzeRequest({ ...valid, hourly: { time: [], pm25: 'bad' } })).toBe(false);
    expect(isValidAnalyzeRequest({ ...valid, profile: null })).toBe(false);
  });

  it('exposes documented input limits for reuse', () => {
    expect(INPUT_LIMITS.question).toBe(500);
    expect(INPUT_LIMITS.cityName).toBe(80);
  });
});
