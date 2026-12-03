// Renders the metrics page the deployed site serves at /metrics/ from docs/metrics/history.json:
// the mapped buildings' geometry, the fidelity queue and its evidence, the code base, and the pull
// requests that moved them, at every commit on main the history holds. `build-site.ts` writes it
// into dist/ for the deployed site only, as it does the favicons, so the package's viewer assets
// leave it out. The page is static HTML and inline SVG rendered from the committed history alone,
// so building it twice from one commit gives the same bytes, which deploy verification compares.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { compact, escapeHtml, formatNumber, formatSigned, lineChart, sparkline, stackedBars, type Column } from "./lib/charts.js";
import { historyFile, parseHistory, type BuildingMeasure, type CommitRecord, type History } from "./lib/history.js";
import type { Status } from "./lib/queue.js";

export const metricsPage = "metrics/index.html";
const repository = "https://github.com/a2f0/skyline";
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const outstanding: Status[] = ["open", "researching", "ready", "blocked"];
const typeGroups = ["feat", "fix", "refactor", "other"] as const;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const day = (commit: CommitRecord) => commit.date.slice(0, 10);
const same = (left: BuildingMeasure, right: BuildingMeasure) => left.every((value, index) => value === right[index]);

function formatDay(date: string, withYear = false): string {
  const [year, month, dayOfMonth] = date.split("-").map(Number);
  return `${months[month! - 1]} ${dayOfMonth}${withYear ? `, ${year}` : ""}`;
}

function weekStart(date: string): string {
  const time = Date.parse(`${date}T00:00:00Z`), weekday = (new Date(time).getUTCDay() + 6) % 7;
  return new Date(time - weekday * 86_400_000).toISOString().slice(0, 10);
}

const reference = (commit: CommitRecord) => commit.pr ? `PR ${commit.pr}` : commit.revision.slice(0, 7);
const link = (commit: CommitRecord) => commit.pr
  ? `<a href="${repository}/pull/${commit.pr}">#${commit.pr}</a>`
  : `<a href="${repository}/commit/${commit.revision}"><code>${commit.revision.slice(0, 7)}</code></a>`;
const heading = (commit: CommitRecord) => `${commit.type ? `${commit.type}: ` : ""}${commit.subject}`;

/** A map's own entry for a key, never one every object inherits. */
const own = <T>(map: Record<string, T>, key: string): T | undefined => Object.hasOwn(map, key) ? map[key] : undefined;

/** The display name a table uses: the building's short name when it has one. */
function shortName(history: History, id: string): string {
  const names = own(history.names, id);
  return names?.[1] ?? names?.[0] ?? id;
}

interface Derived {
  commits: CommitRecord[];
  scene: (number | null)[];
  buildingCount: (number | null)[];
  latest: CommitRecord;
}

function derive(history: History): Derived {
  const { commits } = history;
  return {
    commits,
    scene: commits.map(({ buildings }) => buildings ? sum(Object.values(buildings).map(([triangles]) => triangles)) : null),
    buildingCount: commits.map(({ buildings }) => buildings ? Object.keys(buildings).length : null),
    latest: commits.at(-1)!,
  };
}

/** Axis labels at each commit that starts a new week, and a tooltip per commit. */
function columns(commits: CommitRecord[], detail: (commit: CommitRecord, index: number) => string[]): Column[] {
  const lastYear = day(commits.at(-1)!).slice(0, 4);
  return commits.map((commit, index) => {
    const previous = commits[index - 1];
    const label = !previous || weekStart(day(previous)) !== weekStart(day(commit)) ? formatDay(day(commit), day(commit).slice(0, 4) !== lastYear) : "";
    return { label, tip: [`${day(commit)} · ${reference(commit)}`, heading(commit), ...detail(commit, index)].join("\n") };
  });
}

function queueCounts(queue: Record<string, Status> | null) {
  if (!queue) return null;
  const statuses = Object.values(queue);
  return { implemented: statuses.filter((status) => status === "implemented").length, outstanding: statuses.filter((status) => outstanding.includes(status)).length, withdrawn: statuses.filter((status) => status === "withdrawn").length };
}

