import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import * as THREE from "../src/vendor/three-r186.js";
import { measuredColours } from "../src/models/colour-palette.js";
import { geographicBuildings } from "../src/models/skyline-geography-data.js";
import { createGeographicBuilding } from "../src/models/skyline-geography.js";
import { compact, escapeHtml, lineChart, niceTicks, sparkline } from "../scripts/metrics/lib/charts.js";
import { checkCommit, historyFile, parseHistory, parseSubject, schemaVersion, serializeHistory, type CommitRecord, type History } from "../scripts/metrics/lib/history.js";
import { mergeHistory, ownerFile, planRun, runIsLive, staleWorktrees, worktreePrefix, type Measurement } from "../scripts/metrics/lib/run.js";
import { classify, summarizeTokei } from "../scripts/metrics/lib/lines.js";
import { buildingId, buildingIds, columnParts, countAudits, parseQueue } from "../scripts/metrics/lib/queue.js";
import { metricsPage, queueChanges, renderMetricsPage, writeMetricsPage } from "../scripts/metrics/page.js";
import { measureGroup, probe } from "../scripts/metrics/probe-buildings.js";

// `bun run metrics` records docs/metrics/history.json from detached checkouts of main, and the
// deployed site's build renders it into /metrics/ (scripts/metrics/page.ts). These cover how a
// checkout is measured, the committed history's shape, and the page drawn from it; the favicon and
// search indexing suites hold the page to every page's rules.
const root = path.resolve(import.meta.dirname, "..");
const history = parseHistory(readFileSync(historyFile, "utf8"));

const lines = (code: number) => ({ source: [1, code, 0, 0], test: [0, 0, 0, 0], docs: [0, 0, 0, 0], drawings: [0, 0, 0, 0], data: [0, 0, 0, 0], modules: { site: [1, code, 0, 0] } }) as CommitRecord["lines"];
function commit(index: number, overrides: Partial<CommitRecord> = {}): CommitRecord {
  return { revision: index.toString(16).padStart(40, "0"), date: `2026-09-${String(10 + index).padStart(2, "0")}T12:00:00-05:00`, pr: index, type: "feat", subject: `change ${index}`, lines: lines(100 * index), buildings: null, colours: null, queue: null, audits: [0, 0], ...overrides };
}
const synthetic = (commits: CommitRecord[]): History => ({ schemaVersion, tokeiVersion: "tokei 15.0.0", names: { a: ["Alpha Tower", "Alpha"], b: ["The Beta Building", "Beta"] }, queueBuildings: { "FID-A-001": ["a"] }, commits });

