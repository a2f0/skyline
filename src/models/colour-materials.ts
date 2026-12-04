import * as THREE from "../vendor/three-r186.js";
import type { BuildingModel } from "./building-kit.js";
import { daylightColours, measuredColours } from "./colour-palette.js";
import type { Daylight } from "../study-types.js";
import { glassReflection, daylightReflections, type ReflectionColours, type GlassReflection } from "./colour-reflections.js";
import { nightWindowMask, type NightLighting } from "./night-windows.js";
import type { MaterialName } from "./material-names.js";

// The colour trial (https://github.com/a2f0/skyline/issues/115): which named material each
// surface of each building is, and a layer that shows the colours measured for those materials
// (colour-palette.ts) over the greys the models build in, restoring the greys exactly when it is
// turned off. The models are unchanged; this reads a built model's meshes by its building ID
// and each mesh's batch, the part of its name after the last " · ", or that without a trailing
// number, so "glazing 3" reads as "glazing". A surface is its batch's material unless its grey
// names another.
export { materialNames, type MaterialName } from "./material-names.js";
export type Tones = Readonly<Record<number, MaterialName>>;
export type Batch = readonly [material: MaterialName, tones?: Tones];
export type BuildingMaterials = Readonly<Record<string, Batch>>;

// A batch's lit and dim office windows.
const windows = (lit: number, dim: number): Tones => ({ [lit]: "lit window", [dim]: "dim window" });

