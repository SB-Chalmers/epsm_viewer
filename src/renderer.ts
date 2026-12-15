/*
 * File: viewer_assets/renderer.js
 * Purpose: Inspect resolved geometry and simulation evidence using local Three.js assets.
 * SPDX-License-Identifier: MIT
 * Copyright (c) 2026 Sanjay Somanath
 * License: MIT; see the project-root LICENSE for full permission and warranty terms.
 * Author: Sanjay Somanath <sanjay.somanath@chalmers.se>
 * Project PI: Alexander Hollberg
 * Computational Sustainable Design Group
 * Research Area of Sustainable Built Environments
 * Chalmers University of Technology, Gothenburg
 * Date created: 2026-09-06 (documentation-header creation; not original file creation)
 * Date modified: 2026-12-15
 * Changelog:
 *   2026-12-15 - Colour building surfaces by zone use and name each storey's use.
 *   2026-12-14 - Draw objects in three shared batches with merged edges; render on demand; pick with a BVH;
 *                colour objects; keep the camera view across scenes.
 *   2026-09-11 - Correct the shared renderer filename in the documentation header.
 *   2026-09-06 - Document scene setup, transforms, controls and inspection helpers.
 */

/**
 * @file Shared renderer behind the public mountViewer API.
 * @example
 * // Pass a loaded scene to mountViewer(container, scene), then dispose its handle.
 * @note This module owns the internal controls template. Scene production,
 * application adapters, scientific calculations and network access stay outside it.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshBVH } from 'three-mesh-bvh';
import type {FootprintGeometry, RenderObject, RenderScene, Vec2, Vec3} from './types.js';
type Control = HTMLElement & {value: string; checked: boolean; disabled: boolean; min: string; max: string};
type Batch = THREE.BatchedMesh & {material: THREE.MeshStandardMaterial};
/** Merged boundary lines of one batch. The index lists segments of visible objects. */
interface Edges {lines: THREE.LineSegments; positions: number[]}
/** Where one scene object is drawn: its batch instance, colour and edge segments. */
interface Drawn {object: RenderObject; batch: Batch; instance: number; color: THREE.Color; edges: Edges; edgeStart: number; edgeCount: number}

/** Batches by display treatment: opaque context, translucent openings, translucent building. */
const CONTEXT = 0, OPENINGS = 1, BUILDING = 2;
const batchOf = (o: RenderObject) => o.kind === 'context' ? CONTEXT : o.kind === 'opening' ? OPENINGS : BUILDING;
/** Added to the base colour of the selected object. */
const HIGHLIGHT = new THREE.Color(3231064);
/**
 * Choose the display colour that the legend describes.
 * @param {RenderObject} o Prepared scene object.
 * @returns {number} Three.js hexadecimal colour.
 * @example baseColor({kind: 'opening', ...}); // Blue.
 */
function baseColor(o: RenderObject): number {
  if (o.kind === 'opening') return 2587823;
  if (o.kind === 'context') return o.metadata.surface_type === 'Roof' ? 12108486 : 10990005;
  if (o.boundary === 'Ground') return 12226892;
  if (o.boundary === 'Adiabatic') return 10254771;
  return o.epjson.surface_type === 'Roof' ? 8625576 : 14800315;
}

/**
 * Colours for zone uses, in order of first appearance from the lowest storey.
 * Okabe-Ito colours that stay apart for colour-blind readers, without the blues used for openings.
 */
export const USE_COLOURS = ['#e69f00', '#009e73', '#cc79a7', '#d55e00', '#f0e442', '#56b4e9', '#999999'] as const;

/**
 * Group zones by the zone-use assignment that sets their use.
 * @param data Scene with Core's zone report.
 * @returns Colour per zone name and the legend entries, lowest storey first.
 * Uses beyond the palette share its last colour.
 * @example zoneUseColours(scene).legend[0]; // {source: 'stacked use zoning (...): retail', colour: '#e69f00'}
 */
