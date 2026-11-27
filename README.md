# VayuSaathi — Urban Air Quality Assistant

**PromptWars Virtual Challenge 06** · A free, instant, accessible GenAI assistant that helps families and residential communities navigate severe winter smog with **quantified, personalised action**.

> Live air → household context → low-emission routine, indoor-air hacks and community swaps → every recommendation states its direct, quantified impact.

---

## 1. Problem statement & product vision

Winter smog in Indian cities is a daily health emergency. Families know the air is bad but do not know **what to do at which hour**, **what it actually changes**, or **what is affordable**. RWA communities need source-control actions that protect every household nearby.

VayuSaathi solves this with:

- **Zero-friction judging:** loads New Delhi live data immediately, no login, no onboarding, no API key.
- **One-click city presets** for New Delhi, Gurugram, Kolkata, Mumbai and Bengaluru, plus debounced global city search and browser geolocation.
- **Live Open-Meteo telemetry:** US AQI, PM2.5, PM10, NO₂, O₃, CO and a 24-hour PM2.5 forecast.
- **A resilient hybrid AI engine:** a serverless Gemini proxy with ordered multi-model failover (`gemini-3.8-flash` → `gemini-3.5-flash-lite` → `gemini-3.6-flash` → `gemini-3.1-flash-lite`) when `GEMINI_API_KEY` is set; a deterministic, telemetry-driven engine otherwise. Every path returns the same strictly structured schema.
- **Quantified impact on everything:** exposure-reduction percentages on routine steps, indoor PM2.5 drop and ₹ cost on hacks, grams of PM2.5 and kg of CO₂ prevented on swaps.
- **Shareable output:** an HTML5 Canvas-generated 1800×1120 PNG *Smog Action Card* downloaded entirely in the browser.

---

## 2. Architecture

```text
Browser (Vite + React 18 + TypeScript strict)
├── ErrorBoundary ──► accessible recovery UI for any render-time exception
├── Header / skip link / scope switch
├── LocationSelector ──► Open-Meteo Geocoding API (debounced 350 ms)
├── TelemetryBanner  ──► Open-Meteo Air Quality API (10-min session cache)
├── LifestyleConfigurator ──► vulnerabilities, commute, home, budget
├── RoutineTimeline / IndoorHacksPanel / SustainableSwaps (quantified UI)
├── AirCoachDrawer ──► POST /api/analyze  { kind: "coach", ... }
└── ImpactCardModal ──► canvas.toDataURL("image/png")

Netlify Function: netlify/functions/analyze.ts
├── POST-only, 15 KB body cap, runtime guards for every string/array/number field
├── process.env.GEMINI_API_KEY (server-side only, 12 s timeout per model)
├── Gemini failover chain with responseMimeType: "application/json"
└── On missing key / upstream error ──► HTTP 200 { source: "telemetry-engine", ...plan }

src/constants/airQualityConstants.ts  typed AQI bands, limits, cache TTLs, city coordinates, card theme
src/hooks/useAirQualityPlan.ts        all telemetry/plan state and cancellation logic
src/hooks/useDialogFocus.ts           shared Escape, Tab trap and focus restoration
src/components/ErrorBoundary.tsx      render-error containment with a retry action
src/utils/validators.ts               runtime type guards and input sanitizers
src/utils/actionCardRenderer.ts       pure Canvas card renderer helpers
src/utils/swapImpact.ts               pure simulator calculations
src/utils/aqiMath.ts                  AQI classification, analogies, clean/peak hours, explainer
src/utils/fallbackEngine.ts           deterministic plan + grounded coach answers using live numbers
```

### Data flow

1. `main.tsx` wraps the declarative `App` in `ErrorBoundary`; `useAirQualityPlan()` seeds `CITY_PRESETS[0]` (New Delhi) and calls `fetchTelemetry()` on mount.
2. Telemetry changes trigger `requestPlan()` with `city + rounded AQI + lifestyleHash` as a `sessionStorage` cache key.
3. `/api/analyze` is a Netlify rewrite to the function. The function sanitises input, calls Gemini, validates/normalises the JSON, and merges any missing fields from the deterministic plan.
4. If anything fails at any layer (no key, rate limit, offline, malformed model output), the frontend falls back locally. **The UI never shows an empty state.**

---

## 3. Evaluation-criteria alignment

