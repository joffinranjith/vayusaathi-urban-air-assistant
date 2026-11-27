import { useEffect, useRef } from 'react';
import { Download, X } from 'lucide-react';
import type { AiPlan, Telemetry } from '../types/airQuality';
import { cigaretteEquivalent, classifyAqi, findLowestHours } from '../utils/aqiMath';
import { calculateSwapImpact } from './SustainableSwaps';

interface ImpactCardModalProps {
  open: boolean;
  onClose: () => void;
  telemetry: Telemetry | null;
  plan: AiPlan | null;
  completedIds: readonly string[];
  activeSwapIds: readonly string[];
}

const CARD_WIDTH = 900;
const CARD_HEIGHT = 560;
const SCALE = 2;

function drawCard(
  context: CanvasRenderingContext2D,
  telemetry: Telemetry,
  plan: AiPlan | null,
  completedCount: number,
  activeSwapIds: readonly string[],
): void {
  const { current, city } = telemetry;
  const band = classifyAqi(current.usAqi);
  const clean = findLowestHours(telemetry.hourly, 1)[0];
  const impact = plan ? calculateSwapImpact(plan.swaps, activeSwapIds) : { pm25Grams: 0, co2Kg: 0, carsEquivalent: 0 };

  const background = context.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  background.addColorStop(0, '#0b1a2b');
  background.addColorStop(1, '#123c52');
  context.fillStyle = background;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  context.fillStyle = '#38bdf8';
  context.fillRect(48, 48, 8, 56);
  context.fillStyle = '#f8fafc';
  context.font = 'bold 30px Inter, Arial, sans-serif';
  context.fillText('VayuSaathi · Smog Action Card', 72, 76, 760);
  context.fillStyle = '#a5f3fc';
  context.font = '600 16px Inter, Arial, sans-serif';
  context.fillText(`${city.name}  ·  live Open-Meteo telemetry`, 72, 102, 760);

  context.fillStyle = 'rgba(255,255,255,0.09)';
  context.fillRect(48, 136, 804, 132);
  const stats: Array<[string, string]> = [
    ['US AQI', `${Math.round(current.usAqi)} · ${band.label}`],
    ['PM2.5', `${Math.round(current.pm25)} µg/m³`],
    ['Cig.-equiv.', `${cigaretteEquivalent(current.pm25).toFixed(1)} / day`],
    ['Clean hour', clean?.label ?? '—'],
  ];
  stats.forEach(([label, value], index) => {
    const x = 72 + index * 196;
    context.fillStyle = '#a5f3fc';
    context.font = '700 13px Inter, Arial, sans-serif';
    context.fillText(label.toUpperCase(), x, 172, 170);
    context.fillStyle = '#ffffff';
    context.font = 'bold 25px Inter, Arial, sans-serif';
    context.fillText(value, x, 210, 178);
    context.fillStyle = '#94a3b8';
    context.font = '12px Inter, Arial, sans-serif';
    context.fillText(index === 3 ? `at ${Math.round(clean?.pm25 ?? current.pm25)} µg/m³` : 'quantified live value', x, 238, 178);
  });

  context.fillStyle = '#f8fafc';
  context.font = 'bold 20px Inter, Arial, sans-serif';
  context.fillText('Today\'s priority actions', 48, 318);
  const titles = plan?.routine.slice(0, 3).map((step) => step.title) ?? [];
  if (titles.length === 0) {
    context.fillStyle = '#cbd5e1';
    context.font = '15px Inter, Arial, sans-serif';
    context.fillText('Your tailored routine is loading…', 48, 354);
  }
  titles.forEach((title, index) => {
    const y = 354 + index * 34;
    context.fillStyle = '#38bdf8';
    context.font = 'bold 15px Inter, Arial, sans-serif';
    context.fillText(String(index + 1), 48, y);
    context.fillStyle = '#e2e8f0';
    context.font = '15px Inter, Arial, sans-serif';
    context.fillText(title, 72, y, 700);
  });

  context.fillStyle = 'rgba(16,185,129,0.16)';
  context.fillRect(48, 466, 804, 58);
  context.fillStyle = '#ffffff';
  context.font = 'bold 18px Inter, Arial, sans-serif';
  context.fillText(
    `${completedCount}/4 routine steps  ·  ${impact.pm25Grams} g PM2.5 prevented/mo  ·  ${impact.co2Kg} kg CO₂ saved/mo`,
    68,
    501,
    770,
  );
  context.fillStyle = '#94a3b8';
  context.font = '12px Inter, Arial, sans-serif';
  context.fillText('Free, evidence-led and built for families · vayusaathi.netlify.app', 48, 548, 804);
}

export default function ImpactCardModal({
  open,
  onClose,
  telemetry,
  plan,
  completedIds,
  activeSwapIds,
}: ImpactCardModalProps): JSX.Element | null {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !telemetry || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;
    canvas.width = CARD_WIDTH * SCALE;
    canvas.height = CARD_HEIGHT * SCALE;
    context.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawCard(context, telemetry, plan, completedIds.length, activeSwapIds);
  }, [open, telemetry, plan, completedIds.length, activeSwapIds]);

  if (!open) return null;

  const download = (): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'vayusaathi-action-plan.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/60 p-3 sm:p-6">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="impact-card-title"
        aria-describedby="impact-card-description"
        className="relative w-full max-w-2xl overflow-hidden rounded-2xl bg-white p-4 shadow-2xl sm:p-5"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="impact-card-title" className="text-lg font-bold">
              Your shareable Smog Action Card
            </h2>
            <p id="impact-card-description" className="text-xs text-slate-600">
              A crisp 1800 × 1120 PNG generated entirely in your browser — nothing is uploaded.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close action card"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-300 hover:bg-slate-100"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {telemetry ? (
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Preview of the downloadable VayuSaathi smog action card"
            className="w-full rounded-xl border border-slate-200"
            style={{ aspectRatio: `${CARD_WIDTH} / ${CARD_HEIGHT}` }}
          />
        ) : (
          <p className="rounded-xl bg-slate-100 p-6 text-center text-sm text-slate-700">
            Load a city first to generate your action card.
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="chip chip-off">
            Close
          </button>
          <button
            type="button"
            onClick={download}
            disabled={!telemetry}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-ink-900 px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            <Download size={16} aria-hidden="true" /> Download PNG
          </button>
        </div>
      </div>
    </div>
  );
}
