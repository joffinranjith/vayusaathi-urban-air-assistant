import { useMemo } from 'react';
import { Activity, Cigarette, Lightbulb, RefreshCw, Wind } from 'lucide-react';
import { CHART_COLORS, CHART_LAYOUT, CIGARETTE_PM25_PER_DAY } from '../constants/airQualityConstants';
import type { AqiBand, Telemetry } from '../types/airQuality';
import {
  cigaretteEquivalent,
  classifyAqi,
  describeConditions,
  findHighestHours,
  findLowestHours,
  labelHour,
} from '../utils/aqiMath';

interface TelemetryBannerProps {
  telemetry: Telemetry | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
}

interface Metric {
  label: string;
  value: string;
  unit: string;
  help: string;
}

function MetricCard({ metric }: { metric: Metric }): JSX.Element {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-600">{metric.label}</dt>
      <dd className="mt-1 flex items-baseline gap-1">
        <span className="text-2xl font-extrabold tabular-nums text-ink-900">{metric.value}</span>
        <span className="text-[11px] font-medium text-slate-600">{metric.unit}</span>
      </dd>
      <p className="mt-1 text-[11px] leading-snug text-slate-600">{metric.help}</p>
    </div>
  );
}

function AqiBadge({ band, aqi }: { band: AqiBand; aqi: number }): JSX.Element {
  return (
    <div className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold ring-1 ${band.badgeClass}`}>
      <span aria-hidden="true" className="text-base font-black">
        {band.icon}
      </span>
      <span className="tabular-nums">US AQI {Math.round(aqi)}</span>
      <span aria-hidden="true">·</span>
      <span>{band.label}</span>
    </div>
  );
}

/**
 * Render live AQI, pollutant metrics, an accessible chart and the inversion explainer.
 * @param props - Telemetry, loading/error state and retry callback.
 * @returns The telemetry banner section.
 */
export default function TelemetryBanner({ telemetry, loading, error, onRetry }: TelemetryBannerProps): JSX.Element {
  const band = useMemo(() => classifyAqi(telemetry?.current.usAqi ?? 0), [telemetry]);
  const lowHours = useMemo(() => (telemetry ? findLowestHours(telemetry.hourly) : []), [telemetry]);
  const highHours = useMemo(() => (telemetry ? findHighestHours(telemetry.hourly) : []), [telemetry]);
  const cigarettes = cigaretteEquivalent(telemetry?.current.pm25 ?? 0);
  const lowIndices = lowHours.map((entry) => entry.index);
  const highIndices = highHours.map((entry) => entry.index);

  if (!telemetry) {
    return (
      <section aria-labelledby="telemetry-heading" className="section-shell" aria-live="polite">
        <h2 id="telemetry-heading" className="text-xl font-bold">
          Live smog telemetry
        </h2>
        <p className="mt-2 text-sm text-slate-600" role="status">
          {loading ? 'Loading live air quality…' : error || 'Air quality data could not be loaded.'}
        </p>
        <button type="button" onClick={onRetry} className="chip chip-off mt-3">
          <RefreshCw size={15} aria-hidden="true" /> Retry
        </button>
      </section>
    );
  }

  const { current } = telemetry;
  const metrics: Metric[] = [
    { label: 'PM2.5', value: Math.round(current.pm25).toString(), unit: 'µg/m³', help: 'Fine particles — deepest lung penetration' },
    { label: 'PM10', value: Math.round(current.pm10).toString(), unit: 'µg/m³', help: 'Coarse dust and pollen' },
    { label: 'NO₂', value: Math.round(current.nitrogenDioxide).toString(), unit: 'µg/m³', help: 'Traffic and combustion gas' },
    { label: 'O₃', value: Math.round(current.ozone).toString(), unit: 'µg/m³', help: 'Secondary photochemical smog' },
    { label: 'CO', value: Math.round(current.carbonMonoxide).toString(), unit: 'µg/m³', help: 'Incomplete combustion' },
  ];
  const values = telemetry.hourly.pm25;
  const maxValue = Math.max(1, ...values);
  const { width: chartWidth, height: chartHeight } = CHART_LAYOUT;
  const barWidth = values.length > 0 ? chartWidth / values.length : 0;
  const chartLabel = `24-hour PM2.5 forecast for ${telemetry.city.name}. ` +
    `Cleanest hours: ${lowHours.map((entry) => `${entry.label}, ${Math.round(entry.pm25)} micrograms per cubic metre`).join('; ') || 'unavailable'}. ` +
    `Peak smog hours: ${highHours.map((entry) => `${entry.label}, ${Math.round(entry.pm25)} micrograms per cubic metre`).join('; ') || 'unavailable'}.`;

  return (
    <section aria-labelledby="telemetry-heading" className="section-shell">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="telemetry-heading" className="text-xl font-bold tracking-tight">
            Live air in {telemetry.city.name}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{band.guidance}</p>
        </div>
        <AqiBadge band={band} aqi={current.usAqi} />
      </div>

      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {`Air quality in ${telemetry.city.name} is ${band.label}, US AQI ${Math.round(current.usAqi)}, PM2.5 ${Math.round(current.pm25)} micrograms per cubic metre.`}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {metrics.map((metric) => (
          <MetricCard key={metric.label} metric={metric} />
        ))}
      </dl>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="rounded-xl border border-cyan-200 bg-cyan-50/70 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-cyan-950">
            <Cigarette size={17} aria-hidden="true" /> Cigarette-equivalent dose
          </h3>
          <p className="mt-2 text-3xl font-black tabular-nums text-cyan-950">{cigarettes.toFixed(1)}</p>
          <p className="text-xs font-semibold text-cyan-900">cigarettes / day, approximate</p>
          <div
            role="meter"
            aria-label="Cigarette-equivalent pollution dose"
            aria-valuemin={0}
            aria-valuemax={10}
            aria-valuenow={Math.min(10, cigarettes)}
            aria-valuetext={`${cigarettes.toFixed(1)} cigarette equivalents per day`}
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-white"
          >
            <div
              className="h-full rounded-full bg-cyan-800"
              style={{ width: `${Math.min(100, (cigarettes / 10) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] leading-snug text-cyan-950">
            Rough public-health analogy: about {CIGARETTE_PM25_PER_DAY} µg/m³ of PM2.5 ≈ one cigarette. It compares dose, not how the smoke is produced.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <Activity size={17} aria-hidden="true" /> Next 24 hours: safe ventilation windows
          </h3>
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="mt-2 h-[150px] w-full"
            role="img"
            aria-label={chartLabel}
          >
            <title>24-hour PM2.5 bar chart</title>
            <desc>{chartLabel}</desc>
            <line x1={0} x2={chartWidth} y1={chartHeight - CHART_LAYOUT.baselineInset} y2={chartHeight - CHART_LAYOUT.baselineInset} stroke={CHART_COLORS.baseline} strokeWidth={1} />
            {values.map((value, index) => {
              const height = Math.max(3, (Math.max(0, value) / maxValue) * (chartHeight - CHART_LAYOUT.barAreaInset));
              const x = index * barWidth + barWidth * CHART_LAYOUT.barOffsetRatio;
              const isLow = lowIndices.includes(index);
              const isHigh = highIndices.includes(index);
              const fill = isLow ? CHART_COLORS.clean : isHigh ? CHART_COLORS.peak : CHART_COLORS.other;
              return (
                <rect key={`${telemetry.hourly.time[index] ?? index}`} x={x} y={chartHeight - CHART_LAYOUT.baselineInset - height} width={barWidth * CHART_LAYOUT.barWidthRatio} height={height} rx={CHART_LAYOUT.cornerRadius} fill={fill}>
                  <title>{`${labelHour(telemetry.hourly.time[index] ?? '')}: ${Math.round(value)} µg/m³ PM2.5${isLow ? ' — cleanest hour' : ''}${isHigh ? ' — peak smog hour' : ''}`}</title>
                </rect>
              );
            })}
            {values.map((_value, index) =>
              index % CHART_LAYOUT.labelEvery === 0 ? (
                <text key={`label-${index}`} x={index * barWidth + barWidth / 2} y={chartHeight - 6} textAnchor="middle" fontSize={CHART_LAYOUT.labelFontSize} fill={CHART_COLORS.label}>
                  {labelHour(telemetry.hourly.time[index] ?? '')}
                </text>
              ) : null,
            )}
          </svg>
          <table className="sr-only">
            <caption>Hourly PM2.5 forecast in micrograms per cubic metre</caption>
            <thead><tr><th scope="col">Hour</th><th scope="col">PM2.5</th></tr></thead>
            <tbody>
              {values.map((value, index) => (
                <tr key={`sr-${index}`}>
                  <th scope="row">{telemetry.hourly.time[index] ?? `Hour ${index + 1}`}</th>
                  <td>{Math.round(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-1 flex flex-wrap gap-3 text-[11px] font-semibold text-slate-700">
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />3 cleanest hours</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-rose-700" aria-hidden="true" />Peak smog hours</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-slate-400" aria-hidden="true" />Other hours</span>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-amber-950">
          <Lightbulb size={17} aria-hidden="true" /> Why today&apos;s air looks like this
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-amber-950">{describeConditions(telemetry)}</p>
      </div>

      <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
        <Wind size={14} aria-hidden="true" />
        <span>Source: Open-Meteo Air Quality API · model-based live estimates, not a regulatory monitor.</span>
      </div>
    </section>
  );
}
