// Reads the fidelity queue, docs/building-fidelity.md, as one revision kept it: each FID row's ID,
// status and the buildings it names. A row names buildings by registry ID in backticks
// ("Kemper / `building-kemper`"), or, for passes across many buildings, by their names
// ("Railway Exchange, Crain, …"), which `buildingIds` resolves against the registry's names: a
// part matches a name or short name outright, or else the one building whose name holds all of
// its words or whose name's words it holds ("180 North Michigan" is "180 North Michigan Avenue").
// `countAudits` counts the evidence behind it: the building reference audits in docs/ and their
// dated entries.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export const statuses = ["implemented", "ready", "researching", "open", "blocked", "withdrawn"] as const;
export type Status = (typeof statuses)[number];

export interface QueueItem {
  status: Status;
  /** The row's building column, as written. */
  buildings: string;
}

export function parseQueue(markdown: string): Record<string, QueueItem> {
  const items: Record<string, QueueItem> = {};
  for (const line of markdown.split("\n")) {
    if (!/^\| *FID-/.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    const [id, buildings, , , statusCell] = cells;
    const status = statusCell?.toLowerCase().replace(/[`*]/g, "");
    if (!id || buildings === undefined || !statuses.includes(status as Status)) throw new Error(`Cannot read the fidelity queue row ${id ?? line}: unknown status ${statusCell}.`);
    items[id] = { status: status as Status, buildings };
  }
  return items;
}

const words = (name: string) => name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter((word) => word && word !== "the");

/** The registry ID one part of a building column names, or undefined when it names none or several. */
export function buildingId(part: string, names: Record<string, string[]>): string | undefined {
  const wanted = words(part), key = wanted.join(" ");
  if (!key) return undefined;
  const labelled = Object.entries(names).flatMap(([id, labels]) => labels.map((label) => ({ id, label: words(label) })));
  const exact = new Set(labelled.filter(({ label }) => label.join(" ") === key).map(({ id }) => id));
  if (exact.size) return exact.size === 1 ? [...exact][0] : undefined;
  const within = (inner: string[], outer: string[]) => inner.every((word) => outer.includes(word));
  const near = new Set(labelled.filter(({ label }) => within(wanted, label) || within(label, wanted)).map(({ id }) => id));
  return near.size === 1 ? [...near][0] : undefined;
}

/** A building column's parts: names separated by commas or slashes. */
export const columnParts = (column: string) => column.split(/,|\s\/\s/).map((part) => part.trim()).filter(Boolean);

/** The registry IDs a row's building column names, given each ID's names. */
export function buildingIds(column: string, names: Record<string, string[]>): string[] {
  const coded = [...column.matchAll(/`([a-z0-9-]+)`/g)].map((match) => match[1]!).filter((id) => Object.hasOwn(names, id));
  if (coded.length) return [...new Set(coded)];
  return [...new Set(columnParts(column).map((part) => buildingId(part, names)).filter((id): id is string => id !== undefined))];
}

/** Building reference audits in a docs/ directory, and their dated entries. */
export function countAudits(docs: string): [number, number] {
  if (!existsSync(docs)) return [0, 0];
  const audits = readdirSync(docs).filter((file) => file.endsWith("-reference.md"));
  const entries = audits.reduce((total, file) => total + readFileSync(path.join(docs, file), "utf8").split("\n").filter((line) => /^#{2,3} .*\b\d{4}-\d{2}-\d{2}\b/.test(line)).length, 0);
  return [audits.length, entries];
}
