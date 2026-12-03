// The collector's decisions, kept apart from Git and tokei so the metrics suite can test them:
// which commits a run measures, how their records merge with the history it keeps, and which
// temporary checkouts an interrupted run left registered.
import path from "node:path";
import { parseHistory, schemaVersion, type CommitRecord, type History } from "./history.js";
import { buildingIds, type QueueItem } from "./queue.js";

/** One commit a run measured: its record, its registry's names, and its queue's rows. */
export interface Measurement {
  record: CommitRecord;
  names: Record<string, string[]>;
  queue: Record<string, QueueItem> | null;
}

/** The prefix of each run's temporary directory, which holds its detached checkout. */
export const worktreePrefix = "skyline-metrics-";
/** The file in a run's temporary directory that names the process running it. */
export const ownerFile = "owner.pid";

/**
 * What a run measures: every target with --full or when the recorded history cannot be read
 * (`previousText` is null when there is none), and otherwise only the targets it lacks.
 */
export function planRun<T extends { revision: string }>(targets: readonly T[], previousText: string | null, full: boolean): { previous: History | undefined; pending: T[]; warning: string | null } {
  let previous: History | undefined, warning: string | null = null;
  if (!full && previousText !== null) {
    try {
      previous = parseHistory(previousText, (where, problem) => {
        throw new Error(`docs/metrics/history.json${where ? ` ${where}` : ""}: ${problem}`);
      });
    } catch (error) {
      warning = `${(error as Error).message}; measuring every commit.`;
    }
  }
  const known = new Set(previous?.commits.map(({ revision }) => revision));
  return { previous, pending: targets.filter(({ revision }) => !known.has(revision)), warning };
}

/**
 * The history after a run: one record per target, in order, measured now or kept from
 * `previous`. Names and queue rows carry forward; a measured commit's names and rows replace
 * earlier ones, later commits last, and each replaced row's buildings resolve against the names.
 */
export function mergeHistory(targets: readonly { revision: string }[], measured: ReadonlyMap<string, Measurement>, previous: History | undefined, tokeiVersion: string): History {
  const known = new Map(previous?.commits.map((commit) => [commit.revision, commit]));
  const names = { ...previous?.names };
  const columns = new Map<string, string>();
  const commits = targets.map(({ revision }) => {
    const entry = measured.get(revision);
    if (!entry) {
      const kept = known.get(revision);
      if (!kept) throw new Error(`Commit ${revision} was neither measured nor recorded.`);
      return kept;
    }
    Object.assign(names, entry.names);
    for (const [id, item] of Object.entries(entry.queue ?? {})) columns.set(id, item.buildings);
    return entry.record;
  });
  const queueBuildings = { ...previous?.queueBuildings };
  for (const [id, column] of columns) queueBuildings[id] = buildingIds(column, names);
  const sorted = <T>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
  return { schemaVersion, tokeiVersion, names: sorted(names), queueBuildings: sorted(queueBuildings), commits };
}

/**
 * The checkouts, from `git worktree list --porcelain`, that an interrupted run left: those whose
 * parent is a run's temporary directory in `temporary` and whose run is no longer running, as
 * `running` tells from that directory. A finished run removes its own; a run in another worktree
 * of the same repository keeps its.
 */
export function staleWorktrees(porcelain: string, temporary: string, running: (directory: string) => boolean): string[] {
  return porcelain.split("\n").filter((line) => line.startsWith("worktree ")).map((line) => line.slice("worktree ".length))
    .filter((checkout) => {
      const parent = path.dirname(checkout);
      return path.dirname(parent) === temporary && path.basename(parent).startsWith(worktreePrefix) && !running(parent);
    });
}

/**
 * Whether the run that made `directory` is still running: its owner file names a live process. A
 * run writes the file before it adds its checkout, so a checkout without one is not running. A
 * crashed run's PID that another process has since taken reads as live; that only keeps its
 * checkout until a later run finds the PID free.
 */
export function runIsLive(directory: string, read: (file: string) => string | null, alive: (pid: number) => boolean): boolean {
  const pid = Number(read(path.join(directory, ownerFile))?.trim());
  return Number.isSafeInteger(pid) && pid > 0 && alive(pid);
}
