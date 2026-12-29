# Using Skyline as a package

`@a2f0/skyline` provides the complete viewer and separate Three.js scene/building
modules. Package builds emit ordinary ESM JavaScript and TypeScript declarations;
consumers of the published package do not compile repository sources or run installation
scripts. Browser code and Node/Bun build helpers have separate entrypoints.

To start an embed in sunny-day colour, pass `colour: true` to `mountSkyline` alongside
`assetsUrl`. Its toolbar can return to greyscale, and building details inherit and share its mode.
Omitting `colour` keeps the existing greyscale default. The setting belongs to that instance;
it does not use storage or affect another embed. The standalone viewer accepts `?colour=1`.

Pass `theme: "light"` or `theme: "dark"` from the host's active theme to choose the
loading backdrop, animated outline, error palette and bottom control bar.
The loading palette applies synchronously,
before the viewer's code or stylesheets load. After the first frame, the scene
supplies its own sky; returning to greyscale restores the black sky and stars.
The control bar keeps the host's theme, including its buttons, focus outlines,
time slider and celebration badges, independently of the scene's time or materials.
Without `theme`, `colour: true`
boots light and greyscale boots dark. The theme does not select scene materials or
time of day: for a light host, pass both `theme: "light"` and `colour: true`.
Destroy and remount when the host theme changes. The standalone viewer also accepts
`?theme=light&colour=1` (or `?theme=dark`); each instance keeps its own setting.

## Install from npm

```sh
bun add --exact @a2f0/skyline
# or
npm install --save-exact @a2f0/skyline
```

