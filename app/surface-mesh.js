// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

/** Floats per triangle in TriangleData: three corners and one packed color. */
export const TRIANGLE_SIZE = 10;

/** A growing list of triangles in the memory layout of TriangleData. */
export class TriangleList {
  constructor(capacity = 4096) {
    this.count = 0;
    this.reserve(capacity);
  }

  reserve(capacity) {
    const old = this.floats;
    this.floats = new Float32Array(capacity * TRIANGLE_SIZE);
    if (old) this.floats.set(old);
    this.colors = new Uint32Array(this.floats.buffer);
    this.capacity = capacity;
  }

  clear() { this.count = 0; }

  add(ax, ay, az, bx, by, bz, cx, cy, cz, color) {
    if (this.count === this.capacity) this.reserve(this.capacity * 2);
    const o = this.count++ * TRIANGLE_SIZE, f = this.floats;
    f[o] = ax; f[o + 1] = ay; f[o + 2] = az;
    f[o + 3] = bx; f[o + 4] = by; f[o + 5] = bz;
    f[o + 6] = cx; f[o + 7] = cy; f[o + 8] = cz;
    this.colors[o + 9] = color;
  }
}

/**
 * Turns a volume into triangles for a Pe3do chart with PolyMode.PolygonData and PeData.TriangleData.
 * The surface runs where the values cross the level. It is closed, also where the solid reaches the edge of the volume.
 *
 * Triangles are ordered from the bottom up. To show only the part below a horizontal plane,
 * send the first countBelow(plane) triangles plus the ones from cutEdge(plane).
 */
export class SurfaceMesh {
  constructor(volume, floats, layerStart) {
    this.volume = volume;
    this.floats = floats;
    this.colors = new Uint32Array(floats.buffer);
    this.layerStart = layerStart;
    this.count = floats.length / TRIANGLE_SIZE;
  }

  /** Number of triangles, from the start, that lie completely below voxel plane z. */
  countBelow(z) { return this.layerStart[Math.min(Math.max(z + 1, 0), this.layerStart.length - 1)]; }

