// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

const CORNER_X = [0, 1, 1, 0], CORNER_Y = [0, 0, 1, 1];

/**
 * Fills the cut through a volume with colored triangles that end exactly at the outline of the solid.
 * colorAt(x, y) gives the packed color for a voxel position in the slice.
 */
export function buildSlice(volume, level, z, colorAt, list) {
  const { width, height, values } = volume, plane = z * width * height;
  const value = new Float64Array(4), outline = new Float64Array(16), up = volume.chartY(z);

  for (let y = 0; y < height - 1; y++)
    for (let x = 0; x < width - 1; x++) {
      let solidCorner = -1;
      for (let k = 0; k < 4; k++) {
        value[k] = values[plane + (y + CORNER_Y[k]) * width + x + CORNER_X[k]];
        if (solidCorner < 0 && value[k] >= level) solidCorner = k;
      }
      if (solidCorner < 0) continue;

      let n = 0;
      for (let k = 0; k < 4; k++) {
        const next = (k + 1) % 4;
        if (value[k] >= level) {
          outline[n++] = volume.chartX(x + CORNER_X[k]);
          outline[n++] = volume.chartZ(y + CORNER_Y[k]);
        }
        if (value[k] >= level !== value[next] >= level) {
          const t = (level - value[k]) / (value[next] - value[k]);
          outline[n++] = volume.chartX(x + CORNER_X[k] + (CORNER_X[next] - CORNER_X[k]) * t);
          outline[n++] = volume.chartZ(y + CORNER_Y[k] + (CORNER_Y[next] - CORNER_Y[k]) * t);
        }
      }

      const color = colorAt(x + CORNER_X[solidCorner], y + CORNER_Y[solidCorner]);
      for (let k = 4; k < n; k += 2)
        list.add(outline[0], up, outline[1], outline[k - 2], up, outline[k - 1], outline[k], up, outline[k + 1], color);
    }
}
