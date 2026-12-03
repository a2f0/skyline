// Reads the fidelity queue, docs/building-fidelity.md, as one revision kept it: each FID row's ID,
// status and the buildings it names. A row names buildings by registry ID in backticks
// ("Kemper / `building-kemper`"), or, for passes across many buildings, by their names
// ("Railway Exchange, Crain, …"), which `buildingIds` resolves against the registry's names.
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

/** The registry IDs a row's building column names, given each ID's names. */
export function buildingIds(column: string, names: Record<string, string[]>): string[] {
  const coded = [...column.matchAll(/`([a-z0-9-]+)`/g)].map((match) => match[1]!).filter((id) => id in names);
  if (coded.length) return [...new Set(coded)];
  const key = (name: string) => name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/^the /, "").trim();
  const lookup = new Map(Object.entries(names).flatMap(([id, labels]) => labels.map((label) => [key(label), id] as const)));
  const found = column.split(/,| and | \/ /).map((part) => lookup.get(key(part))).filter((id): id is string => id !== undefined);
  return [...new Set(found)];
}

/** Building reference audits in a docs/ directory, and their dated entries. */
export function countAudits(docs: string): [number, number] {
  if (!existsSync(docs)) return [0, 0];
  const audits = readdirSync(docs).filter((file) => file.endsWith("-reference.md"));
  const entries = audits.reduce((total, file) => total + readFileSync(path.join(docs, file), "utf8").split("\n").filter((line) => /^#{2,3} .*\b\d{4}-\d{2}-\d{2}\b/.test(line)).length, 0);
  return [audits.length, entries];
}