export const colourMaterials: Readonly<Record<string, BuildingMaterials>> = {
  "building-heritage-at-millennium-park": {
    "tower and lower wing": ["green glass"],
    "mapped ground footprint": ["concrete"],
    "limestone frame": ["limestone"],
    "bronze mullions and slab edges": ["bronze"],
    "roof terraces": ["neutral"],
    "mechanical penthouses": ["concrete"],
    glazing: ["green glass", { 0x7a7a7a: "lit window" }],
    // The four preserved Wabash facades.
    "Wabash facade": ["buff brick"],
  },
  "building-kemper": {
    "marble shell": ["marble"],
    "mullions and bands": ["marble"],
    "opaque spandrels": ["opaque spandrel"],
    "crown glazing": ["glass"],
    "crown fins": ["aluminium"],
    "roof cap": ["marble"],
    "lit glazing": ["lit window"],
    "dim glazing": ["dim window"],
    glazing: ["glass"],
  },
  // Silver-reflective glass in white aluminium.
  "building-crain-communications": {
    "aluminum spandrels": ["aluminium"],
    "ribbon glazing": ["glass", { ...windows(0x8a8a8a, 0x565656), 0x585858: "aluminium" }],
    "sloped glazing": ["crown glass"],
    "glazing grid": ["crown glass"],
    "diamond outline lights": ["lamp"],
    coping: ["aluminium"],
    "slot floor": ["neutral"],
    "mechanical louvers": ["aluminium", { 0x232323: "glass", 0x303030: "dark metal" }],
    "louver blades": ["aluminium", { 0x232323: "glass" }],
    "crown shadow strips": ["neutral", { 0x232323: "glass", 0x585858: "aluminium" }],
  },
  // Bronze-tinted glass and bronze spandrels, on a granite plaza.
  "building-330-north-wabash": {
    shell: ["bronze", { 0x3a3a3a: "neutral", 0x464646: "dark granite" }],
    "glass, spandrels and louvers": ["bronze glass", { ...windows(0x7a7a7a, 0x4a4a4a), 0x262626: "bronze", 0x353535: "bronze" }],
    "bronze mullions and columns": ["bronze"],
  },
  "building-michigan-plaza-south-tower": {
    "mapped tower shell": ["aluminium"],
    "mullions and bands": ["aluminium"],
    "lit glazing": ["lit window"],
    "dim glazing": ["dim window"],
    glazing: ["glass"],
  },
  "building-trump-tower-only": {
    "tower shell": ["glass"],
    "glass and spandrels": ["glass", windows(0x7c7c7c, 0x505050)],
    "stainless mullions": ["stainless"],
    crown: ["glass", { 0x3c3c3c: "stainless" }],
    "crown mullions": ["stainless"],
    spire: ["stainless"],
  },
  // Limestone piers and aluminium spandrels, under the sign's board and letters.
  "building-one-prudential-plaza": {
    shell: ["limestone", { 0x242424: "dark metal", 0x4c4c4c: "neutral", 0x8e8e8e: "aluminium" }],
    "windows and spandrels": ["glass", { ...windows(0x7c7c7c, 0x4e4e4e), 0x8a8a8a: "lit window", 0x242424: "dark metal", 0x8e8e8e: "aluminium" }],
    "limestone piers": ["limestone"],
    "limestone courses": ["limestone"],
    "penthouse and sign": ["limestone", { 0x2e2e2e: "sign board", 0x383838: "dark metal", 0x4c4c4c: "neutral", 0xb0b0b0: "sign letters", 0xc4c4c4: "sign letters" }],
    "screen louvers": ["aluminium"],
    "antenna mast": ["stainless"],
  },
  // Stone faces and gables, and the dark glass strips between them; the crown's risers and
  // sloped glass, and the white bands and ribs on its ridges.
  "building-two-prudential-plaza": {
    "limestone, glass and crown": ["granite", {
      0x353535: "glass", 0x3a3a3a: "glass", 0x404040: "glass", 0x454545: "glass", 0x4a4a4a: "glass",
      0x3f3f3f: "crown glass", 0x565656: "crown glass", 0xcdcdcd: "crown lights",
      ...windows(0x8e8e8e, 0x5e5e5e),
    }],
    piers: ["granite"],
    copings: ["granite"],
    "strip mullions": ["aluminium"],
    "crown ribs": ["crown lights"],
    spire: ["stainless"],
    "spire inset panels": ["glass"],
    lobby: ["glass"],
  },
  // Mount Airy white granite.
  layer3: {
    "tube shell": ["white granite", { 0x202020: "neutral", 0x4c4c4c: "neutral" }],
    "window ribbons": ["glass", windows(0x7c7c7c, 0x4e4e4e)],
    "granite piers": ["white granite"],
    "granite cap": ["cap lights"],
    "rooftop enclosure": ["neutral", { 0x9c9c9c: "aluminium" }],
    "antenna mast": ["stainless"],
  },
  "building-blue-cross-blue-shield": {
    shell: ["glass", { 0x3a3a3a: "neutral", 0x383838: "opaque spandrel" }],
    "glass, spandrels and bands": ["glass", { ...windows(0x8a8a8a, 0x5c5c5c), 0x383838: "opaque spandrel", 0x2a2a2a: "neutral", 0x3e3e3e: "screen" }],
    mullions: ["dark metal"],
    "band columns and emblems": ["band lights"],
    "band infill": ["glass", { 0x383838: "opaque spandrel", 0x3e3e3e: "screen", 0xb4b4b4: "aluminium" }],
    transoms: ["aluminium"],
  },
  // Blue-green glass, and the south face's white concrete frame.
  "building-340-on-the-park": {
    shell: ["neutral"],
    "curtain wall": ["green glass", { ...windows(0x7a7a7a, 0x4a4a4a), 0x242424: "neutral", 0x2a2a2a: "concrete", 0xb4b4b4: "concrete" }],
    "concrete frame": ["concrete"],
    "railings and guards": ["aluminium"],
  },
  // A concrete frame over bronze ribbon windows.
  "building-the-buckingham": {
    shell: ["neutral"],
    "frame and glass": ["bronze glass", { ...windows(0x6e6e6e, 0x464646), 0x4c4c4c: "concrete" }],
    piers: ["concrete"],
    "corner balconies": ["concrete"],
  },
  // A warm white precast slab with bronze-tinted glass and dark bronze curtain-wall framing.
  "building-michigan-plaza-front-tall": {
    shell: ["neutral"],
    "walls and windows": ["glass", { ...windows(0x727272, 0x484848), 0x666666: "concrete", 0x5e5e5e: "concrete", 0x3e3e3e: "opaque spandrel", 0x343434: "dark metal" }],
    "south concrete panels": ["concrete"],
    "concrete piers": ["concrete"],
  },
  // Buff limestone over a granite base.
  "building-willoughby-tower": {
    shell: ["neutral"],
    "stone and windows": ["glass", { ...windows(0x6e6e6e, 0x444444), 0x4a4a4a: "dark granite", 0x585858: "limestone" }],
    pinnacles: ["limestone"],
  },
  // Tan brick and terracotta.
  "building-six-north-michigan": {
    shell: ["neutral"],
    "brick and windows": ["glass", { ...windows(0x8a8a8a, 0x5e5e5e), 0x6e6e6e: "buff brick", 0x9c9c9c: "white terracotta" }],
    cornices: ["white terracotta"],
  },
  // A cream terracotta front, and common brick on its south wall.
  "building-six-north-far-east": {
    shell: ["neutral"],
    "terracotta and windows": ["glass", {
      ...windows(0x6e6e6e, 0x3a3a3a),
      0x363636: "white terracotta", 0x404040: "common brick", 0x444444: "white terracotta", 0x505050: "white terracotta", 0x585858: "white terracotta",
    }],
    parapet: ["white terracotta"],
  },
  // Brown masonry.
  "building-michigan-plaza-front-middle": {
    shell: ["neutral"],
    "masonry and windows": ["glass", { ...windows(0x9a9a9a, 0x525252), 0x7a7a7a: "brown brick", 0x888888: "limestone" }],
  },
  // Buff limestone under a slate roof.
  "building-university-club": {
    shell: ["limestone", { 0x2e2e2e: "neutral", 0x343434: "slate", 0x4a4a4a: "neutral" }],
    "stone and windows": ["glass", { ...windows(0x8c8c8c, 0x444444), 0xa4a4a4: "limestone", 0xb4b4b4: "limestone" }],
    "merlons and pinnacles": ["limestone"],
  },
  // Pink terracotta over granite, under a green tile roof.
  "building-monroe": {
    shell: ["pink terracotta", { 0x2e2e2e: "neutral", 0x303030: "green tile", 0x484848: "neutral" }],
    "terracotta and windows": ["glass", { ...windows(0x929292, 0x484848), 0x9a9a9a: "granite", 0xb2b2b2: "pink terracotta", 0xc2c2c2: "pink terracotta" }],
    "attic windows": ["glass"],
  },
  "building-maclean-center": {
    shell: ["neutral"],
    "stone and windows": ["glass", { ...windows(0x6e6e6e, 0x3c3c3c), 0x242424: "neutral", 0x7e7e7e: "limestone", 0x8e8e8e: "limestone" }],
    cornice: ["limestone"],
  },
  "building-lakeview": {
    shell: ["neutral"],
    "stone and windows": ["glass", { ...windows(0x6e6e6e, 0x3c3c3c), 0x767676: "limestone", 0x888888: "limestone" }],
  },
  // Terracotta over granite columns, round a light court of white brick.
  "building-peoples-gas": {
    shell: ["neutral", { 0x646464: "common brick", 0x9c9c9c: "glazed brick" }],
    "terracotta and windows": ["glass", {
      ...windows(0x6e6e6e, 0x3c3c3c),
      0x242424: "neutral", 0x5a5a5a: "dark granite", 0x7c7c7c: "white terracotta", 0x8e8e8e: "white terracotta", 0x9c9c9c: "glazed brick",
    }],
    cornice: ["white terracotta"],
  },
  // Natural aluminium mullions and blue porcelain-enamelled spandrels.
  "building-200-south-michigan": {
    shell: ["neutral"],
    "curtain wall": ["glass", {
      ...windows(0x7a7a7a, 0x4a4a4a),
      0x2d2d2d: "blue enamel", 0x525252: "aluminium", 0x585858: "aluminium", 0x5e5e5e: "aluminium", 0x6a6a6a: "aluminium",
    }],
    "rooftop block": ["neutral"],
    penthouse: ["neutral"],
  },
  // White terracotta under a green copper roof.
  "building-railway-exchange": {
    shell: ["neutral", { 0x9c9c9c: "copper" }],
    "terracotta and windows": ["glass", { ...windows(0x6e6e6e, 0x3c3c3c), 0x626262: "common brick", 0x808080: "white terracotta", 0x909090: "white terracotta" }],
    cornice: ["white terracotta"],
  },
  // Sullivan's cream terracotta front, and common brick above its neighbours.
  "building-michigan-west-right": {
    shell: ["neutral"],
    "terracotta and windows": ["glass", { ...windows(0x6e6e6e, 0x3a3a3a), 0x404040: "common brick", 0x484848: "white terracotta", 0x5e5e5e: "white terracotta" }],
    cartouches: ["white terracotta"],
  },
  // Red brick fronts with stone bands.
  "building-michigan-west-front": {
    shell: ["neutral"],
    "brick and windows": ["glass", { ...windows(0x6e6e6e, 0x3a3a3a), 0x464646: "brick", 0x525252: "limestone" }],
  },
  "building-30-south-michigan": {
    shell: ["neutral"],
    "brick and windows": ["glass", { ...windows(0x6e6e6e, 0x3a3a3a), 0x464646: "brick", 0x525252: "limestone" }],
  },
  // Limestone, and red and grey brick.
  "building-chicago-athletic-association": {
    shell: ["neutral"],
    "stone, brick and windows": ["glass", { ...windows(0x6e6e6e, 0x3a3a3a), 0x5a5a5a: "brick", 0x6d6d6d: "limestone", 0x7a7a7a: "limestone" }],
    cornice: ["limestone"],
  },
  // Mies's black curtain wall and bronze-tinted glass.
  "building-office-west-of-aon": {
    shell: ["neutral"],
    "curtain wall": ["bronze glass", { ...windows(0x7a7a7a, 0x4a4a4a), 0x2b2b2b: "dark metal", 0x303030: "dark metal", 0x333333: "dark metal" }],
  },
  // White concrete.
  "building-river-plaza": {
    shell: ["concrete"],
    "concrete and windows": ["glass", { ...windows(0x8a8a8a, 0x505050), 0x9a9a9a: "concrete", 0x424242: "aluminium" }],
    "rooftop box": ["concrete"],
  },
  // Dark orange brick and bronze glass.
  "building-hyatt-regency-west-tower": {
    shell: ["neutral"],
    "brick and windows": ["bronze glass", { ...windows(0x6d6d6d, 0x4a4a4a), 0x2c2c2c: "dark metal", 0x3b3b3b: "orange brick" }],
  },
  // Cream precast framing and dark maroon crown screens.
  "building-buckingham-east": {
    shell: ["precast", { 0x686868: "neutral" }],
    "precast and windows": ["glass", { ...windows(0x8a8a8a, 0x505050), 0x848484: "precast" }],
    drums: ["precast", { 0x5a5a5a: "maroon" }],
  },
  // Dark brown aluminium and bronze glass.
  "building-three-illinois-center": {
    shell: ["neutral"],
    "curtain wall": ["bronze glass", { ...windows(0x707070, 0x464646), 0x282828: "bronze", 0x323232: "bronze" }],
  },
  // Reflective blue-green glass in its frame.
  "building-swissotel": {
    shell: ["neutral"],
    "curtain wall": ["blue-green glass", { ...windows(0x878787, 0x515151), 0x414141: "aluminium", 0x909090: "opaque spandrel" }],
  },
};

