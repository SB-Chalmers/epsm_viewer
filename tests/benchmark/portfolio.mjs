// SPDX-License-Identifier: MIT
/**
 * Deterministic synthetic portfolio scenes for viewer performance checks.
 *
 * Each building is a rectangular block with one wall per facade and storey,
 * two windows per wall, a floor per storey and a flat roof. The geometry is
 * display test data only; it carries no physical or scientific meaning.
 *
 * @example
 * const scene = portfolioScene(1000); // About 40,000 objects.
 */
export function portfolioScene(count, {storeys = 3, storeyHeight = 3} = {}) {
  const objects = [];
  const columns = Math.ceil(Math.sqrt(count));
  for (let b = 0; b < count; b++) {
    const id = `b${b}`;
    const width = 10 + (b % 5) * 2, depth = 8 + (b % 3) * 2;
    const x0 = (b % columns) * 30, y0 = Math.floor(b / columns) * 30;
    const corners = [[x0, y0], [x0 + width, y0], [x0 + width, y0 + depth], [x0, y0 + depth]];
    for (let s = 0; s < storeys; s++) {
      const z0 = s * storeyHeight, z1 = z0 + storeyHeight;
      for (let f = 0; f < 4; f++) {
        const [ax, ay] = corners[f], [bx, by] = corners[(f + 1) % 4];
        const at = (t, z) => [ax + (bx - ax) * t, ay + (by - ay) * t, z];
        const wall = `${id}_s${s}_w${f}`;
        const holes = [[0.2, 0.4], [0.6, 0.8]].map(([t0, t1]) =>
          [at(t0, z0 + 0.9), at(t1, z0 + 0.9), at(t1, z0 + 2.1), at(t0, z0 + 2.1)]);
        objects.push({id: wall, name: wall, kind: 'surface', vertices: [at(0, z0), at(1, z0), at(1, z1), at(0, z1)],
          holes, metadata: {storey: s, building: id, zone_kind: 'dwelling'}, boundary: 'Outdoors',
          epjson: {surface_type: 'Wall'}});
        holes.forEach((ring, w) => objects.push({id: `${wall}_win${w}`, name: `${wall}_win${w}`, kind: 'opening',
          vertices: ring, holes: [], parent: wall, metadata: {storey: s, building: id}}));
      }
      objects.push({id: `${id}_s${s}_floor`, name: `${id}_s${s}_floor`, kind: 'surface',
        vertices: corners.map(([x, y]) => [x, y, z0]).reverse(), holes: [],
        metadata: {storey: s, building: id, zone_kind: 'dwelling'}, boundary: s === 0 ? 'Ground' : 'Surface',
        epjson: {surface_type: 'Floor'}});
    }
    const top = storeys * storeyHeight;
    objects.push({id: `${id}_roof`, name: `${id}_roof`, kind: 'surface', vertices: corners.map(([x, y]) => [x, y, top]),
      holes: [], metadata: {storey: storeys - 1, building: id}, boundary: 'Outdoors', epjson: {surface_type: 'Roof'}});
  }
  return {schema: 'epsm.scene/1', units: 'm', up_axis: 'Z', objects,
    report: {geometry_only: true}, diagnostics: {}, preparation: null, internal_mass: {}};
}
