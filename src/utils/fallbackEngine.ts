/**
 * Deterministic, telemetry-driven recommendation engine.
 *
 * Every plan and coach answer is derived from live numbers and the household
 * profile, so the app remains useful when the GenAI proxy is unavailable.
 */
import { EMISSIONS_SCALE, SEVERITY_SCALE } from '../constants/airQualityConstants';
import type {
  AiPlan,
  BudgetTier,
  CommuteMode,
  IndoorHack,
  LifestyleProfile,
  RoutineStep,
  SustainableSwap,
  Telemetry,
  Vulnerability,
} from '../types/airQuality';
import {
  cigaretteEquivalent,
  classifyAqi,
  clamp,
  describeConditions,
  findHighestHours,
  findLowestHours,
  roundAqi,
  safeWindowSummary,
} from './aqiMath';

/** Profile used before the user changes any household chip. */
export const DEFAULT_PROFILE: LifestyleProfile = {
  mode: 'family',
  vulnerabilities: ['young-children', 'elderly'],
  commute: 'transit',
  home: ['closed-apartment', 'gas-induction'],
  budget: 'all',
};

const VULNERABILITY_LABELS: Record<Vulnerability, string> = {
  'young-children': 'young children',
  elderly: 'older adults',
  asthma: 'asthma or respiratory sensitivity',
  pregnant: 'a pregnancy in the household',
  'outdoor-worker': 'an outdoor worker or runner',
  'healthy-adults': 'healthy adults',
};

const COMMUTE_LABELS: Record<CommuteMode, string> = {
  'two-wheeler': 'two-wheeler / walking',
  transit: 'metro or bus',
  car: 'private car',
  home: 'work or study from home',
};

/**
 * Whether the household includes anyone with a higher pollution sensitivity.
 * @param profile - Current lifestyle profile.
 * @returns True when at least one sensitive group is selected.
 */
function hasSensitiveGroup(profile: LifestyleProfile): boolean {
  return profile.vulnerabilities.some((item) => item !== 'healthy-adults');
}

/**
 * Human-readable list of selected sensitive groups.
 * @param profile - Current lifestyle profile.
 * @returns A comma-separated phrase, or 'your household'.
 */
function vulnerabilityPhrase(profile: LifestyleProfile): string {
  if (profile.vulnerabilities.length === 0) return 'your household';
  return profile.vulnerabilities.map((item) => VULNERABILITY_LABELS[item]).join(', ');
}

/**
 * Scale estimated reductions with the severity of the live PM2.5 reading.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @returns A bounded multiplier.
 */
function severityMultiplier(pm25: number): number {
  return clamp(
    SEVERITY_SCALE.base + pm25 / SEVERITY_SCALE.divisor,
    SEVERITY_SCALE.min,
    SEVERITY_SCALE.max,
  );
}

/**
 * Convert a base reduction percentage into a severity-adjusted one.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param base - Baseline reduction percentage.
 * @returns A percentage rounded to an integer and clamped to 5–92.
 */
function percentFromPm25(pm25: number, base: number): number {
  return Math.round(clamp(base * severityMultiplier(pm25), 5, 92));
}

/**
 * Explain the exposure impact of the selected commute.
 * @param profile - Current lifestyle profile.
 * @returns One commute-specific sentence.
 */
function commuteReasoning(profile: LifestyleProfile): string {
  if (profile.commute === 'two-wheeler') {
    return 'A two-wheeler puts the rider directly in the exhaust plume; a mask plus a side-street route cuts the dose.';
  }
  if (profile.commute === 'car') {
    return 'Trip-chaining errands avoids multiple cold starts and keeps the cabin on recirculation.';
  }
  if (profile.commute === 'transit') {
    return 'Waiting away from the kerb and using the metro reduces time in the tailpipe plume.';
  }
  return 'Working from home removes the commute dose entirely; the remaining risk is cooking emissions.';
}

