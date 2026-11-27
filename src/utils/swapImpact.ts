/** Pure calculations for the sustainable swap simulator and the shareable action card. */
import { CAR_CO2_KG_PER_DAY } from '../constants/airQualityConstants';
import type { SustainableSwap } from '../types/airQuality';

/** Quantified monthly impact of the selected swaps. */
export interface SwapImpact {
  pm25Grams: number;
  co2Kg: number;
  carsEquivalent: number;
}

/**
 * Sum the selected swaps and derive a car-equivalency for the neighbourhood.
 * @param swaps - All available swaps.
 * @param activeIds - Ids currently enabled by the user.
 * @returns PM2.5 grams, CO₂ kilograms and the equivalent number of cars.
 */
export function calculateSwapImpact(swaps: readonly SustainableSwap[], activeIds: readonly string[]): SwapImpact {
  const selected = swaps.filter((swap) => activeIds.includes(swap.id));
  const pm25Grams = selected.reduce((total, swap) => total + swap.pm25GramsPerMonth, 0);
  const co2Kg = Math.round(selected.reduce((total, swap) => total + swap.co2KgPerMonth, 0) * 10) / 10;
  // A rounded average for a small petrol car driven ~30 km per day.
  const carsEquivalent = co2Kg > 0 ? Math.max(1, Math.round(co2Kg / CAR_CO2_KG_PER_DAY)) : 0;
  return { pm25Grams, co2Kg, carsEquivalent };
}
