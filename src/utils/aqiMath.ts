/**
 * Pure air-quality mathematics: band classification, exposure analogies,
 * forecast-window selection and plain-language telemetry explanations.
 */
import {
  AQI_BANDS,
  CIGARETTE_PM25_PER_DAY,
  DEFAULT_WINDOW_COUNT,
  HOURS_PER_HALF_DAY,
  MIN_CIGARETTE_EQUIVALENT,
  WINTER_MONTHS,
} from '../constants/airQualityConstants';
import type { AqiBand, AqiTier, HourlyForecast, Telemetry } from '../types/airQuality';

/** Re-exported for backwards compatibility with existing imports and tests. */
export { AQI_BANDS };

/**
 * Classify a US AQI value into its EPA band.
 * @param aqi - Raw AQI value (negative and non-finite values clamp to Good).
 * @returns The matching `AqiBand` descriptor.
 */
export function classifyAqi(aqi: number): AqiBand {
  const safeAqi = Number.isFinite(aqi) ? Math.max(0, aqi) : 0;
  const band = AQI_BANDS.find((entry) => safeAqi >= entry.min && safeAqi <= entry.max);
  return band ?? AQI_BANDS[AQI_BANDS.length - 1];
}

/**
 * Get only the tier identifier for an AQI value.
 * @param aqi - Raw AQI value.
 * @returns The corresponding tier.
 */
export function tierFromAqi(aqi: number): AqiTier {
  return classifyAqi(aqi).tier;
}

/**
 * Common rough equivalence: ~22 µg/m³ PM2.5 ≈ one cigarette per day.
 * @param pm25 - PM2.5 concentration in µg/m³.
 * @returns A positive, one-decimal cigarette-equivalent dose.
 */
export function cigaretteEquivalent(pm25: number): number {
  const safePm25 = Number.isFinite(pm25) ? Math.max(0, pm25) : 0;
  return Math.max(
    MIN_CIGARETTE_EQUIVALENT,
    Number((safePm25 / CIGARETTE_PM25_PER_DAY).toFixed(1)),
  );
}

/**
 * Round an AQI value, treating non-finite input as zero.
 * @param aqi - Raw AQI value.
 * @returns A finite integer AQI.
 */
export function roundAqi(aqi: number): number {
  return Math.round(Number.isFinite(aqi) ? aqi : 0);
}

/**
 * Clamp a number to a closed interval.
 * @param value - Input number.
 * @param min - Lower bound.
 * @param max - Upper bound.
 * @returns The bounded number.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A forecast hour paired with its human-readable label. */
export interface HourWindow {
  index: number;
  time: string;
  pm25: number;
  label: string;
}

/**
 * Indices of the N cleanest hours, sorted chronologically (not by pollution).
 * @param values - Hourly PM2.5 series.
 * @param count - Number of windows to return.
 * @returns Chronologically sorted indices of the cleanest hours.
 */
export function findSafeWindows(values: readonly number[], count = DEFAULT_WINDOW_COUNT): number[] {
  const withIndex = values
    .map((value, index) => ({ value: Number.isFinite(value) ? value : Number.POSITIVE_INFINITY, index }))
    .sort((a, b) => a.value - b.value || a.index - b.index)
    .slice(0, Math.max(0, count))
    .map((entry) => entry.index);
  return withIndex.sort((a, b) => a - b);
}

/**
 * Indices of the N most polluted hours, sorted chronologically.
 * @param values - Hourly PM2.5 series.
 * @param count - Number of windows to return.
 * @returns Chronologically sorted indices of the peak hours.
 */
export function findPeakHours(values: readonly number[], count = DEFAULT_WINDOW_COUNT): number[] {
  const withIndex = values
    .map((value, index) => ({ value: Number.isFinite(value) ? value : -1, index }))
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .slice(0, Math.max(0, count))
    .map((entry) => entry.index);
  return withIndex.sort((a, b) => a - b);
}

/**
 * Convert a local ISO-like hour string into a 12-hour label.
 * @param isoLocal - Timestamp containing an `HH` hour component.
 * @returns A label such as `7 AM`.
 */
export function labelHour(isoLocal: string): string {
  const match = /T(\d{2}):?\d{0,2}/.exec(isoLocal);
  if (!match) return isoLocal;
  const hour = Number(match[1]);
  const suffix = hour >= HOURS_PER_HALF_DAY ? 'PM' : 'AM';
  const display = hour % HOURS_PER_HALF_DAY === 0 ? HOURS_PER_HALF_DAY : hour % HOURS_PER_HALF_DAY;
  return `${display} ${suffix}`;
}

