import type {
  AiPlan,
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
  clamp,
  describeConditions,
  findHighestHours,
  findLowestHours,
  roundAqi,
  safeWindowSummary,
} from './aqiMath';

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

function hasSensitiveGroup(profile: LifestyleProfile): boolean {
  return profile.vulnerabilities.some(
    (item) => item !== 'healthy-adults',
  );
}

function vulnerabilityPhrase(profile: LifestyleProfile): string {
  if (profile.vulnerabilities.length === 0) return 'your household';
  return profile.vulnerabilities.map((item) => VULNERABILITY_LABELS[item]).join(', ');
}

function severityMultiplier(pm25: number): number {
  return clamp(0.65 + pm25 / 220, 0.7, 1.35);
}

function percentFromPm25(pm25: number, base: number): number {
  return Math.round(clamp(base * severityMultiplier(pm25), 5, 92));
}

function buildRoutine(telemetry: Telemetry, profile: LifestyleProfile): RoutineStep[] {
  const { pm25 } = telemetry.current;
  const cleanHour = findLowestHours(telemetry.hourly, 1)[0];
  const peakHour = findHighestHours(telemetry.hourly, 1)[0];
  const cleanLabel = cleanHour?.label ?? 'the cleanest forecast hour';
  const peakLabel = peakHour?.label ?? 'the evening peak';
  const sensitive = hasSensitiveGroup(profile);
  const community = profile.mode === 'community';
  const steps: RoutineStep[] = [
    {
      id: 'routine-early-morning',
      phase: 'early-morning',
      window: '06:00–09:00',
      title: sensitive
        ? 'Keep the first outdoor walk indoors; start with a sealed-room warm-up'
        : 'Replace the dawn outdoor workout with an indoor mobility circuit',
      reasoning: `At ${Math.round(pm25)} µg/m³ PM2.5, the early boundary layer is still shallow. ${sensitive ? `${vulnerabilityPhrase(profile)} absorb a larger dose per breath, so ` : ''}a 20-minute indoor routine protects the same health goal without the exposure.`,
      impact: `Reduces inhaled PM2.5 dose by ~${percentFromPm25(pm25, 42)}% vs. a 7 AM outdoor walk`,
      exposureReductionPct: percentFromPm25(pm25, 42),
    },
    {
      id: 'routine-midday',
      phase: 'midday',
      window: '11:00–15:00',
      title: `Open cross-ventilation only around ${cleanLabel}, then re-seal`,
      reasoning: `The forecast cleanest window is ${cleanLabel} at ${Math.round(
        cleanHour?.pm25 ?? pm25,
      )} µg/m³. ${profile.home.includes('cross-ventilated') ? 'Your cross-ventilated flat can flush quickly in this window.' : 'Even a mostly sealed apartment benefits from one short, timed air exchange.'} Closing again before ${peakLabel} stops the afternoon plume from entering.`,
      impact: `Cuts indoor PM2.5 by ~${percentFromPm25(pm25, 31)}% without all-day window opening`,
      exposureReductionPct: percentFromPm25(pm25, 31),
    },
    {
      id: 'routine-evening-peak',
      phase: 'evening-peak',
      window: '17:00–21:00',
      title:
        profile.commute === 'home'
          ? 'Finish cooking with exhaust on and keep the balcony door shut'
          : community
            ? 'Stagger RWA school pickups and enforce a no-idling zone'
            : `Swap the ${COMMUTE_LABELS[profile.commute]} peak-hour trip for a lower-emission route`,
      reasoning: `PM2.5 peaks near ${peakLabel}. ${
        profile.commute === 'two-wheeler'
          ? 'A two-wheeler puts the rider directly in the exhaust plume; a mask plus a side-street route cuts the dose.'
          : profile.commute === 'car'
            ? 'Trip-chaining errands avoids multiple cold starts and keeps the cabin on recirculation.'
            : profile.commute === 'transit'
              ? 'Waiting away from the kerb and using the metro reduces time in the tailpipe plume.'
              : 'Working from home removes the commute dose entirely; the remaining risk is cooking emissions.'
      } ${community ? 'At community scale, staggered pickups also cut idling for every nearby family.' : ''}`,
      impact: `Avoids ~${percentFromPm25(pm25, 37)}% of peak-hour inhaled PM2.5 and ~${Math.round(
        0.7 * severityMultiplier(pm25),
      )} kg CO₂ per trip`,
      exposureReductionPct: percentFromPm25(pm25, 37),
    },
    {
      id: 'routine-night-recovery',
      phase: 'night-recovery',
      window: '21:00–06:00',
      title: profile.home.includes('solid-fuel')
        ? 'Move backup heating / generator use outdoors and away from windows'
        : 'Create one clean-air sleep room: seal gaps and run filtration on recirculate',
      reasoning: `Night-time inversion traps pollutants at street level. ${
        profile.home.includes('solid-fuel')
          ? 'Solid fuel or generator exhaust near a window can raise indoor PM2.5 above outdoor levels; shifting the source is the highest-leverage fix.'
          : 'A sealed sleep room with a correctly sized filter gives sensitive members an 8-hour recovery period.'
      } ${sensitive ? `Prioritise the room used by ${vulnerabilityPhrase(profile)}.` : ''}`,
      impact: `Lowers overnight bedroom PM2.5 by ~${percentFromPm25(pm25, 55)}%`,
      exposureReductionPct: percentFromPm25(pm25, 55),
    },
  ];
  return steps;
}

