/**
 * Pure HTML5 Canvas renderer for the downloadable Smog Action Card.
 *
 * The component owns only React concerns; all drawing is expressed as small,
 * independently testable helpers fed by centralised layout/theme constants.
 */
import { ACTION_CARD } from '../constants/airQualityConstants';
import type { AiPlan, Telemetry } from '../types/airQuality';
import { cigaretteEquivalent, classifyAqi, findLowestHours } from './aqiMath';
import { calculateSwapImpact } from './swapImpact';

const { theme, header, metrics, actions, footer } = ACTION_CARD;

/**
 * Paint the full-card gradient background.
 * @param context - 2D canvas context scaled to logical card coordinates.
 * @returns Nothing.
 */
export function drawCardBackground(context: CanvasRenderingContext2D): void {
  const background = context.createLinearGradient(0, 0, ACTION_CARD.width, ACTION_CARD.height);
  background.addColorStop(0, theme.gradientStart);
  background.addColorStop(1, theme.gradientEnd);
  context.fillStyle = background;
  context.fillRect(0, 0, ACTION_CARD.width, ACTION_CARD.height);
}

/**
 * Paint the product title and grounded city subtitle.
 * @param context - Scaled 2D canvas context.
 * @param cityName - Name of the selected city.
 * @returns Nothing.
 */
export function drawCardHeader(context: CanvasRenderingContext2D, cityName: string): void {
  context.fillStyle = theme.accent;
  context.fillRect(header.accentX, header.accentY, header.accentWidth, header.accentHeight);
  context.fillStyle = theme.title;
  context.font = `bold 30px ${theme.font}`;
  context.fillText('VayuSaathi · Smog Action Card', header.textX, header.titleY, header.maxWidth);
  context.fillStyle = theme.subtitle;
  context.font = `600 16px ${theme.font}`;
  context.fillText(`${cityName}  ·  live Open-Meteo telemetry`, header.textX, header.subtitleY, header.maxWidth);
}

/**
 * Paint the four quantified live telemetry metrics.
 * @param context - Scaled 2D canvas context.
 * @param telemetry - Live telemetry snapshot.
 * @returns Nothing.
 */
export function drawTelemetryMetrics(context: CanvasRenderingContext2D, telemetry: Telemetry): void {
  const { current } = telemetry;
  const band = classifyAqi(current.usAqi);
  const clean = findLowestHours(telemetry.hourly, 1)[0];
  context.fillStyle = theme.panel;
  context.fillRect(metrics.x, metrics.y, metrics.width, metrics.height);
  const stats: Array<[string, string]> = [
    ['US AQI', `${Math.round(current.usAqi)} · ${band.label}`],
    ['PM2.5', `${Math.round(current.pm25)} µg/m³`],
    ['Cig.-equiv.', `${cigaretteEquivalent(current.pm25).toFixed(1)} / day`],
    ['Clean hour', clean?.label ?? '—'],
  ];
  stats.forEach(([label, value], index) => {
    const x = metrics.startX + index * metrics.step;
    context.fillStyle = theme.subtitle;
    context.font = `700 13px ${theme.font}`;
    context.fillText(label.toUpperCase(), x, metrics.labelY, metrics.labelMaxWidth);
    context.fillStyle = theme.value;
    context.font = `bold 25px ${theme.font}`;
    context.fillText(value, x, metrics.valueY, metrics.valueMaxWidth);
    context.fillStyle = theme.muted;
    context.font = `12px ${theme.font}`;
    context.fillText(
      index === 3 ? `at ${Math.round(clean?.pm25 ?? current.pm25)} µg/m³` : 'quantified live value',
      x,
      metrics.detailY,
      metrics.detailMaxWidth,
    );
  });
}

/**
 * Paint the user's three highest-priority routine actions.
 * @param context - Scaled 2D canvas context.
 * @param titles - Titles of the first three routine steps.
 * @returns Nothing.
 */
export function drawActionSummary(context: CanvasRenderingContext2D, titles: readonly string[]): void {
  context.fillStyle = theme.title;
  context.font = `bold 20px ${theme.font}`;
  context.fillText("Today's priority actions", actions.titleX, actions.titleY);
  if (titles.length === 0) {
    context.fillStyle = theme.loading;
    context.font = `15px ${theme.font}`;
    context.fillText('Your tailored routine is loading…', actions.titleX, actions.startY);
  }
  titles.slice(0, actions.maxItems).forEach((title, index) => {
    const y = actions.startY + index * actions.step;
    context.fillStyle = theme.accent;
    context.font = `bold 15px ${theme.font}`;
    context.fillText(String(index + 1), actions.numberX, y);
    context.fillStyle = theme.action;
    context.font = `15px ${theme.font}`;
    context.fillText(title, actions.textX, y, actions.maxWidth);
  });
}

/**
 * Paint the progress strip and attribution footer.
 * @param context - Scaled 2D canvas context.
 * @param completedCount - Number of completed routine steps.
 * @param impact - Quantified impact of the active swaps.
 * @returns Nothing.
 */
export function drawCardFooter(
  context: CanvasRenderingContext2D,
  completedCount: number,
  impact: ReturnType<typeof calculateSwapImpact>,
): void {
  context.fillStyle = theme.footerPanel;
  context.fillRect(footer.x, footer.y, footer.width, footer.height);
  context.fillStyle = theme.value;
  context.font = `bold 18px ${theme.font}`;
  context.fillText(
    `${completedCount}/4 routine steps  ·  ${impact.pm25Grams} g PM2.5 prevented/mo  ·  ${impact.co2Kg} kg CO₂ saved/mo`,
    footer.summaryX,
    footer.summaryY,
    footer.summaryMaxWidth,
  );
  context.fillStyle = theme.muted;
  context.font = `12px ${theme.font}`;
  context.fillText(
    'Free, evidence-led and built for families · vayusaathi.netlify.app',
    footer.noteX,
    footer.noteY,
    footer.noteMaxWidth,
  );
}

/**
 * Render a complete action card at logical (pre-scale) coordinates.
 * @param context - 2D canvas context already scaled by `ACTION_CARD.scale`.
 * @param telemetry - Live telemetry snapshot.
 * @param plan - Current tailored plan, if it has loaded.
 * @param completedCount - Number of completed routine steps.
 * @param activeSwapIds - Ids of the enabled sustainable swaps.
 * @returns Nothing.
 */
export function renderActionCard(
  context: CanvasRenderingContext2D,
  telemetry: Telemetry,
  plan: AiPlan | null,
  completedCount: number,
  activeSwapIds: readonly string[],
): void {
  drawCardBackground(context);
  drawCardHeader(context, telemetry.city.name);
  drawTelemetryMetrics(context, telemetry);
  drawActionSummary(context, plan?.routine.slice(0, actions.maxItems).map((step) => step.title) ?? []);
  drawCardFooter(context, completedCount, plan ? calculateSwapImpact(plan.swaps, activeSwapIds) : calculateSwapImpact([], []));
}
