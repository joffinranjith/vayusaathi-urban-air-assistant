import type { AqiBand, AqiTier, HourlyForecast, Telemetry } from '../types/airQuality';

/** US EPA AQI bands with colour-blind-safe text labels and icons. */
export const AQI_BANDS: readonly AqiBand[] = [
  {
    tier: 'good',
    label: 'Good',
    icon: '✓',
    min: 0,
    max: 50,
    badgeClass: 'bg-emerald-50 text-emerald-900 ring-emerald-600',
    barClass: 'bg-emerald-600',
    guidance: 'Air quality is satisfactory. Outdoor activity can continue as normal.',
  },
  {
    tier: 'moderate',
    label: 'Moderate',
    icon: '•',
    min: 51,
    max: 100,
    badgeClass: 'bg-lime-50 text-lime-950 ring-lime-700',
    barClass: 'bg-lime-600',
    guidance: 'Acceptable for most people; unusually sensitive people should limit long outdoor exertion.',
  },
  {
    tier: 'sensitive',
    label: 'Unhealthy for Sensitive Groups',
    icon: '!',
    min: 101,
    max: 150,
    badgeClass: 'bg-amber-50 text-amber-950 ring-amber-700',
    barClass: 'bg-amber-600',
    guidance: 'Children, older adults and people with breathing problems should reduce prolonged outdoor exertion.',
  },
  {
    tier: 'unhealthy',
    label: 'Unhealthy',
    icon: '!!',
    min: 151,
    max: 200,
    badgeClass: 'bg-orange-50 text-orange-950 ring-orange-700',
    barClass: 'bg-orange-600',
    guidance: 'Everyone should reduce time outdoors; keep windows closed and run filtration.',
  },
  {
    tier: 'very-unhealthy',
    label: 'Very Unhealthy',
    icon: '!!!',
    min: 201,
    max: 300,
    badgeClass: 'bg-rose-50 text-rose-950 ring-rose-700',
    barClass: 'bg-rose-700',
    guidance: 'Health alert: avoid outdoor exertion, seal windows and use clean-air rooms.',
  },
  {
    tier: 'hazardous',
    label: 'Hazardous',
    icon: '☠',
    min: 301,
    max: Number.POSITIVE_INFINITY,
    badgeClass: 'bg-fuchsia-50 text-fuchsia-950 ring-fuchsia-800',
    barClass: 'bg-fuchsia-800',
    guidance: 'Emergency conditions: stay indoors, filter air, and avoid all non-essential travel.',
  },
] as const;

export function classifyAqi(aqi: number): AqiBand {
  const safeAqi = Number.isFinite(aqi) ? Math.max(0, aqi) : 0;
  const band = AQI_BANDS.find((entry) => safeAqi >= entry.min && safeAqi <= entry.max);
  return band ?? AQI_BANDS[AQI_BANDS.length - 1];
}

export function tierFromAqi(aqi: number): AqiTier {
  return classifyAqi(aqi).tier;
}

/** Commonly cited rough equivalence: ~22 µg/m³ PM2.5 ≈ one cigarette per day. */
export function cigaretteEquivalent(pm25: number): number {
  const safePm25 = Number.isFinite(pm25) ? Math.max(0, pm25) : 0;
  return Math.max(0.1, Number((safePm25 / 22).toFixed(1)));
}

export function roundAqi(aqi: number): number {
  return Math.round(Number.isFinite(aqi) ? aqi : 0);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface HourWindow {
  index: number;
  time: string;
  pm25: number;
  label: string;
}

/** Indices of the N cleanest hours, sorted chronologically (not by pollution). */
export function findSafeWindows(values: readonly number[], count = 3): number[] {
  const withIndex = values
    .map((value, index) => ({ value: Number.isFinite(value) ? value : Number.POSITIVE_INFINITY, index }))
    .sort((a, b) => a.value - b.value || a.index - b.index)
    .slice(0, Math.max(0, count))
    .map((entry) => entry.index);
  return withIndex.sort((a, b) => a - b);
}

/** Indices of the N most polluted hours, sorted chronologically. */
export function findPeakHours(values: readonly number[], count = 3): number[] {
  const withIndex = values
    .map((value, index) => ({ value: Number.isFinite(value) ? value : -1, index }))
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .slice(0, Math.max(0, count))
    .map((entry) => entry.index);
  return withIndex.sort((a, b) => a - b);
}

export function labelHour(isoLocal: string): string {
  const match = /T(\d{2}):?\d{0,2}/.exec(isoLocal);
  if (!match) return isoLocal;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display} ${suffix}`;
}

export function findLowestHours(forecast: HourlyForecast, count = 3): HourWindow[] {
  return findSafeWindows(forecast.pm25, count).map((index) => ({
    index,
    time: forecast.time[index] ?? '',
    pm25: forecast.pm25[index] ?? 0,
    label: labelHour(forecast.time[index] ?? ''),
  }));
}

export function findHighestHours(forecast: HourlyForecast, count = 3): HourWindow[] {
  return findPeakHours(forecast.pm25, count).map((index) => ({
    index,
    time: forecast.time[index] ?? '',
    pm25: forecast.pm25[index] ?? 0,
    label: labelHour(forecast.time[index] ?? ''),
  }));
}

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
 */
export function describeConditions(telemetry: Telemetry): string {
  const { current, hourly, city } = telemetry;
  const band = classifyAqi(current.usAqi);
  const low = findLowestHours(hourly, 1)[0];
  const high = findHighestHours(hourly, 1)[0];
  const pmRatio = current.pm25 > 0 ? (current.pm10 / current.pm25).toFixed(1) : 'n/a';
  const seasonNote =
    new Date(telemetry.fetchedAt).getUTCMonth() >= 9 ||
    new Date(telemetry.fetchedAt).getUTCMonth() <= 1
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