/** What a commit changed in the fidelity queue, one line per item. */
export function queueChanges(before: Record<string, Status> | null, after: Record<string, Status> | null): string[] {
  if (!after) return [];
  if (!before) return [`queue opened with ${Object.keys(after).length} items`];
  const changes = Object.entries(after).flatMap(([id, status]) => {
    const was = Object.hasOwn(before, id) ? before[id] : undefined;
    return was === status ? [] : [was ? `${id} ${was} → ${status}` : `${id} added as ${status}`];
  });
  return [...changes, ...Object.keys(before).filter((id) => !Object.hasOwn(after, id)).map((id) => `${id} removed`)];
}

function kpi(label: string, value: string, note = ""): string {
  return `<div class="kpi"><span class="kpi-label">${escapeHtml(label)}</span><span class="kpi-value">${value}</span>${note ? `<span class="kpi-note">${note}</span>` : ""}</div>`;
}

function buildingsSection(history: History, { commits, scene, buildingCount }: Derived): string {
  const start = scene.findIndex((value) => value !== null);
  if (start < 0) return `<section id="buildings"><h2>Buildings</h2><p>No commit has mapped buildings yet.</p></section>`;
  const span = commits.slice(start);
  // A commit after the registry's arrival that mapped no buildings leaves a gap, not a zero.
  const meshes = span.map(({ buildings }) => buildings ? sum(Object.values(buildings).map(([, , count]) => count)) : null);
  const triangleColumns = columns(span, (_, index) => {
    const triangles = scene[start + index], meshCount = meshes[index];
    return triangles === null || triangles === undefined || meshCount === null || meshCount === undefined ? ["No buildings mapped"] : [`${formatNumber(triangles)} triangles in ${buildingCount[start + index]} buildings`, `${formatNumber(meshCount)} meshes`];
  });
  const charts = [
    `<div><h3>Scene triangles</h3>${lineChart({ label: "Triangles across every mapped building, per commit", series: [{ name: "Triangles", values: scene.slice(start) }], columns: triangleColumns })}</div>`,
    `<div><h3>Mapped buildings and meshes</h3>${lineChart({ label: "Mapped buildings and their meshes, per commit", series: [{ name: "Meshes", values: meshes }, { name: "Buildings", values: buildingCount.slice(start) }], columns: triangleColumns })}</div>`,
  ];

  // The latest commit that mapped buildings: the table's and the paragraph's numbers come from it.
  const current = commits.findLast(({ buildings }) => buildings !== null)!;
  const queue = current.queue ?? {}, total = sum(Object.values(current.buildings!).map(([triangles]) => triangles));
  const rows = Object.entries(current.buildings!).sort(([, left], [, right]) => right[0] - left[0]).map(([id, measure]) => {
    const trend: number[] = [];
    let first: CommitRecord | undefined, last: CommitRecord | undefined, previous: BuildingMeasure | undefined, changes = 0;
    for (const commit of commits) {
      const value = commit.buildings?.[id];
      // A building that leaves the registry and returns unchanged has not changed.
      if (!value) continue;
      trend.push(value[0]);
      if (!previous || !same(value, previous)) {
        first ??= commit;
        last = commit;
        changes++;
      }
      previous = value;
    }
    const items = Object.entries(queue).filter(([item]) => own(history.queueBuildings, item)?.includes(id));
    const done = items.filter(([, status]) => status === "implemented").length, open = items.filter(([, status]) => outstanding.includes(status)).length;
    const [triangles, , meshCount, materials, segments, height] = measure;
    const name = own(history.names, id)?.[0] ?? id;
    return `<tr><th scope="row">${escapeHtml(name)}<small><code>${escapeHtml(id)}</code></small></th>`
      + `<td>${formatNumber(triangles)}</td><td>${(total ? triangles / total * 100 : 0).toFixed(1)}%</td><td>${formatNumber(meshCount)}</td><td>${formatNumber(materials)}</td><td>${formatNumber(segments)}</td><td>${height.toFixed(1)}</td>`
      + `<td>${formatNumber(current.colours?.[id] ?? 0)}</td><td>${done} / ${open}</td><td>${changes}</td><td>${first ? link(first) : ""}</td><td>${last ? `${link(last)} <small>${formatDay(day(last))}</small>` : ""}</td>`
      + `<td>${sparkline(trend, `${name}: ${formatNumber(trend[0]!)} to ${formatNumber(triangles)} triangles`)}</td></tr>`;
  });
  return `<section id="buildings"><h2>Buildings</h2>
<p>Every building in the geographic registry, built by its own revision's models in a detached checkout of each commit, from the registry's arrival in ${link(commits[start]!)} on. Triangles and meshes are what the 3D skyline draws; outline segments are its silhouette edges. As of ${link(current)}, ${rows.length} buildings make ${formatNumber(total)} triangles.</p>
<div class="charts">${charts.join("")}</div>
<h3>Each building at ${link(current)}</h3>
<div class="table"><table><thead><tr><th scope="col">Building</th><th scope="col">Triangles</th><th scope="col">Share</th><th scope="col">Meshes</th><th scope="col">Materials</th><th scope="col">Outline segments</th><th scope="col">Height (m)</th><th scope="col">Measured colours</th><th scope="col">Fidelity done / open</th><th scope="col">Changes</th><th scope="col">Added</th><th scope="col">Last changed</th><th scope="col">Triangles over time</th></tr></thead>
<tbody>${rows.join("\n")}</tbody></table></div>
<p class="note">Changes counts the commits that changed a building's measure, its arrival included. Fidelity counts the queue's items naming the building: implemented, then open, researching, ready or blocked. Measured colours counts the colour trial's materials measured from photographs.</p></section>`;
}

