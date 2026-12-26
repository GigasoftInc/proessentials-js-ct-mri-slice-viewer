// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

/** Packs a color the way the chart expects it, with red in the low byte. */
export const PERGB = (a, r, g, b) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

const PALETTES = {
  grey: [[0, 0, 0], [255, 255, 255]],
  bone: [[0, 0, 0], [84, 84, 116], [167, 199, 199], [255, 255, 255]],
  hot: [[0, 0, 0], [230, 30, 0], [255, 210, 0], [255, 255, 255]],
};
const BLACK = PERGB(255, 0, 0, 0);

/** Decides the color of every position in the head, for the flat slices and for the cut in 3D. */
export class SliceColors {
  /** skinLevel: CT value of the skin. The photos are only shown inside it. */
  constructor(ct, mri, photos, skinLevel) {
    Object.assign(this, { ct, mri, photos, skinLevel });
    this.greyTable = makeTable(PALETTES.grey);
    this.setPalette('grey');
    this.setSource('ct');
  }

  /** Selects the scan ('ct', 'mri' or 'photo') and a level and window that suit it. */
  setSource(source) {
    this.source = source;
    this.level = source === 'mri' ? 95 : 250;    // value in the middle of the palette
    this.window = source === 'mri' ? 190 : 1100; // range of values the palette covers
  }

  setPalette(name) { this.table = makeTable(PALETTES[name]); }

  /** Packed color at a position in mm. */
  at(x, y, z) {
    if (this.source === 'mri') return lookup(value(this.mri, x, y, z), this.level, this.window, this.table);
    if (this.source === 'ct') return lookup(value(this.ct, x, y, z), this.level, this.window, this.table);

    const v = value(this.ct, x, y, z);
    if (v < this.skinLevel) return BLACK;

    // The photos do not reach the outer ears and the tip of the nose. The CT fills in there.
    return this.photos.at(x, y, z) || lookup(v, 50, 700, this.greyTable);
  }
}

const value = (volume, x, y, z) => volume.sample(x / volume.spacingX, y / volume.spacingY, z / volume.spacingZ);

const lookup = (v, level, window, table) =>
  table[Math.min(Math.max((v - level) / window * 255 + 127.5, 0), 255) | 0];

function makeTable(stops) {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const p = i / 255 * (stops.length - 1), k = Math.min(p | 0, stops.length - 2), t = p - k;
    const mix = (c) => Math.round(stops[k][c] + (stops[k + 1][c] - stops[k][c]) * t);
    table[i] = PERGB(255, mix(0), mix(1), mix(2));
  }
  return table;
}