/**
 * Explain why an indoor morning routine protects this household.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param sensitive - Whether anyone in the household is pollution-sensitive.
 * @param profile - Current lifestyle profile.
 * @returns One personalised, quantified sentence.
 */
function morningReasoning(pm25: number, sensitive: boolean, profile: LifestyleProfile): string {
  const doseNote = sensitive ? `${vulnerabilityPhrase(profile)} absorb a larger dose per breath, so ` : '';
  return `At ${Math.round(pm25)} µg/m³ PM2.5, the early boundary layer is still shallow. ${doseNote}a 20-minute indoor routine protects the same health goal without the exposure.`;
}

/**
 * Build the early-morning routine step.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param profile - Current lifestyle profile.
 * @returns A quantified routine step.
 */
function buildMorningStep(pm25: number, profile: LifestyleProfile): RoutineStep {
  const sensitive = hasSensitiveGroup(profile);
  const reduction = percentFromPm25(pm25, 42);
  return {
    id: 'routine-early-morning',
    phase: 'early-morning',
    window: '06:00–09:00',
    title: sensitive
      ? 'Keep the first outdoor walk indoors; start with a sealed-room warm-up'
      : 'Replace the dawn outdoor workout with an indoor mobility circuit',
    reasoning: morningReasoning(pm25, sensitive, profile),
    impact: `Reduces inhaled PM2.5 dose by ~${reduction}% vs. a 7 AM outdoor walk`,
    exposureReductionPct: reduction,
  };
}

/**
 * Build the midday ventilation routine step.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param cleanLabel - Label of the cleanest forecast hour.
 * @param cleanPm25 - PM2.5 at the cleanest forecast hour.
 * @param peakLabel - Label of the peak smog hour.
 * @param profile - Current lifestyle profile.
 * @returns A quantified routine step.
 */
function buildMiddayStep(
  pm25: number,
  cleanLabel: string,
  cleanPm25: number,
  peakLabel: string,
  profile: LifestyleProfile,
): RoutineStep {
  const reduction = percentFromPm25(pm25, 31);
  return {
    id: 'routine-midday',
    phase: 'midday',
    window: '11:00–15:00',
    title: `Open cross-ventilation only around ${cleanLabel}, then re-seal`,
    reasoning: `The forecast cleanest window is ${cleanLabel} at ${Math.round(
      cleanPm25,
    )} µg/m³. ${profile.home.includes('cross-ventilated') ? 'Your cross-ventilated flat can flush quickly in this window.' : 'Even a mostly sealed apartment benefits from one short, timed air exchange.'} Closing again before ${peakLabel} stops the afternoon plume from entering.`,
    impact: `Cuts indoor PM2.5 by ~${reduction}% without all-day window opening`,
    exposureReductionPct: reduction,
  };
}

/**
 * Choose the evening action title for the selected commute and plan scope.
 * @param profile - Current lifestyle profile.
 * @returns One concise, mode-aware action title.
 */
function eveningStepTitle(profile: LifestyleProfile): string {
  if (profile.commute === 'home') return 'Finish cooking with exhaust on and keep the balcony door shut';
  if (profile.mode === 'community') return 'Stagger RWA school pickups and enforce a no-idling zone';
  return `Swap the ${COMMUTE_LABELS[profile.commute]} peak-hour trip for a lower-emission route`;
}

/**
 * Build the evening-peak routine step.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param peakLabel - Label of the peak smog hour.
 * @param profile - Current lifestyle profile.
 * @returns A quantified routine step.
 */
function buildEveningStep(pm25: number, peakLabel: string, profile: LifestyleProfile): RoutineStep {
  const community = profile.mode === 'community';
  const reduction = percentFromPm25(pm25, 37);
  return {
    id: 'routine-evening-peak',
    phase: 'evening-peak',
    window: '17:00–21:00',
    title: eveningStepTitle(profile),
    reasoning: `PM2.5 peaks near ${peakLabel}. ${commuteReasoning(profile)} ${
      community ? 'At community scale, staggered pickups also cut idling for every nearby family.' : ''
    }`,
    impact: `Avoids ~${reduction}% of peak-hour inhaled PM2.5 and ~${Math.round(
      0.7 * severityMultiplier(pm25),
    )} kg CO₂ per trip`,
    exposureReductionPct: reduction,
  };
}