function fidelitySection({ commits }: Derived): string {
  const start = commits.findIndex(({ queue }) => queue !== null);
  const audits = commits.findIndex(({ audits: [count] }) => count > 0);
  const starts = [start, audits].filter((index) => index >= 0);
  if (!starts.length) return `<section id="fidelity"><h2>Fidelity</h2><p>No commit has a fidelity queue or reference audits yet.</p></section>`;
  const from = Math.min(...starts);
  const span = commits.slice(from);
  const counts = span.map(({ queue }) => queueCounts(queue));
  const colourSpan = span.map(({ colours }) => colours ? { materials: sum(Object.values(colours)), buildings: Object.values(colours).filter((count) => count > 0).length } : null);
  const queueColumns = columns(span, (_, index) => {
    const count = counts[index];
    return count ? [`${count.implemented} implemented, ${count.outstanding} outstanding, ${count.withdrawn} withdrawn`] : ["no fidelity queue yet"];
  });
  const evidenceColumns = columns(span, ({ audits: [count, entries] }, index) => {
    const colour = colourSpan[index];
    return [`${count} reference audits, ${entries} dated entries`, colour ? `${colour.materials} measured colours in ${colour.buildings} buildings` : "no colour trial yet"];
  });
  const changes = commits.flatMap((commit, index) => {
    const lines = queueChanges(commits[index - 1]?.queue ?? null, commit.queue);
    return lines.length ? [{ commit, lines }] : [];
  }).slice(-12).reverse();
  const latest = queueCounts(commits.findLast(({ queue }) => queue !== null)?.queue ?? null);
  return `<section id="fidelity"><h2>Fidelity</h2>
<p>The <a href="${repository}/blob/main/docs/building-fidelity.md">fidelity queue</a> records each known gap between a model and its evidence, and each pass that closed one; the reference audits in <code>docs/</code> hold the evidence, one dated entry per pass. ${latest ? `Today ${latest.implemented} items are implemented and ${latest.outstanding} are outstanding.` : ""}</p>
<div class="charts">
<div><h3>Fidelity queue</h3>${lineChart({ label: "Fidelity queue items by status, per commit", series: [{ name: "Implemented", values: counts.map((count) => count?.implemented ?? null) }, { name: "Outstanding", values: counts.map((count) => count?.outstanding ?? null) }, { name: "Withdrawn", values: counts.map((count) => count?.withdrawn ?? null) }], columns: queueColumns })}</div>
<div><h3>Evidence</h3>${lineChart({ label: "Dated audit entries and reference audits, per commit", series: [{ name: "Dated audit entries", values: span.map(({ audits: [, entries] }) => entries) }, { name: "Reference audits", values: span.map(({ audits: [count] }) => count) }], columns: evidenceColumns })}</div>
<div><h3>Colour trial</h3>${lineChart({ label: "Materials the colour trial measured, and the buildings they cover, per commit", series: [{ name: "Measured materials", values: colourSpan.map((colour) => colour?.materials ?? null) }, { name: "Buildings with measured colours", values: colourSpan.map((colour) => colour?.buildings ?? null) }], columns: evidenceColumns })}</div>
</div>
<h3>Recent queue changes</h3>
<div class="table"><table><thead><tr><th scope="col">Commit</th><th scope="col">Date</th><th scope="col" class="text">Subject</th><th scope="col" class="text">Queue changes</th></tr></thead>
<tbody>${changes.map(({ commit, lines }) => `<tr><td>${link(commit)}</td><td>${formatDay(day(commit))}</td><td class="text">${escapeHtml(heading(commit))}</td><td class="text">${lines.map(escapeHtml).join("<br>")}</td></tr>`).join("\n")}</tbody></table></div></section>`;
}