export function zoneUseColours(data: RenderScene) {
  const zones = data.report.zones ?? {};
  const lowest = new Map<string, number>();
  for (const o of data.objects) {
    const zone = String(o.zone ?? o.metadata.zone);
    if (zones[zone]?.zone_use && o.metadata.storey !== undefined)
      lowest.set(zone, Math.min(lowest.get(zone) ?? Infinity, o.metadata.storey));
  }
  const sources: string[] = [];
  for (const name of Object.keys(zones).sort((a, b) => (lowest.get(a) ?? Infinity) - (lowest.get(b) ?? Infinity))) {
    const source = zones[name].zone_use?.source;
    if (source !== undefined && !sources.includes(source)) sources.push(source);
  }
  const colourOf = (source: string) => USE_COLOURS[Math.min(sources.indexOf(source), USE_COLOURS.length - 1)];
  const byZone = new Map<string, string>();
  for (const [name, zone] of Object.entries(zones))
    if (zone.zone_use) byZone.set(name, colourOf(zone.zone_use.source));
  return {byZone, legend: sources.map(source => ({source, colour: colourOf(source)}))};
}

/** Camera position and orbit target, in scene metres. */
export interface View {position: Vec3; target: Vec3}

/**
 * Draw a prepared scene into a shadow root that already holds the controls template.
 * @param root Shadow root with the bundled template.
 * @param data Prepared scene with drawing triangles.
 * @param onSelect Called with an object ID when the user picks an object.
 * @param view Camera to start from, such as the view of the scene this one replaces.
 * Without it the camera fits the building, or the context when there is any.
 * @returns Handle used by mountViewer; see ViewerHandle for the public methods.
 */
