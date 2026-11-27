import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { CITY_PRESETS } from '../src/constants/airQualityConstants';
import type { LifestyleProfile, Telemetry } from '../src/types/airQuality';
import { buildFallbackPlan, DEFAULT_PROFILE } from '../src/utils/fallbackEngine';

/** Telemetry fixture used to render the full app. */
function makeTelemetry(): Telemetry {
  const values = [140, 120, 90, 60, 35, 45, 70, 105, 150, 160];
  return {
    city: CITY_PRESETS[0],
    fetchedAt: Date.parse('2026-01-15T09:00:00Z'),
    current: {
      time: '2026-01-15T09:00',
      usAqi: 186,
      pm25: 95,
      pm10: 160,
      nitrogenDioxide: 62,
      ozone: 44,
      carbonMonoxide: 1100,
    },
    hourly: {
      time: values.map((_, index) => `2026-01-15T${String(index).padStart(2, '0')}:00`),
      pm25: values,
      usAqi: values.map(() => 186),
    },
  };
}

/**
 * Build a minimal Response-like object for mocked API calls.
 * @param data - JSON payload.
 * @returns A cast Response.
 */
function jsonResponse(data: unknown): Response {
  return { ok: true, status: 200, json: async () => data } as unknown as Response;
}

const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input);
  if (url.includes('air-quality-api')) {
    const telemetry = makeTelemetry();
    return Promise.resolve(jsonResponse({
      current: {
        time: telemetry.current.time,
        us_aqi: telemetry.current.usAqi,
        pm2_5: telemetry.current.pm25,
        pm10: telemetry.current.pm10,
      },
      hourly: { time: telemetry.hourly.time, pm2_5: telemetry.hourly.pm25, us_aqi: telemetry.hourly.usAqi },
    }));
  }
  if (url.includes('/api/analyze')) {
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>;
    } catch {
      payload = {};
    }
    if (payload.kind === 'coach') return Promise.resolve(jsonResponse({ source: 'gemini', answer: 'Ventilate at 7 AM.' }));
    const profile = (payload.profile ?? DEFAULT_PROFILE) as LifestyleProfile;
    return Promise.resolve(jsonResponse({
      ...buildFallbackPlan(makeTelemetry(), profile),
      source: 'telemetry-engine',
    }));
  }
  return Promise.resolve(jsonResponse({}));
});

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockClear();
});

describe('dialog keyboard behaviour', () => {
  it('closes the Air Coach on Escape and restores focus to its trigger', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    const trigger = screen.getByRole('button', { name: /Ask Air Coach/i });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: /Air Coach/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    await waitFor(() => expect(screen.getByLabelText(/Ask a question about today's air quality/i)).toHaveFocus());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Air Coach/i })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('traps Tab inside the action card and restores focus on Escape', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    const trigger = screen.getByRole('button', { name: /Action Card/i });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: /shareable Smog Action Card/i });

    const closeButton = within(dialog).getByRole('button', { name: /Close action card/i });
    const downloadButton = within(dialog).getByRole('button', { name: /Download PNG/i });
    expect(closeButton).toHaveFocus();

    downloadButton.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(closeButton).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /shareable Smog Action Card/i })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

describe('static accessibility safeguards', () => {
  it('marks every decorative icon as aria-hidden', async () => {
    const { container } = render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });
    const decorative = Array.from(container.querySelectorAll('svg')).filter(
      (svg) => svg.getAttribute('role') !== 'img',
    );
    expect(decorative.length).toBeGreaterThan(0);
    expect(decorative.every((svg) => svg.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('disables non-essential motion for reduced-motion users', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/animation-duration:\s*0\.01ms/);
    expect(css).toMatch(/transition-duration:\s*0\.01ms/);
  });
});