function codebaseSection({ commits, latest }: Derived): string {
  const prose = ({ lines: { docs } }: CommitRecord) => docs[1] + docs[2];
  const codeColumns = columns(commits, ({ lines }, index) => [`${formatNumber(lines.source[1])} source, ${formatNumber(lines.test[1])} test, ${formatNumber(prose(commits[index]!))} documentation lines`]);
  const lastDay = Date.parse(latest.date), month = commits.findLast((commit) => Date.parse(commit.date) <= lastDay - 30 * 86_400_000) ?? commits[0]!;
  const row = (name: string, now: [number, number, number, number], then: [number, number, number, number] | undefined, prose = false) => {
    const lines = prose ? now[1] + now[2] : now[1], before = then ? (prose ? then[1] + then[2] : then[1]) : 0;
    return `<tr><th scope="row">${escapeHtml(name)}</th><td>${formatNumber(now[0])}</td><td>${formatNumber(lines)}</td><td>${prose ? "" : formatNumber(now[2])}</td><td>${formatSigned(lines - before)}</td></tr>`;
  };
  const rows = [
    ...Object.entries(latest.lines.modules).map(([name, count]) => row(`Source: ${name}`, count, month.lines.modules[name])),
    row("Tests", latest.lines.test, month.lines.test),
    row("Documentation (prose lines)", latest.lines.docs, month.lines.docs, true),
    row("Drawings (SVG)", latest.lines.drawings, month.lines.drawings),
    row("Recorded data (JSON under docs/)", latest.lines.data, month.lines.data),
  ];
  return `<section id="codebase"><h2>Code base</h2>
<p>Lines counted by <code>tokei</code> at each commit, leaving out the vendored Three.js bundle. Source is everything outside <code>tests/</code> and <code>docs/</code>, split into the modules the development guide names; documentation counts Markdown's prose lines.</p>
<div class="charts wide"><div><h3>Lines of code</h3>${lineChart({ label: "Source, test and documentation lines, per commit", series: [{ name: "Source", values: commits.map(({ lines }) => lines.source[1]) }, { name: "Tests", values: commits.map(({ lines }) => lines.test[1]) }, { name: "Documentation", values: commits.map(prose) }], columns: codeColumns, width: 1000, height: 260 })}</div></div>
<div class="table"><table><thead><tr><th scope="col">At ${link(latest)}</th><th scope="col">Files</th><th scope="col">Lines</th><th scope="col">Comments</th><th scope="col">Since ${formatDay(day(month))}</th></tr></thead>
<tbody>${rows.join("\n")}</tbody></table></div></section>`;
}

