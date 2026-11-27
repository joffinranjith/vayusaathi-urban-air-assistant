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

/** Telemetry-facing slice of the workspace controller. */
interface TelemetryState {
  telemetry: Telemetry | null;
  loading: boolean;
  error: string;
}

/**
 * Fetch cancellable telemetry for the selected city with loading/error state.
 * @param city - Currently selected city.
 * @returns Telemetry snapshot and its request status.
 */
function useTelemetry(city: City): TelemetryState {
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    fetchTelemetry(city, controller.signal)
      .then((data) => {
        if (!active) return;
        setTelemetry(data);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (!active || controller.signal.aborted) return;
        setError(describeError(reason));
        setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [city]);

  return { telemetry, loading, error };
}

/** Plan-facing slice of the workspace controller. */
interface GeneratedPlanState {
  plan: AiPlan | null;
  loading: boolean;
  error: string;
}

/**
 * Generate a cancellable tailored plan whenever telemetry or lifestyle changes.
 * @param telemetry - Current telemetry snapshot.
 * @param profile - Current lifestyle profile.
 * @param regeneration - Counter incremented by the retry/regenerate action.
 * @param onStart - Stable callback that clears stale per-plan progress.
 * @returns Generated plan and its request status.
 */
function useGeneratedPlan(
  telemetry: Telemetry | null,
  profile: LifestyleProfile,
  regeneration: number,
  onStart: () => void,
): GeneratedPlanState {
  const [plan, setPlan] = useState<AiPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!telemetry) return;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    onStart();
    requestPlan(telemetry, profile, controller.signal)
      .then((result) => {
        if (!active) return;
        setPlan(result);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (!active || controller.signal.aborted) return;
        setError(describeError(reason));
        setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [telemetry, profile, regeneration, onStart]);

  return { plan, loading, error };
}

/**
 * Own telemetry fetching, plan generation and all workspace UI state.
 * @returns A stable controller object for the declarative `App` component.
 */
export function useAirQualityPlan(): AirQualityPlanController {
  const [city, setCity] = useState<City>(CITY_PRESETS[0]);
  const [profile, setProfile] = useState<LifestyleProfile>(DEFAULT_PROFILE);
  const [regeneration, setRegeneration] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [activeSwapIds, setActiveSwapIds] = useState<string[]>(INITIAL_SWAP_IDS);
  const [coachOpen, setCoachOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);

  const { telemetry, loading: telemetryLoading, error: telemetryError } = useTelemetry(city);
  const resetCompleted = useCallback(() => setCompletedIds([]), []);
  const { plan, loading: planLoading, error: planError } = useGeneratedPlan(
    telemetry,
    profile,
    regeneration,
    resetCompleted,
  );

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
