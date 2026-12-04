import * as THREE from "../vendor/three-r186.js";
import { createBuilder, polygonOf } from "./building-kit.js";
import type { BuildingModel, Plan, Vec2 } from "./building-kit.js";
import { chainSkin, chainsOf, orient, paintedSlab, planOf, turnsAt } from "./facade-grid.js";
import type { GeoBuilding } from "./skyline-geography-data.js";

// Millennium Park Plaza, 151–155 North Michigan Avenue (Reinheimer & Associates, 1982, as
// Doral Plaza): the geographic layout's model, on the mapped outline 127107026. The drawing
// shows it in front of Michigan Plaza, where the geographic camera names it; the original
// layout has no model of it.
//
// A 90 m concrete slab along Michigan Avenue, its south end chamfered at both corners:
// offices on the first seven floors and apartments above. The narrow ends are solid concrete
// but for four slender window strips, each topped by a small window on the top floor; the
// long faces carry dark bronze curtain-wall bays with grouped glazing between tall projecting
// concrete piers, a continuous dark office base crossed only by major piers, and a pale
// concrete band beneath the top floor. The south chamfers carry single dark glazed columns.
// Floor levels are estimated from the published 40 storeys and 121.9 m; see
// docs/millennium-park-plaza-reference.md. Units are meters; +x is east, +z is south.
export const millenniumParkPlazaLevels = Object.freeze({
  lobby: 4.4, // the second floor, over the lobby
  office: 3.7, // floors 2 to 8
  apartment: 2.8, // floors 8 to 41, the roof's
  top: 121.9, // the parapet's top, the published architectural height
});
const h = millenniumParkPlazaLevels;
// Each floor's level, from the second to a 41st at the top floor's ceiling.
const floor = (n: number) => (n <= 8 ? h.lobby + (n - 2) * h.office : h.lobby + 6 * h.office + (n - 8) * h.apartment);

// Long-face structural pier stations as fractions of chain length, read from dated
// photographs (1980 Brubaker, <=2009 Aapel, 2012 Marina City, 2013 McCormick):
// - West (north -> south, 89.0 m): 3 full-height major piers at 2/11, 5/11, 8/11
//   dividing 4 office super-bays (2, 3, 3, 3 ground column bays), with 4 upper-only
//   piers bisecting each super-bay into 8 apartment bays.
// - East (south -> north, 89.7 m): 7 bays (1 projecting + 2 recessed + 1 projecting +
//   2 recessed + 1 projecting) separated by 6 piers, with pier 4 north of the central
//   projecting bay visibly wider in the aerial close-up.
interface LongFacePier {
  readonly fraction: number;
  readonly halfWidth: number;
  readonly depth: number;
  readonly fullHeight: boolean;
}
const millenniumParkPlazaWestPiers: readonly LongFacePier[] = Object.freeze([
  { fraction: 1 / 11, halfWidth: 0.44, depth: 0.52, fullHeight: false },
  { fraction: 2 / 11, halfWidth: 0.58, depth: 0.66, fullHeight: true },
  { fraction: 3.5 / 11, halfWidth: 0.44, depth: 0.52, fullHeight: false },
  { fraction: 5 / 11, halfWidth: 0.58, depth: 0.66, fullHeight: true },
  { fraction: 6.5 / 11, halfWidth: 0.44, depth: 0.52, fullHeight: false },
  { fraction: 8 / 11, halfWidth: 0.58, depth: 0.66, fullHeight: true },
  { fraction: 9.5 / 11, halfWidth: 0.44, depth: 0.52, fullHeight: false },
]);
const millenniumParkPlazaEastPiers: readonly LongFacePier[] = Object.freeze([
  { fraction: 1 / 7, halfWidth: 0.52, depth: 0.7, fullHeight: true },
  { fraction: 2 / 7, halfWidth: 0.44, depth: 0.52, fullHeight: false },
  { fraction: 3 / 7, halfWidth: 0.52, depth: 0.7, fullHeight: true },
  { fraction: 4 / 7, halfWidth: 0.78, depth: 0.74, fullHeight: true },
  { fraction: 5 / 7, halfWidth: 0.44, depth: 0.52, fullHeight: false },
  { fraction: 6 / 7, halfWidth: 0.52, depth: 0.7, fullHeight: true },
]);
const millenniumParkPlazaEastProjectingBays: readonly number[] = Object.freeze([0, 3, 6]);

