import type { MaterialName } from "./material-names.js";

// The colour trial (https://github.com/a2f0/skyline/issues/115), tier B: the colours of the
// buildings sourced so far on a sunny day, measured from Chicago.jpg on Wikimedia Commons, Daniel
// Schwen's panorama of the skyline from the Adler Planetarium on 16 August 2008, in its
// 3840-pixel rendition; a 2022 close-up fills in what Blue Cross lacked in 2008. Each
// value is the per-channel median, in sRGB, of one material's pixels in a box of the photograph,
// on a sunlit face where the photograph shows one; the building's reference audit records every
// box, the rule that picked its pixels, their count and quartiles, and
// scripts/fidelity/sample-colours.ts measures them again. A material may instead name another of its
// building's materials, whose colour it takes at its own grey's brightness, for a surface the
// photograph does not resolve; null leaves it grey. A building with no entry stays grey. This is
// the one file in the repository allowed colours, which tests/grayscale.test.ts exempts by name.
export type Measurement = number | MaterialName | null;

// By day no office lights show: lit and dim windows are the glass, in its measured colour.
const glass = (colour: number, material: Extract<MaterialName, "glass" | "green glass" | "blue-green glass" | "bronze glass"> = "glass"): Partial<Record<MaterialName, number>> =>
  ({ [material]: colour, "lit window": colour, "dim window": colour });