  /** Adds the triangles that cross voxel plane z, trimmed to the part below it, so the cut has a clean edge. */
  cutEdge(z, list) {
    if (z < 0 || z >= this.volume.depth) return;
    const height = Math.fround(this.volume.chartY(z)), f = this.floats, kept = new Float64Array(12);

    for (let i = this.countBelow(z), end = this.countBelow(z + 1); i < end; i++) {
      const o = i * TRIANGLE_SIZE;
      let n = 0;
      for (let k = 0; k < 3; k++) {
        const a = o + k * 3, b = o + (k + 1) % 3 * 3, ay = f[a + 1], by = f[b + 1];
        if (ay <= height) { kept[n++] = f[a]; kept[n++] = ay; kept[n++] = f[a + 2]; }
        if (ay < height && by > height || ay > height && by < height) {
          // Always from the lower to the upper end, so neighboring triangles get the same point.
          const low = ay < by ? a : b, high = ay < by ? b : a, t = (height - f[low + 1]) / (f[high + 1] - f[low + 1]);
          kept[n++] = f[low] + (f[high] - f[low]) * t;
          kept[n++] = height;
          kept[n++] = f[low + 2] + (f[high + 2] - f[low + 2]) * t;
        }
      }
      const color = this.colors[o + 9], p = kept;
      if (n >= 9) list.add(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], color);
      if (n === 12) list.add(p[0], p[1], p[2], p[6], p[7], p[8], p[9], p[10], p[11], color);
    }
  }

  /** Builds the surface. Values equal to or above the level are solid. Red is the low byte of the color. */
  static build(volume, level, color) {
    const { width, height, depth, values } = volume;

    // One outside position all around, where there is no data.
    const stride = width + 2, rows = height + 2, OUTSIDE = -Infinity;
    let low = new Float32Array(stride * rows), high = new Float32Array(stride * rows);
    let points = new Float64Array(stride * rows * 3), pointsBelow = new Float64Array(stride * rows * 3);
    const triangles = new TriangleList(1 << 19), layerStart = new Int32Array(depth + 2), v = new Float64Array(8);

    const readPlane = (z, plane) => {
      plane.fill(OUTSIDE);
      if (z < 0 || z >= depth) return;
      for (let y = 0; y < height; y++) {
        const from = (z * height + y) * width;
        plane.set(values.subarray(from, from + width), (y + 1) * stride + 1);
      }
    };

    // Surface nets: the point of a cell is the average of the places where the surface crosses the cell's edges.
    const findPoints = (z) => {
      for (let y = 0; y <= height; y++)
        for (let x = 0; x <= width; x++) {
          const i = y * stride + x;
          v[0] = low[i]; v[1] = low[i + 1]; v[2] = low[i + stride]; v[3] = low[i + stride + 1];
          v[4] = high[i]; v[5] = high[i + 1]; v[6] = high[i + stride]; v[7] = high[i + stride + 1];

          let solid = 0;
          for (let c = 0; c < 8; c++) if (v[c] >= level) solid++;
          if (solid === 0 || solid === 8) continue;

          let sx = 0, sy = 0, sz = 0, crossings = 0;
          for (let c = 0; c < 8; c++)
            for (let axis = 1; axis < 8; axis <<= 1) {
              if (c & axis) continue;
              const a = v[c], b = v[c | axis];
              if (a >= level === b >= level) continue;
              const t = a === OUTSIDE ? 1 : b === OUTSIDE ? 0 : (level - a) / (b - a);
              sx += (c & 1) + (axis === 1 ? t : 0);
              sy += (c >> 1 & 1) + (axis === 2 ? t : 0);
              sz += (c >> 2) + (axis === 4 ? t : 0);
              crossings++;
            }
          points[i * 3] = volume.chartX(x - 1 + sx / crossings);
          points[i * 3 + 1] = volume.chartY(z + sz / crossings);
          points[i * 3 + 2] = volume.chartZ(y - 1 + sy / crossings);
        }
    };

    // The corner order decides which side is lit. It is chosen so that the light falls on the outside.
    const addQuad = (solid, pa, a, pb, b, pc, c, pd, d) => {
      if (!solid) { let t = pb; pb = pd; pd = t; t = b; b = d; d = t; }
      a *= 3; b *= 3; c *= 3; d *= 3;
      triangles.add(pa[a], pa[a + 1], pa[a + 2], pb[b], pb[b + 1], pb[b + 2], pc[c], pc[c + 1], pc[c + 2], color);
      triangles.add(pa[a], pa[a + 1], pa[a + 2], pc[c], pc[c + 1], pc[c + 2], pd[d], pd[d + 1], pd[d + 2], color);
    };

    // Layer z lies between voxel planes z and z + 1. The first and last one touch the outside.
    readPlane(-2, low);
    readPlane(-1, high);
    for (let z = -1; z < depth; z++) {
      [low, high] = [high, low];
      [points, pointsBelow] = [pointsBelow, points];
      readPlane(z + 1, high);
      findPoints(z);

      const p = points, q = pointsBelow;
      for (let y = 0; y < rows - 1; y++)
        for (let x = 0; x < stride - 1; x++) {
          const i = y * stride + x, solid = low[i] >= level;
          if (y > 0 && solid !== low[i + 1] >= level) addQuad(solid, p, i, p, i - stride, q, i - stride, q, i);
          if (x > 0 && solid !== low[i + stride] >= level) addQuad(solid, p, i, q, i, q, i - 1, p, i - 1);
          if (x > 0 && y > 0 && solid !== high[i] >= level) addQuad(solid, p, i, p, i - 1, p, i - 1 - stride, p, i - stride);
        }
      layerStart[z + 2] = triangles.count;
    }
    return new SurfaceMesh(volume, triangles.floats.slice(0, triangles.count * TRIANGLE_SIZE), layerStart);
  }
}