// A batch's materials from its mesh's name, if the trial knows the building and the batch.
export function batchOf(buildingId: string, meshName: string): Batch | undefined {
  const materials = colourMaterials[buildingId];
  const batch = meshName.split(" · ").at(-1)!;
  return materials?.[batch] ?? materials?.[batch.replace(/ \d+$/, "")];
}

// A grey's tone: the hex the model wrote it as, from its linear channel.
export const toneOf = (grey: number) => new THREE.Color(grey, grey, grey).getHex();

// Historical comparisons below predate sky reflections, FID-KEM-002/003 and FID-BCBS-003.
// The measured colours scale to the scene by this factor in linear light, so the skyline view's
// faces show about the photograph's brightness under the day's lights. At 1.4 the skyline view's
// 1600 x 900 render, its pixels chosen by each photograph sample's rule, reaches 0.97 (Two
// Prudential's stone), 0.96 (Blue Cross's glass), 0.86 (Aon's granite), 0.80 (One Prudential's
// limestone) and 0.66 (Crain's aluminium) of the photograph's brightness in linear light. Aon's
// granite and Crain's aluminium pass white at their own greys here, so a higher factor would
// brighten only the darker materials. The Railway Exchange is left out: the view shows its shaded
// Michigan front, not the sunlit Jackson front its colour is measured on; that front renders 0.82
// of the photograph's shaded Michigan front. The seven measured next (FID-COL-004) spread wider,
// 0.25 to 1.56 on their measured materials and 0.14 on Kemper's whole face, where the scene's sun
// lights their faces differently from the photograph's. On the Michigan Avenue wall (FID-COL-005),
// whose shaded fronts are estimated as if sunlit, the fronts render 0.81 to 1.21 of the
// photograph's shaded fronts and the south faces 0.77 to 0.86 of its sunlit ones. The next eleven
// (FID-COL-006) render 0.79 to 0.98 on sunlit faces, 1.27 and 1.21 on 180 North Michigan's stone
// and River Plaza's top, 0.5 on Swissôtel's half-shadowed sliver, and 0.41 to 0.51 of their
// calibrated sunlit colours on the close-ups' shaded Michigan fronts. docs/viewer.md and the
// audits give each.
export const exposure = 1.4;