function pullRequestsSection(history: History, { commits, scene, latest }: Derived): string {
  const group = (type: string | null) => (typeGroups as readonly string[]).includes(type ?? "") ? type! : "other";
  const weeks: string[] = [];
  const last = Date.parse(weekStart(day(latest))), first = Date.parse(weekStart(day(commits.find(({ pr }) => pr !== null) ?? latest)));
  for (let week = Math.max(first, last - 25 * 7 * 86_400_000); week <= last; week += 7 * 86_400_000) weeks.push(new Date(week).toISOString().slice(0, 10));
  const allGroups = weeks.map((week) => {
    const merged = commits.filter((commit) => commit.pr !== null && weekStart(day(commit)) === week);
    const values = typeGroups.map((type) => merged.filter((commit) => group(commit.type) === type).length);
    return { label: formatDay(week), values, tip: `Week of ${formatDay(week, true)}: ${merged.length} pull requests\n${typeGroups.map((type, index) => `${type}: ${values[index]}`).join(", ")}` };
  });
  // Weeks before the first merge in the window would only pad the chart.
  const groups = allGroups.slice(Math.max(0, allGroups.findIndex(({ values }) => sum(values) > 0)));

  const changed = (index: number) => {
    const before = commits[index - 1]?.buildings ?? {}, after = commits[index]!.buildings ?? {};
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((id) => before[id]?.[0] !== after[id]?.[0]);
  };
  const named = (ids: string[]) => ids.length > 3 ? `${ids.slice(0, 3).map((id) => shortName(history, id)).join(", ")} and ${ids.length - 3} more` : ids.map((id) => shortName(history, id)).join(", ");
  // Measured only between two commits that both mapped buildings, as the recent table's deltas are.
  const geometry = scene.flatMap((value, index) => {
    const before = index ? scene[index - 1] : null;
    return value === null || before === null || before === undefined ? [] : [{ index, delta: value - before }];
  })
    .filter(({ delta }) => delta !== 0).sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta) || left.index - right.index).slice(0, 12);
  // The change from the commit before `index` to it, reading each by its position.
  const delta = (index: number, read: (at: number) => number | null) => {
    const after = read(index), before = index ? read(index - 1) : null;
    return after === null || before === null ? "" : formatSigned(after - before);
  };
  const recent = commits.map((commit, index) => ({ commit, index })).slice(-15).reverse();
  const merged = commits.filter(({ pr }) => pr !== null).length;
  return `<section id="pull-requests"><h2>Pull requests</h2>
<p>Every commit on main is a squash-merged pull request, ${merged} so far, and the history measures each one. The chart shows up to the last 26 weeks. Conventional types group the merges; other holds docs, chore, test and the rest.</p>
<div class="charts wide"><div><h3>Merged per week</h3>${stackedBars({ label: "Pull requests merged per week, by type", series: [...typeGroups], groups, width: 1000, height: 220 })}</div></div>
<h3>Largest geometry changes</h3>
${geometry.length ? `<div class="table"><table><thead><tr><th scope="col">Commit</th><th scope="col">Date</th><th scope="col" class="text">Subject</th><th scope="col">Triangles</th><th scope="col" class="text">Buildings changed</th></tr></thead>
<tbody>${geometry.map(({ index, delta: change }) => `<tr><td>${link(commits[index]!)}</td><td>${formatDay(day(commits[index]!))}</td><td class="text">${escapeHtml(heading(commits[index]!))}</td><td>${formatSigned(change)}</td><td class="text">${escapeHtml(named(changed(index)))}</td></tr>`).join("\n")}</tbody></table></div>` : `<p>No commit has changed the scene's triangles yet.</p>`}
<h3>Recent pull requests</h3>
<div class="table"><table><thead><tr><th scope="col">Commit</th><th scope="col">Date</th><th scope="col" class="text">Subject</th><th scope="col">Triangles</th><th scope="col">Source lines</th><th scope="col">Test lines</th><th scope="col">Queue changes</th></tr></thead>
<tbody>${recent.map(({ commit, index }) => `<tr><td>${link(commit)}</td><td>${formatDay(day(commit))}</td><td class="text">${escapeHtml(heading(commit))}</td><td>${delta(index, (at) => scene[at] ?? null)}</td><td>${delta(index, (at) => commits[at]!.lines.source[1])}</td><td>${delta(index, (at) => commits[at]!.lines.test[1])}</td><td>${queueChanges(commits[index - 1]?.queue ?? null, commit.queue).length || ""}</td></tr>`).join("\n")}</tbody></table></div></section>`;
}

const styles = `:root{color-scheme:light dark;--bg:#f4f4f4;--surface:#ffffff;--ink:#141414;--ink-2:#4b4b4b;--ink-3:#6e6e6e;--line:#d9d9d9;--hover:#e6e6e6;--tone-0:#141414;--tone-1:#555555;--tone-2:#8a8a8a;--tone-3:#b0b0b0;--bar-0:#2a2a2a;--bar-1:#6a6a6a;--bar-2:#a3a3a3;--bar-3:#cdcdcd}
@media (prefers-color-scheme:dark){:root{--bg:#0d0d0d;--surface:#171717;--ink:#ececec;--ink-2:#b4b4b4;--ink-3:#8c8c8c;--line:#333333;--hover:#262626;--tone-0:#f2f2f2;--tone-1:#b8b8b8;--tone-2:#828282;--tone-3:#5c5c5c;--bar-0:#e6e6e6;--bar-1:#a8a8a8;--bar-2:#6e6e6e;--bar-3:#444444}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.55 system-ui,sans-serif}
a{color:inherit;text-underline-offset:2px}
code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
header,main{max-width:1180px;margin:0 auto;padding:0 20px}
header{padding-top:28px}
header p{color:var(--ink-2);max-width:78ch}
h1,h2{font-family:Georgia,"Times New Roman",serif;font-weight:400;letter-spacing:-.01em}
h1{font-size:clamp(28px,3.4vw,40px);margin:8px 0 4px}
h2{font-size:26px;margin:40px 0 6px;padding-top:12px;border-top:1px solid var(--line)}
h3{font-size:14px;font-weight:600;margin:18px 0 6px}
nav{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;margin:14px 0 4px}
section>p{color:var(--ink-2);max-width:86ch}
.back{font-size:13px;color:var(--ink-2)}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:18px 0 8px}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column}
.kpi-label{font-size:12px;color:var(--ink-3)}
.kpi-value{font-size:22px;font-variant-numeric:tabular-nums}
.kpi-note{font-size:12px;color:var(--ink-2)}
.charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:14px}
.charts>div{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:4px 12px 8px}
.chart{margin:0}
.chart svg{display:block;width:100%;height:auto}
.grid{stroke:var(--line);stroke-width:1}
.tick{fill:var(--ink-3);font-size:10px;font-family:ui-monospace,monospace}
.line{fill:none;stroke-width:1.8;stroke-linejoin:round}
.tone-0{stroke:var(--tone-0)}.tone-1{stroke:var(--tone-1)}.tone-2{stroke:var(--tone-2)}.tone-3{stroke:var(--tone-3)}
.dot{stroke:none}.dot.tone-0{fill:var(--tone-0)}.dot.tone-1{fill:var(--tone-1)}.dot.tone-2{fill:var(--tone-2)}.dot.tone-3{fill:var(--tone-3)}
.bar-0{fill:var(--bar-0)}.bar-1{fill:var(--bar-1)}.bar-2{fill:var(--bar-2)}.bar-3{fill:var(--bar-3)}
.hit{fill:transparent}.hit:hover{fill:var(--hover);fill-opacity:.5}
.legend{display:flex;flex-wrap:wrap;gap:14px;list-style:none;margin:4px 0 0;padding:0;font-size:12px;color:var(--ink-2)}
.legend svg{width:24px;height:10px;margin-right:6px;vertical-align:middle}
.legend line{stroke-width:2.4}
.table{overflow-x:auto;margin:6px 0 4px;border:1px solid var(--line);border-radius:8px;background:var(--surface)}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{padding:6px 10px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
thead th{font-size:12px;font-weight:600;color:var(--ink-3)}
th:first-child,td:first-child,tbody th{text-align:left}
th.text,td.text{text-align:left}
td.text{white-space:normal;min-width:240px}
tbody th small{display:block;color:var(--ink-3);font-weight:400}
td small{color:var(--ink-3)}
tbody tr:last-child>*{border-bottom:0}
.spark{width:96px;height:20px;vertical-align:middle}
.spark polyline{fill:none;stroke:var(--ink-2);stroke-width:1.4}.spark circle{fill:var(--ink-2)}
.note{font-size:12px}
footer{max-width:1180px;margin:40px auto 32px;padding:0 20px;font-size:12px;color:var(--ink-3)}`;

export function renderMetricsPage(history: History): string {
  const derived = derive(history), { latest, scene, buildingCount } = derived;
  const counts = queueCounts(history.commits.findLast(({ queue }) => queue !== null)?.queue ?? null);
  const merged = history.commits.filter(({ pr }) => pr !== null).length;
  // Like the Buildings section, the figures come from the latest commit that measured them.
  const mappedBuildings = buildingCount.findLast((count) => count !== null) ?? 0, triangles = scene.findLast((count) => count !== null) ?? 0;
  const measured = history.commits.findLast(({ colours }) => colours !== null)?.colours ?? null;
  const colours = measured ? sum(Object.values(measured)) : 0;
  const kpis = [
    kpi("Mapped buildings", formatNumber(mappedBuildings)),
    kpi("Scene triangles", compact(triangles), formatNumber(triangles)),
    kpi("Fidelity items", counts ? `${counts.implemented} done` : "none", counts ? `${counts.outstanding} outstanding` : ""),
    kpi("Measured colours", formatNumber(colours), `in ${measured ? Object.values(measured).filter((count) => count > 0).length : 0} buildings`),
    kpi("Source lines", compact(latest.lines.source[1]), `${compact(latest.lines.test[1])} test lines`),
    kpi("Pull requests", formatNumber(merged), `latest ${link(latest)}`),
  ];
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <meta name="description" content="How Skyline's mapped buildings, fidelity evidence and code have grown, commit by commit." />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <title>Metrics — Chicago Skyline</title>
    <style>${styles}</style>
  </head>
  <body>
    <header>
      <a class="back" href="/">← Chicago Skyline</a>
      <h1>Skyline metrics</h1>
      <p>How the 3D skyline's buildings, their fidelity evidence and the code behind them have grown, measured at each of the ${formatNumber(history.commits.length)} commits on main, through ${link(latest)} on ${formatDay(day(latest), true)}. Hover a chart for each commit's numbers. <a href="${repository}/blob/main/docs/metrics.md">How these are measured</a>.</p>
      <nav aria-label="Sections"><a href="#buildings">Buildings</a><a href="#fidelity">Fidelity</a><a href="#codebase">Code base</a><a href="#pull-requests">Pull requests</a></nav>
      <div class="kpis">${kpis.join("")}</div>
    </header>
    <main>
${buildingsSection(history, derived)}
${fidelitySection(derived)}
${codebaseSection(derived)}
${pullRequestsSection(history, derived)}
    </main>
    <footer>Measured with ${escapeHtml(history.tokeiVersion.split(" compiled")[0]!)} and each commit's own models. Data: <a href="${repository}/blob/main/docs/metrics/history.json"><code>docs/metrics/history.json</code></a>.</footer>
  </body>
</html>
`;
}

export async function readHistory(file = historyFile): Promise<History> {
  return parseHistory(await readFile(file, "utf8"));
}

/** Writes the page into a site directory, as `metrics/index.html`. */
export async function writeMetricsPage(destination: string): Promise<void> {
  const target = path.join(destination, metricsPage);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, renderMetricsPage(await readHistory()));
}