export const measuredColours: Readonly<Record<string, Readonly<Partial<Record<MaterialName, Measurement>>>>> = {
  // FID-COL-007: provisional, direct 2014 daytime close-ups, WITHOUT the panorama's light
  // calibration. These measure appearance (sky reflections included), not intrinsic albedo.
  // docs/three-illinois-center-reference.md and docs/michigan-plaza-south-geographic-reference.md.
  "building-three-illinois-center": {
    bronze: 0x55585f,
    ...glass(0x707d8e, "bronze glass"),
    neutral: null,
  },
  "building-michigan-plaza-south-tower": {
    aluminium: 0x1d2736,
    ...glass(0x6385a2),
  },
  // docs/railway-exchange-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-railway-exchange": {
    "white terracotta": 0xc8c1b3,
    ...glass(0x3d4243),
    copper: null,
    "common brick": null,
    neutral: null,
  },
  // docs/crain-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-crain-communications": {
    aluminium: 0xfbfcfa,
    ...glass(0x1e2425),
    "crown glass": 0x79828c,
    lamp: "aluminium",
    "dark metal": null,
    neutral: null,
  },
  // docs/one-prudential-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-one-prudential-plaza": {
    limestone: 0xc2bcb4,
    aluminium: "limestone",
    ...glass(0x625e59),
    "sign board": 0xc4c0b9,
    "sign letters": 0x6684a0,
    "dark metal": null,
    stainless: null,
    neutral: null,
  },
  // docs/two-prudential-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-two-prudential-plaza": {
    granite: 0xb1b3b0,
    ...glass(0x424c55),
    "crown glass": 0x5e7686,
    "crown lights": 0xb6bbbb,
    stainless: null,
    aluminium: null,
  },
  // docs/aon-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  layer3: {
    "white granite": 0xdfdfdd,
    ...glass(0x424240),
    "cap lights": "white granite",
    aluminium: null,
    stainless: null,
    neutral: null,
  },
  // docs/blue-cross-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg and a close-up.
  "building-blue-cross-blue-shield": {
    ...glass(0x7d8992),
    // FID-BCBS-003: the panorama mixes panes and opaque spandrels. Retain its
    // measured hue provisionally for both, keeping their grey contrast and
    // separate reflection masks through the shared glass swatch.
    "opaque spandrel": "glass",
    screen: 0x334a60,
    "band lights": 0xb0bdcd,
    // Inferred same pale metal as the columns; independent calibration is open.
    aluminium: "band lights",
    "dark metal": null,
    neutral: null,
  },
  // docs/willoughby-tower-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-willoughby-tower": {
    limestone: 0xccbdab,
    ...glass(0x4d4541),
    "dark granite": null,
    neutral: null,
  },
  // docs/heritage-geographic-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-heritage-at-millennium-park": {
    limestone: 0xd8dad6,
    "green glass": 0x475861,
    "lit window": 0x475861,
    bronze: 0x475861,
    concrete: null,
    "buff brick": null,
    neutral: null,
  },
  // docs/kemper-geographic-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-kemper": {
    marble: 0xc3c0b6,
    ...glass(0x535455),
    aluminium: null,
    // FID-KEM-003: 2012 north-face panels calibrated through adjacent marble;
    // docs/kemper-geographic-reference.md. Provisional overcast-to-sun transfer.
    "opaque spandrel": 0x82898a,
  },
  // docs/north-wabash-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-330-north-wabash": {
    ...glass(0x2f4052, "bronze glass"),
    bronze: 0x2f4052,
    "dark granite": null,
    neutral: null,
  },
  // docs/millennium-park-plaza-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-michigan-plaza-front-tall": {
    concrete: 0xe5d6c9,
    ...glass(0x3c342a),
    // FID-MPP-001: Chicago.jpg mixes dark glass and opaque bronze-brown spandrels/mullions
    // on the 14-pixel south face. Alias the opaque curtain-wall framing provisionally to
    // the measured dark-bronze swatch so it keeps its warm dark tone without inheriting
    // vision-glass reflections or night room lighting; sunny-face calibration stays open.
    "opaque spandrel": "glass",
    "dark metal": "glass",
    neutral: null,
  },
  // docs/trump-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-trump-tower-only": {
    ...glass(0x6f838e),
    stainless: null,
  },
  // docs/340-on-the-park-reference.md, 2026-10-09 — Daytime colours from Chicago.jpg.
  "building-340-on-the-park": {
    concrete: 0xdfe3e1,
    ...glass(0x637c84, "green glass"),
    aluminium: null,
    neutral: null,
  },
  // FID-COL-005, the Michigan Avenue wall. Its fronts face east, into the photograph's shade; where a
  // building shows only that front, its stone or terracotta is the shaded median's sunlit estimate,
  // through the shade-to-sun ratio of the Railway Exchange's terracotta (scripts/fidelity/sample-colours.ts,
  // the day study's shade): provisional, since cross-checks disagree with that ratio.
  // docs/borg-warner-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  "building-200-south-michigan": {
    "blue enamel": 0x828a93,
    ...glass(0x374147),
    aluminium: null,
    neutral: null,
  },
  // docs/peoples-gas-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  "building-peoples-gas": {
    "white terracotta": 0xafa7a0,
    "glazed brick": "white terracotta",
    ...glass(0x393939),
    "common brick": null,
    "dark granite": null,
    neutral: null,
  },
  // docs/lake-view-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg; limestone estimated.
  "building-lakeview": {
    limestone: 0xc8c4bb,
    ...glass(0x0c161e),
    neutral: null,
  },
  // docs/maclean-center-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg; limestone estimated.
  "building-maclean-center": {
    limestone: 0xd7c5b6,
    ...glass(0x2b3740),
    neutral: null,
  },
  // docs/monroe-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg; terracotta estimated.
  "building-monroe": {
    "pink terracotta": 0xbdb5af,
    ...glass(0x353c43),
    "green tile": null,
    granite: null,
    neutral: null,
  },
  // docs/university-club-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  "building-university-club": {
    limestone: 0xafa59e,
    slate: 0x5f6065,
    glass: null,
    "lit window": null,
    "dim window": null,
    neutral: null,
  },
  // docs/six-north-michigan-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  "building-six-north-michigan": {
    "buff brick": 0xbbaa9f,
    "white terracotta": "buff brick",
    ...glass(0x32363c),
    neutral: null,
  },
  // docs/michigan-boulevard-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg; terracotta estimated.
  "building-six-north-far-east": {
    "white terracotta": 0xdacdbe,
    "common brick": 0xa19085,
    ...glass(0x3b3f42),
    neutral: null,
  },
  // FID-COL-006, six towers the panorama shows, measured on their sunlit south faces.
  // docs/buckingham-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  "building-the-buckingham": {
    concrete: 0xc0beb6,
    ...glass(0x2a2923, "bronze glass"),
    neutral: null,
  },
  // docs/sheraton-grand-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  "building-buckingham-east": {
    precast: 0xdcdace,
    ...glass(0x1d1d13),
    maroon: null,
    neutral: null,
  },
  // docs/swissotel-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  "building-swissotel": {
    ...glass(0x475056, "blue-green glass"),
    // FID-SWI-002: mixed panorama sample does not resolve these separately.
    "opaque spandrel": null,
    aluminium: null,
    neutral: null,
  },
  // docs/north-michigan-180-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg. Only the
  // stone top floor is sunlit; Crain's shadow covers the brick and windows below it.
  "building-michigan-plaza-front-middle": {
    limestone: 0xc2b1a2,
    "brown brick": null,
    glass: null,
    "lit window": null,
    "dim window": null,
    neutral: null,
  },
  // docs/river-plaza-two-illinois-center-reference.md, 2026-10-10 — Daytime colours from Chicago.jpg.
  // Two Illinois Center's black curtain wall, its lighter and darker pixels apart, and River Plaza's
  // white concrete, the top floors that show above it. Two Illinois Center's identification is
  // provisional: its photographed top stands further above its model than the group's others.
  "building-office-west-of-aon": {
    "dark metal": 0x444c57,
    ...glass(0x2e3641, "bronze glass"),
    neutral: null,
  },
  "building-river-plaza": {
    concrete: 0xe5dfd3,
    aluminium: null, // photographed frames; no separately calibrated sunny sample
    glass: null,
    "lit window": null,
    "dim window": null,
  },
  // Michigan Avenue fronts Grant Park's trees hide in the panorama: measured in a close-up under an
  // overcast sky and calibrated to the panorama through Willoughby Tower's limestone beside them,
  // its ratio in linear light between the two photographs (scripts/fidelity/sample-colours.ts, the day
  // study's references). Their glass, reflecting the overcast, stays grey.
  // docs/chicago-athletic-association-reference.md, 2026-10-10 — Daytime colours from a close-up calibrated to Chicago.jpg.
  "building-chicago-athletic-association": {
    brick: 0xa1705b,
    limestone: 0xcfbca5,
    glass: null,
    "lit window": null,
    "dim window": null,
    neutral: null,
  },
  // docs/gage-reference.md, 2026-10-10 — Daytime colours from a close-up calibrated to Chicago.jpg.
  "building-michigan-west-right": {
    "white terracotta": 0xe8d8c7,
    "common brick": null,
    glass: null,
    "lit window": null,
    "dim window": null,
    neutral: null,
  },
  // The Keith and Ascher fronts, in a sunlit close-up calibrated through the University Club's
  // limestone beside them; their stone trim is too small to measure.
  // docs/keith-ascher-reference.md, 2026-10-10 — Daytime colours from a close-up calibrated to Chicago.jpg.
  "building-michigan-west-front": {
    brick: 0x896257,
    limestone: null,
    glass: null,
    "lit window": null,
    "dim window": null,
    neutral: null,
  },
  // docs/keith-ascher-reference.md, 2026-10-10 — Daytime colours from a close-up calibrated to Chicago.jpg.
  "building-30-south-michigan": {
    brick: 0x886860,
    limestone: null,
    glass: null,
    "lit window": null,
    "dim window": null,
    neutral: null,
  },
  // The Hyatt Regency's west tower, a few pixels wide in the panorama, in an overcast close-up
  // calibrated through Aon's granite behind it. Provisional: haze over Aon, and the panorama's
  // brighter strip, say the brick may be up to twice as bright as this.
  // docs/hyatt-west-tower-reference.md, 2026-10-10 — Daytime colours from a close-up calibrated to Chicago.jpg.
  "building-hyatt-regency-west-tower": {
    "orange brick": 0x65554b,
    "bronze glass": null,
    "dark metal": null,
    "lit window": null,
    "dim window": null,
    neutral: null,
  },
};