// A measured colour in linear light, and the grey it is measured at: the most common grey of
// its material in the building.
export interface Swatch {
  colour: readonly [number, number, number];
  reference: number;
}

// A grey in its measured colour: the swatch's colour scaled by the grey's brightness against the
// swatch's grey, both in linear light, so a darker surface of one material stays darker. A colour
// pushed past white keeps its hue at its brightest, so a bright material's lightest greys can
// meet there, as Aon's granite and Crain's aluminium do.
export function paint(grey: number, { colour: [r, g, b], reference }: Swatch): [number, number, number] {
  const scale = exposure * (reference > 0 ? grey / reference : 1);
  const fit = scale / Math.max(1, r * scale, g * scale, b * scale);
  return [r * fit, g * fit, b * fit];
}

// Every measured material's swatch for a building, from how many vertices of each linear grey
// its surfaces hold: a material naming another takes that one's colour and grey, and a null one
// stays grey.
export function swatchesOf(buildingId: string, greys: ReadonlyMap<MaterialName, ReadonlyMap<number, number>>): Map<MaterialName, Swatch | null> {
  const measured = measuredColours[buildingId];
  const swatches = new Map<MaterialName, Swatch | null>();
  if (!measured) return swatches;
  // The most common grey of a material, by vertices; the lighter of a tie.
  const common = (material: MaterialName) => [...greys.get(material) ?? []].reduce<[number, number] | null>((best, entry) => !best || entry[1] > best[1] || (entry[1] === best[1] && entry[0] > best[0]) ? entry : best, null)?.[0];
  for (const material of greys.keys()) {
    const entry = measured[material];
    const source = typeof entry === "string" ? entry : material;
    const value = typeof entry === "string" ? measured[entry] : entry;
    const reference = common(source);
    if (typeof value !== "number" || reference === undefined) {
      swatches.set(material, null);
      continue;
    }
    const { r, g, b } = new THREE.Color(value);
    swatches.set(material, { colour: [r, g, b], reference });
  }
  return swatches;
}

