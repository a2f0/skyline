// Inline SVG charts for the metrics page, drawn at build time in greys, as every Skyline colour is:
// no script runs on the page. Series tell themselves apart by tone and dash pattern. A line chart
// steps once per commit, so a day of ten merges and a quiet week each take the room their commits
// do, and hovering a commit's column shows its tooltip.

export interface Series {
  name: string;
  /** One value per column; null where the commit did not have it yet. */
  values: (number | null)[];
}

export interface Column {
  /** An axis label, or "" for none. */
  label: string;
  tip: string;
}

const tones = [{ dash: "" }, { dash: "6 4" }, { dash: "2 3" }, { dash: "10 3 2 3" }];
const padLeft = 52, padRight = 14, padTop = 12, padBottom = 30;

export function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

const grouping = new Intl.NumberFormat("en-US");
export const formatNumber = (value: number) => grouping.format(value);

export function formatSigned(value: number): string {
  return value > 0 ? `+${formatNumber(value)}` : value < 0 ? `−${formatNumber(-value)}` : "0";
}

/** 1.01M, 250k, 42. */
export function compact(value: number): string {
  const size = Math.abs(value);
  if (size >= 1e6) return `${trim(value / 1e6)}M`;
  if (size >= 1e3) return `${trim(value / 1e3)}k`;
  return trim(value);
}
const trim = (value: number) => String(Number(value.toFixed(value % 1 && Math.abs(value) < 10 ? 2 : 1)));

