// Measures every mapped building in a checkout of Skyline, any revision since the geographic
// registry arrived (#22), and prints one JSON object: each building's triangles, vertices, meshes,
// materials, outline segments and height, and the colour trial's measured materials per building.
// `bun run metrics` runs it once per revision, in a separate process, against a detached checkout
// of that revision: each revision's own models build their own geometry, so the numbers are the
// ones that revision shipped. It imports that checkout's modules by path, which works from the
// JS era's root `models/` through today's `src/models/`; a revision without the registry prints
// `{"buildings": null}`.
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** [triangles, vertices, meshes, materials, outline segments, height in metres]. */
export type BuildingMeasure = [number, number, number, number, number, number];

export interface ProbeResult {
  buildings: Record<string, BuildingMeasure> | null;
  /** Each building's name, then its short name when it has one. */
  names?: Record<string, string[]>;
  /** Materials the colour trial measured, per building; null before the trial existed. A material
   *  whose entry is null stays grey, so it does not count. */
  colours?: Record<string, number> | null;
}

interface GeometryLike {
  index: { count: number } | null;
  attributes: { position?: { count: number } };
}

interface ObjectLike {
  isMesh?: boolean | undefined;
  isLineSegments?: boolean | undefined;
  geometry?: GeometryLike | undefined;
  material?: unknown;
  traverse(visit: (object: ObjectLike) => void): void;
}

interface Registered {
  id: string;
  name: string;
  shortName?: string;
}

/** Counts what a building's group draws; exported for the metrics suite. */
export function measureGroup(group: ObjectLike, height: number): BuildingMeasure {
  let triangles = 0, vertices = 0, meshes = 0, segments = 0;
  const materials = new Set<unknown>();
  group.traverse((object) => {
    const geometry = object.geometry;
    const positions = geometry?.attributes.position?.count ?? 0;
    if (object.isMesh) {
      triangles += (geometry?.index ? geometry.index.count : positions) / 3;
      vertices += positions;
      meshes += 1;
      for (const material of [object.material].flat()) if (material) materials.add(material);
    } else if (object.isLineSegments) {
      segments += (geometry?.index ? geometry.index.count : positions) / 2;
    }
  });
  return [triangles, vertices, meshes, materials.size, segments, Math.round(height * 10) / 10];
}

function moduleFile(directory: string, name: string): string | undefined {
  return [".ts", ".js"].map((extension) => path.join(directory, `${name}${extension}`)).find((file) => existsSync(file));
}

export async function probe(root: string): Promise<ProbeResult> {
  const models = ["src/models", "models"].map((directory) => path.join(root, directory)).find((directory) => existsSync(directory));
  const dataFile = models && moduleFile(models, "skyline-geography-data");
  const geographyFile = models && moduleFile(models, "skyline-geography");
  if (!models || !dataFile || !geographyFile) return { buildings: null };
  const { geographicBuildings } = await import(pathToFileURL(dataFile).href) as { geographicBuildings: Registered[] };
  const { createGeographicBuilding } = await import(pathToFileURL(geographyFile).href) as {
    createGeographicBuilding(record: Registered): { building: ObjectLike; height: number };
  };
  const buildings: Record<string, BuildingMeasure> = {}, names: Record<string, string[]> = {};
  for (const record of geographicBuildings) {
    const model = createGeographicBuilding(record);
    buildings[record.id] = measureGroup(model.building, model.height);
    names[record.id] = [...new Set([record.name, record.shortName ?? record.name])];
  }
  const paletteFile = moduleFile(models, "colour-palette");
  let colours: Record<string, number> | null = null;
  if (paletteFile) {
    const palette = await import(pathToFileURL(paletteFile).href) as { measuredColours?: Record<string, Record<string, unknown>> };
    if (palette.measuredColours) {
      colours = Object.fromEntries(Object.entries(palette.measuredColours).map(([id, materials]) => [id, Object.values(materials).filter((value) => value !== null && value !== undefined).length]));
    }
  }
  return { buildings, names, colours };
}

if (import.meta.main) {
  const root = process.argv[2];
  if (!root) {
    console.error("Usage: bun scripts/metrics/probe-buildings.ts <checkout>");
    process.exit(2);
  }
  console.log(JSON.stringify(await probe(path.resolve(root))));
}