// The sun's, the shade's and the fill light's intensities on the sunny day: the sun and the shade
// brighter than the night's 2.4 and 0.7, the fill a little dimmer than its 0.55. And the ground's
// greys in the sun: the platform's blocks, and the roads' darker asphalt.
export const daylightIntensities = { sun: 3.4, ambient: 0.9, fill: 0.5 } as const;
export const daylightGround = { blocks: 0x6e6e6e, roads: 0x4a4a4a } as const;

// The sunny day the colour toggle shows the buildings in: a sky fading from the photograph's blue
// at the top of the view to its haze at the horizon, blended in linear light, the warm sun, the
// sky's blue for the light in the shade, and its haze for the fill.
export function createDaylight(): Daylight {
  const rows = 256, data = new Uint8Array(rows * 4);
  const top = new THREE.Color(daylightColours.sky), bottom = new THREE.Color(daylightColours.horizon);
  for (let row = 0; row < rows; row += 1) {
    const hex = bottom.clone().lerp(top, row / (rows - 1)).getHex();
    data.set([(hex >> 16) & 255, (hex >> 8) & 255, hex & 255, 255], row * 4);
  }
  // A data texture's first row is the bottom of the view.
  const sky = new THREE.DataTexture(data, 1, rows);
  sky.colorSpace = "srgb";
  sky.needsUpdate = true;
  return {
    sky,
    sun: [daylightColours.sun, daylightIntensities.sun],
    ambient: [daylightColours.sky, daylightIntensities.ambient],
    fill: [daylightColours.horizon, daylightIntensities.fill],
    ground: daylightGround.blocks,
  };
}

