import { Download, MessageCircleQuestion, Users, Wind } from 'lucide-react';
import type { AppMode } from '../types/airQuality';

interface HeaderProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  onOpenCoach: () => void;
  onOpenCard: () => void;
  coachOpen: boolean;
}

/**
 * Render the sticky app header, skip link, scope switch and dialog triggers.
 * @param props - Current mode, callbacks and Air Coach open state.
 * @returns The header element.
 */
export default function Header({
  mode,
  onModeChange,
  onOpenCoach,
  onOpenCard,
  coachOpen,
}: HeaderProps): JSX.Element {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink-900 text-sky-300" aria-hidden="true">
            <Wind size={24} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold leading-tight tracking-tight text-ink-900 sm:text-xl">
              VayuSaathi
            </p>
            <p className="truncate text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:text-xs">
              Urban Air Quality Assistant
            </p>
          </div>
        </div>

        <nav aria-label="Plan scope and actions" className="flex flex-wrap items-center gap-2">
          <div
            className="flex rounded-full border border-slate-300 bg-slate-100 p-1"
            role="group"
            aria-label="Choose plan scope"
          >
            {(['family', 'community'] as const).map((option) => {
              const selected = mode === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onModeChange(option)}
                  className={`flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors sm:text-sm ${
                    selected ? 'bg-white text-cyan-800 shadow-sm' : 'text-slate-600 hover:text-ink-900'
                  }`}
                >
                  <Users size={14} aria-hidden="true" />
                  {option === 'family' ? 'Family' : 'Community RWA'}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onOpenCoach}
            aria-expanded={coachOpen}
            aria-controls="air-coach-panel"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-cyan-800 bg-white px-3 text-xs font-bold text-cyan-900 hover:bg-cyan-50 sm:text-sm"
          >
            <MessageCircleQuestion size={16} aria-hidden="true" />
            Ask Air Coach
          </button>
          <button
            type="button"
            onClick={onOpenCard}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-ink-900 px-3 text-xs font-bold text-white hover:bg-ink-700 sm:text-sm"
          >
            <Download size={16} aria-hidden="true" />
            Action Card
          </button>
        </nav>
      </div>
    </header>
  );
}
