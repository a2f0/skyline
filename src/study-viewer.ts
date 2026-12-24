import * as THREE from "./vendor/three-r188.js";
import type { BuildingModel, Vec3 } from "./models/building-kit.js";
import type { CelebrationId } from "./models/celebrations.js";
import type { Daylight, FitBox, PlatformOptions, ShadowCameraOptions, StudyView, StudyLayout, StudyLabel } from "./study-types.js";
export type { Daylight, FitBox, PlatformOptions, ShadowCameraOptions, StudyView, StudyLayout, StudyLabel } from "./study-types.js";

// Each model supplies its group, display controls, and triangle count. Camera
// and framing belong to the study, so the same viewer supports one tower or a scene.

// The runtime surface the browser tests read: through window.__buildingStudy on a study's
// own page, and on the study's canvas wherever it renders, such as in the viewer's shadow root.
export interface BuildingStudyApi {
  ready: boolean;
  modelName: string;
  modelNames: string[];
  triangleCount: number;
  illuminations: { building: string; active: CelebrationId | null; litWindows: number }[];
  layout: string;
  projection: "orthographic" | "perspective";
  zoom: number;
  groundShadows: boolean;
  activeView: string | null;
  selectedBuilding: string | null;
  shadowBounds: { min: number[]; max: number[] };
  sunDirection: number[];
  sunIntensity: number;
  projectPoint(buildingId: string, coordinates: number[]): [number, number];
  // A building's rendered extent, left, top, right, bottom, in projectPoint's frame units.
  screenBounds(buildingId: string): [number, number, number, number];
  cameraPosition: number[];
  highlighted: boolean;
  turning: boolean;
  renderCount: number;
  modelBounds: { id: string; min: number[]; max: number[] }[];
  platformBounds: { min: number[]; max: number[] };
}

declare global {
  interface Window {
    __buildingStudy?: BuildingStudyApi;
  }
  interface HTMLCanvasElement {
    __buildingStudy?: BuildingStudyApi;
  }
}

// The vendored bundle includes the OrbitControls example module, whose
// published types live in the three examples tree. This declares the subset
// the viewer uses.
declare module "./vendor/three-r188.js" {
  export class OrbitControls extends THREE.EventDispatcher<{ change: Event; start: Event; end: Event }> {
    constructor(object: THREE.Camera, domElement?: HTMLElement);
    object: THREE.Camera;
    target: THREE.Vector3;
    enabled: boolean;
    enableDamping: boolean;
    enablePan: boolean;
    panSpeed: number;
    minPolarAngle: number;
    maxPolarAngle: number;
    minDistance: number;
    maxDistance: number;
    minZoom: number;
    maxZoom: number;
    rotateSpeed: number;
    zoomSpeed: number;
    update(): boolean;
    dispose(): void;
  }
}

interface StudyConfig {
  models: BuildingModel[];
  fit: FitBox;
  target: Vec3;
  platform: PlatformOptions;
  lightPosition: Vec3;
  shadowCamera: ShadowCameraOptions;
  clippingMargin: number | null;
  extras?: THREE.Object3D[];
  defaultView?: string;
}

interface ModelLabel {
  element: HTMLSpanElement;
  position: THREE.Vector3;
}

type StudyCamera = (THREE.PerspectiveCamera | THREE.OrthographicCamera) & {
  aspect?: number;
  isOrthographicCamera?: boolean;
};

interface BuildingStudyOptions {
  models: BuildingModel[];
  defaultView?: string;
  views?: Record<string, StudyView>;
  fov?: number;
  near?: number;
  far?: number;
  clippingMargin?: number | null;
  // The zoom range: how near and how far the eye may come, as fractions of the fitted
  // distance, and the matching orthographic zooms.
  minimumDistanceRatio?: number;
  maximumDistanceRatio?: number;
  minimumZoom?: number;
  maximumZoom?: number;
  enablePan?: boolean;
  target?: Vec3;
  minimumCameraHeight?: number | null;
  fit?: FitBox;
  platform?: PlatformOptions;
  lightPosition?: Vec3;
  shadowCamera?: ShadowCameraOptions;
  // Scene objects shown with the models that are not buildings, such as mapped streets.
  extras?: THREE.Object3D[];
  layouts?: Record<string, StudyLayout> | null;
  // The layout the page opens on; the original drawing's fit unless a page chooses another.
  initialLayout?: string;
  onLayoutChange?: (name: string) => void;
  labels?: StudyLabel[];
  // Whether the page opens on the turntable, where reduced motion allows it.
  turntable?: boolean;
  // Where the study's markup is: its own page's document, or the shadow root the viewer
  // renders it in. Every element is looked up in it, so two studies never share one.
  root?: Document | ShadowRoot;
  // The box the tooltip is positioned in, its containing block; the window when omitted.
  frame?: HTMLElement | null;
  // Aborts when the study's host leaves: the study then releases its renderer, WebGL
  // context, animation frame, observers and listeners.
  signal?: AbortSignal;
  // The first frame has rendered; the graphics context was lost; the browser restored it.
  onReady?: (() => void) | undefined;
  onUnavailable?: (() => void) | undefined;
  onRestored?: (() => void) | undefined;
}

