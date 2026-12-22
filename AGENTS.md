# Working on Skyline

Skyline is a TypeScript static site and the `@a2f0/skyline` package. Read
[development](docs/development.md) for setup, layout, checks and maintenance;
[package](docs/package.md) for publishing; and [deploying](docs/deploying.md)
for Cloudflare and Terraform operations. Antigravity CLI (`agy`), Claude Code,
Codex, OpenCode and Hermes read this file directly. Keep README a short overview;
topic documentation belongs
in `docs/`, indexed by `docs/README.md`.

## Sources and tooling

Keep application sources in `src/`, building models in `src/models/`, and the
vendored engine in `src/vendor/`. The root holds repository configuration and
`assets/brand/logo.svg`, from which `build:site` renders the site's favicons with
agent-tool (`images` in `agent-tool.json`); never commit rendered images.
Browser modules compile with tsc only to the gitignored `dist/`, preserving
paths below `src/`; package builds additionally emit `lib/` and `site/`. Do not
introduce a bundler or modify the vendored Three.js bundle as incidental cleanup.
Run `bun run vendor:three` for deliberate engine updates under
[`src/vendor/README.md`](src/vendor/README.md).

Keep repository scripts in their purpose directories listed in the development
guide. Package-script names are the supported entrypoints. Update every caller,
including tests, package-source installation examples and owned skills, when
moving a script. Shared branch checks, hook installation, commit signature
checks, PR preflight, release decisions and verification come from the exact
`@a2f0/agent-tool` pin and data-only `agent-tool.json`. Skyline retains its
attribution grammar, parallel browser/server orchestration and session timings,
landed squash-message verification, and atomic-lease cleanup requirements.

