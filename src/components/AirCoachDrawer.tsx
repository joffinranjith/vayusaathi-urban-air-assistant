import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Bot, Send, X } from 'lucide-react';
import type { CoachMessage, LifestyleProfile, Telemetry } from '../types/airQuality';
import { roundAqi } from '../utils/aqiMath';
import { askCoach } from '../services/aiAssistantService';

interface AirCoachDrawerProps {
  open: boolean;
  onClose: () => void;
  telemetry: Telemetry | null;
  profile: LifestyleProfile;
}

const SUGGESTIONS = [
  'When should I open the windows today?',
  'Is an N95 mask enough for my morning walk?',
  'Do indoor plants help with smog?',
  'How should I set up a HEPA purifier?',
];

function greeting(telemetry: Telemetry | null): CoachMessage {
  return {
    id: 'greeting',
    role: 'assistant',
    text: telemetry
      ? `Hi! I can see live data for ${telemetry.city.name}: US AQI ${roundAqi(telemetry.current.usAqi)} and PM2.5 ${Math.round(telemetry.current.pm25)} µg/m³. Ask me about ventilation, masks, filters, plants, cooking or commuting.`
      : 'Hi! Choose a city to ground my answers in its live air quality data.',
    source: 'telemetry-engine',
  };
}

export default function AirCoachDrawer({ open, onClose, telemetry, profile }: AirCoachDrawerProps): JSX.Element | null {
  const [messages, setMessages] = useState<CoachMessage[]>(() => [greeting(telemetry)]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastCityRef = useRef(telemetry?.city.id ?? '');

  useEffect(() => {
    const cityId = telemetry?.city.id ?? '';
    if (cityId !== lastCityRef.current) {
      lastCityRef.current = cityId;
      setMessages([greeting(telemetry)]);
    }
  }, [telemetry]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (rawQuestion: string) => {
      const clean = rawQuestion.trim().slice(0, 500);
      if (!clean || !telemetry || busy) return;
      setBusy(true);
      setError('');
      setQuestion('');
      setMessages((current) => [...current, { id: `user-${Date.now()}`, role: 'user', text: clean }]);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const reply = await askCoach(clean, telemetry, profile, controller.signal);
        setMessages((current) => [
          ...current,
          { id: `coach-${Date.now()}`, role: 'assistant', text: reply.answer, source: reply.source },
        ]);
      } catch {
        if (!controller.signal.aborted) setError('The coach is temporarily unavailable. Please try again.');
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    },
    [busy, profile, telemetry],
  );

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'Tab' || !panelRef.current) return;
    const focusable = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink-900/50 p-0 sm:p-4" aria-hidden="false">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        id="air-coach-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="air-coach-title"
        onKeyDown={onPanelKeyDown}
        className="relative flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4">
          <div>
            <h2 id="air-coach-title" className="flex items-center gap-2 text-lg font-bold">
              <Bot size={20} className="text-cyan-800" aria-hidden="true" /> Air Coach
            </h2>
            <p className="text-xs text-slate-600">
              Grounded in {telemetry?.city.name ?? 'your city'} live AQI and your household profile
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close Air Coach"
            className="grid h-10 w-10 place-items-center rounded-full border border-slate-300 text-slate-700 hover:bg-slate-100"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div aria-live="polite" aria-relevant="additions text" className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((message) => (
            <article
              key={message.id}
              className={`max-w-[92%] rounded-xl px-3 py-2 text-sm leading-relaxed ${
                message.role === 'user'
                  ? 'ml-auto bg-cyan-800 text-white'
                  : 'bg-slate-100 text-slate-800'
              }`}
            >
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide opacity-80">
                {message.role === 'user' ? 'You' : `VayuSaathi${message.source === 'client-fallback' ? ' · offline engine' : ''}`}
              </p>
              {message.text}
            </article>
          ))}
        </div>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => void send(suggestion)}
                disabled={busy || !telemetry}
                className="chip chip-off shrink-0 !min-h-[36px] !px-2.5 !py-1 !text-[11px] disabled:opacity-50"
              >
                {suggestion}
              </button>
            ))}
          </div>
          {error ? <p role="alert" className="mb-2 text-xs font-semibold text-rose-800">{error}</p> : null}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(question);
            }}
            className="flex gap-2"
          >
            <label htmlFor="coach-question" className="sr-only">
              Ask a question about today&apos;s air quality
            </label>
            <input
              id="coach-question"
              ref={inputRef}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={500}
              placeholder="Ask about today's smog…"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy || question.trim().length === 0 || !telemetry}
              aria-label="Send question to Air Coach"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink-900 text-white disabled:opacity-50"
            >
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        </div>
      </aside>
    </div>
  );
}
