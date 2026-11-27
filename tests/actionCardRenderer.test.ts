import { describe, expect, it, vi } from 'vitest';
import { ACTION_CARD } from '../src/constants/airQualityConstants';
import type { AiPlan, Telemetry } from '../src/types/airQuality';
import {
  drawActionSummary,
  drawCardBackground,
  drawCardFooter,
  drawCardHeader,
  drawTelemetryMetrics,
  renderActionCard,
} from '../src/utils/actionCardRenderer';
import { buildFallbackPlan, DEFAULT_PROFILE } from '../src/utils/fallbackEngine';

/**
 * Build telemetry with a known cleanest hour for deterministic assertions.
 * @param cityName - City label rendered into the card header.
 * @returns A complete telemetry snapshot.
 */
function makeTelemetry(cityName = 'New Delhi'): Telemetry {
  const hourlyPm25 = [140, 120, 110, 90, 60, 45, 50, 35, 70, 105, 150, 160];
  const time = hourlyPm25.map((_, index) => `2026-01-15T${String(index).padStart(2, '0')}:00`);
  return {
    city: { id: 'delhi', name: cityName, latitude: 28.6, longitude: 77.2, country: 'India' },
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
    hourly: { time, pm25: hourlyPm25, usAqi: hourlyPm25.map(() => 186) },
  };
}

/** Minimal mocked 2D context exposing only the drawing APIs the renderer uses. */
interface CanvasMock {
  context: CanvasRenderingContext2D;
  fillRect: ReturnType<typeof vi.fn>;
  fillText: ReturnType<typeof vi.fn>;
  addColorStop: ReturnType<typeof vi.fn>;
}

/**
 * Create a mocked canvas context that records all draw calls.
 * @returns The typed context and its recording spies.
 */
function canvasMock(): CanvasMock {
  const fillRect = vi.fn();
  const fillText = vi.fn();
  const addColorStop = vi.fn();
  const context = {
    fillStyle: '',
    font: '',
    fillRect,
    fillText,
    createLinearGradient: () => ({ addColorStop }),
  } as unknown as CanvasRenderingContext2D;
  return { context, fillRect, fillText, addColorStop };
}

/**
 * Flatten recorded `fillText` calls into their string payloads.
 * @param canvas - Mocked canvas with recorded calls.
 * @returns All rendered text fragments in draw order.
 */
function renderedText(canvas: CanvasMock): string[] {
  return canvas.fillText.mock.calls.map((call) => String(call[0]));
}

describe('action card rendering helpers', () => {
  it('fills the whole card with the themed gradient', () => {
    const canvas = canvasMock();

    drawCardBackground(canvas.context);

    expect(canvas.fillRect).toHaveBeenCalledWith(0, 0, ACTION_CARD.width, ACTION_CARD.height);
    expect(canvas.addColorStop).toHaveBeenCalledWith(0, ACTION_CARD.theme.gradientStart);
    expect(canvas.addColorStop).toHaveBeenCalledWith(1, ACTION_CARD.theme.gradientEnd);
  });

  it('renders the title and a bounded subtitle even for very long city names', () => {
    const canvas = canvasMock();
    const longCity = 'Long City Name '.repeat(20);

    drawCardHeader(canvas.context, longCity);

    const texts = renderedText(canvas);
    expect(texts[0]).toBe('VayuSaathi · Smog Action Card');
    expect(texts[1]).toContain(longCity);
    expect(canvas.fillText.mock.calls[1][3]).toBe(ACTION_CARD.header.maxWidth);
  });

  it('renders quantified pollutant metrics and the cleanest hour', () => {
    const canvas = canvasMock();

    drawTelemetryMetrics(canvas.context, makeTelemetry());

    const texts = renderedText(canvas);
    expect(texts).toContain('US AQI');
    expect(texts).toContain('PM2.5');
    expect(texts).toContain('CIG.-EQUIV.');
    expect(texts).toContain('CLEAN HOUR');
    expect(texts).toContain('186 · Unhealthy');
    expect(texts).toContain('95 µg/m³');
    expect(texts).toContain('4.3 / day');
    expect(texts).toContain('7 AM');
  });

  it('renders at most three numbered priority actions and a loading message', () => {
    const canvas = canvasMock();
    drawActionSummary(canvas.context, ['First', 'Second', 'Third', 'Fourth', 'Fifth']);
    expect(renderedText(canvas)).toEqual(
      expect.arrayContaining(["Today's priority actions", '1', '2', '3', 'First', 'Second', 'Third']),
    );
    expect(renderedText(canvas)).not.toContain('Fourth');

    const empty = canvasMock();
    drawActionSummary(empty.context, []);
    expect(renderedText(empty)).toContain('Your tailored routine is loading…');
  });

  it('renders completed progress, swap impact and attribution in the footer', () => {
    const canvas = canvasMock();

    drawCardFooter(canvas.context, 2, { pm25Grams: 100, co2Kg: 12.5, carsEquivalent: 3 });

    const texts = renderedText(canvas);
    expect(texts).toContain('2/4 routine steps  ·  100 g PM2.5 prevented/mo  ·  12.5 kg CO₂ saved/mo');
    expect(texts).toContain('Free, evidence-led and built for families · vayusaathi.netlify.app');
  });

  it('renders a complete card without a plan and never crashes on a long city name', () => {
    const canvas = canvasMock();

    expect(() =>
      renderActionCard(canvas.context, makeTelemetry('A'.repeat(500)), null, 0, []),
    ).not.toThrow();

    const texts = renderedText(canvas);
    expect(texts).toContain('VayuSaathi · Smog Action Card');
    expect(texts).toContain('Your tailored routine is loading…');
    expect(texts).toContain('0/4 routine steps  ·  0 g PM2.5 prevented/mo  ·  0 kg CO₂ saved/mo');
  });

  it('uses plan routine titles and active swap impact when a plan is available', () => {
    const canvas = canvasMock();
    const telemetry = makeTelemetry();
    const plan: AiPlan = buildFallbackPlan(telemetry, DEFAULT_PROFILE);

    renderActionCard(canvas.context, telemetry, plan, 4, ['swap-errands', 'swap-leaf-burning']);

    const texts = renderedText(canvas);
    expect(texts).toContain(plan.routine[0].title);
    expect(texts).toContain(plan.routine[2].title);
    expect(texts.some((text) => text.includes('4/4 routine steps'))).toBe(true);
    expect(texts.some((text) => /g PM2\.5 prevented\/mo/.test(text))).toBe(true);
  });
});
