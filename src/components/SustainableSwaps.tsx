import { useMemo } from 'react';
import { CarFront, Leaf, Recycle, Wind } from 'lucide-react';
import type { AppMode, SustainableSwap } from '../types/airQuality';

interface SustainableSwapsProps {
  swaps: SustainableSwap[];
  activeIds: readonly string[];
  onChange: (ids: string[]) => void;
  mode: AppMode;
}

export function calculateSwapImpact(swaps: readonly SustainableSwap[], activeIds: readonly string[]): {
  pm25Grams: number;
  co2Kg: number;
  carsEquivalent: number;
} {
  const selected = swaps.filter((swap) => activeIds.includes(swap.id));
  const pm25Grams = selected.reduce((total, swap) => total + swap.pm25GramsPerMonth, 0);
  const co2Kg = Math.round(selected.reduce((total, swap) => total + swap.co2KgPerMonth, 0) * 10) / 10;
  // ~4.6 kg CO2/day is a rounded average for a small petrol car driven ~30 km.
  const carsEquivalent = co2Kg > 0 ? Math.max(1, Math.round(co2Kg / 4.6)) : 0;
  return { pm25Grams, co2Kg, carsEquivalent };
}

export default function SustainableSwaps({ swaps, activeIds, onChange, mode }: SustainableSwapsProps): JSX.Element {
  const impact = useMemo(() => calculateSwapImpact(swaps, activeIds), [swaps, activeIds]);

  const toggle = (id: string): void => {
    onChange(activeIds.includes(id) ? activeIds.filter((item) => item !== id) : [...activeIds, id]);
  };

  return (
    <section aria-labelledby="swaps-heading" className="section-shell">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="swaps-heading" className="text-xl font-bold tracking-tight">
            Sustainable swap simulator
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Toggle realistic changes and watch family + {mode === 'community' ? 'RWA' : 'neighbourhood'} impact add up.
          </p>
        </div>
        <span className="pill bg-lime-50 text-lime-950 ring-1 ring-lime-700">
          <Leaf size={14} aria-hidden="true" /> {activeIds.length} active
        </span>
      </div>

      <div aria-live="polite" aria-atomic="true" className="grid gap-2 rounded-xl bg-ink-900 p-4 text-white sm:grid-cols-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-cyan-200">PM2.5 prevented / month</p>
          <p className="mt-1 text-2xl font-black tabular-nums">{impact.pm25Grams} <span className="text-sm font-semibold text-cyan-100">g</span></p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-cyan-200">CO₂ reduced / month</p>
          <p className="mt-1 text-2xl font-black tabular-nums">{impact.co2Kg} <span className="text-sm font-semibold text-cyan-100">kg</span></p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-cyan-200">Neighbourhood equivalency</p>
          <p className="mt-1 text-sm font-bold leading-snug">
            {impact.carsEquivalent > 0
              ? `Like taking ${impact.carsEquivalent} car${impact.carsEquivalent === 1 ? '' : 's'} off local roads for a day`
              : 'Toggle a swap to see the equivalency'}
          </p>
        </div>
        <p className="sr-only">{`PM2.5 prevented ${impact.pm25Grams} grams per month. CO2 reduced ${impact.co2Kg} kilograms per month. Equivalent to removing ${impact.carsEquivalent} cars from neighbourhood roads for a day.`}</p>
      </div>

      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {swaps.map((swap) => {
          const active = activeIds.includes(swap.id);
          return (
            <li key={swap.id} className={`rounded-xl border p-4 ${active ? 'border-emerald-600 bg-emerald-50/60' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-bold leading-snug text-ink-900">{swap.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{swap.description}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  aria-label={`Enable swap: ${swap.title}`}
                  onClick={() => toggle(swap.id)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${active ? 'bg-emerald-700' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${active ? 'left-6' : 'left-1'}`} aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold text-slate-800">
                <span className="pill bg-white text-emerald-900 ring-1 ring-emerald-600">
                  <Wind size={12} aria-hidden="true" /> −{swap.pm25GramsPerMonth} g PM2.5/mo
                </span>
                <span className="pill bg-white text-slate-800 ring-1 ring-slate-400">
                  <Recycle size={12} aria-hidden="true" /> −{swap.co2KgPerMonth} kg CO₂/mo
                </span>
                <span className="pill bg-white text-slate-700 ring-1 ring-slate-300">
                  <CarFront size={12} aria-hidden="true" /> {swap.scope === 'both' ? 'Family + community' : swap.scope}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
