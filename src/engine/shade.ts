import type { GrowParams, Tree, Vec3, Wall } from "../contract.ts";
import { cos, PI, sin } from "./math.ts";

/**
 * The rough shade the growing tree feels: every leafy piece drops shade into the cubes below it, less with each layer
 * (Palubicki et al. 2009, section 4.1). It is quick and only steers growth. The light people see is in light.ts.
 */
export interface Shade {
  /** Light left at a point, 0 to 1. `own` is the shade that spot drops on itself, given back. */
  light(at: Vec3, own?: number): number;
  /** The way to more light, length 0 to 1, plus a lean away from any wall. */
  pull(at: Vec3): Vec3;
}

const FAINT = 0.05; // below this slope of the shade, a shoot hardly notices it

/** Sky directions, all worth the same to a level spot. Few, because a wall is big and flat. */
const SKY: Vec3[] = Array.from({ length: 32 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 32);
  const turn = i * PI * (3 - Math.sqrt(5));
  return [r * cos(turn), Math.sqrt(1 - r * r), r * sin(turn)];
});

/** Does a ray from `p` toward `way` hit the wall? */
export function hitsWall(p: Vec3, way: Vec3, { from, to, height }: Wall): boolean {
  const ex = to[0] - from[0], ez = to[1] - from[1];
  const flat = way[0] * ez - way[2] * ex;
  if (flat === 0) return false;
  const dx = from[0] - p[0], dz = from[1] - p[2];
  const far = (dx * ez - dz * ex) / flat;
  const share = (dx * way[2] - dz * way[0]) / flat;
  const y = p[1] + way[1] * far;
  return far > 0 && share >= 0 && share <= 1 && y >= 0 && y <= height;
}

export function shadeOf(nodes: Tree["nodes"], leafy: (i: number) => boolean, walls: Wall[], params: GrowParams): Shade {
  const { voxelSize: edge, shadeStrength, shadeFalloff, shadeDepth } = params;
  const layers = Math.floor(shadeDepth / edge + 1e-9);
  // Room around the tree for the longest new shoot, so it still feels shade at its tip.
  const margin = Math.ceil((9 * params.internodeLength) / edge) + 2;
  const low: Vec3 = [Infinity, Infinity, Infinity];
  const high: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) {
    for (let k = 0; k < 3; k++) {
      const c = Math.floor(n.position[k]! / edge);
      if (c < low[k]!) low[k] = c;
      if (c > high[k]!) high[k] = c;
    }
  }
  const [x0, y0, z0] = [low[0] - margin, low[1] - margin, low[2] - margin];
  const nx = high[0] - x0 + margin + 1, ny = high[1] - y0 + margin + 1, nz = high[2] - z0 + margin + 1;
  const grid = new Float64Array(nx * ny * nz);
  const drop: number[] = [];
  for (let q = 0, a = shadeStrength; q <= layers; q++, a /= shadeFalloff) drop.push(a);

  nodes.forEach((n, i) => {
    if (!leafy(i)) return;
    const x = Math.floor(n.position[0] / edge) - x0;
    const y = Math.floor(n.position[1] / edge) - y0;
    const z = Math.floor(n.position[2] / edge) - z0;
    for (let q = 0; q <= layers && y - q >= 0; q++) {
      for (let i = Math.max(0, x - q); i <= Math.min(nx - 1, x + q); i++) {
        const row = (i * ny + y - q) * nz;
        for (let k = Math.max(0, z - q); k <= Math.min(nz - 1, z + q); k++) grid[row + k]! += drop[q]!;
      }
    }
  });
  const shadeAt = (x: number, y: number, z: number) =>
    x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ? 0 : grid[(x * ny + y) * nz + z]!;
  const cube = (p: Vec3) => [Math.floor(p[0] / edge) - x0, Math.floor(p[1] / edge) - y0, Math.floor(p[2] / edge) - z0] as const;

  /** Share of sky left by the walls, and the sideways middle of what is left. */
  function openSky(p: Vec3): [number, number, number] {
    let share = 0, x = 0, z = 0;
    for (const way of SKY) {
      if (walls.some((w) => hitsWall(p, way, w))) continue;
      share++;
      x += way[0];
      z += way[2];
    }
    return [share / SKY.length, x / SKY.length, z / SKY.length];
  }

  return {
    light(at, own = 0) {
      const left = 1 - shadeAt(...cube(at)) + own;
      const seen = left <= 0 ? 0 : left >= 1 ? 1 : left;
      return walls.length ? seen * openSky(at)[0] : seen;
    },
    pull(at) {
      const [x, y, z] = cube(at);
      const v: Vec3 = [
        shadeAt(x - 1, y, z) - shadeAt(x + 1, y, z),
        shadeAt(x, y - 1, z) - shadeAt(x, y + 1, z),
        shadeAt(x, y, z - 1) - shadeAt(x, y, z + 1),
      ];
      const steep = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      const by = 1 / (steep + FAINT);
      const [, wx, wz] = walls.length ? openSky(at) : [1, 0, 0];
      return [v[0] * by + 2 * wx, v[1] * by, v[2] * by + 2 * wz];
    },
  };
}