Every merge to `main` publishes a new version (see [Releases](#releases)), each with npm
provenance linking it to the commit and workflow run that built it.

## Build and pack

From this repository:

Use the Bun and Node.js LTS versions pinned in `mise.toml`, npm (included with Node),
and Google Chrome for checks.

```sh
bun install --ignore-scripts
bun run check:package
bun pm pack --destination /tmp
```

`prepack` builds the package automatically. The result is
`/tmp/a2f0-skyline-<version>.tgz`, named for the version in `package.json`. To try it
before publishing, install that tarball in the consuming application:

```sh
bun add /tmp/a2f0-skyline-<version>.tgz
```

The tarball includes `lib/` (ESM and declarations), `site/` (the complete static
viewer), package documentation, and third-party notices. The standalone site's favicons are
not part of `site/` ([why](#copy-the-viewer-assets)). Sources, test fixtures,
credentials, deployment configuration, and the unused source photograph are
excluded. No viewer assets load from a CDN.

## Install from GitHub with Bun

GitHub dependencies contain repository sources, rather than the generated
`lib/` and `site/` directories in a published tarball. Pin a full commit SHA:

```sh
bun add github:a2f0/skyline#<full-commit-sha>
```

Build the installed source explicitly with your application's pinned Bun and
TypeScript tools. Add this root `package.json` script so fresh installs and CI
prepare the same artifacts:

```json
{
  "scripts": {
    "postinstall": "bun node_modules/@a2f0/skyline/scripts/build/build-package.ts"
  }
}
```

The original documented source entrypoint, `scripts/build-package.ts`, remains
as a compatibility export and launcher for existing `postinstall` commands.
New source installations can use the grouped path above. The implementation
lives only under `scripts/build/`; npm tarballs and library exports are unchanged.

The host needs TypeScript 7, `@tsconfig/strictest`, `@types/bun`, and `@types/node`
as development dependencies. The build resolves those tools from the host;
it does not install Skyline's development dependencies or run dependency
lifecycle scripts. Keep `trustedDependencies` unchanged. Run `bun install` after
adding the script. Both the published tarball and this GitHub build expose the
same entrypoints, declarations, and complete viewer assets.
The declared `@a2f0/ct-client` dependency supplies the standalone site's pinned
analytics asset during this build. Package imports and viewer mounts do not
initialize tracking; only the standalone production site's page bootstraps do.
Npm consumers also receive this dependency, although their tarball already
contains the built asset, so both install methods keep the same dependency graph.

## Copy the viewer assets

Import the build helper from a Node 22+ or Bun build script:

```ts
import { copySkylineAssets } from '@a2f0/skyline/build';

await copySkylineAssets('./public/skyline');
```

Serve that directory over HTTP at `/skyline/`, preserving all its relative paths.
The copy holds no favicons. Its pages link `/favicon.ico`, `/favicon.svg` and
`/apple-touch-icon.png` at the origin's root, so a page opened from the copy shows the
host's own icons, as long as the host serves those three files; the mounted viewer never
requests them. The standalone site renders its own icons at deploy time.
Every page in the copy carries `<meta name="robots" content="noindex">`, as on the standalone
site, so search engines leave the copied pages out wherever they are served. The copy holds no
`_headers` file either; the response headers it is served with are the host's.
The helper copies files into the supplied directory; it does not clear unrelated
files already there. Use a dedicated directory for these assets, and clear it before
copying an upgrade, so files a new version dropped do not linger. All the viewer's
code, CSS, markup, SVGs and models, and its vendored Three.js, travel together. Copy
them again whenever you upgrade the package, so the loader you bundle and the viewer
you serve match: a loader newer than its viewer, for one, shows two loading silhouettes until
the first frame.

In `~/github/devopsrockstars`, `packages/frontend/tooling/build.ts` calls the helper
when the `skyline3d` flag is on and serves the copy at `/static/skyline/`, the browser
URL the viewer mounts with. Keep the generated directory out of that application's
Git history.

## Mount the complete viewer

```ts
import { mountSkyline } from '@a2f0/skyline';

const skyline = mountSkyline(container, {
  assetsUrl: '/skyline/',
  title: 'Interactive Chicago skyline',
});
await skyline.ready; // optional: the 3D skyline has drawn its first frame

// When the page or component leaves:
skyline.destroy();
```

The viewer renders into the host's own document, inside a shadow root that keeps its
styles and the host's apart. `mountSkyline` returns at once with an instance:

- `element` is the `HTMLElement` it appended to `container`: a region named by the
  `title` option (default "Interactive Chicago skyline"), with the viewer in its open
  shadow root. It fills the container, which sets the viewer's size and placement:
  give the container an explicit height. The element is `aria-busy` until `ready`
  settles.
- `ready` resolves once the 3D skyline has drawn its first frame: use it where an
  iframe's `load` event was used. It rejects when the viewer can't start: when its
  assets fail to load, the element says why in the viewer's place; when the 3D scene
  can't start, as without WebGL 2, the scene says why and the original drawing stays
  one press away. The error is also logged, so a host that ignores `ready` sees no
  unhandled rejection. A destroyed instance's `ready` never settles.
- `destroy()` removes the element and releases everything the viewer holds: its WebGL
  renderers and contexts (disposed, then lost on purpose, so remounts never exhaust
  the browser's contexts), animation frames, resize observers, media-query, pointer
  and keyboard listeners, the building detail, and loads still in flight. Calling it
  again does nothing, and destroying while the viewer still loads is safe. Unlike a
  frame, the viewer doesn't stop when its element merely leaves the page: always call
  `destroy`.

The viewer shows what the embedded viewer always has: the traced loading silhouette,
the 3D skyline with its control bar, the twinkling stars, which come out after the
skyline's first frame, the OpenStreetMap credit, a small **show original** button until the first 3D frame (and again while the
graphics context is lost, until the browser restores it and the scene draws again), so the original drawing stays reachable even if WebGL or
the scene's code cannot load, building details in a panel over the skyline, and
reduced motion. `F`, pressed inside the viewer, shows its element fullscreen.

The scene's control bar starts folded behind its star; set `controls: 'open'` to
start it open, with no fold, from its first frame, as the site's own viewer at
skyline.devopsrockstars.com does. Visitors can still fold it.
Open, the bar shows the camera hint and the OpenStreetMap credit for the streets
and footprints. Set `attribution: false` to leave the credit out. OpenStreetMap's
[licence](https://www.openstreetmap.org/copyright) requires crediting its contributors
wherever its data is shown, so do this only when the host page credits
© OpenStreetMap contributors itself.

Imports themselves do not access `window` or `document`, so server rendering and
lazy loading are safe. Asset URLs may be relative or absolute HTTP(S) directories.

### Living in the host's page

- The host's styles stay out: the element sets `all: initial` and `direction: ltr` on
  itself, so nothing the host's rules set is inherited into the viewer, and the
  viewer sets its own type, colours and custom properties. Its styles stay in its
  shadow root. It lays itself out by its own size, through container queries, not the
  window's: a small window in a desktop gets the narrow layout.
- Presses and keys bubble out to the host, as any other content's do: a press inside
  the viewer reaches the host's `pointerdown` and `mousedown` listeners, so a host's
  window can raise itself and its menus close. Its keys act only where they are
  pressed: `F`, `Escape` and its arrow, zoom and menu keys work while focus is inside
  that viewer, and arrive with `defaultPrevented` set, so two viewers, or a viewer and
  the host, never take each other's keys.
- The viewer never scrolls the host page: it moves focus with `preventScroll`, and
  its building detail is a non-modal panel (`role="dialog"`, not `aria-modal`), so the
  rest of the page stays usable.
- It works wherever the host puts it: in the host's own shadow root, open or closed, and
  under a host's CSS transform, where its menus and tooltip still open at the pointer.
- Each instance is independent: two viewers can run side by side on one page.

### React

An effect owns the lifecycle. Mounting is synchronous, so React Strict Mode's mount,
destroy and mount again in development works:

```tsx
import React, { useEffect, useRef } from 'react';
import { mountSkyline } from '@a2f0/skyline';

export default function Skyline() {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const skyline = mountSkyline(container.current!, {
      assetsUrl: '/static/skyline/',
      // The page already runs Three.js: share it (see below).
      three: import('@a2f0/skyline/three'),
    });
    return () => skyline.destroy();
  }, []);

  return <div id="skyline" ref={container} style={{ width: '100%', height: '100vh' }} />;
}
```

Keep the host's header, footer, sizing, and stacking in that application.

### Share the page's Three.js

The viewer's 3D scene renders with Three.js r188. By default it loads the copy in the
assets, `vendor/three-r188.bundle.js` (about 140 KB compressed), only when a scene
first needs it, so a host needs no `three` dependency. A page that already runs
Three.js would then run two engines, and Three.js warns "Multiple instances of
Three.js being imported". Such a page can share its own instead, through the `three`
option:

```ts
mountSkyline(container, { assetsUrl: '/static/skyline/', three: import('@a2f0/skyline/three') });
```

`@a2f0/skyline/three` re-exports from the host's `three` (the optional peer,
r186, r187 or r188) exactly the classes the viewer uses, and `OrbitControls`, so a bundler keeps
no more of the engine than the viewer needs; the viewer then never requests its own
copy. Pass the module, or a promise of it as above, which keeps it out of the host's
first bundle when the viewer mounts later. The page's first scene takes the engine
when its code first loads, and later instances on the page share it; if the promise
rejects, the viewer warns and loads its own copy. A host without `three` simply leaves
the option out.

### How the viewer's code loads

The package's module (`lib/`) is a small loader that a host bundles (about 8 KB, 3.5 KB
compressed), most of it the loading silhouette, which it paints the moment it mounts, before
any asset arrives. When it mounts, it imports the viewer's code from the assets (`skyline-viewer.js`) with a
dynamic `import()` that carries `webpackIgnore`, `turbopackIgnore` and `@vite-ignore`
comments, so webpack (including Next.js with `--webpack`), Turbopack and Vite leave it
to the browser; Rollup, esbuild and Bun leave an import of a variable alone anyway. A
bundler that tried to resolve it would fail to build: tell it to ignore that import.
The viewer then loads its stylesheets, the scene's markup from `skyline-3d.html`, its
stars from `stars.svg`, and the scene's modules and models from the same directory.
Each module loads once per page, however many viewers mount. So that those modules
arrive together rather than one import at a time, the loader also reads
`viewer-modules.json`, which the build writes, and adds a `modulepreload` link for each
to the document's head, leaving out the vendored engine when the host shares its own;
the links leave the head once the viewer is ready, fails, or is destroyed.

### Start loading with the page

A host that mounts the viewer from its own code can start the viewer's downloads, and show its
loading silhouette, before that code runs. Both helpers come from the Node/Bun build entrypoint,
for a build step that writes the host's HTML:

```ts
import { skylineBootMarkup, skylinePreloadLinks } from '@a2f0/skyline/build';

// In the <head> of each page that mounts the viewer as it loads:
const head = await skylinePreloadLinks('/static/skyline/', { three: true });
// In the <body>, in an element placed and sized exactly like the viewer's container:
const placeholder = `<div id="skyline-placeholder" style="position:fixed;inset:0">${skylineBootMarkup({ theme: 'dark' })}</div>`;
```

- `skylinePreloads(assetsUrl, { three })` lists every file the viewer loads to draw its first
  frame, and its stars, as `{ rel, href, as?, crossorigin?, fetchpriority? }` link attributes;
  `skylinePreloadLinks` renders them as `<link>` elements. Pass the URL the viewer mounts with,
  and `three: true` when the page passes `mountSkyline` its own Three.js, which leaves out the
  engine copy in the assets. Each link matches how the viewer requests its file (module
  preloads for its modules, a `style` preload for its stylesheets, anonymous-CORS `fetch`
  preloads for the markup, module list and stars), so the browser hands the viewer the
  preloaded response instead of fetching it again. Put them only on pages that mount a viewer
  within a few seconds of loading: the browser warns about preloads it never used.
- `skylineBootMarkup({ theme })` returns the loading silhouette as static HTML: an element that
  fills its parent, with the silhouette, its styles and its animation in a declarative shadow
  root, so it paints and moves before any script runs. Pass the same `theme` as to
  `mountSkyline`. It matches the default folded control bar.

Then mount over it, passing the placeholder:

```ts
mountSkyline(container, {
  assetsUrl: '/static/skyline/',
  three: import('@a2f0/skyline/three'),
  placeholder: document.querySelector('#skyline-placeholder'),
});
```

`placeholder` takes the element `skylineBootMarkup` returned, or one holding it; one that holds
the container is refused with a `TypeError`. The viewer paints its own silhouette in the same
place, starts its animation where the placeholder's had reached, and removes the placeholder,
all in the same task, so nothing visibly changes. With
`controls: "open"` it just removes the placeholder: an open bar's height depends on the
viewer's layout, so the scene's own outline shows once its markup arrives. A browser without
declarative shadow roots shows the placeholder's backdrop alone until the viewer mounts.

The silhouette's animations change only transform and opacity, which browsers run off the main
thread, so it keeps moving while the scene builds its first frame in one long task.

### Content security policy and other origins

The viewer runs in the host's page, under the host's content security policy. A host
with one must allow the assets' origin (usually `'self'`) in `script-src`,
`style-src` and `connect-src` (the viewer fetches its markup, stars and module list), and inline
styles in `style-src` (`'unsafe-inline'`): the viewer sets them on its elements, and its loading
silhouette brings its own `<style>` element. The markup from `skylineBootMarkup` needs the same
in the host's HTML, for its `style` attribute and the `<style>` in its template; under a policy
that allows only nonced styles, the silhouette shows unstyled. Serve the assets from
the host's origin when you can; on another origin, every file must allow the page's
origin through CORS. The viewer's code runs with the host page's privileges wherever
it is served from: serve it only from an origin you trust.

### For tests

`element.shadowRoot` holds the viewer: its 3D canvas is `#building` and the scene's
loading indicator `#loading`, hidden at the first frame. With the bar folded, the visible
silhouette is the shell's `.skyline-boot`, there from the mount until the first frame; the
markup's own `.skyline-trace` inside `#loading` stays hidden. The region drops `aria-busy`
when `ready` settles. WebDriver and Playwright reach into open shadow roots; code run
in the page reads `element.shadowRoot.querySelector(...)`.

### From 0.1 (iframe) to 0.2

Before 0.2, the viewer ran in an iframe. Hosts upgrading:

- `element` is the viewer's region element, not an `HTMLIFrameElement`: wait for
  `ready` instead of the frame's `load` event, and reach the viewer through
  `element.shadowRoot` instead of `contentDocument`. There are no nested frames: the
  3D scene and its building detail render in the same shadow root (the detail in a
  shadow root of its own, inside the scene's panel), and they no longer post
  `skyline:` messages to each other.
- `navigation` is gone. It showed the site's own toolbar, which only the site's
  `index.html` shows now. The viewer's options are `assetsUrl`, `title`, `controls`,
  `attribution` and `three`.
- Presses inside the viewer reach the host as any other press does, so a workaround
  that raised a window when a frame took focus is no longer needed.
- The viewer no longer has its own window: `window.__buildingStudy`, which tests read
  inside the scene's frame, is not set on the host's window.
- Copy the assets again: the viewer's code is new files (`skyline-viewer.js`,
  `viewer.css` and others).

### Limitations

- Removing the element without calling `destroy()` leaves the viewer running.
- If the viewer's or scene's code fails to load, as on a dropped connection, the
  browser keeps that failure for the page: later mounts on the same page fail the same
  way until it reloads. A frame used to retry with a new document.
- The site's own `index.html` links two prototypes from its toolbar, the hover-scripted
  enhanced drawing and the WebGL prototype, which open as pages of their own; a host's
  viewer never shows them.

## Import a scene or a building

For an application that owns its own renderer, install `three` r186, r187
or r188 (`>=0.186.0 <0.189.0`); the scene and models draw the same with each. In
TypeScript, also install the `@types/three` release that matches it, or the package's own
range resolves the newest one. The mounted viewer needs this peer only to share the
host's engine; scene/model imports always do.

```ts
import { Group } from 'three';
import { createGeographicSkyline, skylineAzimuth } from '@a2f0/skyline/scene';
import { createCrainBuilding } from '@a2f0/skyline/models/crain-communications';
import type { BuildingModel, StudyView } from '@a2f0/skyline';

const skyline = createGeographicSkyline();
const group = new Group();
for (const model of skyline.models) group.add(model.building);
group.add(skyline.ground.group);

const crain: BuildingModel = createCrainBuilding();
const view: StudyView = skyline.drawingView;
```

The scene factory returns models, ground, camera/framing settings, drawing view,
comparison views, and labels. Importing a module does not construct the scene.
Create it when needed. Individual building modules remain available under
`@a2f0/skyline/models/<filename>`, without the `.js` extension. Their Three.js
objects use the consuming application's engine, so they can join its existing
scene without bundling a second engine. The caller owns rendering, controls,
resource disposal, and OpenStreetMap attribution in this mode.

The geographic Blue Cross model exposes an optional `illumination`
controller; no other model has one. Its read-only `presets` list gives the
supported IDs, labels, wording and adaptation flag. Call `set(id)` to replace
its message or `set(null)` to turn it off, then render your scene. An
unsupported ID throws without changing the current display. `active` reports
the selection and `litWindows` counts illuminated office panes. Each instance
has its own state. Use the model from `createGeographicSkyline()` or
`createGeographicBuilding()` for these displays.

`models/colour-materials` and `models/colour-palette` are an opt-in colour trial for the
viewer's colour toggle, published only because every model module is; they are not a stable
API and may change or disappear in any release.

`@a2f0/skyline/models/building-kit` exposes the same plan runs and mesh builder
used by this repository, for adding buildings. Its `silhouetteEdges`, which `finish` outlines
with, matches the vendored engine's `EdgesGeometry` and follows it; it is not a stable API. Coordinate and model assumptions
are in [the geography notes](skyline-geography.md). Asset paths are also available
through `@a2f0/skyline/assets/<path>` for build tooling that resolves package
files directly; bundlers do not automatically copy that directory.

## Releases

The pack job installs the exact agent-tool dependency, then `bun run release:plan`
uses its shared public-registry decision and GitHub step output. After merge,
`bun run agent-tool release verify @a2f0/skyline <version> <merge-sha> --workflow
'Publish npm package'` verifies the matching workflow, registry metadata and
tarball integrity. Registry propagation is polled before reporting a missing release.

ship-pr bumps the `package.json` patch version on every merge (see
[the PR workflow](development.md#pr-workflow)), and the
[publish workflow](../.github/workflows/npm-publish.yml) publishes each version newer than
npm's `latest` with [trusted publishing](https://docs.npmjs.com/trusted-publishers) and
provenance. No npm token is stored: the publish job runs in the `npm` environment, which
only `main` can deploy to, and npm's trusted publisher names that environment and
`npm-publish.yml`. A deliberate major or minor bump in a PR is kept. Runs on `main` never
overlap, and when merges land together only the newest pending run starts, so intermediate
versions can be skipped on npm.

The workflow runs on every push to `main`, not only those that change `package.json`:
merges do not wait for an up-to-date branch, so a break two of them cause together has to
show up on `main` before anything publishes. It first runs the full `bun run check`, browser
suites included, in the runner's Google Chrome with the pinned Node.js LTS. The dependency
audit is part of that check: it needs the registry network, and any advisory in the locked
dependency graph fails the check and blocks publishing until addressed.
If that changes after merge, report the failed release, fix the dependency or
registry failure, then re-dispatch the workflow to release the merged version.
It also runs the
tarball and viewer package suite on Node.js 22 to verify the supported minimum.
Only when those pass does it build and pack the tarball; both jobs run without
publish rights, and the publish job receives only that tarball and runs
`npm publish --ignore-scripts`. Dispatching the workflow on another branch that
satisfies the configured naming policy (`<type>/<topic>`, plus the documented
exemptions) runs only the tests, in a queue of its own. Use
`gh workflow run npm-publish.yml --ref <branch>`;
that queue never displaces a pending publish.

npm adds a trusted publisher only to a package that already exists, so the first version
is published by hand from an up-to-date `main` (outside an agent shell, where
`npm publish` is denied). Until then the workflow fails with that
instruction rather than attempting a publish npm would reject:

```sh
npm login
npm publish   # prepublishOnly runs bun run check; prepack builds lib/ and site/
```

Then, in the package's settings on npmjs.com, add a GitHub Actions trusted publisher for
repository `a2f0/skyline`, workflow `npm-publish.yml`, and environment `npm`, and re-run
the workflow; it reports the version as already published.

The package is ESM only, with no CommonJS entrypoint. Building requires this repository's
Bun/TypeScript tools; consuming the published package requires neither Bun nor build
scripts. Metadata uses `UNLICENSED` and preserves the third-party notices in
[NOTICE.md](../NOTICE.md). The standalone site's `bun run build:site` and Cloudflare
deployment flow remain separate from packaging.