function buildHacks(telemetry: Telemetry, profile: LifestyleProfile): IndoorHack[] {
  const { pm25 } = telemetry.current;
  const clean = findLowestHours(telemetry.hourly, 1)[0];
  const windowHint = clean ? `${clean.label} (${Math.round(clean.pm25)} µg/m³)` : 'the cleanest forecast hour';
  const severity = severityMultiplier(pm25);
  const base: IndoorHack[] = [
    {
      id: 'hack-timed-ventilation',
      title: 'Timed cross-ventilation, not all-day open windows',
      tier: 'zero-cost',
      costInr: 0,
      pm25ReductionPct: percentFromPm25(pm25, 28),
      difficulty: 'Easy',
      mechanism: `Open opposite windows for 8–12 minutes near ${windowHint}, then close and re-seal. One air change at the cleanest hour removes accumulated indoor aerosols without refilling the room with smog.`,
      scienceNote: 'Air-exchange rate matters more than plant count; outdoor PM2.5 sets the floor for indoor PM2.5.',
    },
    {
      id: 'hack-wet-mopping',
      title: 'Wet mop and cloth dusting instead of dry sweeping',
      tier: 'zero-cost',
      costInr: 0,
      pm25ReductionPct: percentFromPm25(pm25, 18),
      difficulty: 'Easy',
      mechanism: 'Water captures settled dust so it cannot be re-suspended into the breathing zone by a dry broom.',
      scienceNote: 'Resuspended coarse dust contributes to PM10 and carries adsorbed semi-volatile organics.',
    },
    {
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
    },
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
  const allowed: IndoorHack[] =
    profile.budget === 'all'
      ? base
      : profile.budget === 'zero-cost'
        ? base.filter((hack) => hack.tier === 'zero-cost')
        : profile.budget === 'low-cost'
          ? base.filter((hack) => hack.tier === 'zero-cost' || hack.tier === 'low-cost')
          : base;
  if (profile.mode === 'community' && !allowed.some((hack) => hack.id === 'hack-cr-box')) {
    // Community plans always include the scalable DIY filtration build.
    return [...allowed, ...base.filter((hack) => hack.id === 'hack-cr-box')];
  }
  return allowed;
}

function buildSwaps(telemetry: Telemetry, profile: LifestyleProfile): SustainableSwap[] {
  const scale = clamp(0.7 + telemetry.current.pm25 / 260, 0.8, 1.6);
  const communityBoost = profile.mode === 'community' ? 1.8 : 1;
  const round = (value: number): number => Math.round(value * scale * communityBoost);
  return [
    {
      id: 'swap-errands',
      title: 'Shift 3 short car errands per week to walking or an e-bike',
      description: 'Short trips are the worst per-kilometre emitters because the engine and cabin filter never reach efficiency.',
      scope: 'both',
      pm25GramsPerMonth: round(38),
      co2KgPerMonth: round(11.4),
    },
    {
      id: 'swap-leaf-burning',
      title: 'Stop garden leaf / trash burning; start RWA leaf composting',
      description: 'Open burning produces primary PM2.5 and black carbon right at street level.',
      scope: 'community',
      pm25GramsPerMonth: round(210),
      co2KgPerMonth: round(24),
    },
    {
      id: 'swap-kerosene',
      title: 'Replace kerosene / wood / diesel backup with induction or electric',
      description: 'Avoids indoor combustion emissions, the largest single household source during winter outages.',
      scope: 'family',
      pm25GramsPerMonth: round(165),
      co2KgPerMonth: round(18.5),
    },
    {
      id: 'swap-idling',
      title: 'Zero-idling school drop-off and neighbourhood carpool',
      description: 'Ten minutes of idling at a school gate exposes every child in the queue to concentrated exhaust.',
      scope: 'community',
      pm25GramsPerMonth: round(92),
      co2KgPerMonth: round(16.2),
    },
    {
      id: 'swap-wet-sweep',
      title: 'Dust-suppressing wet sweep and balcony misting',
      description: 'Wet cleaning stops settled dust from becoming airborne PM10 during dry winter afternoons.',
      scope: 'both',
      pm25GramsPerMonth: round(46),
      co2KgPerMonth: round(2.1),
    },
    {
      id: 'swap-transit',
      title: 'One car-free commute day per week via metro or bus',
      description: 'Mode shift removes a full cold-start trip and reduces congestion emissions for everyone nearby.',
      scope: 'both',
      pm25GramsPerMonth: round(74),
      co2KgPerMonth: round(21.6),
    },
  ];
}

export function buildFallbackPlan(telemetry: Telemetry, profile: LifestyleProfile): AiPlan {
  const { current, city } = telemetry;
  const bandLabel = classifyAqiLabel(current.usAqi);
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

function classifyAqiLabel(aqi: number): string {
  // Local import avoidance keeps this module usable inside the Netlify function bundle.
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

/** Deterministic, locally grounded answer used when Gemini is unavailable. */
export function buildFallbackCoachAnswer(
  question: string,
  telemetry: Telemetry,
  profile: LifestyleProfile,
): string {
  const q = question.toLowerCase();
  const { pm25, usAqi } = telemetry.current;
  const windowText = safeWindowSummary(telemetry.hourly);
  const sensitive = hasSensitiveGroup(profile) ? vulnerabilityPhrase(profile) : 'your household';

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
  if (/burn|compost|generator|kerosene|wood|cook/.test(q)) {
    return `Source control beats dilution. Move kerosene, wood or generator use outdoors and away from windows, use the kitchen hood on high, and ask your RWA to compost leaves instead of burning them. Open burning and backup combustion can add 100+ g of PM2.5 per month to the neighbourhood.`;
  }
  if (/commute|car|metro|bus|bike|traffic/.test(q)) {
    return `Your selected commute is ${COMMUTE_LABELS[profile.commute]}. ${windowText}. Avoid kerb-side waiting during peak hours, use recirculation in a car, and shifting just three short errands a week can prevent about ${Math.round(
      38 * severityMultiplier(pm25),
    )} g of PM2.5 and 11 kg of CO₂ per month.`;
  }
  if (/aqi|today|why|smog|inversion/.test(q)) {
    return describeConditions(telemetry);
  }
  return `Grounded in live data for ${telemetry.city.name}: US AQI ${roundAqi(
    usAqi,
  )}, PM2.5 ${Math.round(pm25)} µg/m³. ${windowText}. For ${sensitive}, the highest-impact steps are sealing the sleep room, filtering the air, and avoiding outdoor exertion at the worst hour. Ask me about ventilation, masks, plants, filters, cooking or commuting for a specific answer.`;
}