/**
 * Explain the overnight source-control or filtration priority.
 * @param profile - Current lifestyle profile.
 * @param sensitive - Whether anyone in the household is pollution-sensitive.
 * @returns One personalised, scientifically honest sentence.
 */
function nightReasoning(profile: LifestyleProfile, sensitive: boolean): string {
  const sourceNote = profile.home.includes('solid-fuel')
    ? 'Solid fuel or generator exhaust near a window can raise indoor PM2.5 above outdoor levels; shifting the source is the highest-leverage fix.'
    : 'A sealed sleep room with a correctly sized filter gives sensitive members an 8-hour recovery period.';
  return `Night-time inversion traps pollutants at street level. ${sourceNote} ${
    sensitive ? `Prioritise the room used by ${vulnerabilityPhrase(profile)}.` : ''
  }`;
}

/**
 * Build the night-recovery routine step.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param profile - Current lifestyle profile.
 * @returns A quantified routine step.
 */
function buildNightStep(pm25: number, profile: LifestyleProfile): RoutineStep {
  const sensitive = hasSensitiveGroup(profile);
  const reduction = percentFromPm25(pm25, 55);
  return {
    id: 'routine-night-recovery',
    phase: 'night-recovery',
    window: '21:00–06:00',
    title: profile.home.includes('solid-fuel')
      ? 'Move backup heating / generator use outdoors and away from windows'
      : 'Create one clean-air sleep room: seal gaps and run filtration on recirculate',
    reasoning: nightReasoning(profile, sensitive),
    impact: `Lowers overnight bedroom PM2.5 by ~${reduction}%`,
    exposureReductionPct: reduction,
  };
}

/**
 * Assemble the four phase-ordered routine steps.
 * @param telemetry - Live telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @returns A complete daily routine.
 */
function buildRoutine(telemetry: Telemetry, profile: LifestyleProfile): RoutineStep[] {
  const { pm25 } = telemetry.current;
  const cleanHour = findLowestHours(telemetry.hourly, 1)[0];
  const peakHour = findHighestHours(telemetry.hourly, 1)[0];
  return [
    buildMorningStep(pm25, profile),
    buildMiddayStep(
      pm25,
      cleanHour?.label ?? 'the cleanest forecast hour',
      cleanHour?.pm25 ?? pm25,
      peakHour?.label ?? 'the evening peak',
      profile,
    ),
    buildEveningStep(pm25, peakHour?.label ?? 'the evening peak', profile),
    buildNightStep(pm25, profile),
  ];
}

/**
 * Build the timed-ventilation zero-cost hack.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param windowHint - Human-readable cleanest ventilation window.
 * @returns The ventilation hack.
 */
function ventilationHack(pm25: number, windowHint: string): IndoorHack {
  return {
    id: 'hack-timed-ventilation',
    title: 'Timed cross-ventilation, not all-day open windows',
    tier: 'zero-cost',
    costInr: 0,
    pm25ReductionPct: percentFromPm25(pm25, 28),
    difficulty: 'Easy',
    mechanism: `Open opposite windows for 8–12 minutes near ${windowHint}, then close and re-seal. One air change at the cleanest hour removes accumulated indoor aerosols without refilling the room with smog.`,
    scienceNote: 'Air-exchange rate matters more than plant count; outdoor PM2.5 sets the floor for indoor PM2.5.',
  };
}

/**
 * Build the wet-cleaning zero-cost hack.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @returns The dust-suppression hack.
 */
function wetCleaningHack(pm25: number): IndoorHack {
  return {
    id: 'hack-wet-mopping',
    title: 'Wet mop and cloth dusting instead of dry sweeping',
    tier: 'zero-cost',
    costInr: 0,
    pm25ReductionPct: percentFromPm25(pm25, 18),
    difficulty: 'Easy',
    mechanism: 'Water captures settled dust so it cannot be re-suspended into the breathing zone by a dry broom.',
    scienceNote: 'Resuspended coarse dust contributes to PM10 and carries adsorbed semi-volatile organics.',
  };
}

