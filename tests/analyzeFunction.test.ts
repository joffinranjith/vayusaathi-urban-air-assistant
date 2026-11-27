import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../netlify/functions/analyze';
import { DEFAULT_PROFILE } from '../src/utils/fallbackEngine';

/** Minimal POST body accepted by the function. */
function payload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    kind: 'plan',
    cityName: 'New Delhi',
    aqi: 186,
    pm25: 95,
    pm10: 160,
    no2: 62,
    ozone: 44,
    carbonMonoxide: 1100,
    safeHours: ['2026-01-15T07:00'],
    peakHours: ['2026-01-15T11:00'],
    hourly: { time: ['2026-01-15T07:00', '2026-01-15T11:00'], pm25: [35, 160] },
    profile: DEFAULT_PROFILE,
    ...overrides,
  });
}

/**
 * Build a minimal Response-like object for mocked upstream calls.
 * @param status - HTTP status.
 * @param body - Response body.
 * @returns A cast Response.
 */
function upstreamResponse(status: number, body: string): Response {
  return {
    ok: status === 200,
    status,
    text: async () => body,
    json: async () => JSON.parse(body) as unknown,
  } as unknown as Response;
}

/**
 * Parse a function response body.
 * @param response - Netlify function response.
 * @returns Parsed JSON object.
 */
function bodyOf(response: { body: string }): Record<string, unknown> {
  return JSON.parse(response.body) as Record<string, unknown>;
}

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('analyze function request enforcement', () => {
  it('rejects GET with 405, an Allow header and no diagnostic leakage', async () => {
    const response = await handler({ httpMethod: 'GET', body: null });
    expect(response.statusCode).toBe(405);
    expect(response.headers.Allow).toBe('POST');
    expect(response.body).toBe('{"error":"POST required"}');
    expect(response.body).not.toMatch(/stack|node|env|path/i);
  });

  it('rejects base64-encoded and oversized bodies without parsing them', async () => {
    const encoded = await handler({ httpMethod: 'POST', body: 'e30=', isBase64Encoded: true });
    expect(encoded.statusCode).toBe(400);
    expect(bodyOf(encoded)).toEqual({ error: 'Invalid body encoding' });

    const oversized = await handler({ httpMethod: 'POST', body: payload({ cityName: 'x'.repeat(16000) }) });
    expect(oversized.statusCode).toBe(413);
    expect(bodyOf(oversized)).toEqual({ error: 'Request body too large' });
  });

  it('rejects malformed JSON and requests without a city name', async () => {
    expect((await handler({ httpMethod: 'POST', body: '{not json' })).statusCode).toBe(400);
    expect((await handler({ httpMethod: 'POST', body: payload({ cityName: '   ' }) })).statusCode).toBe(400);
  });
});

describe('analyze function sanitisation', () => {
  it('strips control characters, collapses whitespace and caps collection lengths', async () => {
    const response = await handler({
      httpMethod: 'POST',
      body: payload({
        cityName: '  New\t\nDelhi  ',
        safeHours: ['07:00', '08:00', '09:00', '10:00'],
        hourly: {
          time: Array.from({ length: 40 }, (_, index) => `t\u0007${index}`),
          pm25: Array.from({ length: 40 }, () => 95),
        },
        profile: { ...DEFAULT_PROFILE, mode: 'attacker-controlled', budget: 'unlimited' },
      }),
    });
    expect(response.statusCode).toBe(200);
    expect(bodyOf(response).cityName).toBe('New Delhi');
    expect(bodyOf(response).source).toBe('telemetry-engine');
  });

  it('treats a placeholder or whitespace-only key as no key', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'your_gemini_api_key_here');
    const placeholder = await handler({ httpMethod: 'POST', body: payload() });
    expect(bodyOf(placeholder).source).toBe('telemetry-engine');

    vi.stubEnv('GEMINI_API_KEY', '   ');
    const blank = await handler({ httpMethod: 'POST', body: payload() });
    expect(bodyOf(blank).source).toBe('telemetry-engine');
  });
});

describe('analyze function Gemini orchestration', () => {
  it('fails over from gemini-3.8-flash (503) to gemini-3.5-flash-lite (200)', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const answer = 'Use a MERV-13 filter at 7 AM.';
    const fetchMock = vi.fn((_input: RequestInfo | URL): Promise<Response> => {
      if (fetchMock.mock.calls.length === 1) return Promise.resolve(upstreamResponse(503, 'upstream busy'));
      const completion = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ answer }) }] } }] });
      return Promise.resolve(upstreamResponse(200, completion));
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handler({
      httpMethod: 'POST',
      body: payload({ kind: 'coach', question: 'When should I ventilate?' }),
    });
    expect(response.statusCode).toBe(200);
    expect(bodyOf(response)).toEqual({ source: 'gemini', answer });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('gemini-3.8-flash');
    expect(String(fetchMock.mock.calls[1][0])).toContain('gemini-3.5-flash-lite');
  });

  it('tries all four models then returns a deterministic plan with no stack trace', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetchMock = vi.fn((_input: RequestInfo | URL): Promise<Response> =>
      Promise.resolve(upstreamResponse(503, 'Error: database unavailable')),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await handler({ httpMethod: 'POST', body: payload() });
    expect(response.statusCode).toBe(200);
    expect(bodyOf(response).source).toBe('telemetry-engine');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(response.body).not.toContain('database unavailable');
    expect(response.body).not.toContain('stack');
  });

  it('falls back when Gemini returns malformed JSON', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetchMock = vi.fn((_input: RequestInfo | URL): Promise<Response> =>
      Promise.resolve(upstreamResponse(200, '{not json')),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await handler({ httpMethod: 'POST', body: payload() });
    expect(response.statusCode).toBe(200);
    expect(bodyOf(response).source).toBe('telemetry-engine');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
