// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

import { Enums as E, attachApi } from '../lib/pe-api-sgraph.js';
import { PERGB } from './slice-colors.js';

const BLACK = PERGB(255, 0, 0, 0);

// The phone layout of index.html. Text follows the size of the chart, so the small slices there need a larger title.
const phone = matchMedia('(max-width: 760px), (max-height: 500px)');

/**
 * A flat slice in a Pesgo chart. The slice is a canvas, shown as the graph bitmap and placed in mm with GraphBmpMinX to
 * GraphBmpMaxY. Two lines mark where the other slices are.
 */
export class SliceView {
  /**
   * width, height: size of the slice in mm, left to right and bottom to top. cell: size of one pixel in mm.
   * topDown: true when the vertical position counts from the top.
   */
  constructor(host, module, { title, width, height, cell, topDown, verticalLine, horizontalLine }) {
    Object.assign(this, { width, height, cell, topDown });
    this.columns = Math.floor(width / cell) + 1;
    this.rows = Math.floor(height / cell) + 1;

    /** Called with a position in mm when the user clicks or drags in the slice. */
    this.onPicked = () => {};

    const canvas = new OffscreenCanvas(this.columns, this.rows);
    this.context = canvas.getContext('2d');
    this.image = this.context.createImageData(this.columns, this.rows);
    this.pixels = new Uint32Array(this.image.data.buffer);
    PeImages.registerNamed(title, canvas);

    this.control = new PeControl(host, { module, kind: 'sgraph', width: host.clientWidth, height: host.clientHeight });
    const chart = this.chart = this.control.attach(attachApi);

    // The picture is all there is to see, so the chart gets a single empty point.
    chart.PeData.Subsets = 1;
    chart.PeData.Points = 1;
    chart.PeData.X[0][0] = 0;
    chart.PeData.Y[0][0] = chart.PeData.NullDataValue;

    chart.PeString.MainTitle = title;
    chart.PeString.SubTitle = '';
    chart.PeFont.MainTitle.Font = 'Segoe UI';
    chart.PeFont.FontSize = E.FontSize.Large;
    chart.PeColor.BitmapGradientMode = true;
    chart.PeColor.QuickStyle = E.QuickStyle.DarkNoBorder;
    chart.PeColor.DeskBmpStyle = E.BitmapStyle.NoBmp;
    chart.PeColor.DeskGradientStyle = E.GradientStyle.NoGradient;
    chart.PeColor.Desk = BLACK;
    chart.PeConfigure.BorderTypes = E.TABorder.NoBorder;
    chart.PeGrid.LineControl = E.GridLineControl.None;
    chart.PeGrid.GridBands = false;
    chart.PeGrid.Option.ShowXAxis = E.ShowAxis.Empty;
    chart.PeGrid.Option.ShowYAxis = E.ShowAxis.Empty;
    chart.PeLegend.Show = false;

    chart.PeUserInterface.Allow.Zooming = E.AllowZooming.None;
    chart.PeUserInterface.Allow.FocalRect = false;
    chart.PeUserInterface.Allow.Popup = false;
    chart.PeUserInterface.HotSpot.Data = false;
    chart.PeUserInterface.Cursor.PromptTracking = false;

    chart.PeColor.GraphBmpAlways = true;
    chart.PeColor.GraphBackground = 0;                            // Color.Empty, the bitmap is the background
    chart.PeColor.GraphGradientStyle = E.GradientStyle.Horizontal;
    chart.PeColor.GraphGradientStart = BLACK;
    chart.PeColor.GraphGradientEnd = BLACK;
    chart.PeColor.GraphBmpFilename = title;
    chart.PeColor.GraphBmpStyle = E.BitmapStyle.BitBltZooming;
    chart.PeColor.GraphBmpOpacity = 100;
    chart.PeGrid.Configure.GraphBmpMinX = -cell / 2;
    chart.PeGrid.Configure.GraphBmpMaxX = (this.columns - 0.5) * cell;
    chart.PeGrid.Configure.GraphBmpMinY = -cell / 2;
    chart.PeGrid.Configure.GraphBmpMaxY = (this.rows - 0.5) * cell;

    chart.PeAnnotation.Show = true;
    chart.PeAnnotation.InFront = true;
    chart.PeAnnotation.Line.XAxisShow = true;
    chart.PeAnnotation.Line.XAxisType[0] = E.LineAnnotationType.ThinSolid;
    chart.PeAnnotation.Line.XAxisColor[0] = verticalLine;
    chart.PeAnnotation.Line.YAxisShow = true;
    chart.PeAnnotation.Line.YAxisType[0] = E.LineAnnotationType.ThinSolid;
    chart.PeAnnotation.Line.YAxisColor[0] = horizontalLine;

    this.fitToChart();
    new ResizeObserver(() => {
      this.control.setSize(host.clientWidth, host.clientHeight);
      this.fitToChart();
      this.redraw();
    }).observe(host);

    const pick = (e) => { if (e.buttons & 1) this.pick(e); };
    this.control.el.addEventListener('pointerdown', pick);
    this.control.el.addEventListener('pointermove', pick);
  }

  /** Colors the slice. The function gets positions in mm. */
  setColors(colorAt) {
    const { columns, rows, cell, height, topDown, pixels } = this;
    for (let row = 0; row < rows; row++) {
      // The first row of the canvas is the top of the slice.
      const up = (rows - 1 - row) * cell, v = topDown ? height - up : up;
      for (let column = 0; column < columns; column++) pixels[row * columns + column] = colorAt(column * cell, v);
    }
    this.context.putImageData(this.image, 0, 0);
  }

  /** Moves the two lines to a position in mm. */
  setLines(x, y) {
    this.chart.PeAnnotation.Line.XAxis[0] = x;
    this.chart.PeAnnotation.Line.YAxis[0] = this.topDown ? this.height - y : y;
  }

  redraw() { this.chart.PeFunction.ReinitializeResetImage(); }

  /** Chooses the axis ranges so that one mm has the same length in both directions. */
  fitToChart() {
    const { chart, width, height } = this, configure = chart.PeGrid.Configure;
    chart.PeFont.SizeTitleCntl = phone.matches ? 290 / this.control.el.clientHeight : 1;
    chart.PeFunction.ReinitializeResetImage();
    const area = chart.PeFunction.GetRectGraph(), across = area.right - area.left, down = area.bottom - area.top;
    if (across < 1 || down < 1) return;

    const mmPerPixel = Math.max(width / across, height / down);
    configure.ManualScaleControlX = E.ManualScaleControl.MinMax;
    configure.ManualMinX = width / 2 - across * mmPerPixel / 2;
    configure.ManualMaxX = width / 2 + across * mmPerPixel / 2;
    configure.ManualScaleControlY = E.ManualScaleControl.MinMax;
    configure.ManualMinY = height / 2 - down * mmPerPixel / 2;
    configure.ManualMaxY = height / 2 + down * mmPerPixel / 2;
  }

  pick(e) {
    const box = this.control.canvas.getBoundingClientRect();
    const at = this.chart.PeFunction.ConvPixelToGraph(e.clientX - box.left, e.clientY - box.top);
    const x = Math.min(Math.max(at.graphX, 0), this.width), y = Math.min(Math.max(at.graphY, 0), this.height);
    this.onPicked(x, this.topDown ? this.height - y : y);
  }
}