/**
 * Build the kitchen-source-control zero-cost hack.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param profile - Current lifestyle profile.
 * @returns The cooking-exhaust hack.
 */
function kitchenExhaustHack(pm25: number, profile: LifestyleProfile): IndoorHack {
  return {
    id: 'hack-kitchen-exhaust',
    title: 'Kitchen exhaust discipline: hood on high, window shut',
    tier: 'zero-cost',
    costInr: 0,
    pm25ReductionPct: percentFromPm25(pm25, 24),
    difficulty: 'Easy',
    mechanism: profile.home.includes('solid-fuel')
      ? 'Run the hood while cooking and move solid-fuel or generator use fully outdoors; never let combustion exhaust enter the flat.'
      : 'Run the hood during high-heat cooking and 5 minutes after, keeping the window closed so the hood does not pull in outdoor smog.',
    scienceNote: 'Cooking can temporarily exceed outdoor PM2.5; source capture is more effective than dilution.',
  };
}

/**
 * Build the zero-cost habit hacks.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param windowHint - Human-readable cleanest ventilation window.
 * @param profile - Current lifestyle profile.
 * @returns Zero-cost hacks in their canonical order.
 */
function buildZeroCostHacks(pm25: number, windowHint: string, profile: LifestyleProfile): IndoorHack[] {
  return [ventilationHack(pm25, windowHint), wetCleaningHack(pm25), kitchenExhaustHack(pm25, profile)];
}

/**
 * Build the low-cost DIY hacks.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @param severity - Severity multiplier for the current reading.
 * @returns Low-cost hacks in their canonical order.
 */
function buildLowCostHacks(pm25: number, severity: number): IndoorHack[] {
  return [
    {
      id: 'hack-towel-seal',
      title: 'Wet towel and draft-stopper window sealing',
      tier: 'low-cost',
      costInr: 350,
      pm25ReductionPct: percentFromPm25(pm25, 22),
      difficulty: 'Easy',
      mechanism: 'A damp towel at the window gap and a foam draft stopper cut the leak path that brings outdoor PM2.5 in overnight.',
      scienceNote: 'Sealing works best together with filtration; it lowers infiltration, not indoor generation.',
    },
    {
      id: 'hack-cr-box',
      title: 'DIY CR box: box fan + MERV-13 filters',
      tier: 'low-cost',
      costInr: 1400,
      pm25ReductionPct: percentFromPm25(pm25, 48),
      difficulty: 'Moderate',
      mechanism: 'Tape four MERV-13 pleated filters to a 20-inch box fan in a cube so air passes through ~1 m² of filter area at low fan speed.',
      scienceNote: 'A large filter area lowers pressure drop, raises clean-air delivery rate and avoids the ozone risk of ionisers.',
    },
    {
      id: 'hack-plants-honesty',
      title: 'Indoor plants: useful for trace VOCs, not for severe PM2.5',
      tier: 'low-cost',
      costInr: 600,
      pm25ReductionPct: Math.round(4 * severity),
      difficulty: 'Easy',
      mechanism: 'Snake plants and areca palms can help with trace VOCs in sealed rooms, but a few leaves cannot remove winter-smog PM2.5 at the rate a family breathes it.',
      scienceNote: 'For severe PM2.5, mechanical filtration and sealing are required; treat plants as a complement, never a substitute.',
    },
  ];
}

/**
 * Build the appliance hacks.
 * @param pm25 - Current PM2.5 in µg/m³.
 * @returns Appliance hacks in their canonical order.
 */
