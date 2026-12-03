// The metrics history, docs/metrics/history.json: one record per first-parent commit on main, as
// `bun run metrics` measured it in a detached checkout of that commit. Each record holds the
// commit's pull request and conventional type, its line counts, every mapped building's measure,
// the colour trial's measured materials per building, the fidelity queue's statuses, and the
// count of building reference audits and their dated entries. A record holds null for what its
// revision did not have yet, such as buildings before the geographic registry (#22).
import path from "node:path";
import type { BuildingMeasure } from "../probe-buildings.js";
import { bucketNames, type LineCount, type LineSummary } from "./lines.js";
import { statuses, type Status } from "./queue.js";

export type { BuildingMeasure } from "../probe-buildings.js";

export const historyFile = path.resolve(import.meta.dirname, "../../../docs/metrics/history.json");

/** Bump when a measurement changes, so `bun run metrics` measures every commit again. */
export const schemaVersion = 1;

export interface CommitRecord {
  revision: string;
  /** Committer date, ISO 8601 with its offset. */
  date: string;
  pr: number | null;
  /** The subject's conventional type, such as feat or fix. */
  type: string | null;
  /** The subject without its type, scope and pull request suffix. */
  subject: string;
  lines: LineSummary;
  buildings: Record<string, BuildingMeasure> | null;
  colours: Record<string, number> | null;
  queue: Record<string, Status> | null;
  /** [building reference audits, dated entries in them]. */
  audits: [number, number];
}

export interface History {
  schemaVersion: number;
  tokeiVersion: string;
  /** Each building's names, from the latest commit that registered it: its name, then short name. */
  names: Record<string, string[]>;
  /** The registry IDs each fidelity queue item names, from the latest commit that kept it. */
  queueBuildings: Record<string, string[]>;
  commits: CommitRecord[];
}

export function parseSubject(subject: string): { pr: number | null; type: string | null; subject: string } {
  const merge = /^Merge pull request #(\d+) from \S+/.exec(subject);
  if (merge) return { pr: Number(merge[1]), type: null, subject };
  const suffix = / \(#(\d+)\)$/.exec(subject);
  const text = suffix ? subject.slice(0, suffix.index) : subject;
  const conventional = /^([a-z]+)(?:\([^)]*\))?!?: (.+)$/.exec(text);
  return { pr: suffix ? Number(suffix[1]) : null, type: conventional ? conventional[1]! : null, subject: conventional ? conventional[2]! : text };
}

// One record per line, so a new commit's record is a one-line diff. Every hash is written as its
// JSON escape, since the grayscale suite reads a hash and three digits in a commit subject as a
// colour; parsing the file gives the character back.
export function serializeHistory(history: History): string {
  const { commits, ...head } = history;
  const lines = Object.entries(head).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`);
  const records = commits.map((commit, index) => `    ${JSON.stringify(commit)}${index < commits.length - 1 ? "," : ""}`);
  return `{\n${lines.join("\n")}\n  "commits": [\n${records.join("\n")}\n  ]\n}\n`.replaceAll("#", "\\u0023");
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const tuple = (value: unknown, length: number) => Array.isArray(value) && value.length === length && value.every(isCount);

export type Failure = (where: string, problem: string) => never;

function historyFailure(where: string, problem: string): never {
  throw new Error(`docs/metrics/history.json ${where}: ${problem}. Run \`bun run metrics --full\` to measure it again.`);
}

function checkLines(where: string, lines: unknown, fail: Failure): asserts lines is LineSummary {
  if (!isRecord(lines)) fail(where, "lines is not an object");
  for (const bucket of bucketNames) if (!tuple(lines[bucket], 4)) fail(where, `lines.${bucket} is not [files, code, comments, blanks]`);
  if (!isRecord(lines["modules"]) || !Object.values(lines["modules"]).every((count) => tuple(count, 4))) fail(where, "lines.modules holds a malformed count");
}

/** Checks one commit's record, as the history holds it or as the collector just measured it. */
export function checkCommit(value: unknown, index: number, fail: Failure = historyFailure): CommitRecord {
  const where = `commit ${index}`;
  if (!isRecord(value)) fail(where, "is not an object");
  const { revision, date, pr, type, subject, lines, buildings, colours, queue, audits } = value;
  if (typeof revision !== "string" || !/^[0-9a-f]{40}$/.test(revision)) fail(where, "has no full revision");
  // The page reads the day from the date's first ten characters.
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(date) || Number.isNaN(Date.parse(date))) fail(revision, "has no ISO 8601 date");
  if (pr !== null && !(Number.isSafeInteger(pr) && (pr as number) > 0)) fail(revision, "has a malformed pull request number");
  if (type !== null && typeof type !== "string") fail(revision, "has a malformed type");
  if (typeof subject !== "string") fail(revision, "has no subject");
  checkLines(revision, lines, fail);
  if (buildings !== null && !(isRecord(buildings) && Object.values(buildings).every((measure) => tuple(measure, 6)))) fail(revision, "holds a malformed building measure");
  if (colours !== null && !(isRecord(colours) && Object.values(colours).every(isCount))) fail(revision, "holds a malformed colour count");
  if (queue !== null && !(isRecord(queue) && Object.values(queue).every((status) => statuses.includes(status as Status)))) fail(revision, "holds an unknown queue status");
  if (!tuple(audits, 2)) fail(revision, "has no [audits, entries] pair");
  return value as unknown as CommitRecord;
}

/** Reads a history, failing through `fail`, which by default says to measure every commit again. */
export function parseHistory(text: string, fail: Failure = historyFailure): History {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value)) fail("", "is not an object");
  if (value["schemaVersion"] !== schemaVersion) fail("", `has schema ${String(value["schemaVersion"])}, not ${schemaVersion}`);
  if (typeof value["tokeiVersion"] !== "string") fail("", "names no tokei version");
  const names = value["names"], queueBuildings = value["queueBuildings"], commits = value["commits"];
  const lists = (map: unknown) => isRecord(map) && Object.values(map).every((list) => Array.isArray(list) && list.every((item) => typeof item === "string"));
  if (!lists(names)) fail("", "names is malformed");
  if (!lists(queueBuildings)) fail("", "queueBuildings is malformed");
  if (!Array.isArray(commits) || !commits.length) fail("", "has no commits");
  const checked = commits.map((commit, index) => checkCommit(commit, index, fail));
  const seen = new Set<string>();
  for (const { revision } of checked) {
    if (seen.has(revision)) fail(revision, "is recorded twice");
    seen.add(revision);
  }
  return value as unknown as History;
}

export type { LineCount };
