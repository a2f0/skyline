# Metrics

The deployed site serves a metrics page at
[skyline.devopsrockstars.com/metrics/](https://skyline.devopsrockstars.com/metrics/). It shows how
the mapped buildings, the fidelity work behind them, the code and the pull requests have changed,
measured at every commit on `main`. Like every Skyline page it is grayscale and kept out of search.
It follows tearleads' `packages/metrics`, scaled down: Skyline publishes it from its existing
Worker instead of a site of its own.

## What it measures

`bun run metrics` measures each first-parent commit of `main`. Every commit there is a
squash-merged pull request, apart from the 2021 drawing commits. It checks each commit out in one
temporary detached worktree and records:

- **Buildings.** `scripts/metrics/probe-buildings.ts` builds every building in that commit's
  geographic registry with that commit's own models: `createGeographicBuilding` over
  `geographicBuildings`, imported from `src/models/`, or from `models/` before pull request 101 moved it. For each
  building it records triangles, vertices, meshes, materials, outline segments and height. The
  probe's triangles equal each model's own `triangleCount`, which the metrics suite checks. The
  registry arrived in pull request 22, so earlier commits record no buildings.
- **Colour trial.** The number of materials `measuredColours` in `src/models/colour-palette.ts`
  measured for each building, once the trial exists. A material whose entry is null stays grey,
  so it does not count.
- **Fidelity queue.** Each row's status in `docs/building-fidelity.md`, and the buildings the row
  names, either by registry ID or by name. Names are separated by commas or slashes, never by
  "and", which some names hold. Each matches a building's name or short name, ignoring accents and
  "The", or else the one building whose name holds all its words ("180 North Michigan" is
  180 North Michigan Avenue). The metrics suite checks that every current row resolves.
- **Evidence.** The number of `docs/*-reference.md` audits and of their dated `##` and `###` entries.
- **Lines.** [`tokei`](https://github.com/XAMPPRocky/tokei) counts each file, leaving out the
  vendored Three.js bundle. Files fall into five groups: source (split into models, site, scripts,
  infrastructure and config), tests, documentation (Markdown, which tokei counts as comments), the
  SVG drawings, and recorded JSON under `docs/`.
- **The commit.** Its pull request number, conventional type and subject, all read from the
  squash subject.

The results go into [`metrics/history.json`](metrics/history.json), one record per commit on each
line, so recording a new commit adds one line. A record holds null for anything its commit did not
have yet. Each `#` in the file is written as its JSON escape `\u0023`, because the grayscale suite
would read a hash followed by hex digits in a subject as a colour. `schemaVersion` in
`scripts/metrics/lib/history.ts` names the record format. Change it whenever a measurement
changes, so that the next run measures every commit again.

## The page

`scripts/build/build-site.ts` renders the page into `dist/metrics/index.html` for the deployed site
only, as it does the favicons, so the package's viewer assets leave it out. Its source is
`scripts/metrics/page.ts`, with inline SVG charts from `scripts/metrics/lib/charts.ts`. It reads
nothing but the committed history and runs no script, so two builds of one commit give the same
bytes, which deploy verification compares. It has four sections:

- **Buildings.** Scene triangles, mapped buildings and meshes per commit, and a table of every
  building with its trend, measured colours, fidelity items and the pull requests that added and
  last changed it.
- **Fidelity.** Queue items by status, the reference audits and their dated entries, the colour
  trial's coverage, and the last twelve commits that changed the queue.
- **Code base.** Source, test and documentation lines per commit, and each module's size and
  change over the last 30 days.
- **Pull requests.** Merges per week by type over the last 26 weeks, the twelve largest geometry
  changes, and the last fifteen commits with what each one changed.

Hovering a chart shows each commit's numbers. The favicon and search indexing suites check the
page as they check every other page, and `tests/metrics.test.ts` covers the probe, the parsers,
the history file and the page.

## Refreshing it

The page shows whatever history is committed, so refresh the history, ship it, and then deploy:

1. Fetch `main`, then from a feature branch run `bun run metrics`. It needs `tokei` on `PATH`
   (`brew install tokei`) when there is anything to measure. It measures only the commits of
   `origin/main` that the history does not hold yet; `--ref <ref>` measures another branch's
   history, and `--full` measures every commit again. A full run takes about a minute and a half.
   It checks each measured record before writing anything, naming the commit when the probe
   misreads one. The probe runs each commit's own models, so give `--ref` only a history you
   trust, never an unreviewed fork's branch. Each run first removes any checkout that an interrupted run left in the
   temporary directory, keeping those of runs still going in other worktrees.
2. Ship the changed `docs/metrics/history.json` as `chore(metrics): record history`.
3. Once it merges, deploy from the updated `main` ([Deploying](deploying.md)).
   `bun run verify:deploy` then checks the live `/metrics/` byte for byte.

The history never includes the pull request that records it. The next refresh picks that one up.