/** Round axis ticks from 0 up to at least `max`. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / count, power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= rough)!;
  const ticks: number[] = [];
  for (let tick = 0; tick < max + step / 2; tick += step) ticks.push(Number(tick.toPrecision(12)));
  if (ticks.at(-1)! < max) ticks.push(Number((ticks.at(-1)! + step).toPrecision(12)));
  return ticks;
}

function legend(series: { name: string }[], swatch: (index: number) => string): string {
  return `<ul class="legend">${series.map(({ name }, index) => `<li>${swatch(index)}${escapeHtml(name)}</li>`).join("")}</ul>`;
}

const lineSwatch = (index: number) => `<svg viewBox="0 0 24 8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" class="tone-${index % tones.length}" stroke-dasharray="${tones[index % tones.length]!.dash}"/></svg>`;
const barSwatch = (index: number) => `<svg viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" class="bar-${index}"/></svg>`;

function axes(ticks: number[], y: (value: number) => number, columns: Column[], x: (index: number) => number, width: number, height: number): string {
  const grid = ticks.map((tick) => `<line class="grid" x1="${padLeft}" x2="${width - padRight}" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}"/><text class="tick" x="${padLeft - 6}" y="${(y(tick) + 4).toFixed(1)}" text-anchor="end">${compact(tick)}</text>`);
  let last = -Infinity;
  const labels = columns.flatMap(({ label }, index) => {
    if (!label || x(index) - last < 46) return [];
    last = x(index);
    // A label centred on the last columns would run past the chart's right edge.
    const anchor = x(index) > width - padRight - 24 ? "end" : "middle";
    return [`<text class="tick" x="${x(index).toFixed(1)}" y="${height - 10}" text-anchor="${anchor}">${escapeHtml(label)}</text>`];
  });
  return grid.join("") + labels.join("");
}

function columnHits(columns: Column[], x: (index: number) => number, width: number, height: number): string {
  return columns.map(({ tip }, index) => {
    const left = index ? (x(index - 1) + x(index)) / 2 : padLeft, right = index < columns.length - 1 ? (x(index) + x(index + 1)) / 2 : width - padRight;
    return `<rect class="hit" x="${left.toFixed(1)}" y="${padTop}" width="${Math.max(right - left, 0.5).toFixed(1)}" height="${height - padTop - padBottom}"><title>${escapeHtml(tip)}</title></rect>`;
  }).join("");
}

export function lineChart({ label, series, columns, width = 640, height = 220 }: { label: string; series: Series[]; columns: Column[]; width?: number; height?: number }): string {
  const innerW = width - padLeft - padRight, innerH = height - padTop - padBottom;
  const max = Math.max(0, ...series.flatMap(({ values }) => values.filter((value): value is number => value !== null)));
  const ticks = niceTicks(max), top = ticks.at(-1)!;
  const x = (index: number) => padLeft + (columns.length > 1 ? (index / (columns.length - 1)) * innerW : innerW / 2);
  const y = (value: number) => padTop + innerH - (value / top) * innerH;
  const paths = series.map(({ values }, index) => {
    // Runs of values between gaps; a run of one point is drawn as a dot, which a path would hide.
    const runs: [number, number][][] = [];
    let run: [number, number][] = [];
    values.forEach((value, column) => {
      if (value !== null) return void run.push([x(column), y(value)]);
      if (run.length) runs.push(run);
      run = [];
    });
    if (run.length) runs.push(run);
    const tone = `tone-${index % tones.length}`;
    const d = runs.filter((points) => points.length > 1).map((points) => points.map(([px, py], point) => `${point ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("")).join("");
    const dots = runs.filter((points) => points.length === 1).map(([point]) => `<circle class="dot ${tone}" cx="${point![0].toFixed(1)}" cy="${point![1].toFixed(1)}" r="2.2"/>`);
    return (d ? `<path class="line ${tone}" d="${d}" stroke-dasharray="${tones[index % tones.length]!.dash}"/>` : "") + dots.join("");
  });
  return `<figure class="chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(label)}">${axes(ticks, y, columns, x, width, height)}${paths.join("")}${columnHits(columns, x, width, height)}</svg>${series.length > 1 ? legend(series, lineSwatch) : ""}</figure>`;
}

/** Stacked bars, one per group, each split into the series' values. */
export function stackedBars({ label, series, groups, width = 640, height = 200 }: { label: string; series: string[]; groups: { label: string; tip: string; values: number[] }[]; width?: number; height?: number }): string {
  const innerW = width - padLeft - padRight, innerH = height - padTop - padBottom;
  const ticks = niceTicks(Math.max(0, ...groups.map(({ values }) => values.reduce((sum, value) => sum + value, 0)))), top = ticks.at(-1)!;
  const slot = innerW / Math.max(groups.length, 1), barWidth = Math.max(slot * 0.72, 1);
  const x = (index: number) => padLeft + slot * (index + 0.5);
  const y = (value: number) => padTop + innerH - (value / top) * innerH;
  const bars = groups.map(({ values, tip }, index) => {
    let base = 0;
    const parts = values.map((value, part) => {
      const rect = value ? `<rect class="bar-${part}" x="${(x(index) - barWidth / 2).toFixed(1)}" y="${y(base + value).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${(y(base) - y(base + value)).toFixed(1)}"/>` : "";
      base += value;
      return rect;
    });
    return `<g class="bar">${parts.join("")}<rect class="hit" x="${(x(index) - slot / 2).toFixed(1)}" y="${padTop}" width="${slot.toFixed(1)}" height="${innerH}"><title>${escapeHtml(tip)}</title></rect></g>`;
  });
  const columns = groups.map(({ label: text }) => ({ label: text, tip: "" }));
  return `<figure class="chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(label)}">${axes(ticks, y, columns, x, width, height)}${bars.join("")}</svg>${legend(series.map((name) => ({ name })), barSwatch)}</figure>`;
}

/** A small trend line for a table row; flat when nothing changed. */
export function sparkline(values: number[], label: string): string {
  const w = 96, h = 20, min = Math.min(...values), max = Math.max(...values), span = max - min;
  // One point would make an invisible polyline.
  if (values.length === 1) return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="${escapeHtml(label)}"><circle cx="${w / 2}" cy="${h / 2}" r="1.6"/></svg>`;
  const points = values.map((value, index) => `${(values.length > 1 ? (index / (values.length - 1)) * w : w / 2).toFixed(1)},${(span ? h - 2 - ((value - min) / span) * (h - 4) : h / 2).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="${escapeHtml(label)}"><polyline points="${points.join(" ")}"/></svg>`;
}