function buildApplianceHacks(pm25: number): IndoorHack[] {
  return [
    {
      id: 'hack-purifier-sizing',
      title: 'Appliance: right-size a HEPA purifier to the room',
      tier: 'appliance',
      costInr: 6500,
      pm25ReductionPct: percentFromPm25(pm25, 62),
      difficulty: 'Moderate',
      mechanism: 'Choose a CADR of at least 2/3 of room area in m² × room height in m × 5 air changes per hour; run on recirculate with windows shut.',
      scienceNote: 'True HEPA (H11–H13) captures ~99%+ of 0.3 µm particles; avoid ozone/ioniser-only devices.',
    },
    {
      id: 'hack-monitor',
      title: 'Appliance: cheap PM sensor near the sleep room',
      tier: 'appliance',
      costInr: 3200,
      pm25ReductionPct: percentFromPm25(pm25, 15),
      difficulty: 'Easy',
      mechanism: 'A low-cost optical particle counter shows when to shut windows or boost filtration, turning a fixed schedule into a measured routine.',
      scienceNote: 'Low-cost sensors are relative indicators; compare trends rather than absolute regulatory values.',
    },
  ];
}

/**
 * Apply the user's budget tier to the canonical hack list.
 * @param base - All hacks in canonical order.
 * @param budget - Selected budget tier.
 * @returns The hacks visible for that budget.
 */
function filterHacksByBudget(base: IndoorHack[], budget: BudgetTier): IndoorHack[] {
  if (budget === 'zero-cost') return base.filter((hack) => hack.tier === 'zero-cost');
  if (budget === 'low-cost') return base.filter((hack) => hack.tier === 'zero-cost' || hack.tier === 'low-cost');
  return base;
}

/**
 * Build budget-filtered indoor hacks, always including the scalable community filtration build.
 * @param telemetry - Live telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @returns The filtered hack list.
 */
function buildHacks(telemetry: Telemetry, profile: LifestyleProfile): IndoorHack[] {
  const { pm25 } = telemetry.current;
  const clean = findLowestHours(telemetry.hourly, 1)[0];
  const windowHint = clean ? `${clean.label} (${Math.round(clean.pm25)} µg/m³)` : 'the cleanest forecast hour';
  const severity = severityMultiplier(pm25);
  const base = [
    ...buildZeroCostHacks(pm25, windowHint, profile),
    ...buildLowCostHacks(pm25, severity),
    ...buildApplianceHacks(pm25),
  ];
  const allowed = filterHacksByBudget(base, profile.budget);
  if (profile.mode === 'community' && !allowed.some((hack) => hack.id === 'hack-cr-box')) {
    // Community plans always include the scalable DIY filtration build.
    return [...allowed, ...base.filter((hack) => hack.id === 'hack-cr-box')];
  }
  return allowed;
}

interface SwapTemplate {
  id: string;
  title: string;
  description: string;
  scope: SustainableSwap['scope'];
  pm25GramsPerMonth: number;
  co2KgPerMonth: number;
}

/** Immutable catalogue of realistic family and community swaps. */
const SWAP_TEMPLATES: readonly SwapTemplate[] = [
  {
    id: 'swap-errands',
    title: 'Shift 3 short car errands per week to walking or an e-bike',
    description: 'Short trips are the worst per-kilometre emitters because the engine and cabin filter never reach efficiency.',
    scope: 'both',
    pm25GramsPerMonth: 38,
    co2KgPerMonth: 11.4,
  },
  {
    id: 'swap-leaf-burning',
    title: 'Stop garden leaf / trash burning; start RWA leaf composting',
    description: 'Open burning produces primary PM2.5 and black carbon right at street level.',
    scope: 'community',
    pm25GramsPerMonth: 210,
    co2KgPerMonth: 24,
  },
  {
    id: 'swap-kerosene',
    title: 'Replace kerosene / wood / diesel backup with induction or electric',
    description: 'Avoids indoor combustion emissions, the largest single household source during winter outages.',
    scope: 'family',
    pm25GramsPerMonth: 165,
    co2KgPerMonth: 18.5,
  },
  {
    id: 'swap-idling',
    title: 'Zero-idling school drop-off and neighbourhood carpool',
    description: 'Ten minutes of idling at a school gate exposes every child in the queue to concentrated exhaust.',
    scope: 'community',
    pm25GramsPerMonth: 92,
    co2KgPerMonth: 16.2,
  },
  {
    id: 'swap-wet-sweep',
    title: 'Dust-suppressing wet sweep and balcony misting',
    description: 'Wet cleaning stops settled dust from becoming airborne PM10 during dry winter afternoons.',
    scope: 'both',
    pm25GramsPerMonth: 46,
    co2KgPerMonth: 2.1,
  },
  {
    id: 'swap-transit',
    title: 'One car-free commute day per week via metro or bus',
    description: 'Mode shift removes a full cold-start trip and reduces congestion emissions for everyone nearby.',
    scope: 'both',
    pm25GramsPerMonth: 74,
    co2KgPerMonth: 21.6,
  },
] as const;

