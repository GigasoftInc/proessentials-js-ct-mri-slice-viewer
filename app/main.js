// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

// A head scan in one Pe3do and three Pesgo charts. CT, MRI and tissue photos of the same head share one position.
//
// Sliders               move the slices
// Click or drag         in a slice moves the other two
// Mouse wheel           over a slice steps through it, over the head zooms
// Drag                  on the head rotates it
import { Volume } from './volume.js';
import { SurfaceMesh } from './surface-mesh.js';
import { buildSlice } from './slice-mesh.js';
import { PhotoStack } from './photo-stack.js';
import { PERGB, SliceColors } from './slice-colors.js';
import { SliceView } from './slice-view.js';
import { SolidView } from './solid-view.js';

// Size of both scans in voxels of 1 mm, and the CT values where skin and bone begin.
const SIZE = [198, 246, 233], SKIN_LEVEL = -300, BONE_LEVEL = 300;

// The vertebrae and the lower jaw are separate bones. Smaller pieces are left out.
const SMALLEST_BONE = 2000;

// Pixel size of the flat slices in mm, the same as one photo pixel.
const CELL_SIZE = 0.6;

const AXIAL = PERGB(255, 0x40, 0xE0, 0x70), CORONAL = PERGB(255, 0x50, 0xB0, 0xFF), SAGITTAL = PERGB(255, 0xFF, 0xC0, 0x40);

const $ = (id) => document.getElementById(id);
const bars = { axial: $('AxialBar'), coronal: $('CoronalBar'), sagittal: $('SagittalBar') };

let ct, skin, skull, colors, solid, axial, coronal, sagittal;

const show = (text) => { $('Message').textContent = text; };

/** Downloads files from the data folder and shows the progress. Gzip files are unpacked. */
async function download(...names) {
  const responses = await Promise.all(names.map((name) => fetch(new URL('../data/' + name, import.meta.url))));
  responses.forEach((r, i) => { if (!r.ok) throw new Error(`Could not load data/${names[i]} (${r.status}).`); });

  const total = responses.reduce((sum, r) => sum + Number(r.headers.get('content-length')), 0);
  let received = 0;
  return Promise.all(responses.map(async (response) => {
    const parts = [], reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      parts.push(part.value);
      received += part.value.length;
      if (total > 0) show(`Loading the scans, ${Math.min(100, Math.round(received / total * 100))}% of ${Math.round(total / 1e6)} MB`);
    }
    const file = new Blob(parts), [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    const isGzip = a === 0x1f && b === 0x8b;
    return new Response(isGzip ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file).arrayBuffer();
  }));
}

function buildSurface(scan, level, minimumVoxels, color, keepValues) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./surface-worker.js', import.meta.url), { type: 'module' });
    worker.onerror = (e) => reject(new Error(e.message));
    worker.onmessage = ({ data }) => { resolve(data); worker.terminate(); };
    worker.postMessage({ width: scan.width, height: scan.height, depth: scan.depth, values: scan.values, level, minimumVoxels, color, keepValues });
  });
}

async function loadScans() {
  const [ctFile, mriFile, photoFile] = await download('head-ct.raw.gz', 'head-mri.raw.gz', 'head-photos.zip');
  show('Building the surfaces ...');
  const scan = Volume.fromRaw(ctFile, ...SIZE, 'uint8', { scale: 8, offset: -500 });
  const mri = Volume.fromRaw(mriFile, ...SIZE, 'uint8');

  const [skinParts, skullParts, photos] = await Promise.all([
    buildSurface(scan, SKIN_LEVEL, 0, PERGB(255, 222, 184, 150), true),
    buildSurface(scan, BONE_LEVEL, SMALLEST_BONE, PERGB(255, 232, 224, 200), false),
    PhotoStack.fromZip(photoFile, CELL_SIZE),
  ]);
  ct = new Volume(...SIZE, skinParts.values);
  skin = new SurfaceMesh(ct, skinParts.floats, skinParts.layerStart);
  skull = new SurfaceMesh(ct, skullParts.floats, skullParts.layerStart);
  colors = new SliceColors(ct, mri, photos, SKIN_LEVEL);
}

function setUpCharts(module) {
  const width = (ct.width - 1) * ct.spacingX, depth = (ct.height - 1) * ct.spacingY, height = (ct.depth - 1) * ct.spacingZ;
  axial = new SliceView($('AxialChart'), module, { title: 'Axial, seen from below', width, height: depth, cell: CELL_SIZE, topDown: true, verticalLine: SAGITTAL, horizontalLine: CORONAL });
  coronal = new SliceView($('CoronalChart'), module, { title: 'Coronal, seen from the front', width, height, cell: CELL_SIZE, topDown: false, verticalLine: SAGITTAL, horizontalLine: AXIAL });
  sagittal = new SliceView($('SagittalChart'), module, { title: 'Sagittal, seen from the left', width: depth, height, cell: CELL_SIZE, topDown: false, verticalLine: CORONAL, horizontalLine: AXIAL });

  axial.onPicked = (x, y) => moveTo({ sagittal: x / ct.spacingX, coronal: y / ct.spacingY });
  coronal.onPicked = (x, z) => moveTo({ sagittal: x / ct.spacingX, axial: z / ct.spacingZ });
  sagittal.onPicked = (y, z) => moveTo({ coronal: y / ct.spacingY, axial: z / ct.spacingZ });

  solid = new SolidView($('HeadChart'), module, ct);
  solid.setMesh(skin);

  bars.axial.max = ct.depth - 1;
  bars.coronal.max = ct.height - 1;
  bars.sagittal.max = ct.width - 1;
}