export function mountRenderer(root: ShadowRoot, data: RenderScene, onSelect: (id: string) => void, view?: View) {
/**
 * Look up a required viewer control by its stable HTML ID.
 * @param {string} id ID defined by the bundled template.
 * @returns {Control} Matching element; a missing control is a programming error.
 * @example $('status').textContent = 'Ready';
 */
const $ = (id: string) => {
  const element = root.querySelector('#' + id);
  if (!element) throw new Error(`Missing viewer control ${id}`);
  return element as Control;
};
let setSelection: (id: string | null) => void = () => {};
let fitView: (includeContext?: boolean) => void = () => {};
let colourBy: (colours: Readonly<Record<string, string>> | null) => void = () => {};
let getView: () => View = () => ({position: [0, 0, 0], target: [0, 0, 0]});
let dispose = () => {};
try {
  // 2. Establish a metric +Z-up scene and a bounded pixel ratio for predictable rendering cost.
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e9eff2');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  let orbit: OrbitControls | undefined;
  let resizeObserver: ResizeObserver | undefined;
  let frame = 0;
  dispose = () => {
    resizeObserver?.disconnect();
    cancelAnimationFrame(frame);
    frame = -1;
    orbit?.dispose();
    scene.traverse(object => {
      if (object instanceof THREE.BatchedMesh) object.dispose();
      const drawable = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
      drawable.geometry?.dispose();
      const materials = Array.isArray(drawable.material) ? drawable.material : [drawable.material];
      materials.filter(Boolean).forEach(material => material.dispose());
    });
    renderer.dispose();
    renderer.forceContextLoss();
  };
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  $('scene').appendChild(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  orbit = controls;
  controls.enableDamping = true;
  /**
   * Draw one frame at the next animation frame, unless one is already queued.
   * @returns {void} Called after any change to the camera, scene, selection or size.
   * @example requestRender(); // After changing a material.
   * @note While damping is still moving the camera, controls.update dispatches a
   * change event that queues the next frame. A still view draws nothing.
   */
  const requestRender = () => {
    if (frame)
      return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      controls.update();
      renderer.render(scene, camera);
    });
  };
  controls.addEventListener('change', requestRender);
  scene.add(new THREE.HemisphereLight(16777215, 7832972, 2));
  const light = new THREE.DirectionalLight(16777215, 2);
  light.position.set(40, -30, 70);
  scene.add(light);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10000);
  const normalGroup = new THREE.Group(), footprints = new THREE.Group();
  scene.add(normalGroup, footprints);
  normalGroup.visible = false;
  // 3. Draw every object as one instance of a shared batch, so draw calls stay
  // constant as the scene grows. Each batch has one material and one merged edge
  // object. Context is opaque and never clipped; the building is translucent and clipped.
  const sizes = [CONTEXT, OPENINGS, BUILDING].map(() => ({instances: 0, vertices: 0}));
  for (const o of data.objects) {
    sizes[batchOf(o)].instances++;
    sizes[batchOf(o)].vertices += o.triangles.length / 3;
  }
  const batches = sizes.map(({instances, vertices}, kind) => {
    const material = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      transparent: kind !== CONTEXT,
      opacity: kind === CONTEXT ? 1 : kind === OPENINGS ? 0.55 : 0.85,
      clippingPlanes: kind === CONTEXT ? [] : [plane],
      roughness: 0.8
    });
    const batch = new THREE.BatchedMesh(Math.max(instances, 1), Math.max(vertices, 3), 0, material) as Batch;
    scene.add(batch);
    return batch;
  });
  const edges: Edges[] = batches.map((_, kind) => {
    const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
      color: 6780801,
      transparent: true,
      opacity: 0.4,
      clippingPlanes: kind === CONTEXT ? [] : [plane]
    }));
    scene.add(lines);
    return {lines, positions: []};
  });
  const drawn: Drawn[] = [];
  const byId = new Map<string, Drawn>();
  const options = document.createDocumentFragment();
  for (const obj of data.objects) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(obj.triangles, 3));
    geometry.computeVertexNormals();
    const batch = batches[batchOf(obj)];
    const instance = batch.addInstance(batch.addGeometry(geometry));
    const color = new THREE.Color(baseColor(obj));
    batch.setColorAt(instance, color);
    // Polygon boundary lines: the outer ring and each opening ring.
    const edge = edges[batchOf(obj)], edgeStart = edge.positions.length / 6;
    for (const ring of [obj.vertices, ...obj.holes]) {
      const closed = ring.length > 3 && ring[0].every((n, i) => n === ring.at(-1)![i]);
      const points = closed ? ring.slice(0, -1) : ring;
      points.forEach((p, i) => edge.positions.push(...p, ...points[(i + 1) % points.length]));
    }
    const item = {object: obj, batch, instance, color, edges: edge, edgeStart, edgeCount: edge.positions.length / 6 - edgeStart};
    drawn.push(item);
    byId.set(obj.id, item);
    const option = document.createElement('option');
    option.value = obj.id;
    option.textContent = obj.name;
    options.appendChild(option);
  }
  $('objects').appendChild(options);
  for (const edge of edges)
    edge.lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(edge.positions, 3));
  /**
   * Build the outward-normal overlay the first time it is shown.
   * @returns {void} Adds one line per object, from its vertex centroid, 1 m long.
   * @example showNormals(); normalGroup.visible = true;
   */
  function showNormals() {
    if (normalGroup.children.length)
      return;
    const positions: number[] = [];
    for (const {object} of drawn) {
      const center = [0, 0, 0];
      object.vertices.forEach(v => v.forEach((n, i) => center[i] += n / object.vertices.length));
      positions.push(...center, ...center.map((n, i) => n + object.normal[i]));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    normalGroup.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({color: 13322555})));
  }
  // 4. Track target and full-context bounds separately so each focus action has a clear extent.
  const box = new THREE.Box3(), contextBox = new THREE.Box3(), point = new THREE.Vector3();
  for (const {object} of drawn) {
    for (let i = 0; i < object.triangles.length; i += 3) {
      point.fromArray(object.triangles, i);
      contextBox.expandByPoint(point);
      if (object.kind !== 'context')
        box.expandByPoint(point);
    }
  }
  if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1,1,1));
  if (contextBox.isEmpty()) contextBox.copy(box);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3()), span = Math.max(size.x, size.y, size.z, 1);
  const step = 10 ** Math.floor(Math.log10(span / 5));
  $('scale').textContent = String(step);
  const grid = new THREE.GridHelper(step * 20, 20, 10333107, 13424348);
  grid.rotation.x = Math.PI / 2;
  grid.position.set(center.x, center.y, box.min.z - 0.05);
  scene.add(grid);
  scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(box.min.x - span * 0.1, box.min.y, 0), span * 0.2, 3042445));
  /**
   * Fit all eight corners of a world-space box into the perspective viewport.
   * The view direction stays diagonal with +Z up. Projecting corners onto camera
   * axes handles both wide and tall viewports; eight-percent padding retains edges.
   * @param {THREE.Box3} bounds Nonempty target or context bounds, in metres.
   * @returns {void} Mutates camera, clipping distances and the orbit target.
   * @example fit(box); // Focus the target building.
   * @example fit(contextBox); // Include surrounding shading objects.
   */
  function fit(bounds: THREE.Box3) {
    const midpoint = bounds.getCenter(new THREE.Vector3()), direction = new THREE.Vector3(1, -1, 0.9).normalize();
    const right = new THREE.Vector3().crossVectors(camera.up, direction).normalize(), up = new THREE.Vector3().crossVectors(direction, right);
    const tanVertical = Math.tan(camera.fov * Math.PI / 360), tanHorizontal = tanVertical * camera.aspect;
    let distance = 1;
    for (const x of [
        bounds.min.x,
        bounds.max.x
      ])
      for (const y of [
          bounds.min.y,
          bounds.max.y
        ])
        for (const z of [
            bounds.min.z,
            bounds.max.z
          ]) {
          const corner = new THREE.Vector3(x, y, z).sub(midpoint);
          distance = Math.max(distance, corner.dot(direction) + Math.max(Math.abs(corner.dot(right)) / tanHorizontal, Math.abs(corner.dot(up)) / tanVertical));
        }
    distance *= 1.08;
    controls.target.copy(midpoint);
    camera.position.copy(midpoint).add(direction.multiplyScalar(distance));
    camera.near = distance / 10000;
    camera.far = Math.max(distance, contextBox.getSize(new THREE.Vector3()).length()) * 100;
    camera.updateProjectionMatrix();
    controls.update();
    requestRender();
  }
  const hasContext = sizes[CONTEXT].instances > 0;
  $('reset').onclick = () => fit(box);
  $('fit-context').onclick = () => fit(contextBox);
  $('fit-context').disabled = !hasContext;
  $('clip').min = String(box.min.z - 1);
  $('clip').max = String(box.max.z + 1);
  $('clip').value = String(box.max.z + 1);
  /**
   * Add an always-visible diagnostic polyline to a scene group.
   * @param {Array<Array<number>>} points World-space metric vertex triples.
   * @param {number} color Three.js hexadecimal colour.
   * @param {THREE.Group} group Overlay owner whose visibility controls this line.
   * @returns {void} Allocates geometry/material and appends a child to group.
   * @example line([[0, 0, 0.02], [2, 0, 0.02]], 0xff9400, footprints);
   * @note depthTest=false keeps preparation evidence visible through model meshes.
   */
  function line(points: Vec3[], color: number, group: THREE.Group) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p)));
    group.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({
      color,
      depthTest: false
    })));
  }
  // 5. Overlay preparation evidence in the same translated/rotated frame as the building.
  const preparation = data.preparation;
  /**
   * Translate a source footprint point and apply the reported clockwise rotation.
   * @param {Array<number>} point Source-frame [x, y] coordinates in metres.
   * @returns {Array<number>} World [x, y, z], raised 0.02 m for overlay visibility.
   * @example toLocal([100, 200]);
   * @note Missing report origin/orientation defaults to the identity transform.
   * This helper does not perform a CRS conversion.
   */
  const toLocal = ([x, y]: Vec2): Vec3 => {
    const origin = data.report.origin_m || [
        0,
        0
      ], angle = -(data.report.orientation_deg || 0) * Math.PI / 180;
    const a = x - origin[0], b = y - origin[1];
    return [
      a * Math.cos(angle) - b * Math.sin(angle),
      a * Math.sin(angle) + b * Math.cos(angle),
      0.02
    ];
  };
  /**
   * Draw exterior and courtyard rings of a preparation GeoJSON geometry.
   * @param {Object|null} g Polygon or MultiPolygon in the source metric frame.
   * @param {number} color Three.js hexadecimal colour for all rings.
   * @returns {void} Appends lines to footprints; missing/unsupported geometry adds none.
   * @example drawFootprint(preparation.source_geometry, 0xcf554c);
   * @note Source and cleaned outlines are evidence overlays, not thermal surfaces.
   */
  function drawFootprint(g: FootprintGeometry | undefined, color: number) {
    if (!g)
      return;
    const ps: Vec2[][][] = g.type === 'Polygon' ? [g.coordinates as Vec2[][]] : g.type === 'MultiPolygon' ? g.coordinates as Vec2[][][] : [];
    for (const p of ps)
      for (const ring of p)
        line(ring.map(toLocal), color, footprints);
  }
  if (preparation) {
    drawFootprint(preparation.source_geometry, 13587788);
    drawFootprint(preparation.cleaned_geometry, 2592103);
    for (const edge of preparation.edge_lineage || [])
      if (edge.changed)
        line([
          toLocal(edge.start),
          toLocal(edge.end)
        ], 16749568, footprints);
  } else {
    $('footprints').disabled = true;
  }
  // 6. Derive available storeys from actual payload metadata, including basement/attic indices.
  const storeys = [...new Set(data.objects.map(o => o.metadata.storey).filter(v => v !== undefined))].sort((a, b) => a - b);
  // Name attic and basement storeys from the zones Core reports, e.g. "Storey 2 (heated attic)".
  const storeyKinds = new Map<number, string>();
  for (const o of data.objects) {
    const zone = data.report.zones?.[String(o.metadata.zone)];
    const kind = zone?.physical_zone_kind;
    if (!zone || o.metadata.storey === undefined || (kind !== 'attic' && kind !== 'basement')) continue;
    storeyKinds.set(o.metadata.storey, `${ zone.conditioned ? 'heated' : 'unheated' } ${ kind }`);
  }
  // Name each storey's use when zone uses set it, e.g. "Storey 0 (non-residential)".
  const storeyUses = new Map<number, Set<string>>();
  for (const o of data.objects) {
    const category = data.report.zones?.[String(o.zone ?? o.metadata.zone)]?.zone_use?.occupancy_category;
    if (category === undefined || category === 'unspecified' || o.metadata.storey === undefined) continue;
    if (!storeyUses.has(o.metadata.storey)) storeyUses.set(o.metadata.storey, new Set());
    storeyUses.get(o.metadata.storey)!.add(category.replace('_', '-'));
  }
  for (const v of storeys) {
    const o = document.createElement('option');
    o.value = String(v);
    const notes = [storeyKinds.get(v), ...(storeyUses.get(v) ?? [])].filter(Boolean);
    o.textContent = notes.length ? `Storey ${ v } (${ notes.join(', ') })` : `Storey ${ v }`;
    $('storey').appendChild(o);
  }
  const toggles = ['context', 'slabs', 'reveals', 'overhangs', 'balconies', 'roofs', 'dwellings', 'common'];
  /**
   * Evaluate geometry-detail toggles for one render object.
   * @param {Object} o Prepared scene object, with kind/epjson/metadata.
   * @param {Object} show Checked state of each geometry-detail toggle, read once per update.
   * @returns {boolean} Whether its geometry category is enabled.
   * @example detailVisible(drawn[0].object, {context: true, ...});
   * @note Storey filtering and cutaway clipping are handled separately by update.
   * Context has its own toggle and is kept complete during target isolation.
   */
  function detailVisible(o: RenderObject, show: Record<string, boolean>) {
    if (o.kind === 'context')
      return show.context;
    const group = ({
      reveal: 'reveals',
      overhang: 'overhangs',
      balcony: 'balconies',
      slab_visual: 'slabs'
    } as Record<string, string>)[o.kind];
    if (group && !show[group])
      return false;
    if ([
        'Floor',
        'Ceiling'
      ].includes(o.epjson.surface_type ?? '') && !show.slabs)
      return false;
    if (o.epjson.surface_type === 'Roof' && !show.roofs)
      return false;
    if (o.metadata.zone_kind === 'dwelling' && !show.dwellings)
      return false;
    if ([
        'common',
        'stairwell'
      ].includes(o.metadata.zone_kind ?? '') && !show.common)
      return false;
    return true;
  }
  let filters = '';
  /**
   * Synchronize instance visibility, opacity, clipping and overlays from DOM controls.
   * @returns {void} Mutates batch/material/group state and the elevation readout.
   * @example $('cutaway').checked = true; update();
   * @note Clipping and storey isolation affect the target only. Normal arrows and
   * footprint evidence are independent overlays controlled by their own toggles.
   * Instance visibility and edge indices change only when a filter changes, so
   * dragging the opacity or cut slider costs the same for any scene size.
   */
  function update() {
    const cutaway = $('cutaway').checked;
    renderer.localClippingEnabled = cutaway;
    plane.constant = +$('clip').value;
    $('clip').disabled = !cutaway;
    $('clip-value').textContent = `${ plane.constant.toFixed(1) } m`;
    const opacity = +$('opacity').value;
    batches[OPENINGS].material.opacity = opacity * 0.65;
    batches[BUILDING].material.opacity = opacity;
    const show = Object.fromEntries(toggles.map(id => [id, $(id).checked]));
    const storey = $('storey').value;
    const key = JSON.stringify([show, storey]);
    if (key !== filters) {
      filters = key;
      const segments = edges.map(() => [] as number[]);
      for (const item of drawn) {
        const o = item.object;
        const shown = detailVisible(o, show) && (o.kind === 'context' || storey === 'all' || String(o.metadata.storey) === storey);
        item.batch.setVisibleAt(item.instance, shown);
        if (shown) {
          const list = segments[edges.indexOf(item.edges)];
          for (let i = item.edgeStart; i < item.edgeStart + item.edgeCount; i++)
            list.push(2 * i, 2 * i + 1);
        }
      }
      edges.forEach((edge, i) => edge.lines.geometry.setIndex(segments[i]));
    }
    if ($('normals').checked)
      showNormals();
    normalGroup.visible = $('normals').checked;
    footprints.visible = $('footprints').checked;
    requestRender();
  }
  // 7. Route control changes through one visibility update to keep filters consistent.
  for (const id of [
      'cutaway',
      'clip',
      'opacity',
      'normals',
      'footprints',
      'storey',
      ...toggles
    ])
    $(id).oninput = update;
  // Zone uses recolour building surfaces; colours a host set with colourBy stay on top.
  const uses = zoneUseColours(data);
  let hostColours: Readonly<Record<string, string>> | null = null;
  /**
   * Set every object's colour from host colours, the zone-use overlay and the defaults.
   * @returns {void} Updates instance colours, the use legend and the highlight.
   */
  function recolour() {
    const showUses = $('zone-uses').checked && uses.legend.length > 0;
    for (const item of drawn) {
      const o = item.object;
      const host = hostColours?.[o.id];
      const use = showUses && o.kind !== 'context' && o.kind !== 'opening'
        ? uses.byZone.get(String(o.zone ?? o.metadata.zone)) : undefined;
      item.color.set(host ?? use ?? baseColor(o));
      item.batch.setColorAt(item.instance, item.color);
    }
    const legend = $('use-legend');
    legend.hidden = !showUses;
    legend.replaceChildren();
    if (showUses) {
      const title = document.createElement('b');
      title.textContent = 'Zone uses';
      legend.appendChild(title);
      for (const entry of uses.legend) {
        const row = document.createElement('div');
        const swatch = document.createElement('i');
        swatch.style.background = entry.colour;
        row.append(swatch, entry.source);
        legend.appendChild(row);
      }
    }
    highlight(highlighted);
  }
  $('zone-uses').disabled = uses.legend.length === 0;
  $('zone-uses').addEventListener('input', () => recolour());
  update();
  let highlighted: Drawn | undefined;
  let group: Drawn[] = [];
  /**
   * Return every pane of the measured window an object belongs to.
   * @param {Drawn} item Drawn object.
   * @returns {Drawn[]} All panes sharing its logical_window, or only the item itself.
   * @note Core splits a non-rectangular measured window into three- and four-vertex
   *       EnergyPlus panes; selecting one pane highlights the whole window.
   */
  const panesOf = (item: Drawn) => {
    const logical = item.object.metadata.measured_window !== undefined && item.object.metadata.logical_window;
    return logical ? drawn.filter(other => other.object.metadata.logical_window === logical) : [item];
  };
  /**
   * Brighten one drawn object and restore the previously highlighted one.
   * @param {Drawn|undefined} item Object to highlight, or undefined to clear.
   * @returns {void} Restores the previous highlight and brightens the item and its window panes.
   * @example highlight(byId.get('wall'));
   */
  function highlight(item: Drawn | undefined) {
    for (const other of group) other.batch.setColorAt(other.instance, other.color);
    highlighted = item;
    group = item ? panesOf(item) : [];
    for (const other of group) other.batch.setColorAt(other.instance, other.color.clone().add(HIGHLIGHT));
    requestRender();
  }
  /**
   * Highlight an object and display its original geometry and construction evidence.
   * @param {Drawn} item Drawn object whose scene payload is shown.
   * @returns {void} Updates the highlight, selection control and details DOM.
   * @example select(drawn[0]);
   * @note Uses textContent for source values so object names/metadata remain text.
   */
  function select(item: Drawn) {
    highlight(item);
    const o = item.object;
    $('objects').value = o.id;
    $('details').replaceChildren();
    const title = document.createElement('h2');
    title.textContent = o.name;
    $('details').appendChild(title);
    const pre = document.createElement('pre');
    pre.textContent = JSON.stringify({
      kind: o.kind,
      parent: o.parent,
      ...o.metadata,
      ...(o.metadata.measured_window !== undefined ? {measured_window_panes: group.length} : {}),
      boundary: o.boundary,
      zone: o.zone,
      area_m2: o.area_m2,
      net_area_m2: o.net_area_m2,
      construction: o.construction_name,
      layers: o.layers,
      nominal_u_w_m2k: o.construction_report.nominal_u_w_m2k,
      applied_u_w_m2k: o.construction_report.applied_u_w_m2k,
      epjson: o.epjson
    }, null, 2);
    $('details').appendChild(pre);
    onSelect(o.id); // After the details exist, so hosts can add to them.
  }
  setSelection = id => {
    const selected = id === null ? undefined : byId.get(id);
    if (selected) select(selected);
    else {highlight(undefined); $('objects').value = ''; $('details').textContent = 'Select a surface to inspect its identity and construction.';}
  };
  fitView = includeContext => fit(includeContext ? contextBox : box);
  colourBy = colours => {
    hostColours = colours;
    recolour();
  };
  if ($('zone-uses').checked) recolour();
  getView = () => ({position: camera.position.toArray() as Vec3, target: controls.target.toArray() as Vec3});
  $('objects').onchange = () => {
    const item = byId.get($('objects').value);
    if (item)
      select(item);
  };
  // 8. Pick only visible, unclipped objects; GPU clipping alone does not constrain raycasting.
  // One bounding volume hierarchy over every triangle answers a ray in well under a
  // millisecond at any scene size. It is built on the first click and kept, since
  // geometry never changes; filters are applied to its hits.
  const ray = new THREE.Raycaster();
  let picking: {bvh: MeshBVH; owner: Int32Array} | undefined;
  /**
   * Build the picking hierarchy and the triangle-to-object lookup once.
   * @returns {{bvh: MeshBVH, owner: Int32Array}} owner[t] is the drawn index of triangle t.
   * @example pickIndex().bvh.raycast(ray.ray, THREE.DoubleSide);
   */
  function pickIndex() {
    if (picking)
      return picking;
    const triangles = drawn.reduce((sum, item) => sum + item.object.triangles.length / 9, 0);
    const positions = new Float32Array(triangles * 9), owner = new Int32Array(triangles);
    let t = 0;
    drawn.forEach((item, index) => {
      positions.set(item.object.triangles, t * 9);
      owner.fill(index, t, t += item.object.triangles.length / 9);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    picking = {bvh: new MeshBVH(geometry), owner};
    return picking;
  }
  renderer.domElement.addEventListener('click', event => {
    if (!drawn.length)
      return;
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - r.left) / r.width * 2 - 1, -(event.clientY - r.top) / r.height * 2 + 1), camera);
    const {bvh, owner} = pickIndex();
    let best: Drawn | undefined, nearest = Infinity;
    for (const hit of bvh.raycast(ray.ray, THREE.DoubleSide)) {
      // The hierarchy reorders its own index; vertex a still identifies the source triangle.
      const item = drawn[owner[Math.floor(hit.face!.a / 3)]];
      if (hit.distance < nearest && item.batch.getVisibleAt(item.instance)
          && (item.object.kind === 'context' || !renderer.localClippingEnabled || hit.point.z <= plane.constant)) {
        best = item;
        nearest = hit.distance;
      }
    }
    if (best)
      select(best);
  });
  // 9. Display source diagnostics and assumptions without interpreting a preview as simulation success.
  $('mass').textContent = Object.keys(data.internal_mass).length ? JSON.stringify(data.internal_mass, null, 2) : 'No InternalMass objects.';
  const annotations = [...new Set(data.objects.flatMap(o => o.metadata.annotations || []))];
  $('diagnostics').textContent = JSON.stringify({
    assumptions: annotations,
    approximations: data.report.approximations || [],
    layout: data.report.layout || {},
    zoning: data.report.zoning || {},
    context: data.report.context || {},
    facades: data.report.facades || [],
    simulation: data.diagnostics
  }, null, 2);
  $('representation').textContent = data.report.geometry_only ? 'Geometry review \xB7 resolved surfaces' : 'Geometry review \xB7 actual epJSON surfaces';
  $('status').textContent = `${ drawn.length } ${ data.report.geometry_only ? 'geometry' : 'epJSON' } objects · ${ data.diagnostics.accepted === false ? 'simulation rejected' : data.diagnostics.accepted === true ? 'diagnostics accepted' : 'preview \xB7 simulation not run' }`;
  /**
   * Match renderer size and perspective aspect to the scene's current CSS bounds.
   * @returns {void} Updates renderer dimensions and the camera projection matrix.
   * @example resize(); // Also called by ResizeObserver after layout changes.
   * @note The bundled layout must provide a nonzero viewport height.
   */
  const resize = () => {
    const rect = $('scene').getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setSize(rect.width, rect.height);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    requestRender();
  };
  const observer = new ResizeObserver(resize);
  observer.observe($('scene'));
  resizeObserver = observer;
  resize();
  // 10. Draw only when something changes; see requestRender.
  if (view) {
    camera.position.fromArray(view.position);
    controls.target.fromArray(view.target);
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.max(distance / 10000, 1e-3);
    camera.far = Math.max(distance, contextBox.getSize(new THREE.Vector3()).length()) * 100;
    camera.updateProjectionMatrix();
    controls.update();
    requestRender();
  } else {
    fit(hasContext ? contextBox : box);
  }
} catch (error) {
  // NOTE: Retain a visible failure message when loading or rendering cannot complete.
  dispose();
  throw error;
}

return {dispose, select: (id: string | null) => setSelection(id), fit: (includeContext = false) => fitView(includeContext),
  colourBy: (colours: Readonly<Record<string, string>> | null) => colourBy(colours), view: () => getView()};
}
