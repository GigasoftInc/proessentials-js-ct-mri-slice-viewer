// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

/** A stack of equally large, equally spaced color pictures. Read from a zip file with uncompressed entries, in name order. */
export class PhotoStack {
  constructor(slices, width, height, spacing) {
    Object.assign(this, { slices, width, height, spacing });
  }

  /** spacing: distance between pixels and between pictures. */
  static async fromZip(buffer, spacing) {
    const files = readZip(buffer);
    const slices = new Array(files.length);
    let width = 0, height = 0;

    await Promise.all(files.map(async (file, i) => {
      const picture = await createImageBitmap(new Blob([file], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' });
      if (i === 0) { width = picture.width; height = picture.height; }
      const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d', { willReadFrequently: true });
      context.drawImage(picture, 0, 0);
      slices[i] = new Uint32Array(context.getImageData(0, 0, picture.width, picture.height).data.buffer);
      picture.close();
    }));
    if (slices.length === 0 || slices.some((s) => s.length !== width * height)) throw new Error('The zip file must hold pictures of one size.');
    return new PhotoStack(slices, width, height, spacing);
  }

  /** Packed color at a position in mm. 0 where the pictures have no data, which is stored as black. */
  at(x, y, z) {
    const column = (x / this.spacing + 0.5) | 0, row = (y / this.spacing + 0.5) | 0, slice = (z / this.spacing + 0.5) | 0;
    if (column >= this.width || row >= this.height || slice >= this.slices.length) return 0;
    const color = this.slices[slice][row * this.width + column];
    return (color & 255) + (color >> 8 & 255) + (color >> 16 & 255) > 24 ? color : 0;
  }
}

function readZip(buffer) {
  const view = new DataView(buffer), files = [];
  for (let at = 0; view.getUint32(at, true) === 0x04034b50;) {
    const method = view.getUint16(at + 8, true), size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true), start = at + 30 + nameLength + view.getUint16(at + 28, true);
    if (method !== 0) throw new Error('The zip file must be stored without compression.');
    files.push({ name: new TextDecoder().decode(new Uint8Array(buffer, at + 30, nameLength)), bytes: new Uint8Array(buffer, start, size) });
    at = start + size;
  }
  return files.sort((a, b) => (a.name < b.name ? -1 : 1)).map((f) => f.bytes);
}
