// Brings docs/metrics/history.json up to date with main: measures every first-parent commit it
// does not hold yet, each in one temporary detached checkout of that commit, and keeps the rest.
// See docs/metrics.md for what it measures and how the page is published.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { command } from "../lib/command.js";
import { checkoutGitOptions } from "../lib/git.js";
import { historyFile, parseHistory, parseSubject, schemaVersion, serializeHistory, type CommitRecord, type History } from "./lib/history.js";
import { summarizeTokei } from "./lib/lines.js";
import { buildingIds, countAudits, parseQueue, type QueueItem } from "./lib/queue.js";
import type { ProbeResult } from "./probe-buildings.js";

const usage = `Usage: bun run metrics [--ref <ref>] [--full]
  Measures each first-parent commit of <ref> (default origin/main; fetch it first) that
  docs/metrics/history.json does not hold yet, in a temporary detached checkout, and rewrites the
  file. --full measures every commit again. Needs tokei on PATH.`;

const root = path.resolve(import.meta.dirname, "../..");
const probeScript = path.join(import.meta.dirname, "probe-buildings.ts");

interface Target {
  revision: string;
  date: string;
  subject: string;
}

command(usage, { ref: { type: "string" }, full: { type: "boolean" } }, async ({ values, positionals }) => {
  if (positionals.length) throw new Error(`Unexpected argument ${positionals[0]}.\n${usage}`);
  const options = { ...checkoutGitOptions(root), maxBuffer: 1 << 28 };
  const git = (args: string[], cwd = root) => execFileSync("git", args, { ...options, cwd });
  // Checking out old commits in the temporary worktree must not run the repository's hooks.
  const noHooks = ["-c", "core.hooksPath=/dev/null"];
  const ref = (values["ref"] as string | undefined) ?? "origin/main";
  let tip: string;
  try {
    tip = git(["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]).trim();
  } catch {
    throw new Error(`--ref ${ref} names no commit here; fetch it first.`);
  }
  const targets: Target[] = git(["log", "--first-parent", "--reverse", "--format=%H%x09%cI%x09%s", tip]).trim().split("\n").map((line) => {
    const [revision, date, ...subject] = line.split("\t");
    return { revision: revision!, date: date!, subject: subject.join("\t") };
  });

  let previous: History | undefined;
  if (!values["full"] && existsSync(historyFile)) {
    try {
      previous = parseHistory(readFileSync(historyFile, "utf8"));
    } catch (error) {
      console.warn(`${(error as Error).message.split(". Run")[0]}; measuring every commit.`);
    }
  }
  const known = new Map(previous?.commits.map((commit) => [commit.revision, commit]));
  const pending = targets.filter(({ revision }) => !known.has(revision));
  // With nothing to measure, the history keeps the tokei that counted it.
  let tokeiVersion = previous?.tokeiVersion ?? "";
  if (pending.length) {
    try {
      tokeiVersion = execFileSync("tokei", ["--version"], { encoding: "utf8" }).trim();
    } catch (cause) {
      throw new Error("bun run metrics counts lines with tokei, which is not on PATH: install it (brew install tokei) and run again.", { cause });
    }
  }
  if (previous && pending.length && previous.tokeiVersion !== tokeiVersion) {
    console.warn(`The history was counted with ${previous.tokeiVersion}, and this is ${tokeiVersion}: run --full if their counts differ.`);
  }

  const measured = new Map<string, { record: CommitRecord; names: Record<string, string[]>; queue: Record<string, QueueItem> | null }>();
  if (pending.length) {
    const parent = mkdtempSync(path.join(os.tmpdir(), "skyline-metrics-"));
    const checkout = path.join(parent, "checkout");
    try {
      git([...noHooks, "worktree", "add", "--detach", "--quiet", checkout, pending[0]!.revision]);
      for (const [index, target] of pending.entries()) {
        git([...noHooks, "checkout", "--detach", "--force", "--quiet", target.revision], checkout);
        git(["clean", "-fdq"], checkout);
        const lines = summarizeTokei(execFileSync("tokei", ["--output", "json", "--files", "--exclude", "/vendor", "--exclude", "/src/vendor", "."], { cwd: checkout, encoding: "utf8", maxBuffer: 1 << 28 }));
        const probe = JSON.parse(execFileSync(process.execPath, [probeScript, checkout], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 })) as ProbeResult;
        const queueFile = path.join(checkout, "docs/building-fidelity.md");
        const queue = existsSync(queueFile) ? parseQueue(readFileSync(queueFile, "utf8")) : null;
        const record: CommitRecord = {
          revision: target.revision, date: target.date, ...parseSubject(target.subject), lines,
          buildings: probe.buildings, colours: probe.colours ?? null,
          queue: queue && Object.fromEntries(Object.entries(queue).map(([id, item]) => [id, item.status])),
          audits: countAudits(path.join(checkout, "docs")),
        };
        measured.set(target.revision, { record, names: probe.names ?? {}, queue });
        const buildings = probe.buildings ? Object.values(probe.buildings) : [];
        console.log(`[${index + 1}/${pending.length}] ${target.revision.slice(0, 9)} ${target.date.slice(0, 10)} ${buildings.length} buildings, ${buildings.reduce((sum, [triangles]) => sum + triangles, 0)} triangles, ${lines.source[1]} source lines`);
      }
    } finally {
      let removed = false;
      try {
        git(["worktree", "remove", "--force", checkout]);
        removed = true;
      } catch {
        // Removing the directory below lets prune unregister the worktree instead.
      }
      rmSync(parent, { recursive: true, force: true });
      if (!removed) git(["worktree", "prune"]);
    }
  }

  const names = { ...previous?.names };
  const columns = new Map<string, string>();
  for (const { revision } of targets) {
    const entry = measured.get(revision);
    if (!entry) continue;
    Object.assign(names, entry.names);
    for (const [id, item] of Object.entries(entry.queue ?? {})) columns.set(id, item.buildings);
  }
  const queueBuildings = { ...previous?.queueBuildings };
  for (const [id, column] of columns) queueBuildings[id] = buildingIds(column, names);
  const history: History = {
    schemaVersion, tokeiVersion,
    names: Object.fromEntries(Object.entries(names).sort(([a], [b]) => a.localeCompare(b))),
    queueBuildings: Object.fromEntries(Object.entries(queueBuildings).sort(([a], [b]) => a.localeCompare(b))),
    commits: targets.map(({ revision }) => measured.get(revision)?.record ?? known.get(revision)!),
  };
  mkdirSync(path.dirname(historyFile), { recursive: true });
  writeFileSync(historyFile, serializeHistory(parseHistory(serializeHistory(history))));
  console.log(`docs/metrics/history.json holds ${history.commits.length} commits (${pending.length} measured, ${history.commits.length - pending.length} kept).`);
});
