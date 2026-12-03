// Sorts `tokei --output json --files` output for one checkout into the metrics page's line counts,
// following tearleads' packages/metrics/src/tokeiParser.ts. Tests are everything under tests/;
// Markdown is prose (tokei counts it as comments); SVG is the traced drawings; JSON under docs/
// is recorded evidence, such as fidelity captures and this history. The vendored Three.js bundle
// is not Skyline's code, and the collector leaves it out of the scan. Source lines are further
// split into the modules the development guide's layout names, whichever era's paths a revision
// used: sources sat at the root, models in `models/`, until pull request 101 moved them into `src/`.

/** [files, code, comments, blanks]. */
export type LineCount = [number, number, number, number];

export interface LineSummary {
  source: LineCount;
  test: LineCount;
  docs: LineCount;
  drawings: LineCount;
  data: LineCount;
  /** Source lines per module: models, site, scripts, infrastructure, config. */
  modules: Record<string, LineCount>;
}

export const bucketNames = ["source", "test", "docs", "drawings", "data"] as const;
export type Bucket = (typeof bucketNames)[number];

/** Where a file's lines count, and for source, in which module. */
export function classify(file: string, language: string): { bucket: Bucket; module?: string } {
  const relative = file.replaceAll("\\", "/").replace(/^\.\//, "");
  if (relative.startsWith("tests/") || /\.test\.[jt]s$/.test(relative)) return { bucket: "test" };
  if (language === "Markdown") return { bucket: "docs" };
  if (language === "SVG") return { bucket: "drawings" };
  if (relative.startsWith("docs/")) return { bucket: "data" };
  const [first, second] = relative.split("/");
  if (first === "models" || (first === "src" && second === "models")) return { bucket: "source", module: "models" };
  if (first === "src") return { bucket: "source", module: "site" };
  if (first === "scripts") return { bucket: "source", module: "scripts" };
  if (first === "terraform") return { bucket: "source", module: "infrastructure" };
  if (second === undefined && /\.(?:html|css|[jt]s)$/.test(relative)) return { bucket: "source", module: "site" };
  return { bucket: "source", module: "config" };
}

const empty = (): LineCount => [0, 0, 0, 0];
function add(total: LineCount, files: number, code: number, comments: number, blanks: number) {
  total[0] += files;
  total[1] += code;
  total[2] += comments;
  total[3] += blanks;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const count = (stats: Record<string, unknown>, key: string) => {
  const value = stats[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
};

export function summarizeTokei(json: string): LineSummary {
  const parsed: unknown = JSON.parse(json);
  if (!isRecord(parsed)) throw new Error("tokei's JSON output is not an object.");
  const summary: LineSummary = { source: empty(), test: empty(), docs: empty(), drawings: empty(), data: empty(), modules: {} };
  for (const [language, entry] of Object.entries(parsed)) {
    if (language === "Total" || !isRecord(entry) || !Array.isArray(entry["reports"])) continue;
    for (const report of entry["reports"]) {
      if (!isRecord(report) || typeof report["name"] !== "string" || !isRecord(report["stats"])) continue;
      const stats = report["stats"], { bucket, module } = classify(report["name"], language);
      const lines = [1, count(stats, "code"), count(stats, "comments"), count(stats, "blanks")] as const;
      add(summary[bucket], ...lines);
      if (module) add(summary.modules[module] ??= empty(), ...lines);
    }
  }
  summary.modules = Object.fromEntries(Object.entries(summary.modules).sort(([a, left], [b, right]) => right[1] - left[1] || a.localeCompare(b)));
  return summary;
}
