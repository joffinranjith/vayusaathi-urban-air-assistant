import type {
  BudgetTier,
  CommuteMode,
  HomeSetup,
  LifestyleProfile,
  Vulnerability,
} from '../types/airQuality';

interface LifestyleConfiguratorProps {
  profile: LifestyleProfile;
  onChange: (profile: LifestyleProfile) => void;
}

interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipGroupProps<T extends string> {
  legend: string;
  hint?: string;
  options: readonly ChipOption<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
}

function ChipGroup<T extends string>({ legend, hint, options, selected, onToggle }: ChipGroupProps<T>): JSX.Element {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-bold text-ink-900">{legend}</legend>
      {hint ? <p className="mt-0.5 text-xs text-slate-600">{hint}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => {
          const active = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(option.value)}
              className={`chip ${active ? 'chip-on' : 'chip-off'}`}
            >
              {active ? <span aria-hidden="true">✓</span> : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const VULNERABILITY_OPTIONS: readonly ChipOption<Vulnerability>[] = [
  { value: 'young-children', label: 'Young children' },
  { value: 'elderly', label: 'Elderly / seniors' },
  { value: 'asthma', label: 'Asthma / respiratory' },
  { value: 'pregnant', label: 'Pregnant member' },
  { value: 'outdoor-worker', label: 'Outdoor worker / runner' },
  { value: 'healthy-adults', label: 'Healthy adults' },
];

const COMMUTE_OPTIONS: readonly ChipOption<CommuteMode>[] = [
  { value: 'two-wheeler', label: 'Two-wheeler / walk' },
  { value: 'transit', label: 'Metro / bus' },
  { value: 'car', label: 'Private car' },
  { value: 'home', label: 'Work / study from home' },
];

const HOME_OPTIONS: readonly ChipOption<HomeSetup>[] = [
  { value: 'closed-apartment', label: 'Closed apartment' },
  { value: 'cross-ventilated', label: 'Cross-ventilated flat' },
  { value: 'gas-induction', label: 'Gas / induction' },
  { value: 'solid-fuel', label: 'Solid fuel / DG backup' },
];

const BUDGET_OPTIONS: readonly ChipOption<BudgetTier>[] = [
  { value: 'all', label: 'All tiers' },
  { value: 'zero-cost', label: 'Zero-cost (₹0)' },
  { value: 'low-cost', label: 'Low-cost (< ₹1,500)' },
  { value: 'appliance', label: 'Smart appliances' },
];

/**
 * Render vulnerability, commute, home and budget controls for the plan.
 * @param props - Current profile and change callback.
 * @returns The lifestyle configurator section.
 */
export default function LifestyleConfigurator({ profile, onChange }: LifestyleConfiguratorProps): JSX.Element {
  const toggleVulnerability = (value: Vulnerability): void => {
    const next = profile.vulnerabilities.includes(value)
      ? profile.vulnerabilities.filter((item) => item !== value)
      : [...profile.vulnerabilities, value];
    onChange({ ...profile, vulnerabilities: next });
  };

  const toggleHome = (value: HomeSetup): void => {
    const next = profile.home.includes(value)
      ? profile.home.filter((item) => item !== value)
      : [...profile.home, value];
    onChange({ ...profile, home: next.length > 0 ? next : [value] });
  };

  return (
    <section aria-labelledby="lifestyle-heading" className="section-shell">
      <div className="mb-4">
        <h2 id="lifestyle-heading" className="text-xl font-bold tracking-tight">
          Tell us about your household
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Every chip changes the plan and its quantified impact. No personal data is stored or transmitted.
        </p>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <ChipGroup
          legend="Who is most sensitive?"
          hint="Select all that apply — health advice is weighted accordingly."
          options={VULNERABILITY_OPTIONS}
          selected={profile.vulnerabilities}
          onToggle={toggleVulnerability}
        />
        <div>
          <p className="text-sm font-bold text-ink-900">Primary daily commute</p>
          <p className="mt-0.5 text-xs text-slate-600">Choose the one you use most days.</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Primary daily commute">
            {COMMUTE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={profile.commute === option.value}
                onClick={() => onChange({ ...profile, commute: option.value })}
                className={`chip ${profile.commute === option.value ? 'chip-on' : 'chip-off'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <ChipGroup
          legend="Home & cooking setup"
          hint="Select all that describe your home."
          options={HOME_OPTIONS}
          selected={profile.home}
          onToggle={toggleHome}
        />
        <div>
          <p className="text-sm font-bold text-ink-900">Action budget tier</p>
          <p className="mt-0.5 text-xs text-slate-600">Filters the indoor-air hacks below.</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Action budget tier">
            {BUDGET_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={profile.budget === option.value}
                onClick={() => onChange({ ...profile, budget: option.value })}
                className={`chip ${profile.budget === option.value ? 'chip-on' : 'chip-off'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
