/**
 * Centralised, typed domain constants for VayuSaathi.
 *
 * Keeping AQI breakpoints, cache policies, request limits and rendering metrics in
 * one `as const` module removes magic numbers from the UI, the services and the
 * serverless function without changing any runtime behaviour.
 */
import type {
  AiPlan,
  AqiBand,
  BudgetTier,
  City,
  CommuteMode,
  HackTier,
  HomeSetup,
  RoutinePhase,
  Vulnerability,
} from '../types/airQuality';

/** A reusable labelled choice rendered by the lifestyle configurator. */
export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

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

/** Rough public-health analogy: micrograms per cubic metre of PM2.5 per cigarette/day. */
export const CIGARETTE_PM25_PER_DAY = 22;
/** Smallest cigarette-equivalent figure shown to a user (avoids a misleading zero). */
export const MIN_CIGARETTE_EQUIVALENT = 0.1;
/** Number of cleanest / peak hours surfaced in summaries and prompts by default. */
export const DEFAULT_WINDOW_COUNT = 3;
/** Upper clamp used for incoming AQI values. */
export const AQI_UPPER_BOUND = 500;
/** Inclusive UTC month range treated as winter for the inversion explainer. */
export const WINTER_MONTHS = { start: 9, end: 1 } as const;
/** Midnight/noon boundary used by the hour-labelling helper. */
export const HOURS_PER_HALF_DAY = 12;

/** Session cache lifetime for telemetry and plans, plus the in-memory city search cache. */
export const CACHE_TTL_MS = 10 * 60 * 1000;
/** `sessionStorage` key prefix for telemetry snapshots. */
export const TELEMETRY_CACHE_PREFIX = 'vayusaathi:aq:';
/** `sessionStorage` key prefix for generated plans. */
export const PLAN_CACHE_PREFIX = 'vayusaathi:plan:';
/** Debounce delay for the global city search input. */
export const SEARCH_DEBOUNCE_MS = 350;
/** Minimum characters before a city search is issued. */
export const SEARCH_MIN_QUERY_LENGTH = 2;
/** Maximum number of geocoding suggestions rendered. */
export const SEARCH_RESULT_LIMIT = 5;
/** Open-Meteo geocoding endpoint. */
export const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
/** Open-Meteo air-quality endpoint. */
export const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
/** Options passed to `navigator.geolocation.getCurrentPosition`. */
export const GEOLOCATION_OPTIONS = { timeout: 8000, maximumAge: 300000 } as const;
/** Maximum number of hourly points forwarded to the AI proxy. */
export const FORECAST_HOUR_LIMIT = 24;

/** One-click benchmark cities, including their canonical coordinates. */
export const CITY_PRESETS: readonly City[] = [
  { id: 'delhi', name: 'New Delhi', latitude: 28.6139, longitude: 77.209, country: 'India', admin1: 'Delhi' },
  { id: 'gurugram', name: 'Gurugram', latitude: 28.4595, longitude: 77.0266, country: 'India', admin1: 'Haryana' },
  { id: 'kolkata', name: 'Kolkata', latitude: 22.5726, longitude: 88.3639, country: 'India', admin1: 'West Bengal' },
  { id: 'mumbai', name: 'Mumbai', latitude: 19.076, longitude: 72.8777, country: 'India', admin1: 'Maharashtra' },
  { id: 'bengaluru', name: 'Bengaluru', latitude: 12.9716, longitude: 77.5946, country: 'India', admin1: 'Karnataka' },
] as const;

/** Local rewrite target for the secure serverless AI proxy. */
export const ANALYZE_ENDPOINT = '/api/analyze';
/** Hard cap for a JSON request body sent to the serverless function (bytes). */
export const MAX_BODY_BYTES = 15 * 1024;
/** Ordered Gemini failover chain used by the secure proxy. */
export const GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
] as const;
/** Per-model upstream timeout. */
export const GEMINI_TIMEOUT_MS = 12000;
/** Placeholder key shipped in `.env.example` and treated as "no key". */
export const PLACEHOLDER_API_KEY = 'your_gemini_api_key_here';

