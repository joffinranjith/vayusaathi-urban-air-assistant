import { describe, expect, it } from 'vitest';
import { CAR_CO2_KG_PER_DAY } from '../src/constants/airQualityConstants';
import type { SustainableSwap } from '../src/types/airQuality';
import { calculateSwapImpact } from '../src/utils/swapImpact';

/**
 * Build a strictly typed swap fixture.
 * @param id - Stable identifier.
 * @param pm25GramsPerMonth - Monthly PM2.5 saving.
 * @param co2KgPerMonth - Monthly CO2 saving.
 * @returns A `SustainableSwap`.
 */
function swap(id: string, pm25GramsPerMonth: number, co2KgPerMonth: number): SustainableSwap {
  return { id, title: id, description: `${id} description`, scope: 'both', pm25GramsPerMonth, co2KgPerMonth };
}

describe('calculateSwapImpact', () => {
  it('returns a zeroed impact when no swaps are active', () => {
    expect(calculateSwapImpact([swap('a', 38, 11)], [])).toEqual({
      pm25Grams: 0,
      co2Kg: 0,
      carsEquivalent: 0,
    });
  });

  it('sums selected PM2.5 grams and rounds CO2 to one decimal', () => {
    const swaps = [swap('a', 38.4, 11.25), swap('b', 46.6, 2.05), swap('c', 999, 999)];
    const impact = calculateSwapImpact(swaps, ['a', 'b']);

    expect(impact.pm25Grams).toBeCloseTo(85, 6);
    expect(impact.co2Kg).toBeCloseTo(13.3, 6);
    expect(impact.carsEquivalent).toBe(3);
  });

  it('ignores unknown and repeated ids without double counting', () => {
    const swaps = [swap('a', 40, 9.2), swap('b', 60, 4.6)];
    expect(calculateSwapImpact(swaps, ['missing', 'a', 'a'])).toEqual({
      pm25Grams: 40,
      co2Kg: 9.2,
      carsEquivalent: 2,
    });
  });

  it('reports at least one car for any positive CO2 saving', () => {
    const tiny = calculateSwapImpact([swap('a', 1, 0.01)], ['a']);
    expect(tiny.co2Kg).toBe(0);
    expect(tiny.carsEquivalent).toBe(0);

    const small = calculateSwapImpact([swap('a', 1, 0.06)], ['a']);
    expect(small.carsEquivalent).toBe(1);
    expect(Math.round(CAR_CO2_KG_PER_DAY)).toBe(5);
  });

  it('keeps the impact finite for zero and negative catalogue values', () => {
    const outOfRange = [swap('a', -5, -1), swap('b', 0, 0)];
    const impact = calculateSwapImpact(outOfRange, ['a', 'b']);

    expect(Number.isFinite(impact.pm25Grams)).toBe(true);
    expect(Number.isFinite(impact.co2Kg)).toBe(true);
    expect(impact.pm25Grams).toBe(-5);
    expect(impact.carsEquivalent).toBe(0);
  });

  it('scales monotonically as more community swaps are enabled', () => {
    const swaps = [swap('a', 38, 11.4), swap('b', 210, 24), swap('c', 92, 16.2)];
    const one = calculateSwapImpact(swaps, ['a']);
    const two = calculateSwapImpact(swaps, ['a', 'b']);
    const all = calculateSwapImpact(swaps, ['a', 'b', 'c']);

    expect(two.pm25Grams).toBeGreaterThan(one.pm25Grams);
    expect(all.co2Kg).toBeGreaterThan(two.co2Kg);
    expect(all.carsEquivalent).toBeGreaterThanOrEqual(two.carsEquivalent);
  });
});