/**
 * Build severity- and mode-scaled sustainable swaps.
 * @param telemetry - Live telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @returns All six swaps with quantified monthly impacts.
 */
function buildSwaps(telemetry: Telemetry, profile: LifestyleProfile): SustainableSwap[] {
  const scale = clamp(
    EMISSIONS_SCALE.base + telemetry.current.pm25 / EMISSIONS_SCALE.divisor,
    EMISSIONS_SCALE.min,
    EMISSIONS_SCALE.max,
  );
  const communityBoost = profile.mode === 'community' ? EMISSIONS_SCALE.communityBoost : 1;
  const round = (value: number): number => Math.round(value * scale * communityBoost);
  return SWAP_TEMPLATES.map((swap) => ({
    id: swap.id,
    title: swap.title,
    description: swap.description,
    scope: swap.scope,
    pm25GramsPerMonth: round(swap.pm25GramsPerMonth),
    co2KgPerMonth: round(swap.co2KgPerMonth),
  }));
}

/**
 * Produce the deterministic, fully quantified plan used as the always-available fallback.
 * @param telemetry - Live telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @returns A structured `AiPlan` sourced from the telemetry engine.
 */
export function buildFallbackPlan(telemetry: Telemetry, profile: LifestyleProfile): AiPlan {
  const { current, city } = telemetry;
  const bandLabel = classifyAqi(current.usAqi).label;
  const clean = findLowestHours(telemetry.hourly, 1)[0];
  const routine = buildRoutine(telemetry, profile);
  const potential = Math.round(
    routine.reduce((total, step) => total + step.exposureReductionPct, 0) / routine.length,
  );
  const scope = profile.mode === 'community' ? 'your RWA / residential community' : 'your family household';
  return {
    source: 'telemetry-engine',
    cityName: city.name,
    generatedAt: new Date(telemetry.fetchedAt).toISOString(),
    summary: `Live ${roundAqi(current.usAqi)} US AQI (${bandLabel}) in ${city.name} means ${cigaretteEquivalent(
      current.pm25,
    )} cigarette-equivalents per day. This ${scope} plan can cut your typical inhaled PM2.5 dose by about ${potential}% while preventing measurable neighbourhood emissions.`,
    conditionsInsight: describeConditions(telemetry),
    routine,
    hacks: buildHacks(telemetry, profile),
    swaps: buildSwaps(telemetry, profile),
    notice: `Deterministic telemetry engine active${clean ? `; cleanest hour ${clean.label}` : ''}.`,
  };
}

/** Pre-computed context shared by all deterministic coach answer branches. */
interface CoachContext {
  q: string;
  telemetry: Telemetry;
  profile: LifestyleProfile;
  pm25: number;
  usAqi: number;
  windowText: string;
  sensitive: string;
}

/**
 * Answer health-protection questions with ventilation, mask, plant and filter guidance.
 * @param ctx - Pre-computed coach context.
 * @returns A grounded answer, or null when the question is about another topic.
 */