describe("measuring a checkout", () => {
  test("sorts files into the page's buckets and modules in every layout era", () => {
    expect(classify("./src/models/aon-geographic.ts", "TypeScript")).toEqual({ bucket: "source", module: "models" });
    expect(classify("models/building-kit.js", "JavaScript")).toEqual({ bucket: "source", module: "models" });
    expect(classify("src/skyline-3d.ts", "TypeScript")).toEqual({ bucket: "source", module: "site" });
    expect(classify("viewer.js", "JavaScript")).toEqual({ bucket: "source", module: "site" });
    expect(classify("scripts/build/build-site.ts", "TypeScript")).toEqual({ bucket: "source", module: "scripts" });
    expect(classify("terraform/main.tf", "HCL")).toEqual({ bucket: "source", module: "infrastructure" });
    expect(classify("package.json", "JSON")).toEqual({ bucket: "source", module: "config" });
    expect(classify("tests/building-kit.test.ts", "TypeScript")).toEqual({ bucket: "test" });
    expect(classify("docs/viewer.md", "Markdown")).toEqual({ bucket: "docs" });
    expect(classify("src/skyline.svg", "SVG")).toEqual({ bucket: "drawings" });
    expect(classify("docs/fidelity/river-groups-captures.json", "JSON")).toEqual({ bucket: "data" });
  });

  test("sums tokei's per-file reports into buckets and modules, largest module first", () => {
    const report = (name: string, code: number, comments = 0, blanks = 0) => ({ name, stats: { code, comments, blanks } });
    const summary = summarizeTokei(JSON.stringify({
      TypeScript: { reports: [report("./src/models/kit.ts", 40, 5, 2), report("./src/page.ts", 10), report("./scripts/a.ts", 60), report("./tests/a.test.ts", 30, 1, 1)] },
      Markdown: { reports: [report("./docs/a.md", 0, 12, 3)] },
      Total: { reports: [] },
    }));
    expect(summary.source).toEqual([3, 110, 5, 2]);
    expect(summary.test).toEqual([1, 30, 1, 1]);
    expect(summary.docs).toEqual([1, 0, 12, 3]);
    expect(Object.entries(summary.modules)).toEqual([["scripts", [1, 60, 0, 0]], ["models", [1, 40, 5, 2]], ["site", [1, 10, 0, 0]]]);
  });

  test("counts every triangle, vertex, mesh, material and outline segment a group draws", () => {
    const group = new THREE.Group(), material = new THREE.MeshBasicMaterial();
    group.add(new THREE.Mesh(new THREE.BoxGeometry(), material), new THREE.Mesh(new THREE.BoxGeometry().toNonIndexed(), [material, new THREE.MeshBasicMaterial()]));
    group.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry())));
    expect(measureGroup(group, 12.345)).toEqual([12 + 12, 24 + 36, 2, 2, 12, 12.3]);
  });

  test("measures every registered building as its own model counts its triangles", async () => {
    const { buildings, names, colours } = await probe(root);
    expect(Object.keys(buildings!)).toEqual(geographicBuildings.map(({ id }) => id));
    for (const record of geographicBuildings) {
      const model = createGeographicBuilding(record);
      expect({ id: record.id, triangles: buildings![record.id]![0] }).toEqual({ id: record.id, triangles: model.triangleCount });
      expect(names![record.id]![0]).toBe(record.name);
    }
    // A material whose entry is null stays grey, so only the measured ones count.
    for (const [id, materials] of Object.entries(measuredColours)) {
      expect({ id, measured: colours![id] }).toEqual({ id, measured: Object.values(materials).filter((value) => value !== null).length });
    }
    expect(Object.entries(measuredColours).some(([id, materials]) => colours![id]! < Object.keys(materials).length)).toBe(true);
  });

  test("a checkout from before the geographic registry has no buildings", async () => {
    expect(await probe(path.join(root, "docs"))).toEqual({ buildings: null });
  });

  test("reads the fidelity queue's statuses and the buildings each row names", () => {
    const queue = parseQueue([
      "| ID | Building / registry ID | Opportunity and rationale | Priority | Status | Assessed | Evidence / next action |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "| FID-A-001 | Alpha / `a` | Gap. | High | implemented | 2026-10-04 | Done. |",
      "| FID-COL-001 | Alpha, Beta | Colours. | Medium | **open** | 2026-10-09 | Next. |",
    ].join("\n"));
    expect(queue).toEqual({ "FID-A-001": { status: "implemented", buildings: "Alpha / `a`" }, "FID-COL-001": { status: "open", buildings: "Alpha, Beta" } });
    expect(() => parseQueue("| FID-X-001 | Alpha | Gap. | High | pondering | 2026-10-04 | Next. |")).toThrow("unknown status pondering");
    const names = { a: ["Alpha Tower", "Alpha"], b: ["The Beta Building", "Beta"], s: ["Swissôtel Chicago", "Swissôtel"], c: ["Cross and Shield Tower", "Cross"], n: ["180 North Michigan Avenue", "180 N Michigan"], m: ["Six North Michigan", "Six North"] };
    expect(buildingIds("Alpha / `a`", names)).toEqual(["a"]);
    // Parts split at commas and slashes, never at "and", which names hold; they match without
    // "The" or accents, or as the one building whose name holds all their words.
    expect(buildingIds("Swissotel, Beta Building, Cross and Shield Tower", names)).toEqual(["s", "b", "c"]);
    expect(buildingIds("Alpha Tower / Beta", names)).toEqual(["a", "b"]);
    expect(buildingId("180 North Michigan", names)).toBe("n");
    expect(buildingId("North Michigan", names)).toBeUndefined();
    expect(buildingIds("Render evidence", names)).toEqual([]);
    // A backticked word is an ID only when the registry holds it, not when an object inherits it.
    expect(buildingIds("`constructor`", names)).toEqual([]);
  });

  test("resolves every building each row of the fidelity queue names", async () => {
    const { names } = await probe(root);
    const queue = parseQueue(readFileSync(path.join(root, "docs/building-fidelity.md"), "utf8"));
    expect(Object.keys(queue).length).toBeGreaterThan(40);
    for (const [id, { buildings }] of Object.entries(queue)) {
      const found = buildingIds(buildings, names!);
      // FID-CAP-001 is about render evidence, not a building.
      // A backticked token counts only when it is a registry ID; a row may backtick a file too.
      const coded = [...buildings.matchAll(/`([^`]+)`/g)].map((match) => match[1]!);
      const expected = id === "FID-CAP-001" ? 0 : coded.length ? new Set(coded.filter((token) => Object.hasOwn(names!, token))).size : columnParts(buildings).length;
      expect({ id, buildings, found: found.length }).toEqual({ id, buildings, found: expected });
    }
  });

  test("counts the building reference audits and their dated entries", () => {
    const [audits, entries] = countAudits(path.join(root, "docs"));
    expect(audits).toBeGreaterThan(20);
    expect(entries).toBeGreaterThan(audits);
    expect(countAudits(path.join(root, "missing"))).toEqual([0, 0]);
  });

  test("reads a squash subject's pull request, type and text", () => {
    expect(parseSubject("feat(viewer): add a building menu (#97)")).toEqual({ pr: 97, type: "feat", subject: "add a building menu" });
    expect(parseSubject("fix!: drop the old fit (#12)")).toEqual({ pr: 12, type: "fix", subject: "drop the old fit" });
    expect(parseSubject("Merge pull request #1 from a2f0/fix/docs")).toEqual({ pr: 1, type: null, subject: "Merge pull request #1 from a2f0/fix/docs" });
    expect(parseSubject("initial commit")).toEqual({ pr: null, type: null, subject: "initial commit" });
  });
});

describe("the recorded history", () => {
  test("parses, and names every building and queue item it records", () => {
    expect(history.commits.length).toBeGreaterThan(180);
    for (const { buildings, queue } of history.commits) {
      for (const id of Object.keys(buildings ?? {})) expect(history.names[id]).toBeDefined();
      for (const id of Object.keys(queue ?? {})) expect(history.queueBuildings[id]).toBeDefined();
    }
    for (const ids of Object.values(history.queueBuildings)) for (const id of ids) expect(history.names[id]).toBeDefined();
    const latest = history.commits.findLast(({ buildings }) => buildings)!;
    expect(Object.keys(latest.buildings!).length).toBeGreaterThan(30);
  });

  test("round-trips one record per line, writing every hash as its escape", () => {
    // Written as escapes here too, since the grayscale suite reads a hash before hex digits as a colour.
    const subject = "fix issue \u0023123 and \u0023abc";
    const text = serializeHistory(synthetic([commit(1, { subject }), commit(2)]));
    expect(text).not.toContain("\u0023");
    expect(text.split("\n").filter((line) => line.startsWith("    {"))).toHaveLength(2);
    expect(parseHistory(text).commits[0]!.subject).toBe(subject);
    expect(serializeHistory(parseHistory(text))).toBe(text);
  });

  test("refuses a malformed record and names what to run", () => {
    const broken = (change: (commit: Record<string, unknown>) => void) => {
      const value = JSON.parse(serializeHistory(synthetic([commit(1)])));
      change(value.commits[0]);
      return () => parseHistory(JSON.stringify(value));
    };
    expect(broken((record) => { record["buildings"] = { a: [1, 2, 3] }; })).toThrow("malformed building measure");
    expect(broken((record) => { record["queue"] = { "FID-A-001": "pondering" }; })).toThrow("unknown queue status");
    expect(broken((record) => { record["revision"] = "abc"; })).toThrow("bun run metrics --full");
    // The page reads the day from the date's first ten characters, so a date must be ISO 8601.
    expect(broken((record) => { record["date"] = "December 3, 2026"; })).toThrow("has no ISO 8601 date");
    expect(() => parseHistory(JSON.stringify({ ...synthetic([]), schemaVersion: schemaVersion + 1 }))).toThrow(`not ${schemaVersion}`);
    expect(() => parseHistory(serializeHistory(synthetic([commit(1), commit(1)])))).toThrow("recorded twice");
    expect(() => parseHistory(serializeHistory(synthetic([])))).toThrow("has no commits");
  });
});

describe("a collector run", () => {
  const targets = (...indexes: number[]) => indexes.map((index) => ({ revision: commit(index).revision }));

  test("measures only what the history lacks, or everything with --full or an unreadable history", () => {
    const recorded = serializeHistory(synthetic([commit(1), commit(2)]));
    const plan = planRun(targets(1, 2, 3), recorded, false);
    expect(plan.pending).toEqual(targets(3));
    expect(plan.previous?.commits).toHaveLength(2);
    expect(plan.warning).toBeNull();
    expect(planRun(targets(1, 2, 3), recorded, true)).toEqual({ previous: undefined, pending: targets(1, 2, 3), warning: null });
    expect(planRun(targets(1, 2), null, false).pending).toEqual(targets(1, 2));
    const unreadable = planRun(targets(1, 2), recorded.replace(`"schemaVersion": ${schemaVersion}`, `"schemaVersion": ${schemaVersion + 1}`), false);
    expect(unreadable.pending).toEqual(targets(1, 2));
    expect(unreadable.warning).toBe(`docs/metrics/history.json: has schema ${schemaVersion + 1}, not ${schemaVersion}; measuring every commit.`);
  });

  test("keeps recorded commits, adds measured ones in order, and carries names and queue rows forward", () => {
    const previous = synthetic([commit(1), commit(2)]);
    previous.queueBuildings = { "FID-A-001": ["a"], "FID-B-001": ["b"] };
    const measured = new Map<string, Measurement>([
      [commit(3).revision, { record: commit(3, { subject: "measured" }), names: { c: ["Gamma House", "Gamma"] }, queue: { "FID-B-001": { status: "open", buildings: "Beta, Gamma" } } }],
      [commit(4).revision, { record: commit(4), names: { c: ["Gamma Tower", "Gamma"] }, queue: { "FID-C-001": { status: "ready", buildings: "`c`" } } }],
    ]);
    const history = mergeHistory(targets(2, 3, 4), measured, previous, "tokei 15.1.0");
    // A commit main no longer holds drops out; the rest keep their order.
    expect(history.commits.map(({ pr }) => pr)).toEqual([2, 3, 4]);
    expect(history.commits[0]).toBe(previous.commits[1]!);
    expect(history.commits[1]!.subject).toBe("measured");
    expect(history.tokeiVersion).toBe("tokei 15.1.0");
    // The later commit's names win, and every row resolves against the merged names.
    expect(history.names).toEqual({ a: ["Alpha Tower", "Alpha"], b: ["The Beta Building", "Beta"], c: ["Gamma Tower", "Gamma"] });
    expect(history.queueBuildings).toEqual({ "FID-A-001": ["a"], "FID-B-001": ["b", "c"], "FID-C-001": ["c"] });
    expect(Object.keys(history.names)).toEqual(["a", "b", "c"]);
    expect(serializeHistory(parseHistory(serializeHistory(history)))).toBe(serializeHistory(history));
    expect(() => mergeHistory(targets(5), new Map(), previous, "tokei 15.1.0")).toThrow("neither measured nor recorded");
  });

  test("names the revision whose measurement is malformed", () => {
    const failure = (where: string, problem: string): never => {
      throw new Error(`measuring ${where}: ${problem}`);
    };
    expect(() => checkCommit({ ...commit(1), buildings: { a: [1, 2] } }, 0, failure)).toThrow(`measuring ${commit(1).revision}: holds a malformed building measure`);
    expect(checkCommit(commit(1), 0, failure)).toEqual(commit(1));
  });

  test("finds the checkouts an interrupted run left, and only those", () => {
    const temporary = "/private/var/folders/tmp";
    const stopped = `${temporary}/${worktreePrefix}AbC123`, going = `${temporary}/${worktreePrefix}Live99`;
    const porcelain = [
      "worktree /work/skyline", "HEAD 1", "branch refs/heads/main", "",
      `worktree ${stopped}/checkout`, "HEAD 2", "detached", "",
      `worktree ${going}/checkout`, "HEAD 3", "detached", "",
      `worktree ${temporary}/other-tool/checkout`, "HEAD 4", "detached", "",
      `worktree /elsewhere/${worktreePrefix}x/checkout`, "HEAD 5", "detached", "",
    ].join("\n");
    // A run still going in a sibling worktree keeps its checkout.
    expect(staleWorktrees(porcelain, temporary, (directory) => directory === going)).toEqual([`${stopped}/checkout`]);
  });

  test("tells a live run from its owner file", () => {
    const files: Record<string, string> = { [`/t/a/${ownerFile}`]: "41\n", [`/t/b/${ownerFile}`]: "42\n", [`/t/c/${ownerFile}`]: "not a pid" };
    const read = (file: string) => files[file] ?? null, alive = (pid: number) => pid === 41;
    expect(["/t/a", "/t/b", "/t/c", "/t/d"].map((directory) => runIsLive(directory, read, alive))).toEqual([true, false, false, false]);
  });
});

describe("the metrics page", () => {
  test("renders the committed history the same way every time", () => {
    const page = renderMetricsPage(history);
    expect(renderMetricsPage(parseHistory(serializeHistory(history)))).toBe(page);
    for (const id of ["buildings", "fidelity", "codebase", "pull-requests"]) expect(page).toContain(`<section id="${id}">`);
    const latest = history.commits.at(-1)!;
    expect(page).toContain(`https://github.com/a2f0/skyline/pull/${latest.pr}`);
    const mapped = history.commits.findLast(({ buildings }) => buildings)!;
    for (const id of Object.keys(mapped.buildings!)) expect(page).toContain(escapeHtml(history.names[id]![0]!));
  });

  test("draws a history without buildings or a queue, and escapes what commits wrote", () => {
    const page = renderMetricsPage(synthetic([commit(1, { pr: null, type: null, subject: "initial <commit>" }), commit(2)]));
    expect(page).toContain("No commit has mapped buildings yet.");
    expect(page).toContain("initial &lt;commit&gt;");
    expect(page).not.toContain("initial <commit>");
  });

  test("follows buildings and queue items from commit to commit", () => {
    const page = renderMetricsPage(synthetic([
      commit(1),
      commit(2, { buildings: { a: [100, 300, 2, 2, 10, 50] }, queue: { "FID-A-001": "open" }, colours: { a: 1 } }),
      commit(3, { buildings: { a: [160, 480, 3, 2, 12, 50], b: [40, 120, 1, 1, 4, 20] }, queue: { "FID-A-001": "implemented" }, colours: { a: 2, b: 0 } }),
      commit(4, { buildings: { a: [160, 480, 3, 2, 12, 50] }, queue: { "FID-A-001": "implemented" }, colours: { a: 2 } }),
    ]));
    expect(page).toContain("Alpha Tower");
    expect(page).toContain("+100");
    // Each recent row compares its commit with the one before: triangles, then source and test lines.
    expect(page).toContain("feat: change 4</td><td>−40</td><td>+100</td><td>0</td>");
    expect(page).toContain("feat: change 3</td><td>+100</td><td>+100</td><td>0</td>");
    expect(page).toContain("feat: change 2</td><td></td><td>+100</td><td>0</td>");
    // Removing a building changes the geometry too, and names it.
    expect(page).toMatch(/−40<\/td><td class="text">Beta<\/td>/);
    expect(page).toContain("FID-A-001 open → implemented");
    expect(queueChanges(null, { "FID-A-001": "open" })).toEqual(["queue opened with 1 items"]);
    expect(queueChanges({ "FID-A-001": "open", "FID-B-001": "open" }, { "FID-A-001": "open", "FID-C-001": "ready" })).toEqual(["FID-C-001 added as ready", "FID-B-001 removed"]);
    // Only an item's own entry counts, never a key every object inherits.
    expect(queueChanges({ "FID-A-001": "open" }, { "FID-A-001": "open", constructor: "open" } as Record<string, "open">)).toEqual(["constructor added as open"]);
  });

  test("writes the page into a site directory as metrics/index.html", async () => {
    const site = await mkdtemp(path.join(os.tmpdir(), "skyline-metrics-"));
    try {
      await writeMetricsPage(site);
      expect(await readFile(path.join(site, metricsPage), "utf8")).toBe(renderMetricsPage(history));
    } finally {
      await rm(site, { recursive: true, force: true });
    }
  });

  test("draws a one-commit trend as a point", () => {
    expect(sparkline([5], "one")).toContain("<circle");
    expect(sparkline([5, 6], "two")).toContain("<polyline");
  });

  test("draws chart gaps as breaks and isolated values as dots", () => {
    const columns = [0, 1, 2, 3, 4].map((index) => ({ label: "", tip: `column ${index}` }));
    const chart = lineChart({ label: "gaps", series: [{ name: "a", values: [1, 2, null, 3, null] }, { name: "b", values: [null, null, null, null, null] }], columns });
    expect(chart.match(/<path class="line/g)).toHaveLength(1);
    expect(chart.match(/<circle class="dot/g)).toHaveLength(1);
    expect(chart).not.toContain('d=""');
  });

  test("leaves a gap, not a zero, where a later commit mapped no buildings", () => {
    const measure: [number, number, number, number, number, number] = [100, 300, 2, 1, 8, 40];
    const page = renderMetricsPage(synthetic([commit(1, { buildings: { a: measure } }), commit(2), commit(3, { buildings: { a: measure } })]));
    expect(page).toContain("No buildings mapped");
    expect(page).not.toContain("null buildings");
    // Nor does the scene's return after the gap count as a geometry change.
    expect(page).toContain("No commit has changed the scene's triangles yet.");
    // Leaving the registry and returning unchanged is no change: one, when the building arrived.
    expect(page).toMatch(/<code>a<\/code><\/small><\/th>(?:<td>[^<]*<\/td>){8}<td>1<\/td>/);
    // The headline figures come from the latest commit that mapped buildings, as the table's do.
    const unmapped = renderMetricsPage(synthetic([commit(1, { buildings: { a: measure }, colours: { a: 3 }, queue: { "FID-A-001": "implemented" } }), commit(2)]));
    expect(unmapped).toContain('<span class="kpi-label">Mapped buildings</span><span class="kpi-value">1</span>');
    expect(unmapped).toContain('<span class="kpi-label">Scene triangles</span><span class="kpi-value">100</span>');
    expect(unmapped).toContain('<span class="kpi-label">Measured colours</span><span class="kpi-value">3</span>');
    expect(unmapped).toContain('<span class="kpi-label">Fidelity items</span><span class="kpi-value">1 done</span>');
    expect(unmapped).toContain("Today 1 items are implemented");
  });

  test("labels axes with round numbers", () => {
    expect(niceTicks(1_010_818)).toEqual([0, 500_000, 1_000_000, 1_500_000]);
    expect(niceTicks(34)).toEqual([0, 10, 20, 30, 40]);
    expect(niceTicks(0)).toEqual([0, 1]);
    expect([compact(1_010_818), compact(14_252), compact(42), compact(2.5)]).toEqual(["1.01M", "14.3k", "42", "2.5"]);
  });
});
