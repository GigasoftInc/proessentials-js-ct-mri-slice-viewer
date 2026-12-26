// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

/**
 * A block of evenly spaced values: a CT or MRI scan, an industrial part scan, a simulation result.
 * Values are ordered x first, then y, then z. In the chart, z points up.
 * For DICOM medical data, read the slices with a DICOM library and pass the values and spacing to this class.
 */
export class Volume {
  constructor(width, height, depth, values, spacingX = 1, spacingY = 1, spacingZ = 1) {
    if (values.length !== width * height * depth)
      throw new Error(`Expected ${width * height * depth} values, got ${values.length}.`);
    Object.assign(this, { width, height, depth, values, spacingX, spacingY, spacingZ });

    // Chart units per unit of spacing. TriangleData uses a fixed space of -10 to 10, and the longest side fills it.
    this.chartScale = 20 / Math.max((width - 1) * spacingX, (height - 1) * spacingY, (depth - 1) * spacingZ);
  }

  /**
   * Reads raw bytes without a header. Each value becomes stored value * scale + offset.
   * format: 'uint8', 'int16', 'uint16' or 'float32'.
   */
  static fromRaw(buffer, width, height, depth, format,
                 { spacingX = 1, spacingY = 1, spacingZ = 1, scale = 1, offset = 0, bigEndian = false } = {}) {
    const count = width * height * depth;
    const bytesPerValue = format === 'uint8' ? 1 : format === 'float32' ? 4 : 2;
    if (buffer.byteLength !== count * bytesPerValue)
      throw new Error(`The file has ${buffer.byteLength} bytes. ${width} x ${height} x ${depth} values of type ${format} need ${count * bytesPerValue}.`);

    if (format === 'uint8' && scale === 1 && offset === 0)
      return new Volume(width, height, depth, new Uint8Array(buffer), spacingX, spacingY, spacingZ);

    const values = new Float32Array(count);
    if (format === 'uint8') {
      const from = new Uint8Array(buffer);
      for (let i = 0; i < count; i++) values[i] = from[i] * scale + offset;
    } else {
      const view = new DataView(buffer), little = !bigEndian;
      const read = { int16: view.getInt16, uint16: view.getUint16, float32: view.getFloat32 }[format];
      for (let i = 0; i < count; i++) values[i] = read.call(view, i * bytesPerValue, little) * scale + offset;
    }
    return new Volume(width, height, depth, values, spacingX, spacingY, spacingZ);
  }

  /** Value between the voxels, by linear interpolation. Positions outside are moved to the edge. */
  sample(x, y, z) {
    const { width, height, depth, values } = this;
    x = x < 0 ? 0 : x > width - 1 ? width - 1 : x;
    y = y < 0 ? 0 : y > height - 1 ? height - 1 : y;
    z = z < 0 ? 0 : z > depth - 1 ? depth - 1 : z;
    const x0 = x | 0, y0 = y | 0, z0 = z | 0, fx = x - x0, fy = y - y0, fz = z - z0;
    const dx = x0 < width - 1 ? 1 : 0, dy = y0 < height - 1 ? width : 0, dz = z0 < depth - 1 ? width * height : 0;
    const i = (z0 * height + y0) * width + x0, j = i + dz;

    const a = values[i] + (values[i + dx] - values[i]) * fx;
    const b = values[i + dy] + (values[i + dy + dx] - values[i + dy]) * fx;
    const c = values[j] + (values[j + dx] - values[j]) * fx;
    const d = values[j + dy] + (values[j + dy + dx] - values[j + dy]) * fx;
    const low = a + (b - a) * fy, high = c + (d - c) * fy;
    return low + (high - low) * fz;
  }

  // Chart position of a voxel position. Chart X is x, chart Y (up) is z, chart Z is y.
  chartX(x) { return (x - (this.width - 1) * 0.5) * this.spacingX * this.chartScale; }
  chartY(z) { return (z - (this.depth - 1) * 0.5) * this.spacingZ * this.chartScale; }
  chartZ(y) { return (y - (this.height - 1) * 0.5) * this.spacingY * this.chartScale; }

  /**
   * Removes loose solid pieces and fills enclosed cavities, so a mesh of the result shows the outside only.
   * Keeps the largest piece, or every piece of at least minimumVoxels when that is given.
   */
  isolate(level, minimumVoxels = 0) {
    const { width, height, depth, values } = this, layer = width * height;
    const mark = new Uint8Array(values.length), queue = new Int32Array(values.length);

    // Marks all voxels connected to the start. Solid only, or everything that is not yet marked.
    const fill = (start, solidOnly, value) => {
      let head = 0, tail = 0;
      mark[start] = value;
      queue[tail++] = start;
      while (head < tail) {
        const i = queue[head++], x = i % width, y = ((i / width) | 0) % height, z = (i / layer) | 0;
        for (let side = 0; side < 6; side++) {
          let next;
          if (side === 0) { if (x === 0) continue; next = i - 1; }
          else if (side === 1) { if (x === width - 1) continue; next = i + 1; }
          else if (side === 2) { if (y === 0) continue; next = i - width; }
          else if (side === 3) { if (y === height - 1) continue; next = i + width; }
          else if (side === 4) { if (z === 0) continue; next = i - layer; }
          else { if (z === depth - 1) continue; next = i + layer; }
          if (mark[next] !== 0 || solidOnly && !(values[next] >= level)) continue;
          mark[next] = value;
          queue[tail++] = next;
        }
      }
      return tail;
    };

    const pieces = [];
    for (let i = 0; i < values.length; i++)
      if (mark[i] === 0 && values[i] >= level) pieces.push({ start: i, size: fill(i, true, 1) });
    if (pieces.length === 0) return this;

    pieces.sort((a, b) => b.size - a.size);
    mark.fill(0);
    pieces.forEach((piece, k) => {
      if (k === 0 || minimumVoxels > 0 && piece.size >= minimumVoxels) fill(piece.start, true, 1);
    });

    // Everything reachable from the faces of the block without crossing a kept piece is outside.
    for (let z = 0; z < depth; z++)
      for (let y = 0; y < height; y++) {
        const face = z === 0 || z === depth - 1 || y === 0 || y === height - 1;
        for (let x = 0; x < width; x += face ? 1 : Math.max(1, width - 1)) {
          const i = (z * height + y) * width + x;
          if (mark[i] === 0) fill(i, false, 2);
        }
      }

    let empty = Infinity;
    for (let i = 0; i < values.length; i++) if (values[i] < empty) empty = values[i];
    if (!(empty < level)) empty = level - 1;

    const result = new Float32Array(values.length);
    for (let i = 0; i < result.length; i++) {
      const v = values[i], solid = v >= level;
      result[i] = mark[i] === 2 ? (solid ? empty : v) : (solid ? v : level);
    }
    return new Volume(width, height, depth, result, this.spacingX, this.spacingY, this.spacingZ);
  }
}
