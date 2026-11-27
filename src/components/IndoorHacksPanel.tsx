import { useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { FlaskConical, IndianRupee, ShieldCheck, Wrench } from 'lucide-react';
import type { HackTier, IndoorHack } from '../types/airQuality';

interface IndoorHacksPanelProps {
  hacks: IndoorHack[];
}

const TABS: readonly { tier: HackTier; label: string }[] = [
  { tier: 'zero-cost', label: 'Zero-Cost Habits' },
  { tier: 'low-cost', label: 'Low-Cost DIY' },
  { tier: 'appliance', label: 'Appliance Optimization' },
];

/**
 * Render budget-filtered indoor hacks in an accessible tab set.
 * @param props - Filtered hack list for the current plan.
 * @returns The indoor hacks section.
 */
export default function IndoorHacksPanel({ hacks }: IndoorHacksPanelProps): JSX.Element {
  const [active, setActive] = useState<HackTier>('zero-cost');
  const visible = hacks.filter((hack) => hack.tier === active);
  const activeIndex = TABS.findIndex((tab) => tab.tier === active);

  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const nextIndex = event.key === 'ArrowRight'
      ? (activeIndex + 1) % TABS.length
      : (activeIndex - 1 + TABS.length) % TABS.length;
    setActive(TABS[nextIndex].tier);
    document.getElementById(`hack-tab-${nextIndex}`)?.focus();
  };

  return (
    <section aria-labelledby="hacks-heading" className="section-shell">
      <div className="mb-4">
        <h2 id="hacks-heading" className="text-xl font-bold tracking-tight">
          Indoor air hacks, filtered by your budget
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Every estimate is a range-based planning figure, not a laboratory guarantee.
        </p>
      </div>

      <div role="tablist" aria-label="Indoor hack categories" onKeyDown={onTabKeyDown} className="flex flex-wrap gap-2">
        {TABS.map((tab, index) => {
          const selected = tab.tier === active;
          return (
            <button
              key={tab.tier}
              id={`hack-tab-${index}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`hack-panel-${index}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(tab.tier)}
              className={`chip ${selected ? 'chip-on' : 'chip-off'}`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={`hack-panel-${activeIndex}`}
        role="tabpanel"
        aria-labelledby={`hack-tab-${activeIndex}`}
        tabIndex={0}
        className="mt-4 grid gap-3 md:grid-cols-2"
      >
        {visible.length === 0 ? (
          <p className="rounded-xl bg-slate-100 p-4 text-sm text-slate-700">
            No recommendations in this tier for your current budget. Choose “All tiers” to see every option.
          </p>
        ) : (
          visible.map((hack) => (
            <article key={hack.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="font-bold leading-snug text-ink-900">{hack.title}</h3>
              <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="pill bg-emerald-50 text-emerald-950 ring-1 ring-emerald-700">
                  ↓ {hack.pm25ReductionPct}% indoor PM2.5
                </span>
                <span className="pill bg-slate-100 text-slate-800">
                  <IndianRupee size={12} aria-hidden="true" /> {hack.costInr}
                </span>
                <span className="pill bg-slate-100 text-slate-800">
                  <Wrench size={12} aria-hidden="true" /> {hack.difficulty}
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-700">{hack.mechanism}</p>
              <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-slate-600">
                <FlaskConical size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span><strong className="font-semibold text-slate-800">Science note:</strong> {hack.scienceNote}</span>
              </p>
            </article>
          ))
        )}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-600">
        <ShieldCheck size={14} aria-hidden="true" />
        No ionisers or ozone generators recommended — they can create harmful by-products.
      </p>
    </section>
  );
}
