import { describe, expect, it } from 'vitest';
import {
  AQI_BANDS,
  cigaretteEquivalent,
  classifyAqi,
  describeConditions,
  findHighestHours,
  findLowestHours,
  findPeakHours,
  findSafeWindows,
  labelHour,
  roundAqi,
} from '../src/utils/aqiMath';
import type { Telemetry } from '../src/types/airQuality';

function telemetryWith(hourlyPm25: number[]): Telemetry {
  const times = hourlyPm25.map((_, index) => `2026-01-15T${String(index).padStart(2, '0')}:00`);
  return {
    city: { id: 'test', name: 'Testpur', latitude: 0, longitude: 0, country: 'India' },
    fetchedAt: Date.parse('2026-01-15T09:00:00Z'),
    current: {
      time: '2026-01-15T09:00',
      usAqi: 186,
      pm25: 88,
      pm10: 150,
      nitrogenDioxide: 55,
      ozone: 42,
      carbonMonoxide: 900,
    },
    hourly: {
      time: times,
      pm25: hourlyPm25,
      usAqi: hourlyPm25.map(() => 100),
    },
  };
}

describe('classifyAqi', () => {
  it.each([
    [0, 'good'],
    [50, 'good'],
    [51, 'moderate'],
    [100, 'moderate'],
    [101, 'sensitive'],
    [150, 'sensitive'],
    [151, 'unhealthy'],
    [200, 'unhealthy'],
    [201, 'very-unhealthy'],
    [300, 'very-unhealthy'],
    [301, 'hazardous'],
    [500, 'hazardous'],
  ])('maps AQI %i to the %s band', (aqi, tier) => {
    expect(classifyAqi(aqi).tier).toBe(tier);
  });

  it('clamps invalid and negative values and always returns guidance', () => {
    expect(classifyAqi(-20).tier).toBe('good');
    expect(classifyAqi(Number.NaN).tier).toBe('good');
    expect(AQI_BANDS.every((band) => band.guidance.length > 20)).toBe(true);
  });
});

describe('cigaretteEquivalent', () => {
  it('uses the 22 µg/m³ per cigarette analogy', () => {
    expect(cigaretteEquivalent(22)).toBe(1);
    expect(cigaretteEquivalent(11)).toBe(0.5);
    expect(cigaretteEquivalent(88)).toBe(4);
  });

  it('never reports less than 0.1 and tolerates invalid input', () => {
    expect(cigaretteEquivalent(0)).toBe(0.1);
    expect(cigaretteEquivalent(-10)).toBe(0.1);
    expect(cigaretteEquivalent(Number.NaN)).toBe(0.1);
  });
});

describe('safe and peak window detection', () => {
  const values = [80, 55, 90, 65, 20, 35, 70, 15, 60, 45, 10, 88];

  it('finds the three cleanest hours and returns chronological indices', () => {
    expect(findSafeWindows(values, 3)).toEqual([4, 7, 10]);
    expect(findSafeWindows(values, 0)).toEqual([]);
  });

  it('finds the three highest-PM2.5 hours', () => {
    expect(findPeakHours(values, 3)).toEqual([0, 2, 11]);
  });

  it('maps forecast indices to labels and values', () => {
    const forecast = telemetryWith(values).hourly;
    expect(findLowestHours(forecast, 1)[0]).toMatchObject({ index: 10, pm25: 10, label: '10 AM' });
    expect(findHighestHours(forecast, 1)[0]).toMatchObject({ index: 2, pm25: 90 });
    expect(labelHour('2026-01-15T00:30')).toBe('12 AM');
    expect(labelHour('2026-01-15T12:00')).toBe('12 PM');
  });
});

describe('roundAqi and explainers', () => {
  it('rounds AQI safely', () => {
    expect(roundAqi(186.7)).toBe(187);
    expect(roundAqi(Number.NaN)).toBe(0);
  });

  it('explains winter inversion with local numbers and the cleanest hour', () => {
    const text = describeConditions(telemetryWith([80, 55, 90, 65, 20, 35, 70, 15, 60, 45, 10, 88]));
    expect(text).toContain('Testpur');
    expect(text).toContain('inversion');
    expect(text).toContain('boundary-layer');
    expect(text).toContain('88');
    expect(text).toContain('10 AM');
  });
});