| Criterion | Implementation |
| --- | --- |
| **Code Quality** | Strict TypeScript (`strict: true`, zero `any`), flat ESLint config (`@eslint/js` + `typescript-eslint` + React hooks rules), shared `.prettierrc` formatting, explicit return types, centralised typed constants/static option arrays, small focused functions and pure utilities, `ErrorBoundary` crash containment, zero lint/type/build warnings. |
| **Security** | Key only in the serverless runtime; `VITE_*` never used for secrets. POST-only function, 15 KB body limit, runtime guards with per-field bounds, prompt-injection framing, 12 s per-model timeout, `Cache-Control: no-store`, no stack traces in responses. `netlify.toml` sets X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS, COOP/COEP and a strict CSP (`default-src 'self'`, `connect-src` limited to self + Open-Meteo, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`). |
| **Efficiency** | 10-minute `sessionStorage` cache for telemetry and plans (in-memory city search); AI plan cache keyed by city + rounded AQI + lifestyle hash; 350 ms debounced search; `AbortController` cleanup; SVG/CSS charts instead of chart libraries; no binary assets; ~224 KB JS / ~71 KB gzipped. |
| **Testing** | 99 Vitest tests across 11 suites: AQI tier boundaries, cigarette math, safe-window detection, deterministic tailoring, honest-science checks, budget filtering, function hardening (405/413/400/fallback/four-model failover), service caching and network resilience, runtime validators, hook lifecycle/caching/recovery, pure renderer and swap-impact math, `ErrorBoundary` fallback/retry, and React Testing Library integration, landmark/ARIA and focus-management tests. GitHub Actions CI runs lint → typecheck → test → build on every push and PR to `main`. |
| **Accessibility** | Skip link; semantic `header`/`main`/`nav`/`section`/`article`/`footer`; `aria-live` regions; `aria-pressed`, `aria-expanded`, `aria-selected`, `role="switch"`, `role="meter"`, `role="progressbar"`; keyboard-operable combobox and tabs; SVG chart plus screen-reader table; text + icon + label for every colour state; `aria-hidden` on decorative icons; shared focus trap, Escape handling and focus restoration in both dialogs; high-contrast `:focus-visible`; `prefers-reduced-motion` support; 44 px touch targets. |
| **Problem Statement** | All four modules, five Indian presets, live pollutant diagnostics, winter-inversion explainer, family/RWA modes, budget tiers, quantified impact badges, Air Coach and PNG action card are implemented. |

---

## 4. Local setup

Requirements: Node.js ≥ 18 (Node 20 recommended).

```bash
npm install
cp .env.example .env        # optional: add your GEMINI_API_KEY
npm run dev                 # http://localhost:5173
npm run lint                # ESLint (flat config), exits 0
npm run typecheck           # strict TypeScript, exits 0
npm test                    # full Vitest suite, exits 0
npm run build               # typecheck + production bundle, exits 0
npm run preview             # preview dist/
```

The same four verification commands run automatically in `.github/workflows/ci.yml` on every push and pull request targeting `main`. Formatting is governed by the committed `.prettierrc` (single quotes, semicolons, trailing commas, 100-column width).

Without `GEMINI_API_KEY`, the app runs entirely on the deterministic telemetry engine — ideal for offline judging.

### Environment variables

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | No | Netlify Function only | Enables the ordered Gemini failover chain (`gemini-3.8-flash` → `gemini-3.5-flash-lite` → `gemini-3.6-flash` → `gemini-3.1-flash-lite`). Never prefix with `VITE_` and never commit it. |

---

## 5. Netlify deployment

1. Push this repository to GitHub.
2. In Netlify, choose **Add new site → Import an existing project** and select the repo.
3. Build settings are preconfigured in `netlify.toml`: `npm run build`, publish `dist`, functions in `netlify/functions`, Node 20.
4. Optional: **Site configuration → Environment variables → Add** `GEMINI_API_KEY`.
5. Deploy. `/api/analyze` is rewritten to `/.netlify/functions/analyze`; security headers apply to all routes.

No other services, databases or paid APIs are required.

---

## 6. Repository size

No binary assets, no heavy UI kits, no browser-automation dependencies. Tracked source (excluding `node_modules/`, `dist/`, `.netlify/`, `coverage/`) stays under **500 KB**, comfortably below the < 10 MB Hack2skill limit. CI artefacts and local environment files are ignored via `.gitignore`.

---

## 7. Science notes & limitations

- The cigarette equivalent uses the commonly cited rough analogy **22 µg/m³ PM2.5 ≈ 1 cigarette/day**; it compares dose, not combustion method.
- Open-Meteo air quality values are **model-based estimates**, not regulatory monitor readings. The UI states this explicitly.
- Indoor PM2.5 reduction figures are planning estimates based on source-control and filtration literature; actual results depend on room size, leakage and filter fit.
- Indoor plants can help with trace VOCs but **cannot control severe PM2.5** — the app says so in both the hacks panel and the Air Coach. Ozone generators and ionisers are deliberately excluded.
- Nothing here is medical advice; sensitive users should follow local health department guidance.

---

## 8. Folder map

```text
netlify/functions/analyze.ts   secure Gemini proxy + validation + fallback
src/components/                accessible UI components (including ErrorBoundary)
src/constants/                 typed AQI bands, limits, presets, static option arrays and card theme
src/hooks/                     plan orchestration + shared dialog focus management
src/services/                  Open-Meteo client + resilient AI client
src/types/airQuality.ts        strict shared interfaces
src/utils/                     validators, AQI math, fallback engine, card renderer, swap impact
src/App.tsx                    declarative composition root
tests/                         99 unit, hook, renderer, integration, hardening and a11y tests
netlify.toml                   build, rewrites, security headers
eslint.config.js               flat ESLint config (TypeScript + React hooks)
.prettierrc                    committed formatting rules
.github/workflows/ci.yml       lint → typecheck → test → build on every push/PR
```

Built for PromptWars Virtual Challenge 06 — fast to judge, safe to deploy, useful in real life.