/** Per-field character limits applied to untrusted strings. */
export const INPUT_LIMITS = {
  cityName: 80,
  question: 500,
  hourLabel: 32,
  generatedAt: 40,
  summary: 700,
  conditionsInsight: 1400,
  notice: 200,
  coachAnswer: 1400,
} as const;

/** Allowed lifestyle enum values, shared by validation and the UI. */
export const VULNERABILITY_TYPES = [
  'young-children',
  'elderly',
  'asthma',
  'pregnant',
  'outdoor-worker',
  'healthy-adults',
] as const;
/** Allowed commute enum values. */
export const COMMUTE_TYPES = ['two-wheeler', 'transit', 'car', 'home'] as const;
/** Allowed home-setup enum values. */
export const HOME_SETUP_TYPES = ['closed-apartment', 'cross-ventilated', 'gas-induction', 'solid-fuel'] as const;
/** Allowed budget enum values. */
export const BUDGET_TYPES = ['all', 'zero-cost', 'low-cost', 'appliance'] as const;

/** Per-field collection and numeric bounds applied to untrusted payloads. */
export const REQUEST_LIMITS = {
  hourlyHours: 24,
  safeHours: 3,
  peakHours: 3,
  vulnerabilities: 6,
  homeSetups: 4,
  pm25: 2000,
  pm10: 5000,
  no2: 2000,
  ozone: 2000,
  carbonMonoxide: 50000,
} as const;

/** Geometry of the accessible 24-hour PM2.5 bar chart. */
export const CHART_LAYOUT = {
  width: 744,
  height: 150,
  baselineInset: 22,
  barAreaInset: 34,
  barOffsetRatio: 0.14,
  barWidthRatio: 0.72,
  labelEvery: 4,
  labelFontSize: 10,
  cornerRadius: 2,
} as const;

/** Colour palette used by the chart (chosen for contrast, not colour-only meaning). */
export const CHART_COLORS = {
  baseline: '#cbd5e1',
  clean: '#059669',
  peak: '#be123c',
  other: '#94a3b8',
  label: '#475569',
} as const;

/** Layout and theme of the downloadable Canvas Action Card (logical, pre-scale pixels). */
export const ACTION_CARD = {
  width: 900,
  height: 560,
  scale: 2,
  margin: 48,
  theme: {
    gradientStart: '#0b1a2b',
    gradientEnd: '#123c52',
    accent: '#38bdf8',
    title: '#f8fafc',
    subtitle: '#a5f3fc',
    panel: 'rgba(255,255,255,0.09)',
    value: '#ffffff',
    muted: '#94a3b8',
    action: '#e2e8f0',
    loading: '#cbd5e1',
    footerPanel: 'rgba(16,185,129,0.16)',
    font: 'Inter, Arial, sans-serif',
  },
  header: { accentX: 48, accentY: 48, accentWidth: 8, accentHeight: 56, textX: 72, titleY: 76, subtitleY: 102, maxWidth: 760 },
  metrics: {
    x: 48,
    y: 136,
    width: 804,
    height: 132,
    startX: 72,
    step: 196,
    labelY: 172,
    labelMaxWidth: 170,
    valueY: 210,
    valueMaxWidth: 178,
    detailY: 238,
    detailMaxWidth: 178,
  },
  actions: { titleX: 48, titleY: 318, startY: 354, step: 34, numberX: 48, textX: 72, maxWidth: 700, maxItems: 3 },
  footer: { x: 48, y: 466, width: 804, height: 58, summaryX: 68, summaryY: 501, summaryMaxWidth: 770, noteX: 48, noteY: 548, noteMaxWidth: 804 },
} as const;

/** Conversion factor for the "cars off the road" monthly CO2 equivalency. */
export const CAR_CO2_KG_PER_DAY = 4.6;

/** Severity scaling used by deterministic exposure estimates. */
export const SEVERITY_SCALE = { base: 0.65, divisor: 220, min: 0.7, max: 1.35 } as const;
/** Emissions scaling used by the sustainable swap simulator. */
export const EMISSIONS_SCALE = { base: 0.7, divisor: 260, min: 0.8, max: 1.6, communityBoost: 1.8 } as const;

