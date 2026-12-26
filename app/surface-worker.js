// ProEssentialsJS -- Copyright 1994-2026 Gigasoft, Inc. All rights reserved.
// Commercial product, free for commercial use under USD 250,000 annual
// revenue. See PEJS-LICENSE.md -- https://www.gigasoft.com

// Builds one surface away from the page, so the page stays responsive.
import { Volume } from './volume.js';
import { SurfaceMesh } from './surface-mesh.js';

onmessage = ({ data }) => {
  const scan = new Volume(data.width, data.height, data.depth, data.values);
  const solid = scan.isolate(data.level, data.minimumVoxels);
  const mesh = SurfaceMesh.build(solid, data.level, data.color);
  postMessage({ values: data.keepValues ? solid.values : null, floats: mesh.floats, layerStart: mesh.layerStart },
              [mesh.floats.buffer, mesh.layerStart.buffer]);
};
