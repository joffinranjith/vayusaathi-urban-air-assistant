/** Declarative root component: all orchestration lives in `useAirQualityPlan`. */
import { RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { SOURCE_LABELS } from './constants/airQualityConstants';
import Header from './components/Header';
import LocationSelector from './components/LocationSelector';
import TelemetryBanner from './components/TelemetryBanner';
import LifestyleConfigurator from './components/LifestyleConfigurator';
import RoutineTimeline from './components/RoutineTimeline';
import IndoorHacksPanel from './components/IndoorHacksPanel';
import SustainableSwaps from './components/SustainableSwaps';
import AirCoachDrawer from './components/AirCoachDrawer';
import ImpactCardModal from './components/ImpactCardModal';
import { useAirQualityPlan } from './hooks/useAirQualityPlan';
import type { AiPlan } from './types/airQuality';

/**
 * Describe the current plan state in one accessible, user-facing sentence.
 * @param loading - Whether a plan is being generated.
 * @param error - Safe plan error message, if any.
 * @param plan - Current plan, if one has loaded.
 * @returns A short status sentence with identical copy to the inline template.
 */
function planStatusText(loading: boolean, error: string, plan: AiPlan | null): string {
  if (loading) return 'Synthesising your personalised plan…';
  if (error) return `Plan error: ${error}`;
  if (plan) {
    return `${SOURCE_LABELS[plan.source]} plan ready for ${plan.cityName}.${plan.notice ? ` ${plan.notice}` : ''}`;
  }
  return 'Choose a city to generate your plan.';
}

/**
 * Render the accessible, single-page VayuSaathi workspace.
 * @returns The complete application tree.
 */
export default function App(): JSX.Element {
  const {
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
    regeneratePlan,
    retryTelemetry,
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
  } = useAirQualityPlan();

  return (
    <>
      <Header
        mode={profile.mode}
        onModeChange={(mode) => setProfile((current) => ({ ...current, mode }))}
        onOpenCoach={() => setCoachOpen(true)}
        onOpenCard={() => setCardOpen(true)}
        coachOpen={coachOpen}
      />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        <section aria-labelledby="hero-heading" className="rounded-2xl bg-ink-900 p-5 text-white shadow-card sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">PromptWars · Urban Air Quality Challenge 06</p>
              <h1 id="hero-heading" className="text-2xl font-extrabold leading-tight sm:text-3xl">
                Breathe easier with a plan built for your air, your home, your family.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-200 sm:text-base">
                VayuSaathi turns live pollution telemetry into low-emission routines, indoor-air fixes and community swaps — each with a direct, quantified health or emissions impact. Free, instant and private.
              </p>
            </div>
            <div className="flex flex-col gap-2 text-xs font-semibold text-cyan-100">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2">
                <ShieldCheck size={15} aria-hidden="true" /> No login · no tracking
              </span>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-2">
                <Sparkles size={15} aria-hidden="true" /> Hybrid GenAI + deterministic fallback
              </span>
            </div>
          </div>
        </section>

        <LocationSelector
          city={city}
          telemetry={telemetry}
          loading={telemetryLoading}
          error={telemetryError}
          onSelectCity={setCity}
        />

        <TelemetryBanner telemetry={telemetry} loading={telemetryLoading} error={telemetryError} onRetry={retryTelemetry} />

        <LifestyleConfigurator profile={profile} onChange={setProfile} />

        <section aria-labelledby="plan-status-heading" className="section-shell flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="plan-status-heading" className="text-lg font-bold">
              Tailored plan status
            </h2>
            <p aria-live="polite" className="mt-1 text-sm text-slate-600">
              {planStatusText(planLoading, planError, plan)}
            </p>
          </div>
          <button
            type="button"
            onClick={regeneratePlan}
            disabled={!telemetry || planLoading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-cyan-800 px-4 text-sm font-bold text-cyan-900 hover:bg-cyan-50 disabled:opacity-50"
          >
            <RefreshCw size={16} aria-hidden="true" /> Regenerate tailored plan
          </button>
        </section>

        <RoutineTimeline
          steps={plan?.routine ?? []}
          completedIds={completedIds}
          onToggle={toggleCompleted}
          sourceLabel={plan ? SOURCE_LABELS[plan.source] : 'Loading'}
        />

        <IndoorHacksPanel hacks={plan?.hacks ?? []} />

        <SustainableSwaps
          swaps={plan?.swaps ?? []}
          activeIds={activeSwapIds}
          onChange={setActiveSwapIds}
          mode={profile.mode}
        />

        <footer className="border-t border-slate-200 pb-8 pt-5 text-xs leading-relaxed text-slate-600">
          <p>
            Data: Open-Meteo Air Quality &amp; Geocoding APIs (free, no key). AQI is a model-based estimate, not a substitute for a regulatory monitor or medical advice.
          </p>
          <p className="mt-1">
            Privacy: city, AQI and lifestyle choices stay in your browser session. The optional Gemini call is server-side; the API key is never exposed to the client.
          </p>
        </footer>
      </main>

      <AirCoachDrawer open={coachOpen} onClose={closeCoach} telemetry={telemetry} profile={profile} />
      <ImpactCardModal
        open={cardOpen}
        onClose={closeCard}
        telemetry={telemetry}
        plan={plan}
        completedIds={completedIds}
        activeSwapIds={activeSwapIds}
      />
    </>
  );
}