/**
 * Map the cleanest forecast indices to `HourWindow` records.
 * @param forecast - Hourly forecast series.
 * @param count - Number of windows to return.
 * @returns Cleanest hours in chronological order.
 */
export function findLowestHours(forecast: HourlyForecast, count = DEFAULT_WINDOW_COUNT): HourWindow[] {
  return findSafeWindows(forecast.pm25, count).map((index) => ({
    index,
    time: forecast.time[index] ?? '',
    pm25: forecast.pm25[index] ?? 0,
    label: labelHour(forecast.time[index] ?? ''),
  }));
}

/**
 * Map the most polluted forecast indices to `HourWindow` records.
 * @param forecast - Hourly forecast series.
 * @param count - Number of windows to return.
 * @returns Peak hours in chronological order.
 */
export function findHighestHours(forecast: HourlyForecast, count = DEFAULT_WINDOW_COUNT): HourWindow[] {
  return findPeakHours(forecast.pm25, count).map((index) => ({
    index,
    time: forecast.time[index] ?? '',
    pm25: forecast.pm25[index] ?? 0,
    label: labelHour(forecast.time[index] ?? ''),
  }));
}

/**
 * Summarise cleanest and peak hours for screen readers and coach prompts.
 * @param forecast - Hourly forecast series.
 * @returns A concise, human-readable ventilation summary.
 */
export function safeWindowSummary(forecast: HourlyForecast): string {
  const low = findLowestHours(forecast);
  const high = findHighestHours(forecast, 1)[0];
  if (low.length === 0) return 'Hourly PM2.5 forecast is unavailable for this location.';
  const windows = low.map((entry) => `${entry.label} (${Math.round(entry.pm25)} µg/m³)`).join(', ');
  if (!high) return `Cleanest hours: ${windows}.`;
  return `Cleanest hours: ${windows}. Peak smog at ${high.label} (${Math.round(high.pm25)} µg/m³).`;
}

/**
 * Plain-language, locally grounded explanation of why today's air looks like this.
 * Winter smog in the Indo-Gangetic plain is dominated by a shallow boundary layer
 * (temperature inversion) plus weak wind and local combustion/traffic.
 * @param telemetry - Live telemetry snapshot for the selected city.
 * @returns A one-paragraph scientific explanation with local numbers.
 */
export function describeConditions(telemetry: Telemetry): string {
  const { current, hourly, city } = telemetry;
  const band = classifyAqi(current.usAqi);
  const low = findLowestHours(hourly, 1)[0];
  const high = findHighestHours(hourly, 1)[0];
  const pmRatio = current.pm25 > 0 ? (current.pm10 / current.pm25).toFixed(1) : 'n/a';
  const month = new Date(telemetry.fetchedAt).getUTCMonth();
  const seasonNote =
    month >= WINTER_MONTHS.start || month <= WINTER_MONTHS.end
      ? 'During winter, a shallow boundary-layer temperature inversion acts like a lid over the city: cool air near the ground cannot rise, so smoke and exhaust stay trapped close to where families breathe.'
      : 'A shallow mixing layer and light winds can still trap pollutants near the ground, concentrating exhaust and dust in the breathing zone.';
  return `${seasonNote} In ${city.name}, measured PM2.5 is ${Math.round(
    current.pm25,
  )} µg/m³ and PM10 is ${Math.round(current.pm10)} µg/m³ (PM10:PM2.5 ratio ${pmRatio}), with NO₂ ${Math.round(
    current.nitrogenDioxide,
  )} µg/m³ and ozone ${Math.round(
    current.ozone,
  )} µg/m³ from traffic and local combustion. The current US AQI of ${Math.round(
    current.usAqi,
  )} is "${band.label}". ${
    low && high
      ? `The cleanest hour in the next 24 hours is ${low.label} (${Math.round(
          low.pm25,
        )} µg/m³); the worst is ${high.label} (${Math.round(high.pm25)} µg/m³) — ventilation should follow that window, not the clock.`
      : ''
  } Stagnant wind prevents dispersal, so source control (no burning, less idling) plus filtration gives the fastest measurable relief.`;
}
