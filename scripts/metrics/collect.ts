// Brings docs/metrics/history.json up to date with main: measures every first-parent commit it
// does not hold yet, each in one temporary detached checkout of that commit, and keeps the rest.
// See docs/metrics.md for what it measures and how the page is published.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { command } from "../lib/command.js";
import { checkoutGitOptions } from "../lib/git.js";
import { checkCommit, historyFile, parseHistory, parseSubject, serializeHistory, type CommitRecord } from "./lib/history.js";
import { summarizeTokei } from "./lib/lines.js";
import { countAudits, parseQueue } from "./lib/queue.js";
import { mergeHistory, ownerFile, planRun, runIsLive, staleWorktrees, worktreePrefix, type Measurement } from "./lib/run.js";
import type { ProbeResult } from "./probe-buildings.js";

const usage = `Usage: bun run metrics [--ref <ref>] [--full]
  Measures each first-parent commit of <ref> (default origin/main; fetch it first) that
  docs/metrics/history.json does not hold yet, in a temporary detached checkout, and rewrites the
  file. --full measures every commit again. Needs tokei on PATH.`;

const root = path.resolve(import.meta.dirname, "../..");
const probeScript = path.join(import.meta.dirname, "probe-buildings.ts");
// Each revision's probe takes well under a second; a stuck one is named instead of hanging the run.
const probeTimeout = 120_000;
const probeEnvironment = Object.fromEntries(["PATH", "HOME", "TMPDIR", "LANG"].flatMap((name) => process.env[name] === undefined ? [] : [[name, process.env[name]!]]));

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

  const { previous, pending, warning } = planRun(targets, existsSync(historyFile) ? readFileSync(historyFile, "utf8") : null, Boolean(values["full"]));
  if (warning) console.warn(warning);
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

  // A run stopped before its cleanup leaves its checkout registered; remove those whose run has
  // exited, keeping a live run's in a sibling worktree. Git records each checkout's real path, so
  // the temporary directory is resolved the same way.
  const temporary = realpathSync(os.tmpdir());
  const read = (file: string) => existsSync(file) ? readFileSync(file, "utf8") : null;
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      // EPERM: the process exists but belongs to someone else.
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  };
  for (const checkout of staleWorktrees(git(["worktree", "list", "--porcelain"]), temporary, (directory) => runIsLive(directory, read, alive))) {
    console.warn(`Removing ${checkout}, which an interrupted run left.`);
    try {
      git(["worktree", "remove", "--force", checkout]);
    } catch {
      // Removing the directory below lets prune unregister it instead.
    }
    rmSync(path.dirname(checkout), { recursive: true, force: true });
  }
  git(["worktree", "prune"]);

  const measured = new Map<string, Measurement>();
  if (pending.length) {
    const parent = mkdtempSync(path.join(temporary, worktreePrefix));
    const checkout = path.join(parent, "checkout");
    writeFileSync(path.join(parent, ownerFile), `${process.pid}\n`);
    try {
      git([...noHooks, "worktree", "add", "--detach", "--quiet", checkout, pending[0]!.revision]);
      for (const [index, target] of pending.entries()) {
        git([...noHooks, "checkout", "--detach", "--force", "--quiet", target.revision], checkout);
        // Ignored files too, so nothing an earlier revision left is read or counted for this one.
        git(["clean", "-fdxq"], checkout);
        const lines = summarizeTokei(execFileSync("tokei", ["--output", "json", "--files", "--exclude", "/vendor", "--exclude", "/src/vendor", "."], { cwd: checkout, encoding: "utf8", maxBuffer: 1 << 28 }));
        // The probe runs that commit's own models, so it gets no more of this shell's environment
        // (deploy or registry tokens among it) than a process needs.
        let printed: string;
        try {
          printed = execFileSync(process.execPath, [probeScript, checkout], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26, env: probeEnvironment, timeout: probeTimeout });
        } catch (cause) {
          const timedOut = (cause as NodeJS.ErrnoException).code === "ETIMEDOUT";
          throw new Error(`The building probe ${timedOut ? `took over ${probeTimeout / 1000} s` : "failed"} for ${target.revision}.`, { cause });
        }
        const output: unknown = JSON.parse(printed);
        if (typeof output !== "object" || output === null || !("buildings" in output)) throw new Error(`The building probe printed no result for ${target.revision}.`);
        const probe = output as ProbeResult;
        const queueFile = path.join(checkout, "docs/building-fidelity.md");
        const queue = existsSync(queueFile) ? parseQueue(readFileSync(queueFile, "utf8")) : null;
        // Checked here, so a revision the probe misreads is named before anything is written.
        const record: CommitRecord = checkCommit({
          revision: target.revision, date: target.date, ...parseSubject(target.subject), lines,
          buildings: probe.buildings, colours: probe.colours ?? null,
          queue: queue && Object.fromEntries(Object.entries(queue).map(([id, item]) => [id, item.status])),
          audits: countAudits(path.join(checkout, "docs")),
        }, index, (where, problem) => {
          throw new Error(`Measuring ${target.revision} gave a record that ${problem} (${where}); the probe may not read that revision's models.`);
        });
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

  const history = mergeHistory(targets, measured, previous, tokeiVersion);
  mkdirSync(path.dirname(historyFile), { recursive: true });
  writeFileSync(historyFile, serializeHistory(parseHistory(serializeHistory(history))));
  console.log(`docs/metrics/history.json holds ${history.commits.length} commits (${pending.length} measured, ${history.commits.length - pending.length} kept).`);
});
