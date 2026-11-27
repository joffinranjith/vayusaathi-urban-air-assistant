import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Crosshair, MapPin, Search, ShieldAlert } from 'lucide-react';
import { GEOLOCATION_OPTIONS, SEARCH_DEBOUNCE_MS, SEARCH_MIN_QUERY_LENGTH } from '../constants/airQualityConstants';
import type { City, Telemetry } from '../types/airQuality';
import { CITY_PRESETS, cityFromCoordinates, formatUpdatedTime, searchCities } from '../services/airQualityApi';

interface LocationSelectorProps {
  city: City;
  telemetry: Telemetry | null;
  loading: boolean;
  error: string;
  onSelectCity: (city: City) => void;
}

/**
 * Render city presets, debounced global search and one-click geolocation.
 * @param props - Selected city, telemetry state and selection callback.
 * @returns The location selector section.
 */
export default function LocationSelector({
  city,
  telemetry,
  loading,
  error,
  onSelectCity,
}: LocationSelectorProps): JSX.Element {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<City[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [searchError, setSearchError] = useState('');
  const [locating, setLocating] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < SEARCH_MIN_QUERY_LENGTH) {
      setResults([]);
      setSearchError('');
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchCities(trimmed, controller.signal)
        .then((cities) => {
          if (controller.signal.aborted) return;
          setResults(cities);
          setHighlight(0);
          setListOpen(true);
          setSearchError(cities.length === 0 ? 'No cities found. Try a shorter name.' : '');
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setResults([]);
          setSearchError('City search is offline right now. Use a preset below.');
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (!wrapperRef.current?.contains(event.target as Node)) setListOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const select = (selected: City): void => {
    onSelectCity(selected);
    setQuery('');
    setResults([]);
    setListOpen(false);
  };

  const useMyLocation = (): void => {
    if (!navigator.geolocation) {
      setSearchError('Location services are unavailable in this browser. Choose a city below.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        select(cityFromCoordinates(position.coords.latitude, position.coords.longitude));
      },
      () => {
        setLocating(false);
        setSearchError('Location permission was denied. Choose a city below.');
      },
      GEOLOCATION_OPTIONS,
    );
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setListOpen(true);
      setHighlight((current) => Math.min(current + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter' && listOpen && results[highlight]) {
      event.preventDefault();
      select(results[highlight]);
    } else if (event.key === 'Escape') {
      setListOpen(false);
    }
  };

  return (
    <section aria-labelledby="location-heading" className="section-shell">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="location-heading" className="text-xl font-bold tracking-tight">
            Where should we check the air?
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Live Open-Meteo telemetry — no sign-in, no API key, no delay.
          </p>
        </div>
        <div aria-live="polite" className="text-right text-xs font-medium text-slate-600">
          {loading ? 'Fetching live air data…' : telemetry ? `Updated ${formatUpdatedTime(telemetry.fetchedAt)}` : ''}
          {telemetry?.stale ? <span className="block text-amber-800">Showing cached data</span> : null}
        </div>
      </div>

      <div ref={wrapperRef} className="relative max-w-xl">
        <label htmlFor="city-search" className="mb-1.5 block text-sm font-semibold">
          Search any global or Indian city
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3.5 text-slate-500" size={18} aria-hidden="true" />
            <input
              id="city-search"
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => results.length > 0 && setListOpen(true)}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded={listOpen}
              aria-controls="city-results"
              aria-autocomplete="list"
              aria-activedescendant={listOpen && results[highlight] ? `city-option-${highlight}` : undefined}
              aria-describedby="city-search-help"
              autoComplete="off"
              placeholder="Try Pune, Dhaka, London…"
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm shadow-sm placeholder:text-slate-500"
            />
          </div>
          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            aria-label="Use my current location"
            className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:border-cyan-700 hover:bg-cyan-50 disabled:opacity-60"
          >
            <Crosshair size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{locating ? 'Locating…' : 'My Location'}</span>
          </button>
        </div>
        <p id="city-search-help" className="sr-only">
          Type at least two characters. Use arrow keys to move through results and Enter to select.
        </p>
        {listOpen && results.length > 0 ? (
          <ul
            id="city-results"
            role="listbox"
            aria-label="City search results"
            className="absolute left-0 right-14 top-[76px] z-20 max-h-64 overflow-auto rounded-xl border border-slate-300 bg-white p-1 shadow-xl"
          >
            {results.map((result, index) => (
              <li
                key={result.id}
                id={`city-option-${index}`}
                role="option"
                aria-selected={index === highlight}
                onMouseDown={(event) => {
                  event.preventDefault();
                  select(result);
                }}
                onMouseEnter={() => setHighlight(index)}
                className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                  index === highlight ? 'bg-cyan-50 text-cyan-950' : 'text-slate-700'
                }`}
              >
                <MapPin size={15} aria-hidden="true" />
                <span className="font-semibold">{result.name}</span>
                <span className="text-slate-500">{result.admin1 ?? result.country}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {searchError ? <p className="mt-2 text-sm font-medium text-rose-800">{searchError}</p> : null}
      </div>

      <div className="mt-5">
        <p id="presets-label" className="mb-2 text-sm font-semibold text-slate-700">
          One-click smog benchmarks
        </p>
        <div role="group" aria-labelledby="presets-label" className="flex flex-wrap gap-2">
          {CITY_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={city.id === preset.id}
              onClick={() => select(preset)}
              className={`chip ${city.id === preset.id ? 'chip-on' : 'chip-off'}`}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error} Try another city or retry in a moment.</span>
        </div>
      ) : null}
    </section>
  );
}
