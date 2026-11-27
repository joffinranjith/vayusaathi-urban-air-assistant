/** Accessible dialog that renders and downloads the shareable PNG action card. */
import { useEffect, useRef } from 'react';
import { Download, X } from 'lucide-react';
import { ACTION_CARD } from '../constants/airQualityConstants';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { AiPlan, Telemetry } from '../types/airQuality';
import { renderActionCard } from '../utils/actionCardRenderer';

interface ImpactCardModalProps {
  open: boolean;
  onClose: () => void;
  telemetry: Telemetry | null;
  plan: AiPlan | null;
  completedIds: readonly string[];
  activeSwapIds: readonly string[];
}

/**
 * Render the action-card preview dialog with focus trapping and PNG download.
 * @param props - Dialog state, live telemetry, plan and progress ids.
 * @returns The modal, or null when closed.
 */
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
  const panelRef = useRef<HTMLDivElement>(null);
  const onPanelKeyDown = useDialogFocus({
    open,
    containerRef: panelRef,
    initialFocusRef: closeRef,
    onClose,
    focusDelayMs: 0,
  });

  useEffect(() => {
    if (!open || !telemetry || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;
    canvas.width = ACTION_CARD.width * ACTION_CARD.scale;
    canvas.height = ACTION_CARD.height * ACTION_CARD.scale;
    context.setTransform(ACTION_CARD.scale, 0, 0, ACTION_CARD.scale, 0, 0);
    renderActionCard(context, telemetry, plan, completedIds.length, activeSwapIds);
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
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="impact-card-title"
        aria-describedby="impact-card-description"
        onKeyDown={onPanelKeyDown}
        className="relative w-full max-w-2xl overflow-hidden rounded-2xl bg-white p-4 shadow-2xl sm:p-5"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="impact-card-title" className="text-lg font-bold">
              Your shareable Smog Action Card
            </h2>
            <p id="impact-card-description" className="text-xs text-slate-600">
              A crisp {ACTION_CARD.width * ACTION_CARD.scale} × {ACTION_CARD.height * ACTION_CARD.scale} PNG generated entirely in your browser — nothing is uploaded.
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
            style={{ aspectRatio: `${ACTION_CARD.width} / ${ACTION_CARD.height}` }}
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
