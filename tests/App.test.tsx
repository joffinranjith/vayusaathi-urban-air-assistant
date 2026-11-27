import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import type { LifestyleProfile, Telemetry } from '../src/types/airQuality';
import { buildFallbackPlan, DEFAULT_PROFILE } from '../src/utils/fallbackEngine';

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

function jsonResponse(data: unknown): Response {
  return { ok: true, status: 200, json: async () => data } as unknown as Response;
}

function airFixture(): Record<string, unknown> {
  const telemetry = makeTelemetry();
  return {
    current: {
      time: telemetry.current.time,
      us_aqi: telemetry.current.usAqi,
      pm2_5: telemetry.current.pm25,
      pm10: telemetry.current.pm10,
      nitrogen_dioxide: telemetry.current.nitrogenDioxide,
      ozone: telemetry.current.ozone,
      carbon_monoxide: telemetry.current.carbonMonoxide,
    },
    hourly: {
      time: telemetry.hourly.time,
      pm2_5: telemetry.hourly.pm25,
      us_aqi: telemetry.hourly.usAqi,
    },
  };
}

const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input.toString();
  if (url.includes('geocoding-api')) {
    return Promise.resolve(
      jsonResponse({
        results: url.includes('pun')
          ? [{ id: 7, name: 'Pune', latitude: 18.52, longitude: 73.85, country: 'India', admin1: 'Maharashtra' }]
          : [],
      }),
    );
  }
  if (url.includes('air-quality-api')) return Promise.resolve(jsonResponse(airFixture()));
  if (url.includes('/api/analyze')) {
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>;
    } catch {
      payload = {};
    }
    if (payload.kind === 'coach') {
      return Promise.resolve(
        jsonResponse({
          source: 'telemetry-engine',
          answer: `Coach answer for ${String(payload.question ?? '')} grounded in live AQI 186.`,
        }),
      );
    }
    const cityName = String(payload.cityName ?? 'New Delhi');
    const profile = (payload.profile ?? DEFAULT_PROFILE) as LifestyleProfile;
    return Promise.resolve(
      jsonResponse({ ...buildFallbackPlan(makeTelemetry(cityName), profile), source: 'telemetry-engine' }),
    );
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

describe('App accessibility and live telemetry', () => {
  it('renders semantic landmarks, a skip link and labelled sections', async () => {
    render(<App />);

    expect(screen.getByRole('link', { name: /skip to main content/i })).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /plan scope and actions/i })).toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: /live air in new delhi/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /where should we check the air/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /tell us about your household/i })).toBeInTheDocument();
  });

  it('shows the AQI tier, pollutant metrics and an accessible cigarette meter', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    expect(screen.getAllByText(/US AQI 186/).length).toBeGreaterThan(0);
    expect(screen.getByText('Unhealthy')).toBeInTheDocument();
    expect(screen.getAllByText('PM2.5').length).toBeGreaterThan(0);
    expect(screen.getAllByText('PM10').length).toBeGreaterThan(0);
    const meter = screen.getByRole('meter', { name: /cigarette-equivalent pollution dose/i });
    expect(meter).toHaveAttribute('aria-valuenow', '4.3');
    expect(screen.getByRole('img', { name: /24-hour PM2\.5 forecast for New Delhi/i })).toBeInTheDocument();
  });

  it('exposes live regions for AQI and impact updates', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    const liveRegions = screen.getAllByText((_text, element) => element?.getAttribute('aria-live') === 'polite');
    expect(liveRegions.length).toBeGreaterThanOrEqual(3);
  });
});

describe('App interactions', () => {
  it('switches between family and community RWA scope', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /your low-emission daily routine/i });

    const familyButton = screen.getByRole('button', { name: 'Family' });
    const communityButton = screen.getByRole('button', { name: 'Community RWA' });
    expect(familyButton).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(communityButton);
    expect(communityButton).toHaveAttribute('aria-pressed', 'true');
    expect(familyButton).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(screen.getByText(/family \+ RWA impact add up/i)).toBeInTheDocument());
  });

  it('loads a one-click smog city preset', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    fireEvent.click(screen.getByRole('button', { name: 'Gurugram' }));
    expect(await screen.findByRole('heading', { name: /live air in gurugram/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gurugram' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('debounces city search and selects an autocomplete option', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    const input = screen.getByRole('combobox', { name: /search any global or indian city/i });
    fireEvent.change(input, { target: { value: 'pun' } });
    const option = await screen.findByRole('option', { name: /Pune/i }, { timeout: 2500 });
    fireEvent.mouseDown(option);

    expect(await screen.findByRole('heading', { name: /live air in pune/i })).toBeInTheDocument();
  });

  it('filters indoor hacks using accessible tabs', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /your low-emission daily routine/i });

    fireEvent.click(screen.getByRole('tab', { name: /low-cost DIY/i }));
    expect(screen.getByRole('tab', { name: /low-cost DIY/i })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText(/DIY CR box/)).toBeInTheDocument();
    expect(screen.queryByText(/Wet mop and cloth dusting/)).not.toBeInTheDocument();
  });

  it('updates the quantified impact counter when a swap is toggled', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /sustainable swap simulator/i });

    const toggle = await screen.findByRole('switch', { name: /Enable swap: Shift 3 short car errands/i });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    const label = screen.getByText(/PM2.5 prevented \/ month/i);
    const before = label.parentElement?.textContent ?? '';

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await waitFor(() => expect(label.parentElement?.textContent).not.toBe(before));
  });

  it('opens, grounds and closes the Air Coach dialog', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    const trigger = screen.getByRole('button', { name: /Ask Air Coach/i });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: /Air Coach/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/US AQI 186 and PM2.5 95/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Ask a question about today's air quality/i), {
      target: { value: 'When should I ventilate?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send question to Air Coach/i }));

    expect(await screen.findByText(/Coach answer for When should I ventilate/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close Air Coach/i }));
    expect(screen.queryByRole('dialog', { name: /Air Coach/i })).not.toBeInTheDocument();
  });

  it('opens the shareable action card dialog with a labelled canvas', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: /live air in new delhi/i });

    fireEvent.click(screen.getByRole('button', { name: /Action Card/i }));
    const dialog = await screen.findByRole('dialog', { name: /shareable Smog Action Card/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('img', { name: /preview of the downloadable/i })).toBeInTheDocument();
  });
});