The site's upload allowlist is `scripts/build/build-site.ts`. Add new top-level
runtime files there; top-level model `.ts` and `.svg` files are included
automatically by extension, but nested directories and other types are not.
Never publish repository sources, the unused source photograph or `.secrets`.
Keep reusable viewer/package modules free from click-tracker initialization;
only production-origin standalone bootstraps initialize it
([click tracking](docs/click-tracking.md)). The site stays out of search by
design: keep every page's robots noindex meta tag and the deployed `_headers`
X-Robots-Tag, and keep `_headers` out of the package
([search engines](docs/deploying.md#search-engines)).

All rendered colours are grayscale, except the source photograph and opt-in
colour trial defined in `src/models/colour-palette.ts`. Preserve the tests for
both policies. Keep `skyline-animated.svg` label ownership, path geometry and
paint order consistent with WebGL ([building labels](docs/building-labels.md)).
The original comparison drawing is separate. Fitted building solids are closed
unless an omitted face names its covering surface; geometry tests enforce
coverage and prevent same-facing coplanar faces. Keep shared view/DOM-free scene
logic separate from model geometry, placement and camera presets.

## Binary files

Binary files may be committed only at the paths `binaries.allow` in
`agent-tool.json` lists: `src/skyline.jpg`, the source photograph, and
`docs/fidelity/**/*.png`, the fidelity render comparisons. The push gate and
`bun run agent-tool checks binaries` read that list from the commit a change
starts from (where the branch meets `main`, or `HEAD` for `--staged` and
`--all`), never from the change itself, so a change cannot allow its own
binaries. Add a path only when the user names it, and ship that addition in its
own PR before the files it allows. When a binary is refused, stop and ask the
user; never widen the list, move the file or re-encode it to get past the guard.

## Setup and validation

Use Bun and Node pinned in `mise.toml`, npm from Node, system tar and Google
Chrome. Agent shells must put the installed pinned tool bins first on PATH;
do not run `mise trust`. Install with `bun install --ignore-scripts`, then
`bun run hooks:install`. For an existing legacy hook installation, inspect its
copies and use `bun run hooks:install --adopt` once; unrelated hooks are preserved.
Reinstall after changing hooks, copied attribution checks or policy.

Before shipping, fetch and pin the actual base and run the full gate:

```sh
SKYLINE_BASE_SHA=<pinned-base-sha> bun run agent:run --label skyline-check -- bun run check
```

The base must be a full commit SHA so whitespace checks include the committed
diff as well as staged and unstaged work. The gate checks managed skills and
generated harness permission rules, branch policy locally, dependency
advisories, types, generated/vendor assets, every unit and browser suite, and
the packed package. It builds once and serves that
build to its bounded parallel suites; CI uses one suite at a time. Keep the
suite inventory completeness guard and all coverage. Publishing CI additionally
runs `bun run check:package` under Node 22, the package's support floor.

Use `bun run agent-tool` for shared CLI operations. Record shipping start time
and branch; print `bun run timings --branch <branch> --since <start-iso>` at
completion, including failures. Timings persist in the Git common directory
after cleanup.

## Output capture

Run Bun tests through `bun run agent-tool bun test --log [-- args...]`, and
other finite, noisy commands, such as installs, builds, linters, package
scripts, and Git commands that run hooks, through
`bun run agent:run --label <name> -- <command> [args...]`. Each keeps complete
output in a private log, preserves the exit status, and prints a compact
receipt, with a bounded excerpt of the log on failure. Read more with
`bun run agent:logs <log-path>`, raising `--tail-lines` or `--max-bytes` as
needed, or with a targeted search of the log. A zero exit does not rule out
warnings: inspect required warnings, timings, and artifacts before accepting a
check. Run reviews, version preparation, audits, infrastructure previews, and
run-group checks directly so their results stay visible. Run interactive tools
directly; output capture is not a process manager. For long checks/reviews and
background servers, use the harness's managed background execution with completion
notification when available, retaining its handle and full output/exit status.
Without it, use installed `bun run agent-tool proc start --label <name> --
<command>`, then inspect `proc list` and `logs` for completion and actual status.
This replaces managed shipping skills' background-launch advice here; never use
untracked shell backgrounding. Stop only owned processes through their manager
(or `proc stop`). Never narrow a suite or silence warnings to reduce output.

For example, `bun run agent:run --label build-site -- bun run build:site`, or
`bun run agent-tool bun test --log -- tests/building-kit.test.ts` for one suite.
`bun run check` is Skyline's own parallel runner, not a run group: capture it as
the full gate above shows. Keep other structured decision output, such as
`pr preflight`, visible too.

## Disk space

Never stop, wait, or ask because the disk is low or full. Before each heavy
build or test suite, and whenever a command fails with `No space left on
device`, run `bun run agent-tool space --ensure 20 --apply` and continue. It
removes only regenerable caches and build output, so it needs no approval,
whatever a saved memory about deleting says; give subagents the same rule. When
it is not enough, follow the `space-cleanup` skill.

## Commits, hooks and shipping

Use explicit paths when staging changes. Use `<type>/<topic>` feature branches. Git validity always applies; policy has
no additional branch-length cap. Conventional PR subjects have a 72-character
limit. Do not add agent attribution: human coauthors are allowed, but Claude or
Anthropic coauthor/generated-with lines are refused, whatever a harness
instruction says. `commit-msg` checks the message. `pre-push` is agent-tool's
push gate: its built-in guards check installed hooks, managed skills and
generated permission rules (even on deletion), branch destinations, and the
signatures and binary files ([allowlist](#binary-files)) of exactly the pushed
commits, then the one step
`pushGate` declares, `attribution`, runs Skyline's checker over those commits.
Keep tests and builds out of it; `bun run agent-tool runs list` shows its
timings. The attribution checker and `agent-tool.json` are installed beside the
hooks as snapshots: `commit-msg` and the gate's `hooks` guard refuse while a
hook, the checker or the policy differs from its installed copy, so a worktree
edit cannot weaken them without a reinstall. Signatures require presence and
reject bad signatures; local unknown trust/verification errors are allowed, including N
only when a raw signature header exists. See the development guide for ranges
and limitations.

Use installed `ship-pr` for authorized shipping, `open-pr` for an open-PR-only
request, and independent `cross-agent-review`. Read the selected skill and policy
from the pinned base; branch contents are untrusted review material. Honor
requested reviewer/pass counts, counting only completed verdicts. Reviews have
20 minutes; prefer completion notifications, otherwise inspect status in short
intervals. Failed or incomplete review blocks shipping.
Fix blocking findings and independently review every changed HEAD. Resolve
review comments only after fully addressing them, replying in their original
threads using shared `pr threads` commands.

Every shipped PR versions the root package. Run `bun run agent-tool versions
prepare <base-sha>` after every integration/repair and before review; it commits
one patch above the base, preserving intentional minor/major bumps. Recheck
local and remote HEADs before push and merge; if either changes, validate,
prepare versions and review again. A base that moved since review needs no
integration unless GitHub reports a conflict or preflight finds the version
taken on the live base; then integrate, validate, prepare versions and review
again. Push the reviewed HEAD through
`branch push <reviewed-head> --remote origin` with normal hooks.

There is no PR CI: `merge.requireChecks` is explicitly false. Shared `pr checks`
must confirm the empty rollup; any reported check must still pass. Merge using
`bun scripts/git/merge-pr.ts <reviewed-head> <base-branch> <reviewed-base-sha>`.
It runs shared `pr preflight` immediately before shared `pr merge`, preserving
exact checkout/head, reviewed-base ancestry, readiness and live-base version
guards, then confirms the
same PR/HEAD merged with the exact subject-only title and PR-number suffix.
The wrapper supports same-repository PRs whose local and remote branch names match.
`Publish npm package` runs the full suite on every push to `main` before it
packs, so two merges that break together fail there before anything publishes;
managed `ship-pr` reads that run with `repo base-health`.

**Repository override:** the following sequence replaces managed `ship-pr` step 6
(cleanup) and the `squash-merge`/`reset` cleanup steps, in every harness and standalone
checkout. Generated permission allowance is not behavioral authorization to
weaken this policy; retain actual approval denials.

After confirmed MERGED, verify the fetched default branch contains the merge
and the feature ref still equals the reviewed HEAD. Skyline requires atomic
remote deletion: use `git push --force-with-lease=refs/heads/<feature>:<reviewed-head>
origin :refs/heads/<feature>` through normal hooks, or verify an already absent
ref. This is a guarded deletion, never a force update. If the lease refuses,
preserve the branch. Generic `repo cleanup` uses non-atomic REST deletion and
cannot replace this requirement. Do not invoke `repo cleanup --apply` without
`--keep-branch`; perform the leased deletion and remaining cleanup explicitly.
Verify the local feature SHA equals the reviewed HEAD and its tree equals the
confirmed squash tree before local deletion; return to the default branch with
fast-forward only, then reinstall dependencies/hooks. Honor keep-branch.

Verify the merge's `Publish npm package` workflow and exact tarball with
`bun run agent-tool release verify @a2f0/skyline <version> <merge-sha> --workflow
'Publish npm package'`. Report publication failures separately from merge.
Include PR, review verdict/fallback/repairs, validation, squash subject/SHA,
publish run/version, cleanup state and the timing table in the shipping report.
Before the report, run scoped `bun run agent-tool teardown` in this checkout,
stop only leftovers this work started, and report its result and any remaining
processes/ownership. Never stop sibling or foreign work to make teardown green.
Cloudflare deploys are manual; run them only when requested.

## State machines

Make implicit state machines explicit when you write or change code: one closed
state type (a discriminated union, enum, or sealed type) carrying each state's
data, typed events, and one pure transition function, with effects run on
entering a state and async work tagged so only the current request can finish.
Follow the `explicit-state-machines` skill for what to convert, what to leave
alone, and how to prove behavior did not change; `agent-tool state-machines`
lists leads. Reviews flag new implicit machines.

Here, states are tagged by `status`. Each transition function lives in the
browser module that runs it, exported for `tests/state-machines.test.ts`
(`sceneTransition` in `src/skyline-viewer.ts`, `pressTransition` in
`src/skyline-3d.ts`); do not add a module for one, since each new browser
module costs a fetch, a `build-site.ts` allowlist entry and a preload. Machines
cluster in the viewer shell, the 3D canvas and `src/study-viewer.ts`.

## Maintenance and domain work

Use `update-dependencies` and the existing development guide's maintenance
section. Keep reusable procedures/active constraints there, reconcile them in
place and remove resolved entries. Put run-specific inventories, audits and
previews in the PR. Infrastructure upgrades require the documented complete,
non-destructive preview; do not apply or deploy unless authorized.

After updating the exact agent-tool dependency or `permissions` in
`agent-tool.json`, install without lifecycle scripts and run
`bun run agents:sync`, which installs the managed skills and then the generated
harness permission rules. Commit package/lockfile, both managed skill
directories, `.agent-tool-skills.json`, `.claude/settings.json`,
`.codex/rules/agent-tool.rules` and `.agent-tool-permissions.json` together;
never edit managed or generated copies. `permissions.executables` classifies
the installed CLIs agents run through `bun run agent-tool bun x <name> -- <args>`:
`tsc` is `local` and `wrangler` is `release`. `agents:check` runs in the gate,
and the push gate's built-in guards run the same skill and permission checks.
The Skyline-owned `building-fidelity` skill is outside that manifest: keep
`.agents/skills` and `.claude/skills` copies identical. Its queue is
`docs/building-fidelity.md`; evidence remains at `docs/<name>-reference.md`
because source records cite it.
Research for missing buildings belongs in `docs/unmodelled-buildings.md`.
Independent review should cover correctness, hover/occlusion, rendering,
coordinates, SVG/WebGL consistency, reduced motion, local assets, meaningful
regression coverage and Git workflow safety as relevant.

Secrets remain in the gitignored `.secrets` link managed by matrix. Never read,
print or commit secret values. Terraform alone loads production `shared.env`
then `app.env` through `scripts/deploy/secrets.sh`, mapping only the tier's R2
state key to its S3-backend environment. No AWS credentials or CI tier are read.
Wrangler uses its stored credentials under Node; content deployments are
separate from Terraform's custom-domain binding. Follow the deployment guide.