// The box a pointer-placed overlay is positioned in: where it is on screen, its size in CSS
// pixels, and how much a host's transform scales it, so a pointer's client coordinates
// become a place inside it: (x - left) / scaleX.
export function frameBox(frame: HTMLElement | null | undefined): { left: number; top: number; width: number; height: number; scaleX: number; scaleY: number } {
  if (!frame) return { left: 0, top: 0, width: innerWidth, height: innerHeight, scaleX: 1, scaleY: 1 };
  const box = frame.getBoundingClientRect();
  return {
    left: box.left, top: box.top, width: frame.clientWidth, height: frame.clientHeight,
    scaleX: frame.offsetWidth ? box.width / frame.offsetWidth : 1, scaleY: frame.offsetHeight ? box.height / frame.offsetHeight : 1,
  };
}

// Releases the GPU resources an object tree holds: geometries, materials and their textures.
export function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    // A light's shadow map is a render target of its own.
    if ((child as THREE.DirectionalLight).isDirectionalLight) (child as THREE.DirectionalLight).dispose();
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = mesh.material ? [mesh.material].flat() : [];
    for (const material of materials) {
      for (const value of Object.values(material)) if ((value as THREE.DataTexture | null)?.isTexture) (value as THREE.DataTexture).dispose();
      material.dispose();
    }
  });
}