const color = (hex: number) => new THREE.Color(hex);
const glassTones = [0x2e2e2e, 0x323232, 0x363636, 0x3a3a3a].map(color);
const litGlass = color(0x727272), dimGlass = color(0x484848);
const concrete = color(0x666666), joint = color(0x5e5e5e), strip = color(0x3e3e3e), mullion = color(0x343434);
const lobby = color(0x3a3a3a), core = color(0x262626), roofing = color(0x3e3e3e);
function paneColor(row: number, bay: number, wall: number): THREE.Color {
  const hash = (Math.imul(row + 23, 0x9e3779b1) ^ Math.imul(bay + 47, 0x85ebca77) ^ Math.imul(wall + 37, 0xc2b2ae3d)) >>> 0;
  const value = hash % 101;
  if (value < 4) return litGlass;
  if (value < 8) return dimGlass;
  return glassTones[value % glassTones.length]!;
}

// A wall's rows from 25 cm above grade, where the mapped outline ends: the lobby, each
// floor's spandrel and window, and the parapet over the top floor.
type Row = { lo: number; hi: number; kind: "lobby" | "glass" | "spandrel"; floor: number };
const rows: Row[] = [{ lo: 0.25, hi: floor(2) - 0.3, kind: "lobby", floor: 1 }];
for (let n = 2; n <= 40; n += 1) {
  rows.push({ lo: floor(n) - 0.3, hi: floor(n) + 0.6, kind: "spandrel", floor: n });
  rows.push({ lo: floor(n) + 0.6, hi: floor(n + 1) - 0.3, kind: "glass", floor: n });
}
rows.push({ lo: floor(41) - 0.3, hi: h.top, kind: "spandrel", floor: 41 });
const heights = [rows[0]!.lo, ...rows.map((row) => row.hi)];

// Slices of a projecting apartment bay from above the floor-8 transition band to either
// below the floor-40 concrete band (west) or below the parapet fascia (east).
function bayRows(includeTopFloor: boolean): Row[] {
  const start = floor(8) + 0.35;
  const end = includeTopFloor ? floor(41) - 0.32 : floor(40) - 0.31;
  return rows
    .filter((row) => row.hi > start + 1e-6 && row.lo < end - 1e-6)
    .map((row) => ({ ...row, lo: Math.max(row.lo, start), hi: Math.min(row.hi, end) }));
}
const westBayRows = bayRows(false);
const westBayHeights = [westBayRows[0]!.lo, ...westBayRows.map((row) => row.hi)];
const eastBayRows = bayRows(true);
const eastBayHeights = [eastBayRows[0]!.lo, ...eastBayRows.map((row) => row.hi)];

type LongCellKind = "pier" | "mullion" | "office-mullion" | "glass";
interface LongColumnLayout {
  columns: number[];
  kinds: LongCellKind[];
  paneIds: number[];
}