export interface SkylineColour {
  /** Whether the buildings show their materials' colours. */
  readonly enabled: boolean;
  /** Shows the colours, or restores the greys exactly. */
  set(enabled: boolean): void;
  /** Updates reflection uniforms without rewriting geometry or recompiling shaders. */
  setSky(colours: ReflectionColours | null): void;
  /** Sets ordinary window activity and dims outlines for the time preview, or restores the preset. */
  setNight(lighting: NightLighting | null): void;
  /**
   * Recolours vertices another writer has since rewritten in grey, such as window
   * illumination resetting a facade for a celebration. Re-reads celebration state
   * so ordinary night windows yield to the message while architectural lights remain.
   */
  refresh(): void;
}

// Vertex-coloured batches keep the greys they held, red channel only since each is a grey,
// while they show colour; single-colour batches keep their material's grey from when the layer
// was made, so nothing else may write those materials' colours while colour shows.
interface PaintedBatch {
  attribute: THREE.BufferAttribute;
  array: Float32Array;
  paint(grey: number): Float32Array;
  greys: Float32Array | null;
}
interface FlatBatch {
  material: THREE.MeshToonMaterial;
  grey: THREE.Color;
  colour: THREE.Color;
}

// The colour layer for a skyline's models. A building the trial has no colours for stays in
// grey, as does a batch it does not know, a mesh without a single toon material, a
// vertex-coloured batch whose colours are not plain floats, and a material or colour buffer
// another batch already took, since the builder lets batches share them.
export function createSkylineColour(models: readonly BuildingModel[]): SkylineColour {
  const painted: PaintedBatch[] = [], flat: FlatBatch[] = [], taken = new Set<object>();
  const facades: { light: GlassReflection; model: BuildingModel }[] = [];
  const outlines: { material: THREE.LineBasicMaterial; opacity: number }[] = [];
  let night: NightLighting | null = null;
  const glassMaterials = new Set<MaterialName>(["glass", "green glass", "blue-green glass", "bronze glass", "crown glass", "lit window", "dim window"]);
  for (const model of models) {
    model.building.traverse((object) => {
      const line = object as THREE.LineSegments;
      if (line.isLineSegments && line.material instanceof THREE.LineBasicMaterial) outlines.push({ material: line.material, opacity: line.material.opacity });
    });
    const buildingId = String(model.building.userData["buildingId"]);
    if (!measuredColours[buildingId]) continue;
    // The building's batches, and how many vertices of each grey each material holds.
    const surfaces: { geometry: THREE.BufferGeometry; material: THREE.MeshToonMaterial; colours: { attribute: THREE.BufferAttribute; array: Float32Array } | null; materialOf(grey: number): MaterialName }[] = [];
    const greys = new Map<MaterialName, Map<number, number>>();
    const count = (material: MaterialName, grey: number, vertices: number) => {
      const held = greys.get(material) ?? new Map<number, number>();
      held.set(grey, (held.get(grey) ?? 0) + vertices);
      greys.set(material, held);
    };
    model.building.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const batch = batchOf(buildingId, mesh.name);
      if (!batch || Array.isArray(mesh.material) || !(mesh.material as THREE.MeshToonMaterial).isMeshToonMaterial) return;
      const [base, tones = {}] = batch;
      const material = mesh.material as THREE.MeshToonMaterial;
      const names = new Map<number, MaterialName>();
      const materialOf = (grey: number) => {
        let name = names.get(grey);
        if (!name) names.set(grey, name = tones[toneOf(grey)] ?? base);
        return name;
      };
      const attribute = mesh.geometry.getAttribute("color") as THREE.BufferAttribute | undefined;
      if (material.vertexColors) {
        if (!(attribute?.array instanceof Float32Array) || taken.has(attribute)) return;
        taken.add(attribute);
        const vertices = new Map<number, number>();
        for (let vertex = 0; vertex < attribute.count; vertex += 1) vertices.set(attribute.array[vertex * 3]!, (vertices.get(attribute.array[vertex * 3]!) ?? 0) + 1);
        vertices.forEach((n, grey) => count(materialOf(grey), grey, n));
        surfaces.push({ geometry: mesh.geometry, material, colours: { attribute, array: attribute.array }, materialOf });
      } else if (!taken.has(material)) {
        taken.add(material);
        count(materialOf(material.color.r), material.color.r, mesh.geometry.getAttribute("position").count);
        surfaces.push({ geometry: mesh.geometry, material, colours: null, materialOf });
      }
    });
    const swatches = swatchesOf(buildingId, greys);
    for (const { geometry, material, colours, materialOf } of surfaces) {
      const mask = new Float32Array(geometry.getAttribute("position").count);
      const reflecting = new Map<number, number>();
      for (let vertex = 0; vertex < mask.length; vertex += 1) {
        const grey = colours ? colours.array[vertex * 3]! : material.color.r;
        let reflects = reflecting.get(grey);
        if (reflects === undefined) {
          const name = materialOf(grey);
          reflects = glassMaterials.has(name) && swatches.get(name) ? 1 : 0;
          reflecting.set(grey, reflects);
        }
        mask[vertex] = reflects;
      }
      const windows = nightWindowMask(geometry, buildingId, (vertex) => materialOf(colours ? colours.array[vertex * 3]! : material.color.r));
      if (mask.some((value) => value > 0) || windows.some((value) => value > 0)) facades.push({ light: glassReflection(material, geometry, mask, windows), model });
      const colourOf = (grey: number): [number, number, number] => {
        const swatch = swatches.get(materialOf(grey));
        return swatch ? paint(grey, swatch) : [grey, grey, grey];
      };
      if (colours) {
        const cache = new Map<number, Float32Array>();
        const paintGrey = (grey: number) => {
          let colour = cache.get(grey);
          if (!colour) cache.set(grey, colour = Float32Array.from(colourOf(grey)));
          return colour;
        };
        painted.push({ ...colours, paint: paintGrey, greys: null });
      } else {
        flat.push({ material, grey: material.color.clone(), colour: new THREE.Color(...colourOf(material.color.r)) });
      }
    }
  }
  let enabled = false;
  function updateNight() {
    for (const { light, model } of facades) light.setNight(night, enabled, Boolean(model.illumination?.active));
    for (const { material, opacity } of outlines) material.opacity = opacity * (night?.outlineStrength ?? 1);
  }
  return {
    get enabled() { return enabled; },
    set(next) {
      if (next === enabled) return;
      enabled = next;
      for (const batch of painted) {
        const { array } = batch;
        if (next) {
          const greys = batch.greys = new Float32Array(array.length / 3);
          for (let vertex = 0; vertex < greys.length; vertex += 1) {
            const grey = array[vertex * 3]!;
            greys[vertex] = grey;
            array.set(batch.paint(grey), vertex * 3);
          }
        } else {
          batch.greys!.forEach((grey, vertex) => array.fill(grey, vertex * 3, vertex * 3 + 3));
          batch.greys = null;
        }
        batch.attribute.needsUpdate = true;
      }
      for (const { material, grey, colour } of flat) material.color.copy(next ? colour : grey);
      for (const { light } of facades) light(next);
      updateNight();
    },
    setSky(colours) {
      for (const { light } of facades) light.setSky(colours ?? daylightReflections);
    },
    setNight(lighting) {
      night = lighting;
      updateNight();
    },
    refresh() {
      updateNight();
      if (!enabled) return;
      for (const batch of painted) {
        const { array } = batch, greys = batch.greys!;
        let changed = false;
        for (let vertex = 0; vertex < greys.length; vertex += 1) {
          const colour = batch.paint(greys[vertex]!), at = vertex * 3;
          if (array[at] === colour[0] && array[at + 1] === colour[1] && array[at + 2] === colour[2]) continue;
          const grey = array[at]!;
          greys[vertex] = grey;
          array.set(batch.paint(grey), at);
          changed = true;
        }
        if (changed) batch.attribute.needsUpdate = true;
      }
    },
  };
}