export function createBuildingStudy({
  models,
  defaultView = "quarter",
  views = {
    front: { azimuth: Math.PI / 4, polar: Math.PI / 2 - 0.035, label: "front view" },
    quarter: { azimuth: Math.PI / 4 + 0.22, polar: Math.PI / 2 - 0.15, label: "three-quarter view" },
    side: { azimuth: Math.PI * 0.75, polar: Math.PI / 2 - 0.12, label: "side view" },
  },
  fov = 32,
  near = 1,
  far = 2000,
  clippingMargin = null,
  minimumDistanceRatio = 0.48,
  maximumDistanceRatio = 2,
  minimumZoom = 0.5,
  maximumZoom = 4,
  enablePan = false,
  target = [0, 85, 0],
  minimumCameraHeight = null,
  fit = { height: 230, width: 98 },
  platform = { width: 76, depth: 76 },
  lightPosition = [-110, 240, 170],
  shadowCamera = { left: -140, right: 140, top: 160, bottom: -160, near: 1, far: 600 },
  extras = [],
  layouts = null,
  initialLayout = "original",
  onLayoutChange = () => {},
  labels = [],
  turntable = false,
  root = document,
  frame = null,
  signal = new AbortController().signal,
  onReady = () => {},
  onUnavailable = () => {},
  onRestored = () => {},
}: BuildingStudyOptions) {
  const original = { models, extras, fit, target, platform, lightPosition, shadowCamera, clippingMargin };
  let layout = "original";
  const document = root instanceof Document ? root : root.ownerDocument;
  const viewport = root.querySelector<HTMLElement>("#viewport")!;
  const canvas = root.querySelector<HTMLCanvasElement>("#building")!;
  const tooltip = root.querySelector<HTMLElement>("#tooltip")!;
  // The studies name the active view in the viewport; the full-screen skyline leaves it to
  // the pressed button.
  const viewLabel = root.querySelector<HTMLElement>("#view-label");
  const wireframeButton = root.querySelector<HTMLElement>("#wireframe")!;
  const turntableButton = root.querySelector<HTMLButtonElement>("#turntable")!;
  const motionStatus = root.querySelector<HTMLElement>("#motion-status")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const listening = { signal };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  // r186 removed PCFSoftShadowMap and renders it as PCFShadowMap, with a console warning;
  // PCFShadowMap draws the same shadows without the warning.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const labelLayer = document.createElement("div");
  labelLayer.className = "study-annotations";
  labelLayer.hidden = true;
  labelLayer.setAttribute("aria-hidden", "true");
  viewport.append(labelLayer);
  let modelLabels: ModelLabel[] = [];
  let labelsPrepared = false;
  function prepareLabels() {
    labelLayer.replaceChildren();
    // A label names a building only in the layouts that have it: the geographic layout
    // maps buildings the drawing does not model.
    modelLabels = labels.flatMap(({ id, text, placement = "above" }) => {
      const model = models.find((entry) => entry.building.userData["buildingId"] === id);
      if (!model) return [];
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      model.building.updateMatrixWorld(true);
      model.building.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const positions = mesh.geometry.getAttribute("position"), point = new THREE.Vector3();
        for (let i = 0; i < positions.count; i += 1) {
          point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
          min[0] = Math.min(min[0]!, point.x); max[0] = Math.max(max[0]!, point.x);
          min[1] = Math.min(min[1]!, point.y); max[1] = Math.max(max[1]!, point.y);
          min[2] = Math.min(min[2]!, point.z); max[2] = Math.max(max[2]!, point.z);
        }
      });
      const element = document.createElement("span");
      element.textContent = text;
      element.dataset["placement"] = placement;
      labelLayer.append(element);
      return [{ element, position: new THREE.Vector3((min[0]! + max[0]!) / 2, max[1]! + 5, (min[2]! + max[2]!) / 2) }];
    });
    labelsPrepared = true;
  }
  const perspectiveCamera = new THREE.PerspectiveCamera(fov, 1, near, far);
  const planCamera = new THREE.OrthographicCamera(-500, 500, 500, -500, near, far);
  let camera: StudyCamera = perspectiveCamera;
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.enablePan = enablePan;
  controls.enableDamping = false;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.target.fromArray(target);
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.7;

  // The night's lights, which setDaylight(null) restores.
  const night = { sun: [0xffffff, 2.4], ambient: [0xffffff, 0.7], fill: [0xffffff, 0.55] } as const;
  const ambientLight = new THREE.AmbientLight(...night.ambient);
  scene.add(ambientLight);
  let lightBounds: { center: THREE.Vector3; radius: number } | undefined;
  const keyLight = new THREE.DirectionalLight(...night.sun);
  keyLight.position.fromArray(lightPosition);
  keyLight.target.position.set(0, 80, 0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, shadowCamera);
  keyLight.shadow.normalBias = 0.2;
  scene.add(keyLight, keyLight.target);
  const fillLight = new THREE.DirectionalLight(...night.fill);
  fillLight.position.set(100, 140, -140);
  scene.add(fillLight);

  let modelOwners = new Map<THREE.Object3D, BuildingModel>(models.map((model) => [model.building, model]));
  models.forEach((model) => scene.add(model.building));
  extras.forEach((object) => scene.add(object));
  const base = new THREE.Mesh(new THREE.BoxGeometry(platform.width, 2, platform.depth), new THREE.MeshToonMaterial({ color: platform.color ?? 0x3a3a3a }));
  base.position.set(platform.x || 0, -1.1, platform.z || 0);
  base.receiveShadow = true;
  const nightGround = base.material.color.getHex();
  scene.add(base);
  const baseEdges = new THREE.LineSegments(new THREE.EdgesGeometry(base.geometry), new THREE.LineBasicMaterial({ color: 0x555555 }));
  baseEdges.position.copy(base.position);
  scene.add(baseEdges);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let selectedModel: BuildingModel | null = null;
  let wireframe = false;
  let turning = false;
  let interacting = false;
  let frameId = 0;
  let lastTime = 0;
  // Whether the canvas has a size to draw at. A study with none, such as the viewer's scene
  // while the drawing shows, keeps its turntable on, but holds the camera and stops drawing
  // frame after frame until its viewport shows again and resizes it.
  let shown = true;
  let fittedDistance = 400;
  let activeView: string | null = defaultView;
  let frameFit = fit;
  let frameDistance: number | null = null;
  let frameOffset: [number, number] = [0, 0];
  let frameAlign: StudyView["align"] = "center";
  const resizing = new ResizeObserver(() => resize());
  let api: BuildingStudyApi | undefined;
  // Leaving releases what a closed page or a removed frame used to: the next frame, the
  // observer, the orbit controls' listeners, and the renderer with its WebGL context, its
  // GPU geometry, materials and textures. Listeners go with the signal. It is set up before
  // anything else, so a study that fails to start part way is released too.
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frameId);
    frameId = 0;
    turning = false;
    resizing.disconnect();
    controls.dispose();
    for (const object of new Set([scene, ...original.models.map((model) => model.building), ...original.extras,
      ...Object.values(layouts ?? {}).flatMap((entry) => [...entry.models?.map((model) => model.building) ?? [], ...entry.extras ?? []])])) disposeObject(object);
    renderer.dispose();
    renderer.forceContextLoss();
    labelLayer.remove();
    if (api && root === document && window.__buildingStudy === api) delete window.__buildingStudy;
    delete canvas.__buildingStudy;
  }, { once: true });


  function requestRender() {
    if (!frameId && !document.hidden && !signal.aborted) frameId = requestAnimationFrame(render);
  }

  function render(time: number) {
    frameId = 0;
    if (turning && shown && !document.hidden) {
      const delta = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), delta * 0.16);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
    lastTime = shown ? time : 0;
    renderer.render(scene, camera);
    labelLayer.hidden = !camera.isOrthographicCamera;
    const layerWidth = labelLayer.clientWidth, layerHeight = labelLayer.clientHeight;
    for (const { element, position } of modelLabels) {
      const point = position.clone().project(camera);
      element.hidden = Math.abs(point.x) > 0.95 || Math.abs(point.y) > 0.95 || Math.abs(point.z) > 1;
      // A label near the side slides along it rather than being cut by the layer's edge:
      // centred labels keep half their width in from it, and one set to the right its
      // whole width and offset. Near the top or bottom it slides the same way, by its
      // height and offset above or below its point, or half its height beside it.
      const x = (point.x + 1) / 2 * layerWidth, width = element.offsetWidth;
      const [lo, hi] = element.dataset["placement"] === "right" ? [0, layerWidth - width - 14] : [width / 2, layerWidth - width / 2];
      element.style.left = `${width && layerWidth ? Math.min(Math.max(x, lo), Math.max(lo, hi)) : x}px`;
      const y = (1 - point.y) / 2 * layerHeight, height = element.offsetHeight, placement = element.dataset["placement"];
      const [top, bottom] = placement === "right" ? [height / 2, layerHeight - height / 2]
        : placement === "below" ? [-12, layerHeight - height - 12] : [height + 10, layerHeight + 10];
      element.style.top = `${height && layerHeight ? Math.min(Math.max(y, top), Math.max(top, bottom)) : y}px`;
    }
    if (turning && shown) requestRender();
  }

  function clearHighlight() {
    selectedModel?.setHighlighted(false);
    selectedModel = null;
    tooltip.hidden = true;
    requestRender();
  }

  function markView(name: string | null) {
    activeView = name;
    if (viewLabel) viewLabel.textContent = views[name!]?.label || "orbit view";
    root.querySelectorAll<HTMLElement>("[data-view]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset["view"] === name));
    });
  }

  function setTurning(enabled: boolean) {
    turning = enabled && !reducedMotion.matches;
    lastTime = 0;
    turntableButton.setAttribute("aria-pressed", String(turning));
    turntableButton.textContent = turning ? "stop turntable" : "turntable";
    if (turning) {
      markView(null);
      clearHighlight();
    }
    updateMotionStatus();
    requestRender();
  }

  // Says how the camera moves: held still by reduced motion, circling on the turntable, or
  // still until asked. The text changes only when that does, so it is not read out again.
  function updateMotionStatus() {
    const text = reducedMotion.matches
      ? "Reduced motion: turntable and drag movement paused. View buttons and keyboard controls change the view immediately."
      : turning
        ? "Turntable on: the camera circles the model until you stop the turntable, choose a view, or drag."
        : "Camera moves only when you interact or start the turntable.";
    if (motionStatus.textContent !== text) motionStatus.textContent = text;
  }

  function viewFor(name: string): StudyView {
    return { ...views[name]!, ...layouts?.[layout]?.views?.[name]! };
  }

  function positionView(name: string) {
    const view = viewFor(name);
    camera.position.set(
      fittedDistance * Math.sin(view.polar) * Math.sin(view.azimuth),
      fittedDistance * Math.cos(view.polar),
      fittedDistance * Math.sin(view.polar) * Math.cos(view.azimuth),
    ).add(controls.target);
    controls.update();
  }

  // The platform, and any extra marked as ground, such as mapped roads, take building
  // shadows in every view but ground plan.
  function setGroundShadows(enabled: boolean) {
    base.receiveShadow = enabled;
    extras.forEach((object) => object.traverse((child) => { if (child.userData["ground"]) child.receiveShadow = enabled; }));
  }

  function setView(name: string) {
    setTurning(false);
    if (!views[name]) return;
    const view = viewFor(name);
    camera = view.projection === "orthographic" ? planCamera : perspectiveCamera;
    // Labels appear only in orthographic views. Their exact bounds scan every mesh
    // vertex, so defer it until a view actually needs them and reuse it for this layout.
    if (camera.isOrthographicCamera && !labelsPrepared) prepareLabels();
    controls.object = camera;
    controls.enablePan = enablePan || !!camera.isOrthographicCamera;
    controls.minPolarAngle = camera.isOrthographicCamera ? 0 : Math.PI * 0.12;
    // A preset may look up further than free orbiting allows; OrbitControls
    // would otherwise clamp it on its first update.
    controls.maxPolarAngle = Math.max(Math.PI * 0.52, view.polar);
    controls.minZoom = minimumZoom;
    controls.maxZoom = maximumZoom;
    camera.zoom = 1;
    setGroundShadows(name !== "top");
    frameFit = view.fit || fit;
    frameDistance = view.distance ?? null;
    frameOffset = view.offset ?? [0, 0];
    frameAlign = view.align ?? "center";
    controls.target.fromArray(view.target || target);
    markView(name);
    updateCameraHint();
    resize();
    clearHighlight();
  }

  // The CSS length whose drawing buffer is a whole number of pixels. Three.js floors a fractional
  // buffer, but from r188 rounds the viewport it draws with, which would stretch the picture past
  // the buffer's edge. The quarter pixel absorbs the division's rounding error, either way.
  function wholePixels(length: number) {
    const pixelRatio = renderer.getPixelRatio();
    return (Math.floor(length * pixelRatio) + 0.25) / pixelRatio;
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    // A frame with no size, such as the skyline viewer's 3D scene while another mode shows,
    // has nothing to fit, and fitting to it would move an orbited eye.
    shown = Boolean(width && height);
    if (!shown) return;
    const previousFit = fittedDistance;
    const aspect = width / Math.max(height, 1);
    camera.aspect = aspect;
    renderer.setSize(wholePixels(width), wholePixels(height), false);
    // Fit both the tower's height and its footprint at narrow mobile widths:
    // by moving the eye, or at a fixed eye by widening the field of view.
    if (frameDistance === null) {
      const tangent = Math.tan(fov * Math.PI / 360);
      perspectiveCamera.fov = fov;
      fittedDistance = Math.max(frameFit.height / 2 / tangent, frameFit.width / 2 / (tangent * aspect));
    } else {
      perspectiveCamera.fov = Math.atan(Math.max(frameFit.height, frameFit.width / aspect) / 2 / frameDistance) * 360 / Math.PI;
      fittedDistance = frameDistance;
    }
    if (camera.isOrthographicCamera) {
      const plan = camera as THREE.OrthographicCamera;
      const height = Math.max(frameFit.height, frameFit.width / aspect);
      plan.top = height / 2; plan.bottom = -height / 2;
      plan.left = -height * aspect / 2; plan.right = height * aspect / 2;
      controls.panSpeed = 1;
    } else shiftLens(width, height, aspect);
    controls.minDistance = fittedDistance * minimumDistanceRatio;
    controls.maxDistance = fittedDistance * maximumDistanceRatio;
    updateClipping();
    camera.updateProjectionMatrix();
    if (activeView) positionView(activeView);
    else {
      camera.position.sub(controls.target).multiplyScalar(fittedDistance / previousFit).add(controls.target);
      controls.update();
    }
    requestRender();
  }

  // Frames the view's fit box off the sightline, or on the viewport's bottom edge, by
  // rendering the viewport as a window into a wider frustum about the same axis. Sizes are
  // in the fit box's units at the fitted distance, where the window is the visible frame.
  function shiftLens(width: number, height: number, aspect: number) {
    const visible = Math.max(frameFit.height, frameFit.width / aspect);
    const [x, y] = frameOffset;
    const centre = frameAlign === "bottom" ? y + (visible - frameFit.height) / 2 : y;
    if (!x && !centre) {
      perspectiveCamera.clearViewOffset();
      controls.panSpeed = 1;
      return;
    }
    const halfWidth = Math.abs(x) + visible * aspect / 2, halfHeight = Math.abs(centre) + visible / 2, pixel = visible / height;
    perspectiveCamera.fov = Math.atan(halfHeight / fittedDistance) * 360 / Math.PI;
    // OrbitControls pans by the field of view, now the wider frustum's; scale that back
    // to the window so the scene follows the pointer.
    controls.panSpeed = visible / 2 / halfHeight;
    perspectiveCamera.setViewOffset(
      2 * halfWidth / pixel, 2 * halfHeight / pixel,
      (halfWidth + x - visible * aspect / 2) / pixel, (halfHeight - centre - visible / 2) / pixel,
      width, height,
    );
  }

  function updateClipping() {
    if (clippingMargin === null) return;
    // Follow the eye's distance from the scene, including after panning.
    // A close near plane allows detail inspection; moving it out again at
    // wider views preserves depth precision between thin facade layers.
    const distance = Math.hypot(camera.position.x - target[0], camera.position.y - target[1], camera.position.z - target[2]);
    const nextNear = Math.max(near, distance - clippingMargin);
    const nextFar = Math.max(far, distance + clippingMargin);
    if (camera.near === nextNear && camera.far === nextFar) return;
    camera.near = nextNear; camera.far = nextFar;
    camera.updateProjectionMatrix();
  }

  controls.addEventListener("change", () => {
    // Long-lens scenes can reach below ground even at a shallow polar angle.
    // Preserve zoom distance and azimuth while keeping the eye above the base.
    if (minimumCameraHeight !== null && camera.position.y < minimumCameraHeight - 1e-6) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = offset.length();
      // Panning can place the target so far below grade that no allowed polar
      // angle reaches the floor at this radius. Raise the target only enough
      // to make the constraint feasible before asking OrbitControls to update.
      // Otherwise its angle clamp undoes our correction and recurses forever.
      const vertical = Math.min(minimumCameraHeight - controls.target.y, distance * Math.cos(controls.minPolarAngle));
      controls.target.y = minimumCameraHeight - vertical;
      const horizontal = Math.sqrt(Math.max(0, distance * distance - vertical * vertical));
      const oldHorizontal = Math.hypot(offset.x, offset.z);
      const direction: [number, number] = oldHorizontal > 1e-9 ? [offset.x / oldHorizontal, offset.z / oldHorizontal] : [0, 1];
      camera.position.set(controls.target.x + direction[0] * horizontal, minimumCameraHeight, controls.target.z + direction[1] * horizontal);
      controls.update();
    }
    updateClipping();
    requestRender();
  });
  controls.addEventListener("start", () => {
    interacting = true;
    setTurning(false);
    markView(null);
    clearHighlight();
  });
  controls.addEventListener("end", () => { interacting = false; });

  // The building at a point in the window, if any: the nearest surface there, so a nearer
  // tower hides the one behind it.
  function buildingAt(x: number, y: number): BuildingModel | null {
    const bounds = canvas.getBoundingClientRect();
    pointer.set((x - bounds.left) / bounds.width * 2 - 1, -(y - bounds.top) / bounds.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    // Intersect the full scene so the pedestal can occlude the tower base.
    const hit = raycaster.intersectObjects(scene.children, true).find((intersection) => (intersection.object as THREE.Mesh).isMesh && intersection.object.visible);
    let owner: THREE.Object3D | null | undefined = hit?.object;
    while (owner && !modelOwners.has(owner)) owner = owner.parent;
    return modelOwners.get(owner as THREE.Object3D) || null;
  }

  canvas.addEventListener("pointermove", (event) => {
    if (interacting || turning || event.pointerType === "touch") return;
    const nextModel = buildingAt(event.clientX, event.clientY);
    if (nextModel !== selectedModel) {
      selectedModel?.setHighlighted(false);
      selectedModel = nextModel;
      selectedModel?.setHighlighted(true);
      requestRender();
    }
    tooltip.hidden = !selectedModel;
    if (selectedModel) {
      const data = selectedModel.building.userData["geography"];
      tooltip.textContent = data ? `${data.name} · ${data.height} m${data.tipHeight !== data.height ? ` / tip ${data.tipHeight} m` : ""}` : selectedModel.building.name;
      // Beside the pointer, turned back from the frame's right and bottom edges, in the
      // frame's own CSS pixels.
      const width = tooltip.offsetWidth, height = tooltip.offsetHeight, box = frameBox(frame);
      const pointerX = (event.clientX - box.left) / box.scaleX, pointerY = (event.clientY - box.top) / box.scaleY;
      const x = pointerX + 18 + width > box.width - 6 ? pointerX - width - 18 : pointerX + 18;
      const y = pointerY + 18 + height > box.height - 6 ? pointerY - height - 18 : pointerY + 18;
      tooltip.style.left = `${Math.max(6, x)}px`;
      tooltip.style.top = `${Math.max(6, y)}px`;
    }
  }, { passive: true, signal });
  canvas.addEventListener("pointerleave", clearHighlight, listening);
  canvas.addEventListener("blur", clearHighlight, listening);
  window.addEventListener("scroll", clearHighlight, { passive: true, signal });

  canvas.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "Home"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Home") return setView(layouts?.[layout]?.defaultView || defaultView);
    setTurning(false);
    const offset = camera.position.clone().sub(controls.target);
    const distance = offset.length();
    let polar = Math.acos(offset.y / distance);
    let azimuth = Math.atan2(offset.x, offset.z);
    let nextDistance = distance;
    if (event.key === "ArrowLeft") azimuth -= Math.PI / 18;
    if (event.key === "ArrowRight") azimuth += Math.PI / 18;
    if (event.key === "ArrowUp") polar -= Math.PI / 36;
    if (event.key === "ArrowDown") polar += Math.PI / 36;
    if (camera.isOrthographicCamera && ["+", "=", "-"].includes(event.key)) {
      camera.zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, camera.zoom * (event.key === "-" ? 0.9 : 1 / 0.9)));
      camera.updateProjectionMatrix();
    } else {
      if (event.key === "+" || event.key === "=") nextDistance *= 0.9;
      if (event.key === "-") nextDistance /= 0.9;
    }
    polar = Math.max(controls.minPolarAngle, Math.min(controls.maxPolarAngle, polar));
    nextDistance = Math.max(controls.minDistance, Math.min(controls.maxDistance, nextDistance));
    camera.position.set(nextDistance * Math.sin(polar) * Math.sin(azimuth), nextDistance * Math.cos(polar), nextDistance * Math.sin(polar) * Math.cos(azimuth)).add(controls.target);
    controls.update();
    markView(null);
    clearHighlight();
  }, listening);

  root.querySelectorAll<HTMLElement>("[data-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset["view"]!), listening));
  root.querySelector<HTMLElement>("#reset")!.addEventListener("click", () => setView(layouts?.[layout]?.defaultView || defaultView), listening);
  wireframeButton.addEventListener("click", () => {
    wireframe = !wireframe;
    models.forEach((model) => model.setWireframe(wireframe));
    wireframeButton.setAttribute("aria-pressed", String(wireframe));
    requestRender();
  }, listening);
  turntableButton.addEventListener("click", () => setTurning(!turning), listening);

  function setLayout(name: string) {
    if (name === layout || (name !== "original" && !layouts?.[name])) return;
    const previousView = activeView;
    const keepPose = camera.isOrthographicCamera;
    const pose = { position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom, groundShadows: base.receiveShadow };
    clearHighlight();
    setTurning(false);
    models.forEach((model) => scene.remove(model.building));
    extras.forEach((object) => scene.remove(object));
    const next: StudyConfig = { ...original, ...layouts?.[name]! };
    layout = name;
    ({ models, fit, target, platform, lightPosition, shadowCamera, clippingMargin } = next);
    lightBounds = undefined;
    extras = next.extras || [];
    models.forEach((model) => { scene.add(model.building); model.setWireframe(wireframe); });
    extras.forEach((object) => scene.add(object));
    modelOwners = new Map<THREE.Object3D, BuildingModel>(models.map((model) => [model.building, model]));
    labelsPrepared = false;
    base.geometry.dispose(); baseEdges.geometry.dispose();
    base.geometry = new THREE.BoxGeometry(platform.width, 2, platform.depth);
    baseEdges.geometry = new THREE.EdgesGeometry(base.geometry);
    base.position.set(platform.x || 0, -1.1, platform.z || 0);
    baseEdges.position.copy(base.position);
    keyLight.position.fromArray(lightPosition);
    keyLight.target.position.set(0, 80, 0);
    Object.assign(keyLight.shadow.camera, shadowCamera);
    keyLight.shadow.camera.updateProjectionMatrix();
    const nextView = previousView && previousView !== defaultView ? previousView : next.defaultView || defaultView;
    setView(keepPose ? previousView || "top" : nextView);
    if (keepPose && camera.isOrthographicCamera) {
      camera.position.copy(pose.position); controls.target.copy(pose.target); camera.zoom = pose.zoom;
      setGroundShadows(pose.groundShadows);
      camera.updateProjectionMatrix(); controls.update();
      if (!previousView) markView(null);
    }
    markLayout(name);
    onLayoutChange(name);
    requestRender();
  }
  function markLayout(name: string) {
    root.querySelectorAll<HTMLElement>("[data-layout]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset["layout"] === name)));
  }
  root.querySelectorAll<HTMLElement>("[data-layout]").forEach((button) => button.addEventListener("click", () => setLayout(button.dataset["layout"]!), listening));

  function updateCameraHint() {
    root.querySelector<HTMLElement>("#camera-hint")!.innerHTML = reducedMotion.matches
      ? '<span class="wide-hint">Use the view buttons or arrow keys to inspect<br />+ / − zoom · Home resets</span><span class="narrow-hint">Use the view buttons to inspect</span>'
      : controls.enablePan
        ? '<span class="wide-hint">Drag to orbit · shift-drag to pan · scroll to zoom<br />Arrow keys rotate · + / − zoom · Home resets</span><span class="narrow-hint">Drag to orbit · two fingers pan / zoom</span>'
        : '<span class="wide-hint">Drag to orbit · scroll or pinch to zoom<br />Arrow keys rotate · + / − zoom · Home resets</span><span class="narrow-hint">Drag to orbit · pinch to zoom</span>';
  }

  function updateMotionPreference() {
    controls.enabled = !reducedMotion.matches;
    // Under reduced motion the turntable cannot run, so its button goes rather than greying out.
    turntableButton.hidden = reducedMotion.matches;
    if (reducedMotion.matches) setTurning(false);
    updateMotionStatus();
    updateCameraHint();
    clearHighlight();
  }
  reducedMotion.addEventListener("change", updateMotionPreference, listening);
  document.addEventListener("visibilitychange", () => {
    lastTime = 0;
    if (document.hidden) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    } else requestRender();
  }, listening);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    setTurning(false);
    const loading = root.querySelector<HTMLElement>("#loading")!;
    loading.textContent = "The graphics context was interrupted. Reload to restore the 3D preview.";
    loading.hidden = false;
    onUnavailable();
  }, listening);
  // Preventing the loss's default asks the browser to restore the context, and Three.js rebuilds
  // its state from the scene when it does: the study then draws its picture again and drops the
  // interruption, rather than leaving it over a context that works.
  canvas.addEventListener("webglcontextrestored", () => {
    root.querySelector<HTMLElement>("#loading")!.hidden = true;
    onRestored();
    requestRender();
  }, listening);

  resizing.observe(viewport);
  updateMotionPreference();
  // Open on the default view with its own frame, target, and eye distance, if it sets any.
  setView(defaultView);
  // Open on the page's layout, and bring the page's controls and text to it, whichever
  // layout its markup starts in.
  if (initialLayout !== layout) setLayout(initialLayout);
  else { markLayout(layout); onLayoutChange(layout); }
  if (turntable) setTurning(true);
  renderer.render(scene, camera);
  root.querySelector<HTMLElement>("#loading")!.hidden = true;
  api = {
    ready: true,
    get modelName() { return models[0]!.building.name; },
    get modelNames() { return models.map((model) => model.building.name); },
    get triangleCount() { return models.reduce((total, model) => total + model.triangleCount, 0); },
    get illuminations() { return models.flatMap((model) => model.illumination ? [{ building: model.building.userData["buildingId"] as string, active: model.illumination.active, litWindows: model.illumination.litWindows }] : []); },
    get layout() { return layout; },
    get projection() { return camera.isOrthographicCamera ? "orthographic" : "perspective"; },
    get zoom() { return camera.zoom; },
    get groundShadows() { return base.receiveShadow; },
    get activeView() { return activeView; },
    get selectedBuilding() { return selectedModel?.building.userData["buildingId"] || null; },
    get sunDirection() { return keyLight.position.clone().sub(keyLight.target.position).normalize().toArray(); },
    get sunIntensity() { return keyLight.intensity; },
    get shadowBounds() {
      // Actual rendered geometry in the shadow camera's clip space, for coverage checks.
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      const point = new THREE.Vector3();
      for (const object of [...models.map((model) => model.building), base]) {
        object.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          const positions = mesh.geometry.getAttribute("position");
          for (let i = 0; i < positions.count; i += 1) {
            point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(keyLight.shadow.camera);
            point.toArray().forEach((value, axis) => { min[axis] = Math.min(min[axis]!, value); max[axis] = Math.max(max[axis]!, value); });
          }
        });
      }
      return { min, max };
    },
    projectPoint(buildingId, coordinates) {
      const model = models.find((entry) => entry.building.userData["buildingId"] === buildingId)!;
      const point = model.building.localToWorld(new THREE.Vector3(...coordinates)).project(camera);
      return [(point.x + 1) / 2, (1 - point.y) / 2];
    },
    screenBounds(buildingId) {
      // Every vertex, since geographic models carry their placement in their geometry.
      const model = models.find((entry) => entry.building.userData["buildingId"] === buildingId)!;
      const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      const point = new THREE.Vector3();
      camera.updateMatrixWorld();
      model.building.updateMatrixWorld(true);
      model.building.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const positions = mesh.geometry.getAttribute("position");
        for (let i = 0; i < positions.count; i += 1) {
          point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(camera);
          const u = (point.x + 1) / 2, v = (1 - point.y) / 2;
          bounds[0] = Math.min(bounds[0], u); bounds[1] = Math.min(bounds[1], v);
          bounds[2] = Math.max(bounds[2], u); bounds[3] = Math.max(bounds[3], v);
        }
      });
      return bounds;
    },
    get cameraPosition() { return camera.position.toArray(); },
    get highlighted() { return Boolean(selectedModel); },
    get turning() { return turning; },
    get renderCount() { return renderer.info.render.frame; },
    get modelBounds() {
      return models.map((model) => {
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        model.building.updateMatrixWorld(true);
        model.building.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          const positions = mesh.geometry.getAttribute("position"), point = new THREE.Vector3();
          for (let i = 0; i < positions.count; i += 1) {
            point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).toArray().forEach((n, axis) => {
              min[axis] = Math.min(min[axis]!, n); max[axis] = Math.max(max[axis]!, n);
            });
          }
        });
        return { id: model.building.userData["buildingId"], min, max };
      });
    },
    get platformBounds() {
      base.geometry.computeBoundingBox();
      const { min, max } = base.geometry.boundingBox!;
      return { min: min.clone().add(base.position).toArray(), max: max.clone().add(base.position).toArray() };
    },
  };
  // A study's own page publishes it on its window; wherever it renders, its canvas holds it.
  if (root === document) window.__buildingStudy = api;
  Object.defineProperty(canvas, "__buildingStudy", { value: api, configurable: true });
  onReady();
  // Day or night: the transparent canvas shows the page's night behind it until a sky covers it.
  // A sphere enclosing every caster and the platform fits the shadow camera at any
  // solar azimuth/elevation. Cache it: dragging time never traverses model vertices.
  function setDaylight(day: Daylight | null) {
    if (day?.direction) {
      if (!lightBounds) {
        const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
        for (const bounds of [api!.platformBounds, ...api!.modelBounds]) {
          min.min(new THREE.Vector3().fromArray(bounds.min));
          max.max(new THREE.Vector3().fromArray(bounds.max));
        }
        lightBounds = { center: min.clone().add(max).multiplyScalar(0.5), radius: max.distanceTo(min) / 2 };
      }
      const radius = lightBounds.radius * 1.02;
      keyLight.target.position.copy(lightBounds.center);
      keyLight.position.fromArray(day.direction).multiplyScalar(2 * radius + 1).add(lightBounds.center);
      Object.assign(keyLight.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: 4 * radius + 2 });
    } else {
      keyLight.position.fromArray(lightPosition);
      keyLight.target.position.set(0, 80, 0);
      Object.assign(keyLight.shadow.camera, shadowCamera);
    }
    keyLight.shadow.camera.updateProjectionMatrix();
    scene.background = day?.sky ?? null;
    base.material.color.setHex(day?.ground ?? nightGround);
    for (const [light, [colour, intensity]] of [[keyLight, day?.sun ?? night.sun], [ambientLight, day?.ambient ?? night.ambient], [fillLight, day?.fill ?? night.fill]] as const) {
      light.color.setHex(colour);
      light.intensity = intensity;
    }
    requestRender();
  }
  return { setLayout, setView, requestRender, buildingAt, setDaylight };
}