// Builds column cuts along a long face or a single bay: grouped apartment panes separated by
// dark mullions, with optional intermediate office mullions so floors 2–7 keep their dense
// vertical rhythm while each apartment pane keeps one coherent window identity.
function buildGroupedColumns(
  spans: { from: number; to: number; panes: number; pierBefore?: boolean }[],
  s0: number,
  s1: number,
  mullionWidth: number,
  officeSplit: boolean,
): LongColumnLayout {
  const columns: number[] = [s0];
  const kinds: LongCellKind[] = [];
  const paneIds: number[] = [];
  let paneIndex = 0;
  const push = (to: number, kind: LongCellKind, paneId: number) => {
    const prev = columns.at(-1)!;
    if (to <= prev + 1e-4) return;
    columns.push(to);
    kinds.push(kind);
    paneIds.push(paneId);
  };
  for (const span of spans) {
    const a = Math.max(span.from, s0), b = Math.min(span.to, s1);
    if (span.pierBefore && a > columns.at(-1)! + 1e-4) push(a, "pier", -1);
    if (b <= a + 0.2) continue;
    const halfM = mullionWidth / 2;
    const edgeM = Math.min(mullionWidth, (b - a) * 0.08);
    const innerA = a + edgeM, innerB = b - edgeM;
    push(innerA, "mullion", -1);
    const pitch = (innerB - innerA) / span.panes;
    for (let p = 0; p < span.panes; p += 1) {
      const p0 = innerA + p * pitch + (p === 0 ? 0 : halfM);
      const p1 = innerA + (p + 1) * pitch - (p + 1 === span.panes ? 0 : halfM);
      if (officeSplit && p1 - p0 > 0.6) {
        const mid = (p0 + p1) / 2;
        const subHalf = 0.07;
        push(mid - subHalf, "glass", paneIndex);
        push(mid + subHalf, "office-mullion", paneIndex);
        push(p1, "glass", paneIndex);
      } else {
        push(p1, "glass", paneIndex);
      }
      if (p + 1 < span.panes) push(innerA + (p + 1) * pitch + halfM, "mullion", -1);
      paneIndex += 1;
    }
    push(b, "mullion", -1);
  }
  if (s1 > columns.at(-1)! + 1e-4) push(s1, "mullion", -1);
  return { columns, kinds, paneIds };
}