/** A colour layer that is made on first use; see `deferSkylineColour`. */
export interface DeferredSkylineColour extends SkylineColour {
  /**
   * Makes the layer now, if it isn't made yet. Call it before anything rewrites the buildings'
   * colours, such as a celebration's window illumination: the layer reads their greys once,
   * when it is made.
   */
  prepare(): void;
}

// Making the layer reads every vertex of every building, a large share of the scene's start-up
// time, and changes nothing on screen until colour, a previewed time or a celebration needs it:
// its facade shaders install only then (colour-reflections.ts). So this one is made on first
// use, or by `prepare`, from the same buildings and with the sky and night it was given
// meanwhile, and acts from then on exactly as one made at once.
export function deferSkylineColour(models: readonly BuildingModel[]): DeferredSkylineColour {
  let layer: SkylineColour | undefined;
  let sky: ReflectionColours | null | undefined, night: NightLighting | null = null;
  const made = () => {
    if (layer) return layer;
    layer = createSkylineColour(models);
    if (sky !== undefined) layer.setSky(sky);
    if (night) layer.setNight(night);
    return layer;
  };
  return {
    get enabled() { return layer?.enabled ?? false; },
    prepare() { made(); },
    set(enabled) {
      if (layer || enabled) made().set(enabled);
    },
    setSky(colours) {
      sky = colours;
      layer?.setSky(colours);
    },
    setNight(lighting) {
      night = lighting;
      if (layer) layer.setNight(lighting);
      else if (lighting) made();
    },
    // Until it is made, nothing shows colour or a previewed night for it to refresh.
    refresh() { layer?.refresh(); },
  };
}
