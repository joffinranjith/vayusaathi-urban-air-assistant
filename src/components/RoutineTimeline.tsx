import { useMemo } from 'react';
import { CheckCircle2, Clock3, Sparkles } from 'lucide-react';
import type { RoutinePhase, RoutineStep } from '../types/airQuality';

interface RoutineTimelineProps {
  steps: RoutineStep[];
  completedIds: readonly string[];
  onToggle: (id: string) => void;
  sourceLabel: string;
}

const PHASE_ACCENT: Record<RoutinePhase, string> = {
  'early-morning': 'border-l-amber-500',
  midday: 'border-l-emerald-600',
  'evening-peak': 'border-l-rose-700',
  'night-recovery': 'border-l-indigo-600',
};

/**
 * Render the checkable, phase-ordered daily routine with live progress.
 * @param props - Routine steps, completed ids, toggle callback and source label.
 * @returns The routine timeline section.
 */
export default function RoutineTimeline({ steps, completedIds, onToggle, sourceLabel }: RoutineTimelineProps): JSX.Element {
  const completed = steps.filter((step) => completedIds.includes(step.id));
  const achievedReduction = useMemo(() => {
    if (steps.length === 0) return 0;
    const total = completed.reduce((sum, step) => sum + step.exposureReductionPct, 0);
    return Math.round(total / steps.length);
  }, [completed, steps.length]);

  return (
    <section aria-labelledby="routine-heading" className="section-shell">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="routine-heading" className="text-xl font-bold tracking-tight">
            Your low-emission daily routine
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Time blocks synced to this city&apos;s forecast — check off actions as you complete them.
          </p>
        </div>
        <span className="pill bg-slate-100 text-slate-800">
          <Sparkles size={14} aria-hidden="true" /> {sourceLabel}
        </span>
      </div>

      <div className="mt-4 rounded-xl bg-cyan-50 p-3" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-cyan-950">
          <span>
            {completed.length} of {steps.length} actions completed
          </span>
          <span>Estimated exposure reduction so far: ~{achievedReduction}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Daily routine completion"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={completed.length}
          className="mt-2 h-2 overflow-hidden rounded-full bg-white"
        >
          <div
            className="h-full rounded-full bg-cyan-800 transition-all"
            style={{ width: `${steps.length === 0 ? 0 : (completed.length / steps.length) * 100}%` }}
          />
        </div>
      </div>

      <ol className="mt-5 grid gap-3 md:grid-cols-2">
        {steps.map((step) => {
          const done = completedIds.includes(step.id);
          return (
            <li key={step.id}>
              <article
                className={`h-full rounded-xl border border-l-4 border-slate-200 bg-white p-4 ${PHASE_ACCENT[step.phase]} ${
                  done ? 'opacity-75' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    <Clock3 size={13} aria-hidden="true" /> {step.window}
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => onToggle(step.id)}
                      aria-label={`Mark "${step.title}" as complete`}
                      className="h-4 w-4 accent-cyan-800"
                    />
                    {done ? 'Done' : 'Mark done'}
                  </label>
                </div>
                <h3 className={`mt-2 font-bold leading-snug ${done ? 'text-slate-600 line-through' : 'text-ink-900'}`}>
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{step.reasoning}</p>
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-950 ring-1 ring-emerald-700">
                  {done ? <CheckCircle2 size={14} aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
                  Direct impact: {step.impact}
                </p>
              </article>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