/** Human-readable labels for the three possible plan sources. */
export const SOURCE_LABELS: Record<AiPlan['source'], string> = {
  gemini: 'Gemini 2.5 Flash',
  'telemetry-engine': 'Telemetry engine',
  'client-fallback': 'Offline telemetry engine',
};

/** Suggested questions offered by the grounded Air Coach drawer. */
export const AIR_COACH_SUGGESTIONS: readonly string[] = [
  'When should I open the windows today?',
  'Is an N95 mask enough for my morning walk?',
  'Do indoor plants help with smog?',
  'How should I set up a HEPA purifier?',
];

/** Indoor-hack filter tabs in their canonical display order. */
export const INDOOR_HACK_TABS: readonly { tier: HackTier; label: string }[] = [
  { tier: 'zero-cost', label: 'Zero-Cost Habits' },
  { tier: 'low-cost', label: 'Low-Cost DIY' },
  { tier: 'appliance', label: 'Appliance Optimization' },
];

/** Vulnerability chips shown in the lifestyle configurator. */
export const VULNERABILITY_OPTIONS: readonly ChipOption<Vulnerability>[] = [
  { value: 'young-children', label: 'Young children' },
  { value: 'elderly', label: 'Elderly / seniors' },
  { value: 'asthma', label: 'Asthma / respiratory' },
  { value: 'pregnant', label: 'Pregnant member' },
  { value: 'outdoor-worker', label: 'Outdoor worker / runner' },
  { value: 'healthy-adults', label: 'Healthy adults' },
];

/** Commute chips shown in the lifestyle configurator. */
export const COMMUTE_OPTIONS: readonly ChipOption<CommuteMode>[] = [
  { value: 'two-wheeler', label: 'Two-wheeler / walk' },
  { value: 'transit', label: 'Metro / bus' },
  { value: 'car', label: 'Private car' },
  { value: 'home', label: 'Work / study from home' },
];

/** Home-setup chips shown in the lifestyle configurator. */
export const HOME_OPTIONS: readonly ChipOption<HomeSetup>[] = [
  { value: 'closed-apartment', label: 'Closed apartment' },
  { value: 'cross-ventilated', label: 'Cross-ventilated flat' },
  { value: 'gas-induction', label: 'Gas / induction' },
  { value: 'solid-fuel', label: 'Solid fuel / DG backup' },
];

/** Budget chips shown in the lifestyle configurator. */
export const BUDGET_OPTIONS: readonly ChipOption<BudgetTier>[] = [
  { value: 'all', label: 'All tiers' },
  { value: 'zero-cost', label: 'Zero-cost (₹0)' },
  { value: 'low-cost', label: 'Low-cost (< ₹1,500)' },
  { value: 'appliance', label: 'Smart appliances' },
];

/** Left-border accent classes keyed by routine phase. */
export const PHASE_ACCENT: Record<RoutinePhase, string> = {
  'early-morning': 'border-l-amber-500',
  midday: 'border-l-emerald-600',
  'evening-peak': 'border-l-rose-700',
  'night-recovery': 'border-l-indigo-600',
};

/** Static copy for the five pollutant metric cards; live values are injected by the banner. */
export const POLLUTANT_METRICS: readonly {
  key: 'pm25' | 'pm10' | 'nitrogenDioxide' | 'ozone' | 'carbonMonoxide';
  label: string;
  unit: string;
  help: string;
}[] = [
  { key: 'pm25', label: 'PM2.5', unit: 'µg/m³', help: 'Fine particles — deepest lung penetration' },
  { key: 'pm10', label: 'PM10', unit: 'µg/m³', help: 'Coarse dust and pollen' },
  { key: 'nitrogenDioxide', label: 'NO₂', unit: 'µg/m³', help: 'Traffic and combustion gas' },
  { key: 'ozone', label: 'O₃', unit: 'µg/m³', help: 'Secondary photochemical smog' },
  { key: 'carbonMonoxide', label: 'CO', unit: 'µg/m³', help: 'Incomplete combustion' },
];