export function createMillenniumParkPlazaGeographicBuilding(record: GeoBuilding, projectPlan: (coordinates: [number, number][]) => Plan, offset: [number, number]): BuildingModel {
  const kit = createBuilder(record.name, record.id);
  const shell = kit.batch("Millennium Park Plaza · shell", kit.material(0xffffff, { vertexColors: true }));
  const wall = kit.batch("Millennium Park Plaza · walls and windows", kit.material(0xffffff, { vertexColors: true }));
  const panels = kit.batch("Millennium Park Plaza · south concrete panels", kit.material(0x666666));
  const piers = kit.batch("Millennium Park Plaza · concrete piers", kit.material(0x666666));
  const corners: Vec2[] = orient(polygonOf(projectPlan(record.footprint.coordinates)));

  // The slab, its walls the shell's dark core.
  planOf(corners).forEach((run) => {
    const a = run.at(0), b = run.at(run.length), n = run.normal(0);
    kit.quad(shell, [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h.top, b[1]], [a[0], h.top, a[1]]], [[n[0], 0, n[1]]], core);
  });
  paintedSlab(kit, shell, corners, 0, false, roofing);
  paintedSlab(kit, shell, corners, h.top, true, roofing);

  const plan = planOf(corners);
  chainsOf(plan).forEach((chain, index) => {
    const first = chain.runs[0]!, last = chain.runs.at(-1)!;
    const s0 = turnsAt(plan, first)[0] > 0 ? 0.09 : 0.02, s1 = chain.length - (turnsAt(plan, last)[1] > 0 ? 0.09 : 0.02);
    const end = chain.length > 12 && chain.length < 30, long = chain.length >= 30;
    const normal = plan[first]!.normal(0);
    const south = end && normal[1] > 0.9;
    const west = long && normal[0] < -0.9;
    const east = long && normal[0] > 0.9;

    if (west || east) {
      const pierDefs = west ? millenniumParkPlazaWestPiers : millenniumParkPlazaEastPiers;
      const bayBounds: { from: number; to: number; panes: number; projecting: boolean }[] = [];
      for (let i = 0; i <= pierDefs.length; i += 1) {
        const prev = i > 0 ? pierDefs[i - 1]! : undefined;
        const next = i < pierDefs.length ? pierDefs[i]! : undefined;
        const from = prev ? prev.fraction * chain.length + prev.halfWidth : s0;
        const to = next ? next.fraction * chain.length - next.halfWidth : s1;
        const panes = west && to - from < 10 ? 3 : 4;
        const projecting = west || millenniumParkPlazaEastProjectingBays.includes(i);
        bayBounds.push({ from, to, panes, projecting });
      }
      // Backing curtain-wall skin covering the lobby, continuous dark office zone,
      // floor-8 transition band, recessed apartment bays, floor-40 concrete band and glass,
      // and top parapet.
      const backing = buildGroupedColumns(
        bayBounds.map((bay, i) => ({ from: bay.from, to: bay.to, panes: bay.panes, pierBefore: i > 0 })),
        s0,
        s1,
        0.2,
        true,
      );
      chainSkin(kit, wall, plan, chain, 0, chain.runs.length - 1, s0, s1, backing.columns, heights, 0.02, 0.07, (col, r) => {
        const row = rows[r]!;
        if (row.kind === "lobby") return lobby;
        if (row.floor === 41) return concrete;
        const kind = backing.kinds[col - 1] ?? "mullion";
        const paneId = backing.paneIds[col - 1] ?? col;
        if (row.floor === 40) {
          if (row.kind === "spandrel") return concrete;
          return kind === "mullion" || kind === "pier" ? mullion : paneColor(row.floor, paneId, index);
        }
        if (row.floor === 8 && row.kind === "spandrel") return concrete;
        const office = row.floor < 8;
        if (office) {
          if (row.kind === "spandrel") return strip;
          return kind === "mullion" || kind === "office-mullion" ? mullion : paneColor(row.floor, col, index);
        }
        if (row.kind === "spandrel") return strip;
        if (kind === "pier") return concrete;
        return kind === "mullion" ? mullion : paneColor(row.floor, paneId, index);
      }, strip);

      // Projecting dark curtain-wall apartment bays: all 8 bays on the west face (over the
      // recessed floor-8 transition band) and the 3 projecting bays on the east face (which
      // also carry the stepped-out floor-40 concrete band and top ribbon glass).
      const bayRowList = west ? westBayRows : eastBayRows;
      const bayHeightList = west ? westBayHeights : eastBayHeights;
      const bayFront = west ? 0.26 : 0.38;
      bayBounds.forEach((bay, bayIdx) => {
        if (!bay.projecting) return;
        const from = bay.from + 0.025, to = bay.to - 0.025;
        if (to - from < 0.5) return;
        const layout = buildGroupedColumns([{ from, to, panes: bay.panes }], from, to, 0.2, false);
        chainSkin(kit, wall, plan, chain, 0, chain.runs.length - 1, from, to, layout.columns, bayHeightList, 0.055, bayFront, (col, r) => {
          const row = bayRowList[r]!;
          const kind = layout.kinds[col - 1] ?? "mullion";
          const paneId = bayIdx * 8 + (layout.paneIds[col - 1] ?? col);
          if (row.floor === 40) {
            if (row.kind === "spandrel") return concrete;
            return kind === "mullion" ? mullion : paneColor(row.floor, paneId, index);
          }
          if (row.kind === "spandrel") return strip;
          return kind === "mullion" ? mullion : paneColor(row.floor, paneId, index);
        }, strip);
      });

      // Tall projecting concrete vertical piers: major piers descend through the 6-storey
      // office base, while secondary piers begin at the floor-8 apartment transition.
      for (const pier of pierDefs) {
        const s = pier.fraction * chain.length;
        const k = chain.starts.findLastIndex((start) => start <= s);
        const run = plan[chain.runs[k]!]!;
        const lo = pier.fullHeight ? floor(2) - 0.35 : floor(8) - 0.34;
        const hi = pier.fullHeight ? h.top - 0.035 : h.top - 0.045;
        const back = pier.fullHeight ? 0.03 : 0.035;
        kit.box(piers, run.at(s - chain.starts[k]!), run.normal(0), pier.halfWidth, back, pier.depth, lo, hi);
      }

      // Projecting concrete roof parapet fascia capping the top-floor ribbon glazing.
      chainSkin(kit, piers, plan, chain, 0, chain.runs.length - 1, s0 + 0.015, s1 - 0.015, [s0 + 0.015, s1 - 0.015], [floor(41) - 0.28, h.top - 0.015], 0.05, west ? 0.4 : 0.44, () => concrete, concrete);
      return;
    }

    if (end) {
      const middle = chain.length / 2, centres = [-4.1, -1.6, 1.6, 4.1].map((d) => middle + d);
      const columns = [0, ...centres.flatMap((c) => [c - 0.625, c + 0.625]), chain.length];
      const isWindow = (bay: number) => bay % 2 === 0 && bay >= 2 && bay <= 8;
      chainSkin(kit, wall, plan, chain, 0, chain.runs.length - 1, s0, s1, columns, heights, 0.02, south ? 0.04 : 0.07, (bay, r) => {
        const row = rows[r]!;
        if (row.kind === "lobby") return lobby;
        const office = row.floor < 8;
        // Dated south views show the outer concrete piers continuing past the
        // office windows; the earlier model glazed the entire end below floor 8.
        if (south && (bay === 1 || bay === columns.length - 1 || (!office && !isWindow(bay)))) return joint;
        if (!office && isWindow(bay)) {
          if (row.kind === "glass") return paneColor(row.floor, bay, index);
          return row.floor >= 40 ? concrete : strip;
        }
        if (row.kind === "spandrel") return concrete;
        return office ? paneColor(row.floor, bay, index) : south ? joint : concrete;
      }, concrete);
      if (south) {
        // 1980/2005/2008 photographs resolve horizontal joints on the solid end.
        // Keep the existing estimated floor cadence; 5 cm joint width and 3 cm
        // relief are schematic, not measured construction dimensions. Closed
        // panels stand in front of the continuous, closed backing skin.
        for (let bay = 1; bay < columns.length; bay += 2) {
          const outer = bay === 1 || bay === columns.length - 1;
          // End clearances keep panel caps off the backing skin's end-cap planes.
          const from = Math.max(s0 + 0.01, columns[bay - 1]!), to = Math.min(s1 - 0.01, columns[bay]!);
          for (let n = outer ? 2 : 8; n <= 41; n += 1) {
            const lo = floor(n) - 0.3 + 0.025;
            const hi = n === 41 ? h.top - 0.01 : floor(n + 1) - 0.3 - 0.025;
            chainSkin(kit, panels, plan, chain, 0, chain.runs.length - 1, from, to, [from, to], [lo, hi], 0.035, 0.07, () => concrete, concrete);
          }
        }
      }
      return;
    }

    // South-east and south-west chamfers: dated 1980–2013 photographs show a single
    // dark glazed window column with dark bronze spandrels on floors 2–39 under a pale
    // concrete top band, floor-40 opening and parapet.
    const margin = Math.min(0.2, (s1 - s0) * 0.12);
    const chamferColumns = [s0, s0 + margin, s1 - margin, s1];
    chainSkin(kit, wall, plan, chain, 0, chain.runs.length - 1, s0, s1, chamferColumns, heights, 0.02, 0.07, (bay, r) => {
      const row = rows[r]!;
      if (row.kind === "lobby") return lobby;
      if (row.floor === 41) return concrete;
      if (row.floor === 40 && row.kind === "spandrel") return concrete;
      if (bay === 1 || bay === chamferColumns.length - 1) return mullion;
      if (row.kind === "spandrel") return strip;
      return paneColor(row.floor, bay, index);
    }, strip);
  });

  const model = kit.finish({ height: h.top, outlines: [shell, piers], opacity: 0.16 });
  model.building.position.set(offset[0], 0, offset[1]);
  model.building.userData["geography"] = record;
  model.building.userData["geographicDetail"] = { levels: h, source: "docs/millennium-park-plaza-reference.md" };
  return model;
}
