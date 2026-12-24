import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Script } from "node:vm";
import type { Browser, Page } from "playwright";
import { buildPackage } from "../scripts/build/build-package.js";
import { deployedFiles, publishedFiles, root } from "../scripts/build/build-site.js";
import { staticImports } from "../scripts/build/viewer-modules.js";
import { closeChrome, launchChrome } from "../scripts/lib/chrome.js";
import { startServer } from "../scripts/lib/static-server.js";
import { isThreeDeprecation } from "./three-warnings.js";

interface PackResult {
  filename: string;
  files: { path: string; size: number }[];
}

describe("the viewer's module list", () => {
  test("follows static imports and exports over several lines, and no dynamic import", () => {
    const source = [
      'import { a } from "./a.js";',
      "import {",
      "  b,",
      '} from "../b.js";',
      'export { c } from "./c.js"; import "./d.js";',
      'import * as THREE from "three";',
      'const later = import("./e.js");',
      'export const text = "from ./f.js";',
    ].join("\n");
    expect(staticImports(source)).toEqual(["./a.js", "../b.js", "./c.js", "./d.js"]);
  });
});

describe("published Skyline package", () => {
  let temporary: string, consumer: string, installed: string, packed: PackResult;
  // The consumer's own `three` and `@types/three`: this repository's, or another series the peer
  // range accepts (docs/development.md, "Updating dependencies").
  const hostModules = path.resolve(root, process.env["SKYLINE_HOST_MODULES"] || "node_modules");
  // Every other type package is this repository's, so the host folder needs only those two.
  const hostTypes = async () => (await readdir(path.join(root, "node_modules/@types"))).map((name) => ({ name, from: path.join(name === "three" ? hostModules : path.join(root, "node_modules"), "@types", name) }));
  beforeAll(async () => {
    // The check runner builds the package itself, before this and the browser suites start:
    // building here would rebuild dist/ under the suites reading it.
    if (!process.env["SKYLINE_PACKAGE_BUILT"]) await buildPackage();
    temporary = await mkdtemp(path.join(os.tmpdir(), "skyline-package-test-"));
    consumer = path.join(temporary, "consumer");
    installed = path.join(consumer, "node_modules/@a2f0/skyline");
    await mkdir(installed, { recursive: true });
    const output = execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", temporary], { cwd: root, encoding: "utf8" });
    packed = (JSON.parse(output) as PackResult[])[0]!;
    execFileSync("tar", ["-xzf", path.join(temporary, packed.filename), "--strip-components=1", "-C", installed]);
    // Only declared dependencies come from the local cache. Package code/assets
    // come exclusively from the tarball; the consumer has no source checkout.
    await symlink(path.join(hostModules, "three"), path.join(consumer, "node_modules/three"));
    await mkdir(path.join(consumer, "node_modules/@types"));
    for (const { name, from } of await hostTypes()) await symlink(from, path.join(consumer, "node_modules/@types", name));
    await writeFile(path.join(consumer, "package.json"), '{"name":"skyline-consumer","type":"module"}\n');
  }, { timeout: 60_000 });
  afterAll(async () => { if (temporary) await rm(temporary, { recursive: true, force: true }); });

  test("packs complete runtime assets and declarations without repository-only files", async () => {
    const files = packed.files.map(({ path: file }) => file);
    expect(files.every((file) => /^(lib\/|site\/|docs\/(package|skyline-geography)\.md$|NOTICE\.md$|README\.md$|package\.json$)/.test(file))).toBe(true);
    for (const file of await publishedFiles()) expect(files).toContain(`site/${file}`);
    // The favicons and the metrics page are the deployed site's alone. The pages link the favicons
    // at the origin's root, where a host serving a copy of the pages has its own.
    for (const file of await deployedFiles()) expect(files).not.toContain(`site/${file}`);
    // Nor its `_headers`, which keeps the standalone site out of search: a host keeps its own headers.
    expect(files).not.toContain("site/_headers");
    for (const file of ["lib/skyline-package.d.ts", "lib/skyline-shell.d.ts", "lib/skyline-three.d.ts", "lib/three-engine.d.ts", "site/vendor/three-r188.bundle.js", "site/skyline-viewer.js", "site/viewer.css", "lib/skyline-scene.d.ts", "lib/package-assets.d.ts", "lib/models/building-kit.d.ts", "lib/models/window-illumination.d.ts", "lib/models/celebrations.d.ts", "lib/vendor/three-r188.d.ts", "site/vendor/THREE-LICENSE.txt", "NOTICE.md"]) expect(files).toContain(file);
    expect(files.some((file) => /\.secrets|terraform|scripts\/|tests\/|skyline\.jpg|skyline\.svg$/.test(file))).toBe(false);
    const metadata = JSON.parse(await readFile(path.join(installed, "package.json"), "utf8")) as { name: string; private?: boolean; publishConfig?: { access?: string }; scripts: Record<string, string> };
    expect(metadata.name).toBe("@a2f0/skyline");
    expect(metadata.private).not.toBe(true);
    // npm publishes a scoped package as restricted unless told otherwise.
    expect(metadata.publishConfig?.access).toBe("public");
    expect(metadata.scripts["postinstall"]).toBeUndefined();
    expect(metadata.scripts["prepare"]).toBeUndefined();
  });

  test("imports in Node without a DOM and resolves strict consumer types using the host engine", async () => {
    await writeFile(path.join(consumer, "entry.ts"), `
import { mountSkyline } from '@a2f0/skyline';
import type { BuildingModel, SkylineInstance, SkylineThree, StudyView } from '@a2f0/skyline';
import * as engine from '@a2f0/skyline/three';
// Hosts built against 0.2.1 or earlier may import the shadow type r186 removed.
import { PCFShadowMap, PCFSoftShadowMap } from '@a2f0/skyline/three';
import { PCFShadowMap as threePCF, PCFSoftShadowMap as threePCFSoft } from 'three';
import { createGeographicSkyline } from '@a2f0/skyline/scene';
import { createCrainBuilding } from '@a2f0/skyline/models/crain-communications';
import { geographicBuildings } from '@a2f0/skyline/models/skyline-geography-data';
import { celebrations } from '@a2f0/skyline/models/celebrations';
import { createWindowIllumination } from '@a2f0/skyline/models/window-illumination';
import type { WindowIllumination } from '@a2f0/skyline/models/window-illumination';
import { copySkylineAssets } from '@a2f0/skyline/build';
import { Group } from 'three';
export function mount(container: HTMLElement): SkylineInstance {
  const skyline = mountSkyline(container, { assetsUrl: '/static/skyline/', three: import('@a2f0/skyline/three') });
  const element: HTMLElement = skyline.element;
  const ready: Promise<void> = skyline.ready;
  void element; void ready;
  return mountSkyline(container, { assetsUrl: new URL('https://example.com/skyline/'), title: 'Skyline', controls: 'open', colour: true, theme: 'light', attribution: false, three: engine });
}
const shared: SkylineThree = engine;
const building: BuildingModel = createCrainBuilding();
const skyline = createGeographicSkyline();
const illumination: WindowIllumination = skyline.models.find(model => model.illumination)!.illumination!;
illumination.set('cubs');
const lit = illumination.active === 'cubs' && illumination.litWindows > 0 && illumination.presets.some(preset => preset.id === 'cubs') && skyline.models.filter(model => model.illumination).length === 1;
illumination.set(null);
const view: StudyView = skyline.drawingView;
console.log(JSON.stringify({ dom: typeof window, copy: typeof copySkylineAssets, engine: Object.keys(shared).sort(),
  lights: lit && illumination.active === null && illumination.litWindows === 0 && celebrations.length === 6 && typeof createWindowIllumination === 'function',
  hostEngine: building.building instanceof Group && skyline.models.every(model => model.building instanceof Group),
  models: skyline.models.length, records: geographicBuildings.length, triangles: building.triangleCount, align: view.align,
  shadowTypes: PCFShadowMap === threePCF && PCFSoftShadowMap === threePCFSoft && shared.PCFShadowMap === threePCF }));
`);
    await writeFile(path.join(consumer, "tsconfig.json"), JSON.stringify({
      compilerOptions: { target: "es2023", module: "nodenext", moduleResolution: "nodenext", strict: true, types: [], lib: ["es2023", "dom", "dom.iterable"], outDir: "compiled", skipLibCheck: false },
      include: ["entry.ts"],
    }));
    execFileSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", path.join(consumer, "tsconfig.json")], { encoding: "utf8" });
    const output = execFileSync("node", [path.join(consumer, "compiled/entry.js")], { cwd: consumer, encoding: "utf8" });
    const result = JSON.parse(output) as { dom: string; copy: string; engine: string[]; hostEngine: boolean; models: number; records: number; triangles: number; align: string; lights: boolean; shadowTypes: boolean };
    expect(result.dom).toBe("undefined");
    // `@a2f0/skyline/three` hands the viewer exactly what the assets' engine module exports.
    const vendored = await readFile(path.join(installed, "site/vendor/three-r188.js"), "utf8");
    expect(result.engine).toEqual(/export const \{ ([^}]+) \} = engine;/.exec(vendored)![1]!.split(", ").sort());
    expect(Object.keys(await import(path.join(root, "src/vendor/three-r188.js"))).sort()).toEqual(result.engine);
    expect(result.copy).toBe("function");
    expect(result.hostEngine).toBe(true);
    expect(result.models).toBe(result.records);
    expect(result.triangles).toBeGreaterThan(0);
    expect(result.align).toBe("bottom");
    expect(result.lights).toBe(true);
    // The viewer's shadow type, and the removed one an earlier release exported, still
    // resolve to the host's own constants.
    expect(result.shadowTypes).toBe(true);
    expect(result.engine).toContain("PCFShadowMap");
    expect(result.engine).toContain("PCFSoftShadowMap");
  }, { timeout: 60_000 });

  test("builds a GitHub source install with declared dependencies and the host's compiler and types", async () => {
    const host = path.join(temporary, "github-consumer");
    const source = path.join(host, "node_modules/.bun/@a2f0+skyline@github/node_modules/@a2f0/skyline");
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
    for (const file of tracked) {
      const destination = path.join(source, file);
      await mkdir(path.dirname(destination), { recursive: true });
      await cp(path.join(root, file), destination);
    }
    for (const dependency of ["typescript", "@tsconfig", "@webgpu"]) {
      await symlink(path.join(root, "node_modules", dependency), path.join(host, "node_modules", dependency));
    }
    // GitHub installs receive declared runtime dependencies, including the
    // standalone analytics artifact copied into the site's assets.
    await mkdir(path.join(host, "node_modules/@a2f0"), { recursive: true });
    await symlink(path.join(root, "node_modules/@a2f0/ct-client"), path.join(host, "node_modules/@a2f0/ct-client"));
    // Real type files behind Bun-style symlinks reproduce declaration
    // portability failures that a flat checkout dependency layout can conceal.
    const types = path.join(host, "node_modules/.bun/types/node_modules/@types");
    for (const { name, from } of await hostTypes()) await cp(from, path.join(types, name), { recursive: true, dereference: true });
    await symlink(types, path.join(host, "node_modules/@types"));
    // The installed GitHub source has neither generated artifacts nor its own
    // node_modules. The consuming application's postinstall builds it explicitly.
    expect(await Bun.file(path.join(source, "lib/skyline-package.js")).exists()).toBe(false);
    // Existing hosts use the documented original source path; keep proving
    // that it forwards to the grouped implementation without local dev deps.
    execFileSync(process.execPath, [path.join(source, "scripts/build-package.ts")], { cwd: host, stdio: "pipe" });
    const { mountSkyline } = await import(pathToFileURL(path.join(source, "lib/skyline-package.js")).href) as { mountSkyline: unknown };
    expect(typeof mountSkyline).toBe("function");
    for (const file of await publishedFiles()) expect(await Bun.file(path.join(source, "site", file)).exists()).toBe(true);
    // HTML loads the bootstrap as a classic script, including in GitHub installs
    // under node_modules where automatic module detection can append exports.
    new Script(await readFile(path.join(source, "site/study-loader.js"), "utf8"));
    expect(await Bun.file(path.join(source, "lib/skyline-package.d.ts")).exists()).toBe(true);
  }, { timeout: 60_000 });

  test("the complete viewer's entrypoints import without the optional Three.js peer", async () => {
    const withoutPeer = path.join(temporary, "without-peer");
    const packageDirectory = path.join(withoutPeer, "node_modules/@a2f0/skyline");
    await mkdir(packageDirectory, { recursive: true });
    execFileSync("tar", ["-xzf", path.join(temporary, packed.filename), "--strip-components=1", "-C", packageDirectory]);
    const output = execFileSync("node", ["--input-type=module", "--eval", `
import { mountSkyline } from '@a2f0/skyline';
import { copySkylineAssets } from '@a2f0/skyline/build';
let missingPeer = false;
try { await import('three'); } catch (error) { missingPeer = error.code === 'ERR_MODULE_NOT_FOUND'; }
console.log(JSON.stringify({ mount: typeof mountSkyline, copy: typeof copySkylineAssets, missingPeer }));
`], { cwd: withoutPeer, encoding: "utf8" });
    expect(JSON.parse(output)).toEqual({ mount: "function", copy: "function", missingPeer: true });
  });

  test("bundles a small browser entry and mounts the complete viewer in the page from a nested host path, with remount cleanup", async () => {
    const publicDirectory = path.join(consumer, "public");
    await mkdir(publicDirectory, { recursive: true });
    const { copySkylineAssets } = await import(pathToFileURL(path.join(installed, "lib/package-assets.js")).href) as { copySkylineAssets(destination: string): Promise<void> };
    await copySkylineAssets(path.join(publicDirectory, "nested/skyline"));
    // The copy brings no favicons to shadow the host's own at its root, and no metrics page.
    for (const file of await deployedFiles()) expect(await Bun.file(path.join(publicDirectory, "nested/skyline", file)).exists()).toBe(false);
    // The fixture mounts into #host, or into #second for a second instance, and records how
    // each instance's `ready` settles, so the page can be read at any point.
    await writeFile(path.join(consumer, "browser.ts"), `
import { mountSkyline } from '@a2f0/skyline';
const instances = {};
window.settled = {};
window.mountFixture = (options = {}, slot = 'host') => {
  instances[slot]?.destroy();
  const skyline = mountSkyline(document.querySelector('#' + slot), { assetsUrl: '/nested/skyline', ...options });
  instances[slot] = skyline;
  window.settled[slot] = 'pending';
  skyline.ready.then(() => { window.settled[slot] = 'ready'; }, (error) => { window.settled[slot] = 'rejected: ' + error.message; });
  return skyline;
};
window.destroyFixture = (slot = 'host') => instances[slot].destroy();
// A host whose own content is in a shadow root, as a web component's would be.
window.mountNested = () => {
  const outer = document.querySelector('#outer');
  const shadow = outer.shadowRoot ?? outer.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<div id="inner" style="width:400px;height:300px"></div>';
  const skyline = mountSkyline(shadow.querySelector('#inner'), { assetsUrl: '/nested/skyline' });
  instances.nested = skyline;
  window.settled.nested = 'pending';
  skyline.ready.then(() => { window.settled.nested = 'ready'; }, (error) => { window.settled.nested = 'rejected: ' + error.message; });
};
// A host whose own content is in a closed shadow root: only the viewer's element is in reach.
window.mountClosed = () => {
  const closed = document.querySelector('#closed').attachShadow({ mode: 'closed' });
  closed.innerHTML = '<div style="width:600px;height:400px"></div>';
  const skyline = mountSkyline(closed.firstElementChild, { assetsUrl: '/nested/skyline' });
  instances.closed = skyline;
  window.closedRegion = skyline.element;
  window.settled.closed = 'pending';
  skyline.ready.then(() => { window.settled.closed = 'ready'; }, (error) => { window.settled.closed = 'rejected: ' + error.message; });
};
const query = new URLSearchParams(location.search);
window.mountFixture({ colour: query.get('colour') === '1', ...(query.has('theme') ? { theme: query.get('theme') } : {}) });
`);
    const bundle = await Bun.build({ entrypoints: [path.join(consumer, "browser.ts")], outdir: publicDirectory, target: "browser", format: "esm", minify: true });
    expect(bundle.success).toBe(true);
    expect(bundle.outputs).toHaveLength(1);
    // The loader holds the shell, the module preloading and the loading silhouette, which it
    // paints before any asset arrives (about 8 KB, docs/package.md); this fixture adds about
    // 1.2 KB. The scene's code stays in the assets.
    expect(bundle.outputs[0]!.size, "mounting should not pull scene geometry or Three.js into the host bundle").toBeLessThan(9216);
    // A host page whose styles would reach a viewer they could: rules for every element and
    // its buttons, a right-to-left direction, inherited type and colour, and a custom
    // property the viewer uses. The viewer's own class names appear in the host too, where
    // the viewer's styles must not reach them.
    await writeFile(path.join(publicDirectory, "index.html"), `<!doctype html><html dir="rtl" style="--viewer-controls:400px"><head><style>
      body{margin:0;color:rgb(77,77,77);font:40px cursive;letter-spacing:9px}
      *{box-sizing:content-box;text-transform:uppercase}
      #host,#second{height:100vh;width:100vw}
      button{font-size:80px!important;padding:40px}
      .loading,.control-bar,.skyline-3d{position:static;color:rgb(77,77,77)}
    </style></head><body><div id="host"></div><div id="second" hidden></div><div id="outer"></div><div id="closed"></div><p class="loading" id="host-loading">host</p><script type="module" src="browser.js"></script></body></html>`);
    const server = await startServer(publicDirectory);
    let browser: Browser | undefined;
    // The viewer's shadow root in a slot, and its 3D scene's study on the scene's canvas.
    type Hooked = Window & { mountFixture(options?: object, slot?: string): void; destroyFixture(slot?: string): void; settled: Record<string, string> };
    const settled = (page: Page, slot = "host") => page.waitForFunction((slot) => (window as unknown as Hooked).settled[slot] !== "pending", slot, { timeout: 60_000 }).then(() => page.evaluate((slot) => (window as unknown as Hooked).settled[slot], slot));
    const sceneReady = (page: Page, slot = "host") => page.evaluate((slot) => {
      const canvas = document.querySelector(`#${slot} > [role=region]`)?.shadowRoot?.querySelector<HTMLCanvasElement>(".skyline-3d > #viewport > #building");
      return Boolean((canvas as HTMLCanvasElement & { __buildingStudy?: { ready: boolean } } | null | undefined)?.__buildingStudy?.ready);
    }, slot);
    const mount = (page: Page, options: object = {}, slot = "host") => page.evaluate(([options, slot]) => (window as unknown as Hooked).mountFixture(options, slot), [options, slot] as const);
    const focused = (page: Page) => page.evaluate(() => {
      let active = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return active?.id;
    });
    try {
      browser = await launchChrome();
      for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        const page = await browser.newPage({ viewport, reducedMotion: viewport.width < 600 ? "reduce" : "no-preference", hasTouch: viewport.width < 600 });
        const errors: string[] = [], external: string[] = [], warnings: string[] = [], requested: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => { if (message.type() === "warning") warnings.push(message.text()); });
        page.on("request", (request) => {
          requested.push(request.url());
          if (!request.url().startsWith(server.origin) && !request.url().startsWith("data:")) external.push(request.url());
        });
        try {
          await page.goto(server.origin);
          // The viewer renders in the host's document, in its region's shadow root, which is
          // busy until the 3D skyline's first frame; no frame is involved.
          const region = page.locator("#host > [role=region]");
          expect(await region.getAttribute("aria-label")).toBe("Interactive Chicago skyline");
          expect(await settled(page)).toBe("ready");
          expect(await region.getAttribute("aria-busy")).toBeNull();
          expect(await sceneReady(page)).toBe(true);
          expect(await page.locator("iframe").count()).toBe(0);
          expect(await page.evaluate(() => document.querySelector("#host > [role=region]")!.shadowRoot!.mode)).toBe("open");
          const box = (await region.boundingBox())!;
          expect([box.width, box.height], "the viewer fills its container").toEqual([viewport.width, viewport.height]);
          expect(await page.locator("#stars circle").count(), "the stars render in the page").toBe(96);
          // The stars come out after the skyline's first frame: they fade in, or, with reduced
          // motion, simply appear.
          expect(await page.locator("#stars").isVisible()).toBe(true);
          expect(await page.locator("#stars").evaluate((sky) => getComputedStyle(sky).transitionDuration)).toBe(viewport.width < 600 ? "0s" : "1.6s");
          await page.waitForFunction(() => getComputedStyle(document.querySelector("#host > [role=region]")!.shadowRoot!.querySelector("#stars")!).opacity === "1");
          // Without the host's engine, the scene loads the copy in the assets.
          expect(requested.some((url) => url.endsWith("/nested/skyline/vendor/three-r188.bundle.js"))).toBe(true);
          await page.locator("#embedded-original").waitFor({ state: "hidden" });
          expect(await page.locator(".controls").count(), "a host's viewer has no site toolbar").toBe(0);
          expect(await page.locator("#skyline-3d-scene").isVisible()).toBe(true);
          expect(await page.locator("#show-original").isHidden()).toBe(true);

          // Neither page's styles reach the other: the host's rules, direction, type and
          // custom properties stay out of the viewer, and the viewer's class rules stay out of
          // the host's elements.
          const isolation = await page.evaluate(() => {
            const root = document.querySelector("#host > [role=region]")!.shadowRoot!;
            const star = root.querySelector("#menu-toggle")!, scene = root.querySelector<HTMLElement>(".skyline-3d")!, bar = root.querySelector(".control-bar")!;
            const hostLoading = getComputedStyle(document.querySelector("#host-loading")!);
            return {
              direction: getComputedStyle(bar).direction, transform: getComputedStyle(star).textTransform, spacing: getComputedStyle(bar).letterSpacing,
              color: getComputedStyle(scene).color, inset: getComputedStyle(scene).getPropertyValue("--viewer-controls").trim(),
              hostLoading: [hostLoading.position, hostLoading.color],
            };
          });
          expect(isolation).toEqual({ direction: "ltr", transform: "none", spacing: "normal", color: "rgb(221, 221, 221)", inset: "0px", hostLoading: ["static", "rgb(77, 77, 77)"] });
          // A host's bar starts folded behind its star, though the site's own viewer opens it.
          expect(await page.locator("#menu-toggle").getAttribute("aria-expanded")).toBe("false");
          expect(await page.locator("#camera-views").isHidden()).toBe(true);
          await page.locator("#menu-toggle").click();
          expect(await page.locator("#show-original").isVisible()).toBe(true);
          expect(await page.locator("#show-original").evaluate((button) => parseFloat(getComputedStyle(button).fontSize))).toBeLessThan(20);
          expect(await page.locator(".attribution").isVisible(), "the OpenStreetMap credit shows by default").toBe(true);

          // A press inside the viewer reaches the host as any press does, compatibility
          // mousedown included, so a host's menus close and its windows raise.
          await page.evaluate(() => {
            const host = window as unknown as { presses: string[] };
            host.presses = [];
            for (const type of ["pointerdown", "mousedown"]) document.addEventListener(type, () => host.presses.push(type));
          });
          const canvas = (await page.locator(".skyline-3d > #viewport > #building").boundingBox())!;
          await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + 40);
          expect(await page.evaluate(() => (window as unknown as { presses: string[] }).presses)).toEqual(["pointerdown", "mousedown"]);
          // Keys act only for the viewer they are pressed in: F outside it requests no
          // fullscreen; on its canvas it shows the viewer's element.
          await page.evaluate(() => {
            const host = window as unknown as { fullscreen: number };
            host.fullscreen = 0;
            document.querySelector<HTMLElement>("#host > [role=region]")!.requestFullscreen = async () => { host.fullscreen += 1; };
          });
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          await page.keyboard.press("f");
          expect(await page.evaluate(() => (window as unknown as { fullscreen: number }).fullscreen)).toBe(0);
          await page.locator(".skyline-3d > #viewport > #building").focus();
          await page.keyboard.press("f");
          expect(await page.evaluate(() => (window as unknown as { fullscreen: number }).fullscreen)).toBe(1);

          await page.locator("#show-original").click();
          await page.locator("#return-skyline-3d").waitFor({ state: "visible" });
          expect(await page.locator("#drawing").getAttribute("src")).toBe(`${server.origin}/nested/skyline/skyline-original-fit.svg`);
          expect(await page.locator("#drawing").evaluate((image) => (image as HTMLImageElement).decode().then(() => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
          await page.locator("#return-skyline-3d").click();
          expect(await focused(page)).toBe("show-original");

          // Remounting releases the last instance: its canvas loses its WebGL context, and
          // its element leaves the page.
          await page.evaluate(() => {
            const root = document.querySelector("#host > [role=region]")!.shadowRoot!;
            (window as unknown as { lastCanvas: HTMLCanvasElement }).lastCanvas = root.querySelector<HTMLCanvasElement>("#building")!;
          });
          await mount(page);
          expect(await settled(page)).toBe("ready");
          expect(await page.evaluate(() => (window as unknown as { lastCanvas: HTMLCanvasElement }).lastCanvas.getContext("webgl2")!.isContextLost())).toBe(true);
          expect(await page.locator("#host > [role=region]").count()).toBe(1);
          // A lost graphics context says so, and brings back the way to the drawing.
          await page.evaluate(() => document.querySelector("#host > [role=region]")!.shadowRoot!.querySelector<HTMLCanvasElement>("#building")!
            .getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());
          await page.locator("#embedded-original").waitFor({ state: "visible" });
          expect(await page.locator("#loading").textContent()).toContain("graphics context was interrupted");

          // The host can start the scene's control bar open; it starts closed above.
          await mount(page, { controls: "open" });
          expect(await settled(page)).toBe("ready");
          expect(await page.locator("#menu-toggle").getAttribute("aria-expanded")).toBe("true");
          expect(await page.locator("#camera-views").isVisible()).toBe(true);
          expect(await page.locator("#colour").getAttribute("aria-pressed")).toBe("false");
          await mount(page, { controls: "open", colour: true });
          expect(await settled(page)).toBe("ready");
          expect(await page.locator(".control-bar").evaluate((bar) => getComputedStyle(bar).backgroundColor)).toBe("rgb(245, 245, 245)");
          expect(await page.locator("#colour").getAttribute("aria-pressed")).toBe("true");
          await page.locator("#colour").click();
          expect(await page.locator("#colour").getAttribute("aria-pressed")).toBe("false");
          expect(await page.locator(".skyline-viewer").evaluate((viewer) => getComputedStyle(viewer).backgroundColor)).toBe("rgb(0, 0, 0)");
          expect(await page.locator("#stars").isVisible()).toBe(true);
          expect(await page.locator(".control-bar").evaluate((bar) => getComputedStyle(bar).colorScheme)).toBe("light");
          await mount(page, { theme: "dark", colour: true });
          expect(await settled(page)).toBe("ready");
          expect(await page.locator(".control-bar").evaluate((bar) => getComputedStyle(bar).backgroundColor)).toBe("rgb(8, 8, 8)");
          expect(await page.locator(".skyline-viewer").evaluate((viewer) => getComputedStyle(viewer).backgroundColor)).toBe("rgb(0, 0, 0)");
          expect(await page.locator("#colour").getAttribute("aria-pressed")).toBe("true");
          for (const theme of ["auto", null]) {
            expect(await page.evaluate((theme) => { try { (window as unknown as Hooked).mountFixture({ theme }); return ""; } catch (error) { return String(error); } }, theme))
              .toBe('TypeError: Skyline theme must be "light" or "dark".');
          }
          expect(await page.evaluate(() => { try { (window as unknown as Hooked).mountFixture({ colour: "true" }); return ""; } catch (error) { return String(error); } }))
            .toBe("TypeError: Skyline colour must be a boolean.");
          await mount(page, { controls: "open", attribution: false, title: "Chicago at night" });
          expect(await settled(page)).toBe("ready");
          expect(await page.locator("#host > [role=region]").getAttribute("aria-label")).toBe("Chicago at night");
          expect(await page.locator(".attribution").isHidden()).toBe(true);
          expect(await page.locator("#camera-hint").isVisible()).toBe(true);
          expect(await page.evaluate(() => { try { (window as unknown as Hooked).mountFixture({ controls: "wide" }); return ""; } catch (error) { return String(error); } }))
            .toBe('TypeError: Skyline controls must be "open" or "closed".');
          // The site's toolbar is not an option: a host's viewer never has it.
          await mount(page, { navigation: true });
          expect(await settled(page)).toBe("ready");
          expect(await page.locator(".controls").count()).toBe(0);

          // Two instances side by side each run their own scene.
          await page.evaluate(() => {
            document.querySelector<HTMLElement>("#host")!.style.width = "50vw";
            const second = document.querySelector<HTMLElement>("#second")!;
            second.hidden = false;
            // The host page is right-to-left, so #host now fills its right half.
            second.style.cssText = "position:fixed;top:0;left:0;width:50vw;height:100vh";
          });
          await mount(page, { theme: "light" }, "second");
          expect(await settled(page, "second")).toBe("ready");
          expect(await page.locator("#host .skyline-viewer").getAttribute("data-theme")).toBe("dark");
          expect(await page.locator("#second .skyline-viewer").getAttribute("data-theme")).toBe("light");
          expect(await Promise.all(["host", "second"].map((slot) => page.locator(`#${slot} .control-bar`).evaluate((bar) => getComputedStyle(bar).colorScheme)))).toEqual(["dark", "light"]);
          expect(await page.locator("#second .skyline-viewer").evaluate((viewer) => getComputedStyle(viewer).backgroundColor)).toBe("rgb(0, 0, 0)");
          expect(await page.locator("#second #stars").isVisible()).toBe(true);
          expect([await sceneReady(page), await sceneReady(page, "second")]).toEqual([true, true]);
          const expanded = () => Promise.all(["host", "second"].map((slot) => page.locator(`#${slot} #menu-toggle`).getAttribute("aria-expanded")));
          expect(await expanded()).toEqual(["false", "false"]);
          await page.locator("#second #menu-toggle").click();
          expect(await expanded()).toEqual(["false", "true"]);
          await page.locator("#host #menu-toggle").click();
          expect(await expanded()).toEqual(["true", "true"]);
          // Escape folds only the bar it is pressed in.
          await page.locator("#second #camera-views button").first().focus();
          await page.keyboard.press("Escape");
          expect(await expanded()).toEqual(["true", "false"]);
          // Away from the page's corner, and scaled by a host's transform, a building's menu
          // still opens at the pointer.
          await page.evaluate(() => Object.assign(document.querySelector<HTMLElement>("#host")!.style, { transform: "scale(0.8)", transformOrigin: "100% 0" }));
          const aon = await page.evaluate(() => {
            const canvas = document.querySelector("#host > [role=region]")!.shadowRoot!.querySelector<HTMLCanvasElement & { __buildingStudy: { projectPoint(id: string, point: number[]): [number, number] } }>("#building")!;
            const box = canvas.getBoundingClientRect(), [u, v] = canvas.__buildingStudy.projectPoint("layer3", [284, 200, -50]);
            return { x: box.x + u * box.width, y: box.y + v * box.height, left: box.x };
          });
          expect(aon.left, "the host's half of the page is its right half").toBeGreaterThan(viewport.width / 3);
          await page.mouse.click(aon.x, aon.y, { button: "right" });
          const menu = (await page.locator("#host #building-menu").boundingBox())!;
          // It stands at the pointer's height, inside this viewer's half of the page.
          const half = (await page.locator("#host > [role=region]").boundingBox())!;
          const atPointer = Math.min(Math.abs(menu.y - aon.y), Math.abs(menu.y + menu.height - aon.y)) < 1;
          const inside = menu.x >= half.x && menu.x + menu.width <= half.x + half.width;
          expect({ atPointer, inside }, JSON.stringify({ menu, aon, half })).toEqual({ atPointer: true, inside: true });
          await page.keyboard.press("Escape");
          await page.evaluate(() => { document.querySelector<HTMLElement>("#host")!.style.transform = ""; });
          await page.evaluate(() => (window as unknown as Hooked).destroyFixture("second"));
          expect(await sceneReady(page)).toBe(true);
          await page.evaluate(() => {
            document.querySelector<HTMLElement>("#host")!.style.width = "";
            document.querySelector<HTMLElement>("#second")!.hidden = true;
          });

          // On a phone, where a building's detail scrolls inside its panel, its scrolling stops
          // there: it never scrolls the host page beneath, here made taller than the window.
          if (viewport.width < 600) {
            await page.evaluate(() => document.body.append(Object.assign(document.createElement("div"), { id: "spacer" })));
            await page.evaluate(() => document.querySelector<HTMLElement>("#spacer")!.style.setProperty("height", "150vh"));
            // The scene has just grown back to the page's width; a resize closes its menu, so
            // let it settle first.
            await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const point = await page.evaluate(() => {
              const canvas = document.querySelector("#host > [role=region]")!.shadowRoot!.querySelector<HTMLCanvasElement>("#building")!;
              const box = canvas.getBoundingClientRect(), [u, v] = canvas.__buildingStudy!.projectPoint("layer3", [284, 200, -50]);
              return { x: box.x + u * box.width, y: box.y + v * box.height };
            });
            await page.mouse.click(point.x, point.y, { button: "right" });
            await page.locator("#host #building-detail-link").click();
            await page.waitForFunction(() => document.querySelector("#host > [role=region]")!.shadowRoot!.querySelector(".detail-host")?.shadowRoot?.querySelector<HTMLCanvasElement>("#building")?.__buildingStudy?.ready, null, { timeout: 60_000 });
            const scroller = page.locator("#host .detail-frame");
            const box = (await scroller.boundingBox())!;
            await page.mouse.move(box.x + box.width / 2, box.y + 40);
            for (let step = 0; step < 12; step += 1) await page.mouse.wheel(0, 400);
            await page.waitForTimeout(300);
            expect(await scroller.evaluate((frame) => frame.scrollHeight > frame.clientHeight && frame.scrollTop + frame.clientHeight >= frame.scrollHeight - 1), "the detail scrolls to its end").toBe(true);
            expect(await page.evaluate(() => scrollY), "the host page stays put").toBe(0);
            await page.keyboard.press("Escape");
            await page.evaluate(() => document.querySelector("#spacer")!.remove());
          }

          // Destroyed while it loads, an instance never settles and leaves nothing running;
          // the next mounts normally. Each stage is held in turn: the scene's markup, then, in
          // a page that has yet to load it, the scene's code.
          for (const stage of ["skyline-3d.html", "skyline-3d.js"]) {
            let release!: () => void;
            const held = new Promise<void>((resolve) => { release = resolve; });
            // Destroying aborts the held fetch, which then has nothing to continue.
            await page.route(`**/${stage}`, async (route) => { await held; await route.continue().catch(() => {}); });
            if (stage.endsWith(".js")) {
              await page.reload();
              // The scene's markup has arrived; its own outline stays hidden behind the shell's.
              await page.locator(".skyline-trace").waitFor({ state: "attached" });
            } else {
              await mount(page);
            }
            // The stars arrive first but wait for the skyline, here on the dark backdrop.
            await page.locator("#host #stars circle").first().waitFor({ state: "attached" });
            expect(await page.locator("#host #stars").isVisible(), `the stars wait while ${stage} loads`).toBe(false);
            expect(await page.locator("#host #embedded-original").isHidden(), `show original waits while ${stage} loads`).toBe(true);
            // Keep the destroyed instance's root, which the page no longer shows, to see that
            // nothing starts in it once the held load arrives.
            await page.evaluate(() => {
              (window as unknown as { destroyedRoot: ShadowRoot }).destroyedRoot = document.querySelector("#host > [role=region]")!.shadowRoot!;
              (window as unknown as Hooked).destroyFixture();
            });
            release();
            await page.unroute(`**/${stage}`);
            await page.waitForTimeout(1000);
            expect(await page.evaluate(() => (window as unknown as Hooked).settled["host"]), `destroyed while ${stage} loads`).toBe("pending");
            expect(await page.locator("#host > [role=region]").count()).toBe(0);
            expect(await page.evaluate(() => {
              const root = (window as unknown as { destroyedRoot: ShadowRoot }).destroyedRoot;
              const canvas = root.querySelector<HTMLCanvasElement>("#building");
              return { markup: Boolean(canvas), study: Boolean(canvas?.__buildingStudy), loading: root.querySelector<HTMLElement>("#loading")?.hidden ?? null };
            }), `nothing starts after destroying while ${stage} loads`).toEqual(stage.endsWith(".html")
              // The scene's markup never arrives,
              ? { markup: false, study: false, loading: null }
              // or arrives before its code, which then never starts the scene.
              : { markup: true, study: false, loading: false });
            await mount(page);
            expect(await settled(page)).toBe("ready");
          }

          // A cold light boot stays light at every asynchronous boundary, including
          // before styles arrive and while only the loading outline is visible. The shell's
          // silhouette shows from the mount, before any asset, in one place throughout.
          let silhouette: { x: number; y: number; width: number; height: number } | undefined;
          for (const stage of ["viewer.css", "skyline-viewer.js", "skyline-3d.html", "skyline-3d.js"]) {
            let release!: () => void;
            const held = new Promise<void>((resolve) => { release = resolve; });
            await page.route(`**/${stage}`, async (route) => { await held; await route.continue().catch(() => {}); });
            try {
              await page.goto(`${server.origin}/?colour=1`, { waitUntil: "domcontentloaded" });
              const host = page.locator("#host > [role=region]");
              await host.waitFor();
              expect(await host.evaluate((node) => [getComputedStyle(node).backgroundColor, getComputedStyle(node).colorScheme]))
                .toEqual(["rgb(245, 245, 245)", "light"]);
              expect(await host.getAttribute("aria-busy")).toBe("true");
              const boot = page.locator(".skyline-boot-line");
              expect(await boot.isVisible(), `the silhouette shows while ${stage} loads`).toBe(true);
              expect(await boot.evaluate((node) => getComputedStyle(node).stroke)).toBe("rgb(85, 85, 85)");
              expect(await page.locator(".skyline-boot-curtain").evaluate((node) => getComputedStyle(node).animationName))
                .toBe(viewport.width < 600 ? "none" : "skyline-boot-sweep");
              const box = (await boot.boundingBox())!;
              silhouette ??= box;
              expect(box, `the silhouette stays put while ${stage} loads`).toEqual(silhouette);
              if (stage.startsWith("skyline-3d")) {
                await page.locator(".skyline-viewer").waitFor();
                expect(await page.locator(".skyline-viewer").evaluate((node) => getComputedStyle(node).backgroundColor)).toBe("rgb(245, 245, 245)");
                expect(await page.locator("#stars").isVisible()).toBe(false);
                expect(await page.locator("#embedded-original").isHidden(), `show original waits while ${stage} loads`).toBe(true);
              }
              if (stage === "skyline-3d.js") {
                // The markup's own outline arrives hidden: one silhouette shows.
                await page.locator(".skyline-trace").waitFor({ state: "attached" });
                expect(await page.locator(".skyline-trace").evaluate((node) => getComputedStyle(node).visibility)).toBe("hidden");
                expect(await page.locator(".skyline-boot").count()).toBe(1);
                expect((await boot.boundingBox())!, "the silhouette stays put as the scene's markup arrives").toEqual(silhouette);
              }
            } finally { release(); await page.unroute(`**/${stage}`); }
            expect(await settled(page)).toBe("ready");
            expect(await page.locator(".skyline-boot").count(), "the silhouette leaves at the first frame").toBe(0);
            expect(await page.locator("#colour").getAttribute("aria-pressed")).toBe("true");
            expect(await page.locator("#embedded-original").isHidden(), "the working scene provides its own original control").toBe(true);
          }

          for (const theme of ["light", "dark"]) {
            // The fallback is also available when the scene's markup never arrives.
            await page.route("**/skyline-3d.html", (route) => route.abort());
            await page.goto(`${server.origin}/?theme=${theme}`);
            expect(await settled(page)).toMatch(/^rejected: /);
            await page.locator("#embedded-original").click();
            expect(await page.locator("#drawing").isVisible()).toBe(true);
            await page.locator("#return-skyline-3d").press("Enter");
            expect(await focused(page)).toBe("embedded-original");
            await page.unroute("**/skyline-3d.html");
            // The host can still choose the SVG if the 3D scene's module fails, and `ready`
            // says the scene could not start.
            await page.route("**/skyline-3d.js", (route) => route.abort());
            await page.goto(`${server.origin}/?theme=${theme}`);
            expect(await settled(page)).toMatch(/^rejected: /);
            expect(await page.locator("#loading").textContent()).toContain("WebGL 2");
            expect(await page.locator("#loading").evaluate((node) => getComputedStyle(node).color)).toBe(theme === "light" ? "rgb(68, 68, 68)" : "rgb(187, 187, 187)");
            expect(await page.locator("#menu-toggle").isDisabled()).toBe(true);
            expect(await page.locator("#stars").isVisible()).toBe(false);
            await page.locator("#embedded-original").click();
            expect(await page.locator("#drawing").isVisible()).toBe(true);
            // The stars wait for a skyline that never came, and show at once with the drawing.
            expect(await page.locator("#stars").evaluate((sky) => [getComputedStyle(sky).visibility, getComputedStyle(sky).opacity])).toEqual(["visible", "1"]);
            await page.locator("#return-skyline-3d").press("Enter");
            expect(await focused(page)).toBe("embedded-original");
            await page.unroute("**/skyline-3d.js");
            // A viewer whose own code cannot load says why in its place.
            await page.route("**/skyline-viewer.js", (route) => route.abort());
            await page.reload();
            expect(await settled(page)).toMatch(/^rejected: /);
            expect(await page.locator("#host [role=alert]").textContent()).toStartWith("The Chicago skyline couldn't start:");
            expect(await page.locator("#host [role=alert]").evaluate((node) => [getComputedStyle(node).backgroundColor, getComputedStyle(node).color]))
              .toEqual(theme === "light" ? ["rgb(245, 245, 245)", "rgb(68, 68, 68)"] : ["rgb(0, 0, 0)", "rgb(170, 170, 170)"]);
            await page.unroute("**/skyline-viewer.js");
            await page.route("**/viewer.css", (route) => route.abort());
            await page.reload();
            expect(await settled(page)).toMatch(/^rejected: /);
            expect(await page.locator("#host [role=alert]").evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(theme === "light" ? "rgb(245, 245, 245)" : "rgb(0, 0, 0)");
            await page.unroute("**/viewer.css");
          }
          await page.reload();
          expect(await settled(page)).toBe("ready");
          await page.evaluate(() => (window as unknown as Hooked).destroyFixture());
          await page.waitForFunction(() => !document.querySelector("#host > [role=region]"));
          // Mounted inside a host's own shadow root, F enters fullscreen and, pressed again,
          // leaves it, though the document names only that root's host as fullscreen.
          if (viewport.width >= 600) {
            await page.evaluate(() => (window as unknown as { mountNested(): void }).mountNested());
            expect(await settled(page, "nested")).toBe("ready");
            await page.locator("#outer #inner #building").first().focus();
            await page.keyboard.press("f");
            await page.waitForFunction(() => document.fullscreenElement?.id === "outer");
            expect(await page.evaluate(() => document.querySelector("#outer")!.shadowRoot!.fullscreenElement?.getAttribute("role"))).toBe("region");
            await page.keyboard.press("f");
            await page.waitForFunction(() => document.fullscreenElement === null);
            await page.evaluate(() => (window as unknown as Hooked).destroyFixture("nested"));
          }
          // Mounted inside a host's closed shadow root, a building's menu still takes the press
          // that chooses its item: here, the detail opens.
          if (viewport.width >= 600) {
            await page.evaluate(() => (window as unknown as { mountClosed(): void }).mountClosed());
            expect(await settled(page, "closed")).toBe("ready");
            // Code run in the page reaches the viewer only through its element.
            type Closed = Window & { closedRegion: HTMLElement };
            await page.evaluate(() => (window as unknown as Closed).closedRegion.scrollIntoView());
            const point = await page.evaluate(() => {
              const canvas = (window as unknown as Closed).closedRegion.shadowRoot!.querySelector<HTMLCanvasElement>("#building")!;
              const box = canvas.getBoundingClientRect(), [u, v] = canvas.__buildingStudy!.projectPoint("layer3", [284, 200, -50]);
              return { x: box.x + u * box.width, y: box.y + v * box.height };
            });
            await page.mouse.click(point.x, point.y, { button: "right" });
            const item = await page.evaluate(() => {
              const root = (window as unknown as Closed).closedRegion.shadowRoot!;
              const box = root.querySelector("#building-detail-link")!.getBoundingClientRect();
              return { x: box.x + box.width / 2, y: box.y + box.height / 2, shown: !root.querySelector<HTMLElement>("#building-menu")!.hidden };
            });
            expect(item.shown).toBe(true);
            await page.mouse.click(item.x, item.y);
            await page.waitForFunction(() => (window as unknown as Closed).closedRegion.shadowRoot!.querySelector(".detail-host")?.shadowRoot
              ?.querySelector<HTMLCanvasElement>("#building")?.__buildingStudy?.ready, null, { timeout: 60_000 });
            await page.evaluate(() => { (window as unknown as Hooked).destroyFixture("closed"); scrollTo(0, 0); });
          }
          // Without WebGL the scene can't start: `ready` says so, the scene says why, and the
          // drawing stays one press away.
          await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
          await page.reload();
          expect(await settled(page)).toMatch(/^rejected: /);
          expect(await page.locator("#loading").textContent()).toContain("WebGL 2");
          await page.locator("#embedded-original").click();
          expect(await page.locator("#drawing").isVisible()).toBe(true);
          expect(external).toEqual([]);
          expect(errors).toEqual([]);
          expect(warnings.filter((warning) => warning.includes("Multiple instances of Three.js"))).toEqual([]);
          expect(warnings.filter(isThreeDeprecation), "the assets' engine warns of nothing deprecated or removed").toEqual([]);
        } finally { await page.close(); }
      }
    } finally {
      try { await closeChrome(browser); }
      finally { await server.close(); }
    }
  }, { timeout: 600_000 });

  test("shares the host page's Three.js, without loading or warning about a second engine", async () => {
    const publicDirectory = path.join(consumer, "public-three");
    await mkdir(publicDirectory, { recursive: true });
    const { copySkylineAssets } = await import(pathToFileURL(path.join(installed, "lib/package-assets.js")).href) as { copySkylineAssets(destination: string): Promise<void> };
    await copySkylineAssets(path.join(publicDirectory, "skyline"));
    // A page that already renders with Three.js, as devopsrockstars' hat preview does, then
    // hands the viewer its engine through a lazily loaded `@a2f0/skyline/three`.
    await writeFile(path.join(consumer, "three-host.ts"), `
import { WebGLRenderer, Scene, PerspectiveCamera, REVISION } from 'three';
import { mountSkyline } from '@a2f0/skyline';
const own = new WebGLRenderer();
own.render(new Scene(), new PerspectiveCamera());
window.hostRevision = REVISION;
const mode = location.search.slice(1);
// An engine that fails to load: the viewer warns and loads its own; destroyed first, it
// leaves no unhandled rejection.
const failing = () => new Promise((resolve, reject) => setTimeout(() => reject(new Error('no engine')), 50));
const three = mode === 'share' ? { three: import('@a2f0/skyline/three') } : mode.startsWith('reject') ? { three: failing() } : {};
const skyline = mountSkyline(document.querySelector('#host'), { assetsUrl: '/skyline/', ...three });
if (mode === 'reject-destroyed') {
  skyline.destroy();
  setTimeout(() => { window.settled = 'destroyed'; }, 500);
} else skyline.ready.then(() => { window.settled = 'ready'; }, (error) => { window.settled = 'rejected: ' + error.message; });
`);
    const bundle = await Bun.build({ entrypoints: [path.join(consumer, "three-host.ts")], outdir: publicDirectory, target: "browser", format: "esm", minify: true, splitting: true });
    expect(bundle.success).toBe(true);
    await writeFile(path.join(publicDirectory, "index.html"), '<!doctype html><html><head><style>body{margin:0}#host{height:100vh}</style></head><body><div id="host"></div><script type="module" src="three-host.js"></script></body></html>');
    const server = await startServer(publicDirectory);
    let browser: Browser | undefined;
    try {
      browser = await launchChrome();
      for (const mode of ["share", "", "reject", "reject-destroyed"]) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
        const errors: string[] = [], warnings: string[] = [], requested: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => { if (message.type() === "warning") warnings.push(message.text()); });
        page.on("request", (request) => requested.push(new URL(request.url()).pathname));
        try {
          await page.goto(`${server.origin}/${mode ? `?${mode}` : ""}`);
          await page.waitForFunction(() => (window as unknown as { settled?: string }).settled, null, { timeout: 60_000 });
          expect(await page.evaluate(() => (window as unknown as { settled: string }).settled)).toBe(mode === "reject-destroyed" ? "destroyed" : "ready");
          const multiple = warnings.filter((warning) => warning.includes("Multiple instances of Three.js"));
          const fallback = warnings.filter((warning) => warning.includes("could not use the page's Three.js"));
          if (mode === "share") {
            expect(requested, "the shared engine replaces the assets' copy").not.toContain("/skyline/vendor/three-r188.bundle.js");
            expect(multiple).toEqual([]);
          } else if (mode === "reject-destroyed") {
            expect(fallback).toEqual([]);
          } else {
            // Without the option, or with an engine that fails to load, the viewer runs its own
            // copy beside the page's, as three warns.
            expect(requested).toContain("/skyline/vendor/three-r188.bundle.js");
            expect(multiple).toHaveLength(1);
            expect(fallback).toHaveLength(mode === "reject" ? 1 : 0);
          }
          // Whichever engine renders, the host's or the assets', it warns of nothing deprecated
          // or removed.
          expect(warnings.filter(isThreeDeprecation), mode).toEqual([]);
          expect(errors, mode).toEqual([]);
        } finally { await page.close(); }
      }
    } finally {
      try { await closeChrome(browser); }
      finally { await server.close(); }
    }
  }, { timeout: 180_000 });

  test("gives a host's page preloads the viewer reuses, and a silhouette it continues in step", async () => {
    const publicDirectory = path.join(consumer, "public-boot");
    await mkdir(publicDirectory, { recursive: true });
    const assets = await import(pathToFileURL(path.join(installed, "lib/package-assets.js")).href) as typeof import("../src/package-assets.js");
    await assets.copySkylineAssets(path.join(publicDirectory, "skyline"));
    const list = JSON.parse(await readFile(path.join(publicDirectory, "skyline/viewer-modules.json"), "utf8")) as { modules: string[]; engine: string };
    // The shell's chain first, each link in the mode its request takes, then the modules the
    // list names, the engine unless the page shares its own, and the stars, which can wait.
    const preloads = await assets.skylinePreloads("/skyline");
    expect(preloads.slice(0, 5)).toEqual([
      { rel: "modulepreload" as const, href: "/skyline/skyline-viewer.js" },
      { rel: "preload", href: "/skyline/study.css", as: "style" },
      { rel: "preload", href: "/skyline/viewer.css", as: "style" },
      { rel: "preload", href: "/skyline/skyline-3d.html", as: "fetch", crossorigin: "anonymous" },
      { rel: "preload", href: "/skyline/viewer-modules.json", as: "fetch", crossorigin: "anonymous" },
    ]);
    expect(preloads.slice(5)).toEqual([
      ...[...list.modules, list.engine].map((file) => ({ rel: "modulepreload" as const, href: `/skyline/${file}` })),
      { rel: "preload", href: "/skyline/stars.svg", as: "fetch", crossorigin: "anonymous", fetchpriority: "low" },
    ]);
    expect((await assets.skylinePreloads("https://example.com/skyline/", { three: true })).map(({ href }) => href))
      .toEqual(preloads.filter(({ href }) => href !== `/skyline/${list.engine}`).map(({ href }) => href.replace("/skyline/", "https://example.com/skyline/")));
    await expect(assets.skylinePreloads("/skyline/?v=2")).rejects.toThrow("without a query or fragment");
    await expect(assets.skylinePreloads("file:///srv/skyline/")).rejects.toThrow("over HTTP or HTTPS");
    await expect(assets.skylinePreloads("/skyline/#top")).rejects.toThrow("without a query or fragment");
    const links = await assets.skylinePreloadLinks("/skyline/");
    expect(links.split("\n")).toHaveLength(preloads.length);
    expect(links.split("\n")[3]).toBe('<link rel="preload" href="/skyline/skyline-3d.html" as="fetch" crossorigin="anonymous">');
    expect(assets.skylineBootMarkup()).toStartWith('<div data-skyline-boot aria-hidden="true" style="all:initial;');
    expect(assets.skylineBootMarkup({ theme: "light" })).toContain('<template shadowrootmode="open"><div class="skyline-boot" data-theme="light"');
    expect(() => assets.skylineBootMarkup({ theme: "auto" as "light" })).toThrow('Skyline theme must be "light" or "dark".');

    await writeFile(path.join(consumer, "boot-host.ts"), `
import { mountSkyline } from '@a2f0/skyline';
const query = new URLSearchParams(location.search);
const theme = query.get('theme') === 'light' ? 'light' : 'dark';
const frame = (root) => {
  const node = root.querySelector('.skyline-boot-frame');
  if (!node) return null;
  const box = node.getBoundingClientRect();
  return { box: [box.x, box.y, box.width, box.height], started: Object.fromEntries(root.querySelector('.skyline-boot').getAnimations({ subtree: true }).map((animation) => [animation.animationName, animation.startTime])) };
};
window.mountStrict = () => mountSkyline(document.querySelector('#host'), { assetsUrl: '/skyline/', theme });
window.mountNow = () => {
  // A placeholder that holds the container is refused before anything mounts.
  let holding = false;
  try { mountSkyline(document.querySelector('#host'), { assetsUrl: '/skyline/', placeholder: document.body }); } catch (error) { holding = error instanceof TypeError && /must not hold the container/.test(error.message) && !document.querySelector('#host').childElementCount; }
  // So is one that is not an element.
  try { mountSkyline(document.querySelector('#host'), { assetsUrl: '/skyline/', placeholder: '#placeholder' }); holding = false; } catch (error) { holding &&= error instanceof TypeError && /must be an element/.test(error.message) && !document.querySelector('#host').childElementCount; }
  const painted = document.querySelector('#placeholder [data-skyline-boot]');
  const placeholder = frame(painted.shadowRoot);
  // The wrapper the host placed, the element skylineBootMarkup made, or an unrelated element.
  const handed = query.get('pass') === 'element' ? painted : query.get('pass') === 'other' ? document.querySelector('#other') : document.querySelector('#placeholder');
  const skyline = mountSkyline(document.querySelector('#host'), { assetsUrl: '/skyline/', theme, controls: query.get('controls') === 'open' ? 'open' : 'closed', placeholder: handed });
  skyline.ready.then(() => { window.settled = 'ready'; }, (error) => { window.settled = 'rejected: ' + error.message; });
  return { placeholder, shell: frame(skyline.element.shadowRoot), holdingRejected: holding, handedRemoved: !handed.isConnected, paintedRemoved: !painted.isConnected };
};
`);
    const bundle = await Bun.build({ entrypoints: [path.join(consumer, "boot-host.ts")], outdir: publicDirectory, target: "browser", format: "esm", minify: true });
    expect(bundle.success).toBe(true);
    const server = await startServer(publicDirectory);
    let browser: Browser | undefined;
    try {
      browser = await launchChrome();
      // Each palette, the element itself rather than a wrapper, reduced motion, which has no
      // animation to continue, and an open bar, which takes no silhouette from the shell.
      for (const { theme, phone, pass, reduced, open } of [
        { theme: "dark", phone: true }, { theme: "light", phone: false }, { theme: "dark", phone: false, pass: "element" },
        { theme: "light", phone: true, reduced: true }, { theme: "dark", phone: false, open: true }, { theme: "dark", phone: true, pass: "other" },
      ] as { theme: "dark" | "light"; phone: boolean; pass?: string; reduced?: boolean; open?: boolean }[]) {
        const label = `${theme}${phone ? " phone" : ""}${pass ? ` ${pass}` : ""}${reduced ? " reduced" : ""}${open ? " open" : ""}`;
        await writeFile(path.join(publicDirectory, `${theme}.html`), `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}#placeholder,#host{position:fixed;inset:0}</style>${links}</head><body><div id="placeholder">${assets.skylineBootMarkup({ theme })}</div><div id="host"></div><div id="other"></div><script type="module" src="boot-host.js"></script></body></html>`);
        const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" });
        const errors: string[] = [], warnings: string[] = [], requested: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => { if (message.type() === "warning" || message.type() === "error") warnings.push(message.text()); });
        page.on("request", (request) => requested.push(new URL(request.url()).pathname));
        try {
          await page.goto(`${server.origin}/${theme}.html?theme=${theme}${pass ? `&pass=${pass}` : ""}${open ? "&controls=open" : ""}`);
          // The page paints the silhouette before its code runs, styled and animated without it.
          const painted = page.locator("#placeholder .skyline-boot-line");
          expect(await painted.isVisible()).toBe(true);
          expect(await painted.evaluate((node) => getComputedStyle(node).stroke)).toBe(theme === "light" ? "rgb(85, 85, 85)" : "rgb(221, 221, 221)");
          expect(await page.locator("#placeholder > [data-skyline-boot]").evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(theme === "light" ? "rgb(245, 245, 245)" : "rgb(0, 0, 0)");
          await page.waitForTimeout(700);
          // Mounting puts the shell's silhouette in the same place, at the same point of its
          // animation, and removes the placeholder, all in one task.
          type Frame = { box: number[]; started: Record<string, number> };
          const swap = await page.evaluate(() => (window as unknown as { mountNow(): { placeholder: Frame; shell: Frame | null; holdingRejected: boolean; handedRemoved: boolean; paintedRemoved: boolean } }).mountNow());
          expect(swap.holdingRejected, label).toBe(true);
          expect(swap.handedRemoved, label).toBe(true);
          // An element holding no silhouette is removed all the same, and the shell's starts afresh.
          expect(swap.paintedRemoved, label).toBe(pass !== "other");
          if (pass === "other") {
            expect(swap.shell!.box, label).toEqual(swap.placeholder.box);
            expect(Object.keys(swap.shell!.started).sort(), label).toEqual(["skyline-boot-fade", "skyline-boot-sweep"]);
          } else if (open) {
            // An open bar's height is the scene's to know: its own outline shows instead.
            expect(swap.shell, label).toBeNull();
            expect(await page.locator(".skyline-boot").count(), label).toBe(0);
          } else {
            expect(swap.shell!.box, label).toEqual(swap.placeholder.box);
            expect(Object.keys(swap.placeholder.started).sort(), label).toEqual(reduced ? [] : ["skyline-boot-fade", "skyline-boot-sweep"]);
            expect(swap.shell!.started, label).toEqual(swap.placeholder.started);
          }
          await page.waitForFunction(() => (window as unknown as { settled?: string }).settled, null, { timeout: 60_000 });
          expect(await page.evaluate(() => (window as unknown as { settled: string }).settled), label).toBe("ready");
          // Every preloaded file was used, by the request the viewer made for it, not fetched
          // again: the browser warns of a preload unused a few seconds after the page's load.
          await page.waitForTimeout(4000);
          for (const { href } of preloads) expect(requested.filter((file) => file === href), `${label}: ${href}`).toHaveLength(1);
          expect(warnings.filter((text) => /preload/i.test(text)), label).toEqual([]);
          expect(errors, label).toEqual([]);
        } finally {
          await page.close();
        }
      }
      // Under a policy without inline styles, the shell's silhouette still has its styles, which
      // it adopts as a constructed sheet, so it stands on the bar rather than in the layout.
      await writeFile(path.join(publicDirectory, "strict.html"), `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="style-src 'self'"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="host"></div><script type="module">import('./boot-host.js').then(() => { const host = document.querySelector('#host'); host.style.cssText = 'position:fixed;inset:0'; window.mountStrict(); });</script></body></html>`);
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      try {
        await page.goto(`${server.origin}/strict.html`);
        const frame = await page.waitForFunction(() => {
          const node = document.querySelector("#host [role=region]")?.shadowRoot?.querySelector(".skyline-boot-frame");
          if (!node) return null;
          const box = node.getBoundingClientRect();
          return { box: [box.x, box.width], position: getComputedStyle(node.parentElement!).position, sheets: node.getRootNode() instanceof ShadowRoot ? (node.getRootNode() as ShadowRoot).querySelectorAll("style").length : -1 };
        }, null, { timeout: 30_000 }).then((handle) => handle.jsonValue());
        expect(frame!.position).toBe("absolute");
        expect(frame!.sheets).toBe(0);
        expect(frame!.box).toEqual([39, 312]);
      } finally {
        await page.close();
      }
    } finally {
      try { await closeChrome(browser); }
      finally { await server.close(); }
    }
  }, { timeout: 300_000 });

  test("preloads the first frame's modules before the scene's code arrives, and cleans up its links", async () => {
    const publicDirectory = path.join(consumer, "public-preload");
    await mkdir(publicDirectory, { recursive: true });
    const { copySkylineAssets } = await import(pathToFileURL(path.join(installed, "lib/package-assets.js")).href) as { copySkylineAssets(destination: string): Promise<void> };
    await copySkylineAssets(path.join(publicDirectory, "skyline"));
    const list = JSON.parse(await readFile(path.join(publicDirectory, "skyline/viewer-modules.json"), "utf8")) as { modules: string[]; engine: string };
    expect(list.engine).toBe("vendor/three-r188.bundle.js");
    expect(list.modules).toContain("skyline-3d.js");
    await writeFile(path.join(consumer, "preload-host.ts"), `
import { mountSkyline } from '@a2f0/skyline';
const mode = location.search.slice(1);
const mount = (options = {}) => mountSkyline(document.querySelector('#host'), { assetsUrl: '/skyline/', ...options });
const settle = (ready) => ready.then(() => { window.settled = 'ready'; }, (error) => { window.settled = 'rejected: ' + error.message; });
if (mode === 'mixed') {
  // A viewer that shares the page's engine, then one without the option: the page's first
  // engine stays in use, so neither fetches the assets' copy.
  const first = mount({ three: import('@a2f0/skyline/three') });
  first.ready.then(() => { first.destroy(); settle(mount().ready); });
} else if (mode === 'destroyed') {
  const viewer = mount();
  const destroyOncePreloading = () => document.querySelector('link[rel="modulepreload"]') ? (viewer.destroy(), window.settled = 'destroyed') : setTimeout(destroyOncePreloading, 10);
  destroyOncePreloading();
} else settle(mount(mode === 'share' ? { three: import('@a2f0/skyline/three') } : {}).ready);
`);
    const bundle = await Bun.build({ entrypoints: [path.join(consumer, "preload-host.ts")], outdir: publicDirectory, target: "browser", format: "esm", minify: true, splitting: true });
    expect(bundle.success).toBe(true);
    await writeFile(path.join(publicDirectory, "index.html"), '<!doctype html><html><head><style>body{margin:0}#host{height:100vh}</style></head><body><div id="host"></div><script type="module" src="preload-host.js"></script></body></html>');
    const server = await startServer(publicDirectory);
    const links = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')].map((link) => new URL(link.href).pathname));
    let browser: Browser | undefined;
    try {
      browser = await launchChrome();
      for (const mode of ["", "share", "mixed", "broken", "destroyed"]) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
        const errors: string[] = [], requested: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("request", (request) => requested.push(new URL(request.url()).pathname));
        // The scene's code is held back until the test lets it go: whatever else arrives
        // meanwhile was preloaded, since only that module imports the scene's dependencies.
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        await page.route("**/skyline/skyline-3d.js", async (route) => { await held; await route.continue(); });
        if (mode === "broken") await page.route("**/skyline/skyline-3d.html", (route) => route.fulfill({ status: 404, body: "" }));
        try {
          await page.goto(`${server.origin}/${mode ? `?${mode}` : ""}`);
          const expected = [...list.modules, ...(mode === "" || mode === "broken" || mode === "destroyed" ? [list.engine] : [])].map((file) => `/skyline/${file}`);
          // A broken scene can reject, and drop its links, before they could be counted.
          if (mode !== "destroyed" && mode !== "broken") {
            await page.waitForFunction((count) => document.querySelectorAll('link[rel="modulepreload"]').length === count, expected.length, { timeout: 30_000 });
            expect(new Set(await links(page))).toEqual(new Set(expected));
            await page.waitForFunction((paths) => paths.every((file) => performance.getEntriesByName(new URL(file, location.href).href).length > 0), expected.filter((file) => file !== "/skyline/skyline-3d.js"), { timeout: 30_000 });
          }
          release();
          await page.waitForFunction(() => (window as unknown as { settled?: string }).settled, null, { timeout: 60_000 });
          const settled = await page.evaluate(() => (window as unknown as { settled: string }).settled);
          expect(settled, mode).toMatch(mode === "broken" ? /^rejected: / : mode === "destroyed" ? /^destroyed$/ : /^ready$/);
          await page.waitForFunction(() => !document.querySelector('link[rel="modulepreload"]'), null, { timeout: 10_000 });
          if (mode === "share" || mode === "mixed") expect(requested, mode).not.toContain(`/skyline/${list.engine}`);
          expect(errors, mode).toEqual([]);
        } finally {
          release();
          await page.close();
        }
      }
    } finally {
      try { await closeChrome(browser); }
      finally { await server.close(); }
    }
  }, { timeout: 180_000 });
});
