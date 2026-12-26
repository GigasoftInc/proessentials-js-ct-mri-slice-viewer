// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

import { Enums as E, attachApi } from '../lib/pe-api-3d.js';
import { PERGB } from './slice-colors.js';
import { TriangleList, TRIANGLE_SIZE } from './surface-mesh.js';

const BLACK = PERGB(255, 0, 0, 0);

/** The solid in a Pe3do chart, cut open at a height, with the slice on the cut and a frame for each slice position. */
export class SolidView {
  constructor(host, module, volume) {
    this.module = module;
    this.volume = volume;
    this.slice = new TriangleList(65536);    // triangles that lie on the cut
    this.edge = new TriangleList();

    this.control = new PeControl(host, {
      module, kind: 'sgraph3d', width: host.clientWidth, height: host.clientHeight, autoResize: true });
    const chart = this.chart = this.control.attach(attachApi);

    chart.PeFunction.Reset();

    // The render engine is set before QuickStyle and ComputeShader.
    chart.PeConfigure.RenderEngine = E.RenderEngine.Direct3D;
    chart.PeConfigure.PrepareImages = true;
    chart.PeConfigure.CacheBmp = true;

    chart.PeString.MainTitle = '';
    chart.PeString.SubTitle = '';
    chart.PeColor.BitmapGradientMode = false;
    chart.PeColor.QuickStyle = E.QuickStyle.DarkNoBorder;
    chart.PeColor.Desk = BLACK;
    chart.PeColor.GraphBackground = BLACK;
    chart.PeConfigure.BorderTypes = E.TABorder.NoBorder;

    chart.PePlot.PolyMode = E.PolyMode.PolygonData;
    chart.PePlot.Method = E.ThreeDGraphPlottingMethod.Two;
    chart.PePlot.Allow.WireFrame = false;
    chart.PePlot.Option.DxFitControlShape = false;
    chart.PeGrid.Option.ShowXAxis = E.ShowAxis.Empty;
    chart.PeGrid.Option.ShowYAxis = E.ShowAxis.Empty;
    chart.PeGrid.Option.ShowZAxis = E.ShowAxis.Empty;

    // Axis ranges equal to the space of TriangleData, so annotations use the same positions.
    for (const axis of ['X', 'Y', 'Z']) {
      chart.PeGrid.Configure['ManualScaleControl' + axis] = E.ManualScaleControl.MinMax;
      chart.PeGrid.Configure['ManualMin' + axis] = -10;
      chart.PeGrid.Configure['ManualMax' + axis] = 10;
    }

    chart.PeFunction.SetLight(0, 4, 3.5, 6.5);
    chart.PePlot.Option.LightStrength = 0.4;
    chart.PePlot.Option.BackLight = 100;

    chart.PeUserInterface.Allow.FocalRect = false;
    chart.PeUserInterface.Allow.Popup = false;
    chart.PeUserInterface.HotSpot.Data = false;
    chart.PeUserInterface.Cursor.PromptTracking = false;
    chart.PeUserInterface.Scrollbar.MouseDraggingX = true;
    chart.PeUserInterface.Scrollbar.MouseDraggingY = true;
    chart.PeUserInterface.Scrollbar.ScrollSmoothness = 4;
    chart.PeUserInterface.Scrollbar.MouseWheelZoomSmoothness = 4;

    chart.PeAnnotation.Show = true;
    chart.PeAnnotation.Graph.Show = true;
    chart.PeAnnotation.InFront = false;
    this.resetCamera();
  }

  resetCamera() {
    const { Scrollbar } = this.chart.PeUserInterface, { Option } = this.chart.PePlot;
    Scrollbar.DegreeOfRotation = 215;
    Scrollbar.ViewingHeight = 24;
    Option.DxZoom = 0.4;
    Option.DxViewportX = 0;
    Option.DxViewportY = 0;
  }

  setMesh(mesh) {
    this.mesh = mesh;
    this.spare = 3 * this.volume.width * this.volume.height;
    this.block = this.chart.PeData.TriangleData.alloc(mesh.count + this.spare);
    this.memory().set(mesh.floats);
    this.borrowedStart = this.borrowedCount = 0;
  }

  /** Sends the solid below voxel plane z, the trimmed edge of the cut, and the slice. */
  cut(z) {
    const { mesh, edge, slice, chart, block } = this, memory = this.memory();

    // The last cut used places behind its own solid part. They get their triangles back first.
    const end = Math.min(this.borrowedStart + this.borrowedCount, mesh.count);
    memory.set(mesh.floats.subarray(this.borrowedStart * TRIANGLE_SIZE, end * TRIANGLE_SIZE), this.borrowedStart * TRIANGLE_SIZE);

    edge.clear();
    mesh.cutEdge(z, edge);

    let count = this.borrowedStart = mesh.countBelow(z);
    for (const list of [edge, slice]) {
      memory.set(list.floats.subarray(0, list.count * TRIANGLE_SIZE), count * TRIANGLE_SIZE);
      count += list.count;
    }
    this.borrowedCount = count - this.borrowedStart;

    chart.PeData.TriangleData.commit(block, count);
    chart.PeData.ComputeShader = true;    // needs the triangles to be there first
    chart.PeFunction.Force3dxVerticeRebuild = true;
  }

  // The triangle block in the memory of the chart. The view is made again each time, because that memory can grow.
  memory() { return new Float32Array(this.module.HEAPU8.buffer, this.block.ptr, this.block.count * TRIANGLE_SIZE); }

  /** Places a frame around the volume at each slice position, given in voxels. */
  setFrames(x, y, z, sagittal, coronal, axial) {
    const { volume: v, chart } = this, g = chart.PeAnnotation.Graph;
    const X = [v.chartX(0), v.chartX(v.width - 1)], Y = [v.chartY(0), v.chartY(v.depth - 1)], Z = [v.chartZ(0), v.chartZ(v.height - 1)];
    const at = [v.chartX(x), v.chartY(z), v.chartZ(y)];
    const near = [0, 1, 1, 0, 0], far = [0, 0, 1, 1, 0];

    let i = 0;
    const frame = (color, corner) => {
      for (let k = 0; k <= 4; k++, i++) {
        const [px, py, pz] = corner(near[k], far[k]);
        g.X[i] = px;
        g.Y[i] = py;
        g.Z[i] = pz;
        g.Type[i] = k === 0 ? E.GraphAnnotationType.ThickSolidLine : E.GraphAnnotationType.LineContinue;
        g.Color[i] = color;
        g.Text[i] = '';
      }
    };
    frame(axial, (a, b) => [X[a], at[1], Z[b]]);
    frame(coronal, (a, b) => [X[a], Y[b], at[2]]);
    frame(sagittal, (a, b) => [at[0], Y[b], Z[a]]);
    chart.PeFunction.Force3dxAnnotVerticeRebuild = true;
  }

  redraw() { this.chart.PeFunction.ReinitializeResetImage(); }
}
