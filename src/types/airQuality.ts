/**
 * Shared strict domain types for VayuSaathi.
 * No `any` values are used anywhere in the application.
 */

export type AqiTier =
  | 'good'
  | 'moderate'
  | 'sensitive'
  | 'unhealthy'
  | 'very-unhealthy'
  | 'hazardous';

export interface AqiBand {
  tier: AqiTier;
  label: string;
  icon: string;
  min: number;
  max: number;
  /** WCAG-AA friendly foreground/background token pair used by badges and charts. */
  badgeClass: string;
  barClass: string;
  guidance: string;
}

export interface City {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  country: string;
  admin1?: string;
}

export interface CurrentPollutants {
  time: string;
  usAqi: number;
  pm25: number;
  pm10: number;
  nitrogenDioxide: number;
  ozone: number;
  carbonMonoxide: number;
}

export interface HourlyForecast {
  time: string[];
  pm25: number[];
  usAqi: number[];
}

export interface Telemetry {
  city: City;
  current: CurrentPollutants;
  hourly: HourlyForecast;
  fetchedAt: number;
  stale?: boolean;
}

export type AppMode = 'family' | 'community';
export type Vulnerability =
  | 'young-children'
  | 'elderly'
  | 'asthma'
  | 'pregnant'
  | 'outdoor-worker'
  | 'healthy-adults';
export type CommuteMode = 'two-wheeler' | 'transit' | 'car' | 'home';
export type HomeSetup = 'closed-apartment' | 'cross-ventilated' | 'gas-induction' | 'solid-fuel';
export type BudgetTier = 'all' | 'zero-cost' | 'low-cost' | 'appliance';

export interface LifestyleProfile {
  mode: AppMode;
  vulnerabilities: Vulnerability[];
  commute: CommuteMode;
  home: HomeSetup[];
  budget: BudgetTier;
}

export type RoutinePhase = 'early-morning' | 'midday' | 'evening-peak' | 'night-recovery';

export interface RoutineStep {
  id: string;
  phase: RoutinePhase;
  window: string;
  title: string;
  reasoning: string;
  impact: string;
  /** Quantified personal PM2.5 exposure reduction used for progress tracking. */
  exposureReductionPct: number;
}

export type HackTier = 'zero-cost' | 'low-cost' | 'appliance';

export interface IndoorHack {
  id: string;
  title: string;
  tier: HackTier;
  costInr: number;
  pm25ReductionPct: number;
  difficulty: 'Easy' | 'Moderate' | 'Advanced';
  mechanism: string;
  scienceNote: string;
}

export interface SustainableSwap {
  id: string;
  title: string;
  description: string;
  scope: 'family' | 'community' | 'both';
  pm25GramsPerMonth: number;
  co2KgPerMonth: number;
}

export type PlanSource = 'gemini' | 'telemetry-engine' | 'client-fallback';

export interface AiPlan {
  source: PlanSource;
  cityName: string;
  generatedAt: string;
  summary: string;
  conditionsInsight: string;
  routine: RoutineStep[];
  hacks: IndoorHack[];
  swaps: SustainableSwap[];
  notice?: string;
}

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: PlanSource;
}

export interface AnalyzeRequest {
  kind: 'plan' | 'coach';
  cityName: string;
  aqi: number;
  pm25: number;
  pm10: number;
  no2: number;
  ozone: number;
  carbonMonoxide: number;
  safeHours: string[];
  peakHours: string[];
  hourly: { time: string[]; pm25: number[] };
  profile: LifestyleProfile;
  question?: string;
}

export interface PlanResponse {
  source: PlanSource;
  plan: AiPlan;
}

export interface CoachResponse {
  source: PlanSource;
  answer: string;
}
