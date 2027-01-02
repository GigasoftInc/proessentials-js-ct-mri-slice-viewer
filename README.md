# ProEssentialsJS 3D CT - MRI Medical Image Viewer on WebGPU, Axial, Coronal and Sagittal Slices

A JavaScript 3D medical image viewer. One head as CT, MRI and color photos of the real tissue, cut open in 3D, with
linked axial, coronal and sagittal slices, also called multiplanar reconstruction (MPR).

**See this repo live now in your browser:**
**[Live JavaScript 3D CT - MRI medical image viewer, a WebGPU charting demo](https://gigasoft.com/javascript-ct-mri-viewer-live-demo/)**. Nothing to install, the browser needs WebGPU.

The same code shows industrial CT, core samples, or any other block of evenly spaced values.

![JavaScript 3D CT and MRI medical image viewer on WebGPU, brain MRI in a hot color palette, axial, coronal and sagittal slices](docs/CT-MRI-Slice-Medical-Viewer-Charting-Javascript-ProEssentials.png)

---

## Run it

```
git clone https://github.com/GigasoftInc/proessentials-js-ct-mri-slice-viewer.git
cd proessentials-js-ct-mri-slice-viewer
npm start
```

Then open the address it prints. **Nothing to install**, the server is one file with no dependencies, and the library
and the scans are committed here.

**WebGPU needs a secure context.** `http://localhost` is one, a LAN address like `http://192.168.1.10` is not. Serve
over HTTPS or use localhost. Opening `index.html` from disk does not work.

---

## What this medical image viewer includes

| Feature | Value |
| --- | --- |
| 3D chart | `Pe3do`, `PolyMode = PolygonData`, `TriangleData`, WebGPU, `ComputeShader` |
| 2D charts | 3 x `Pesgo`, the slice is a canvas shown as graph bitmap |
| Skin | 701,044 triangles |
| Skull | 737,604 triangles |
| Scans | CT, MRI (T2) and photos of the same head, aligned |
| Input | Raw files, 8 bit, 16 bit or float, no header, gzip or not |
| Dependencies | None. ProEssentialsJS is in `lib` |

Speed in Chrome on an RTX 3090 with all four charts: 11 to 14 ms of work per step for the axial slice, which also cuts
the head, 7 to 9 ms for the coronal and sagittal slices. The page is ready 1.1 to 1.4 seconds after opening from
localhost, the surfaces are built from the scan in that time. The scans are a 15 MB download.

---

## Controls

| Input | Action |
| --- | --- |
| Sliders | Move the axial, coronal and sagittal slice |
| Click or drag in a slice | Moves the other two slices |
| Mouse wheel over a slice | Steps through that slice |
| Left drag on the head | Rotate |
| Shift + drag on the head | Pan |
| Mouse wheel over the head | Zoom |

Switches: skin or skull, CT, MRI or tissue photos, palette, window level and width, reset view. `Help ?` explains the
controls.

---

## How it works

### From scan to surface

`Volume` reads raw bytes, `SurfaceMesh` builds the triangles where the values cross a level.

```js
const ct = Volume.fromRaw(bytes, 198, 246, 233, 'uint8', { scale: 8, offset: -500 });
const skin = SurfaceMesh.build(ct.isolate(-300), -300, PERGB(255, 222, 184, 150));

const control = new PeControl(host, { module, kind: 'sgraph3d', width: 640, height: 480 });
const chart = control.attach(attachApi);
chart.PeFunction.Reset();
chart.PeConfigure.RenderEngine = Enums.RenderEngine.Direct3D;
chart.PePlot.PolyMode = Enums.PolyMode.PolygonData;

const block = chart.PeData.TriangleData.alloc(skin.count);
new Float32Array(module.HEAPU8.buffer, block.ptr, skin.floats.length).set(skin.floats);
chart.PeData.TriangleData.commit(block);
chart.PeData.ComputeShader = true;
chart.PeFunction.ReinitializeResetImage();
```

`RenderEngine.Direct3D` is WebGPU in the browser. `module` is what `await ProEssentials()` returns. Light, camera and
colors are in `solid-view.js`.

`isolate` removes loose pieces and fills closed cavities. The skull is built with `isolate(300, 2000)`, it keeps every
bone of at least 2,000 voxels. Skin and skull are built in two web workers, the page stays responsive.

### Cutting the head

The triangles are ordered from the bottom up. A cut sends the first part of the array, `countBelow(z)`, plus the
trimmed triangles at the edge, `cutEdge(z, list)`, plus the slice from `buildSlice`. The array stays in the memory of
the chart, only the part above the cut is written again.

### The 2D slices

```js
PeImages.registerNamed('slice', canvas);
chart.PeColor.GraphBmpFilename = 'slice';
chart.PeColor.GraphBmpStyle = Enums.BitmapStyle.BitBltZooming;
chart.PeGrid.Configure.GraphBmpMinX = -0.3;    // the range of the picture in chart units, here mm
```

A new slice is new pixels in the canvas. CT and MRI go through a palette with window level and width. The photos are
shown as they are. `SliceColors` holds the colors for the 2D slices and the 3D cut.

---

## Use your own scan

```js
const part = Volume.fromRaw(bytes, 512, 512, 400, 'uint16', { spacingX: 0.1, spacingY: 0.1, spacingZ: 0.1 });
const mesh = SurfaceMesh.build(part.isolate(level), level, PERGB(255, 192, 192, 192));
```

The demo reads raw values, not DICOM files. For DICOM medical data, read the slices with a DICOM library and pass the
values and the spacing to `new Volume(width, height, depth, values, spacingX, spacingY, spacingZ)`.
The first slice is the lowest one.

`level` is the value between air and material. Spacing can differ in x, y and z. `bigEndian: true` reads the other byte
order. File names, sizes and levels of this demo are at the top of `app/main.js` and in `loadScans`.

---

## Files

| File | Content |
| --- | --- |
| `index.html` | The page and its layout, two script tags |
| `app/main.js` | Loads the scans, connects the charts and controls |
| `app/solid-view.js` | The 3D chart: surface, cut, frames |
| `app/slice-view.js` | One 2D slice chart |
| `app/slice-colors.js` | Palettes, window level and width, photo colors |
| `app/slice-mesh.js` | Triangles of the slice in 3D |
| `app/surface-mesh.js` | Volume to triangles, surface nets |
| `app/surface-worker.js` | Builds one surface in a web worker |
| `app/volume.js` | Raw data |
| `app/photo-stack.js` | Color pictures from a zip file |
| `lib/` | ProEssentialsJS 11.2.0 with typings, editor intellisense works with no configuration |

---

## Scan data

**Courtesy of the U.S. National Library of Medicine.** The Visible Human 2.0 head, from a body donor.

NLM has not endorsed this project. The data here is changed and does not reflect the most current or accurate data
available from NLM. Source, terms and changes: [data/README.md](data/README.md).

**Not for diagnostic use.**

---

## The same viewer in other interfaces

- [WPF, .NET 8](https://github.com/GigasoftInc/wpf-3d-ct-mri-slice-viewer-proessentials)
- [WinForms, .NET 8](https://github.com/GigasoftInc/winforms-3d-ct-mri-slice-viewer-proessentials)
- [WinUI 3, .NET 10](https://github.com/GigasoftInc/winui-3d-ct-mri-slice-viewer-proessentials)

---

## Where to go next

| | |
|---|---|
| start here | [proessentials-js-starter](https://github.com/GigasoftInc/proessentials-js-starter), the smallest chart, the file to read first |
| every example | [proessentials-js-demo](https://github.com/GigasoftInc/proessentials-js-demo), 120 examples with the source beside each |
| large data | [proessentials-js-gigaprime2d](https://github.com/GigasoftInc/proessentials-js-gigaprime2d), millions of points, replaced every frame |
| 3D | [proessentials-js-gigaprime3d](https://github.com/GigasoftInc/proessentials-js-gigaprime3d), surfaces and contours on WebGPU |
| your AI | [proessentials-ai-data](https://github.com/GigasoftInc/proessentials-ai-data), property paths, enums and examples for an AI assistant |
| the product | <https://gigasoft.com>, documentation, pricing, the walkthrough |

## Licence and support

**Free for commercial use, including redistribution, by organizations under
USD 250,000 annual gross revenue** -- no watermark, no feature gates, no
expiry. Above that, prices are published through to the largest buyer; a licence
is perpetual, paid once and royalty free.

See [PEJS-LICENSE.md](PEJS-LICENSE.md), [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)
and <https://gigasoft.com/license>.

**Support is free and unlimited, answered by the people who wrote the engine:
<https://gigasoft.com/contact>.**
