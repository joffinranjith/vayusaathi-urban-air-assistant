/**
 * State and data-orchestration hook for the VayuSaathi workspace.
 *
 * `App` stays purely declarative: all fetching, cancellation, caching-aware
 * service calls and UI state transitions live here in one typed, testable unit.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { CITY_PRESETS } from '../constants/airQualityConstants';
import { fetchTelemetry } from '../services/airQualityApi';
import { requestPlan } from '../services/aiAssistantService';
import type { AiPlan, City, LifestyleProfile, Telemetry } from '../types/airQuality';
import { DEFAULT_PROFILE } from '../utils/fallbackEngine';

/** Initial swaps selected before the user interacts with the simulator. */
const INITIAL_SWAP_IDS = ['swap-errands', 'swap-leaf-burning'];

/** Everything `App` needs to render and drive the air-quality workspace. */
export interface AirQualityPlanController {
  city: City;
  setCity: Dispatch<SetStateAction<City>>;
  telemetry: Telemetry | null;
  telemetryLoading: boolean;
  telemetryError: string;
  profile: LifestyleProfile;
  setProfile: Dispatch<SetStateAction<LifestyleProfile>>;
  plan: AiPlan | null;
  planLoading: boolean;
  planError: string;
  regeneratePlan: () => void;
  retryTelemetry: () => void;
  completedIds: string[];
  toggleCompleted: (id: string) => void;
  activeSwapIds: string[];
  setActiveSwapIds: Dispatch<SetStateAction<string[]>>;
  coachOpen: boolean;
  setCoachOpen: Dispatch<SetStateAction<boolean>>;
  cardOpen: boolean;
  setCardOpen: Dispatch<SetStateAction<boolean>>;
  closeCoach: () => void;
  closeCard: () => void;
}

/**
 * Convert an unknown rejection reason into a safe, user-facing message.
 * @param error - Rejection reason from a service call.
 * @returns A short error string with no stack trace.
 */
function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/**
 * Own telemetry fetching, plan generation and all workspace UI state.
 * @returns A stable controller object for the declarative `App` component.
 */
export function useAirQualityPlan(): AirQualityPlanController {
  const [city, setCity] = useState<City>(CITY_PRESETS[0]);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(true);
  const [telemetryError, setTelemetryError] = useState('');
  const [profile, setProfile] = useState<LifestyleProfile>(DEFAULT_PROFILE);
  const [plan, setPlan] = useState<AiPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');
  const [regeneration, setRegeneration] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [activeSwapIds, setActiveSwapIds] = useState<string[]>(INITIAL_SWAP_IDS);
  const [coachOpen, setCoachOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setTelemetryLoading(true);
    setTelemetryError('');
    fetchTelemetry(city, controller.signal)
      .then((data) => {
        if (!active) return;
        setTelemetry(data);
        setTelemetryLoading(false);
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        setTelemetryError(describeError(error));
        setTelemetryLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [city]);

  useEffect(() => {
    if (!telemetry) return;
    const controller = new AbortController();
    let active = true;
    setPlanLoading(true);
    setPlanError('');
    setCompletedIds([]);
    requestPlan(telemetry, profile, controller.signal)
      .then((result) => {
        if (!active) return;
        setPlan(result);
        setPlanLoading(false);
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        setPlanError(describeError(error));
        setPlanLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [telemetry, profile, regeneration]);

  const closeCoach = useCallback(() => setCoachOpen(false), []);
  const closeCard = useCallback(() => setCardOpen(false), []);
  const bumpRegeneration = useCallback(() => setRegeneration((value) => value + 1), []);

  const toggleCompleted = useCallback((id: string) => {
    setCompletedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }, []);

  return {
    city,
    setCity,
    telemetry,
    telemetryLoading,
    telemetryError,
    profile,
    setProfile,
    plan,
    planLoading,
    planError,
    regeneratePlan: bumpRegeneration,
    retryTelemetry: bumpRegeneration,
    completedIds,
    toggleCompleted,
    activeSwapIds,
    setActiveSwapIds,
    coachOpen,
    setCoachOpen,
    cardOpen,
    setCardOpen,
    closeCoach,
    closeCard,
  };
}