function healthCoachAnswer(ctx: CoachContext): string | null {
  const { q, telemetry, profile, pm25, usAqi, windowText, sensitive } = ctx;
  if (/vent|window|fresh air|air out/.test(q)) {
    return `In ${telemetry.city.name}, outdoors is ${Math.round(pm25)} µg/m³ PM2.5 right now (US AQI ${roundAqi(
      usAqi,
    )}). ${windowText}. Open opposite windows for only 8–12 minutes in that cleanest window, then seal and run filtration. Full-day opening would undo the filtration.`;
  }
  if (/mask|n95|walk|exercise|run|outdoor/.test(q)) {
    return `With PM2.5 at ${Math.round(pm25)} µg/m³, move strenuous activity indoors. If travel is essential, a well-fitted N95/N99 reduces your inhaled particle dose by roughly 70–90%; for ${sensitive} the safest option is still staying indoors during the peak hours.`;
  }
  if (/plant| tulsi|snake|areca/.test(q)) {
    return 'Snake plants and areca palms may help with trace VOCs, but research does not support them as a meaningful PM2.5 control in a smoggy city. For severe winter PM2.5, use a sealed room plus a HEPA purifier or a MERV-13 CR box (about ₹1,400).';
  }
  if (/purifier|filter|merv|hepa|cadR/i.test(q)) {
    return `For your ${profile.home.join(' and ') || 'home'} setup, target 5 air changes per hour: CADR ≈ room area (m²) × height (m) × 5. A ₹1,400 MERV-13 CR box or a ₹6,500 HEPA purifier can cut indoor PM2.5 by 48–62% when windows stay shut.`;
  }
  return null;
}

/**
 * Answer source-control, commute and conditions questions.
 * @param ctx - Pre-computed coach context.
 * @returns A grounded answer, or null when the question is about another topic.
 */
function sourceCoachAnswer(ctx: CoachContext): string | null {
  const { q, telemetry, profile, pm25, windowText } = ctx;
  if (/burn|compost|generator|kerosene|wood|cook/.test(q)) {
    return `Source control beats dilution. Move kerosene, wood or generator use outdoors and away from windows, use the kitchen hood on high, and ask your RWA to compost leaves instead of burning them. Open burning and backup combustion can add 100+ g of PM2.5 per month to the neighbourhood.`;
  }
  if (/commute|car|metro|bus|bike|traffic/.test(q)) {
    return `Your selected commute is ${COMMUTE_LABELS[profile.commute]}. ${windowText}. Avoid kerb-side waiting during peak hours, use recirculation in a car, and shifting just three short errands a week can prevent about ${Math.round(
      38 * severityMultiplier(pm25),
    )} g of PM2.5 and 11 kg of CO₂ per month.`;
  }
  if (/aqi|today|why|smog|inversion/.test(q)) return describeConditions(telemetry);
  return null;
}

/**
 * Deterministic, locally grounded answer used when Gemini is unavailable.
 * @param question - Sanitised user question.
 * @param telemetry - Live telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @returns A concise, quantified answer grounded in live values.
 */
export function buildFallbackCoachAnswer(
  question: string,
  telemetry: Telemetry,
  profile: LifestyleProfile,
): string {
  const { pm25, usAqi } = telemetry.current;
  const ctx: CoachContext = {
    q: question.toLowerCase(),
    telemetry,
    profile,
    pm25,
    usAqi,
    windowText: safeWindowSummary(telemetry.hourly),
    sensitive: hasSensitiveGroup(profile) ? vulnerabilityPhrase(profile) : 'your household',
  };

  const targeted = healthCoachAnswer(ctx) ?? sourceCoachAnswer(ctx);
  if (targeted) return targeted;
  return `Grounded in live data for ${telemetry.city.name}: US AQI ${roundAqi(
    usAqi,
  )}, PM2.5 ${Math.round(pm25)} µg/m³. ${ctx.windowText}. For ${ctx.sensitive}, the highest-impact steps are sealing the sleep room, filtering the air, and avoiding outdoor exertion at the worst hour. Ask me about ventilation, masks, plants, filters, cooking or commuting for a specific answer.`;
}