// The sunny day the colour toggle shows: the sky's blue at the top of the view and its haze just
// above the horizon, each the median of a clear box of the same panorama (scripts/fidelity/sample-colours.ts,
// the day study's sky), and the sun's warm white, chosen.
export const daylightColours = { sky: 0x9ebbdb, horizon: 0xc4d1e1, sun: 0xfff4e6 } as const;

// Illustrated warm, neutral and cool white fixtures; not calibrated Kelvin values.
// DOE's white-tuning overview informs the range; see docs/viewer.md (time of day).
export const nightColours = { ambient: 0xa1afc8, fill: 0x8d9fbd, window: 0xffc17d, windowWhite: 0xffedda, windowCool: 0xdceaff } as const;

// Illustrated clear-sky time previews. Solar elevation chooses the stops; these are
// artistic colours, separate from the photograph-calibrated daytime palette above.
export const timeOfDayColours = [
  { elevation: -18, sky: 0x02040c, horizon: 0x080d1b, sun: 0xffb077 },
  { elevation: -8, sky: 0x142345, horizon: 0x5b526e, sun: 0xffad76 },
  { elevation: -2, sky: 0x415b89, horizon: 0xe89b79, sun: 0xffb477 },
  { elevation: 6, sky: 0x829fc5, horizon: 0xf0c3a0, sun: 0xffd4a8 },
  { elevation: 25, ...daylightColours },
] as const;