const slice = (name) => Number(bars[name].value);

function moveTo(position) {
  const moved = Object.keys(position).filter((name) => {
    const before = bars[name].value;
    bars[name].value = Math.round(position[name]);
    return bars[name].value !== before;
  });
  if (moved.length) draw(moved);
}

/** Draws the named slices again and marks the new position everywhere. */
function draw(names) {
  const x = slice('sagittal') * ct.spacingX, y = slice('coronal') * ct.spacingY, z = slice('axial') * ct.spacingZ;

  if (names.includes('axial')) {
    axial.setColors((u, v) => colors.at(u, v, z));

    // The axial slice also cuts the head.
    solid.slice.clear();
    buildSlice(ct, SKIN_LEVEL, slice('axial'), (u, v) => colors.at(u * ct.spacingX, v * ct.spacingY, z), solid.slice);
    solid.cut(slice('axial'));
  }
  if (names.includes('coronal')) coronal.setColors((u, v) => colors.at(u, y, v));
  if (names.includes('sagittal')) sagittal.setColors((u, v) => colors.at(x, u, v));

  axial.setLines(x, y);
  coronal.setLines(x, z);
  sagittal.setLines(y, z);
  solid.setFrames(slice('sagittal'), slice('coronal'), slice('axial'), SAGITTAL, CORONAL, AXIAL);

  $('AxialText').textContent = `${z.toFixed(0)} mm`;
  $('CoronalText').textContent = `${y.toFixed(0)} mm`;
  $('SagittalText').textContent = `${x.toFixed(0)} mm`;

  for (const view of [axial, coronal, sagittal, solid]) view.redraw();
}

const drawAll = () => draw(['axial', 'coronal', 'sagittal']);

function selectSource() {
  colors.setSource(document.querySelector('input[name=Source]:checked').value);
  const isPhoto = colors.source === 'photo', isMri = colors.source === 'mri';
  $('PaletteBox').disabled = $('LevelSlider').disabled = $('WidthSlider').disabled = isPhoto;
  $('ValueNote').textContent = isPhoto
    ? 'The photos show the real tissue colors. Palette, level and width are for CT and MRI.'
    : 'Level is the value in the middle of the palette. A smaller width gives more contrast.';

  Object.assign($('LevelSlider'), { min: isMri ? 0 : -500, max: isMri ? 255 : 1500 });
  Object.assign($('WidthSlider'), { min: isMri ? 10 : 50, max: isMri ? 510 : 2000 });
  $('LevelSlider').value = colors.level;
  $('WidthSlider').value = colors.window;
}

function reset() {
  bars.axial.value = Math.round(ct.depth * 0.64);
  bars.coronal.value = Math.floor(ct.height / 2);
  bars.sagittal.value = Math.floor(ct.width / 2);
  selectSource();
  solid.resetCamera();
  drawAll();
}

function connectControls() {
  for (const name of Object.keys(bars)) {
    bars[name].addEventListener('input', () => draw([name]));
    $(name[0].toUpperCase() + name.slice(1) + 'Chart').addEventListener('wheel', (e) => {
      e.preventDefault();
      moveTo({ [name]: slice(name) - Math.sign(e.deltaY) });
    }, { passive: false });
  }
  for (const button of document.querySelectorAll('input[name=Surface]'))
    button.addEventListener('change', () => {
      solid.setMesh($('SkullButton').checked ? skull : skin);
      solid.cut(slice('axial'));
      solid.redraw();
    });
  for (const button of document.querySelectorAll('input[name=Source]'))
    button.addEventListener('change', () => { selectSource(); drawAll(); });
  $('PaletteBox').addEventListener('change', () => { colors.setPalette($('PaletteBox').value); drawAll(); });
  for (const id of ['LevelSlider', 'WidthSlider'])
    $(id).addEventListener('input', () => {
      colors.level = Number($('LevelSlider').value);
      colors.window = Number($('WidthSlider').value);
      drawAll();
    });
  $('ResetButton').addEventListener('click', reset);
  $('HelpButton').addEventListener('click', () => {
    $('Help').showModal();
    $('Help').scrollTop = 0;
  });
}

try {
  if (!navigator.gpu) throw new Error('This page needs WebGPU. Open it over https or from localhost, in a current browser.');
  const [module] = await Promise.all([ProEssentials(), loadScans()]);
  setUpCharts(module);
  connectControls();
  reset();
  $('Message').remove();
} catch (error) {
  show(error.message);
  throw error;
}
