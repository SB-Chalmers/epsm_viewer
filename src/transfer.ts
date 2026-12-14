// SPDX-License-Identifier: MIT
/**
 * @file Binary scene transfer: the inverse of python/epsm_viewer/transfer.py.
 *
 * Polygon coordinates travel as little-endian float64 x, y, z values and ring
 * sizes as little-endian uint32 values: for each object, its ring count, then
 * the point count of each ring (outer ring first). Everything else is JSON.
 */
import type {Scene, SceneObject, Vec3} from './types.js';

export const BINARY_FORMAT = 'epsm.scene.binary/1';

/** A scene split into JSON metadata and two binary buffers. */
export interface PackedScene {
  format: typeof BINARY_FORMAT;
  meta: Omit<Scene, 'objects'> & {objects: Omit<SceneObject, 'vertices' | 'holes'>[]};
  coordinates: ArrayBufferView;
  rings: ArrayBufferView;
}

const view = (buffer: ArrayBufferView) => new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

/**
 * Pack a scene the way the Python widget does, for hosts that send scenes as buffers.
 * @param scene Scene to pack; it is not modified.
 * @returns Metadata without vertices and holes, plus the two little-endian buffers.
 * @example
 * const packed = packScene(scene); // unpackScene(packed) gives the scene back.
 */
export function packScene(scene: Scene): PackedScene {
  const points: number[] = [], sizes: number[] = [];
  const objects = scene.objects.map(({vertices, holes, ...rest}) => {
    sizes.push(1 + holes.length);
    for (const ring of [vertices, ...holes]) {
      sizes.push(ring.length);
      for (const p of ring) points.push(...p);
    }
    return rest;
  });
  const coordinates = new DataView(new ArrayBuffer(points.length * 8));
  points.forEach((value, i) => coordinates.setFloat64(8 * i, value, true));
  const rings = new DataView(new ArrayBuffer(sizes.length * 4));
  sizes.forEach((value, i) => rings.setUint32(4 * i, value, true));
  return {format: BINARY_FORMAT, meta: {...scene, objects}, coordinates, rings};
}

/**
 * Rebuild a scene from its packed form.
 * @param packed Metadata and the two buffers, as sent by the notebook kernel.
 * @returns A new scene with vertices and holes restored on every object.
 * @throws {TypeError} The format is unknown or the buffers do not match the metadata.
 * @example
 * const scene = unpackScene({format, meta, coordinates, rings});
 */
export function unpackScene(packed: PackedScene): Scene {
  if (packed.format !== BINARY_FORMAT) throw new TypeError('Unsupported binary scene format');
  const coordinates = view(packed.coordinates), rings = view(packed.rings);
  if (coordinates.byteLength % 24 || rings.byteLength % 4) throw new TypeError('Binary scene buffers are truncated');
  const pointCount = coordinates.byteLength / 24, ringWords = rings.byteLength / 4;
  let point = 0, word = 0;
  const next = () => {
    if (word >= ringWords) throw new TypeError('Binary scene rings do not match its objects');
    return rings.getUint32(4 * word++, true);
  };
  const objects = packed.meta.objects.map(object => {
    const polygons: Vec3[][] = [];
    for (let r = next(); r > 0; r--) {
      const size = next();
      if (point + size > pointCount) throw new TypeError('Binary scene coordinates do not match its rings');
      const ring: Vec3[] = [];
      for (let i = 0; i < size; i++, point++) {
        ring.push([coordinates.getFloat64(24 * point, true), coordinates.getFloat64(24 * point + 8, true),
          coordinates.getFloat64(24 * point + 16, true)]);
      }
      polygons.push(ring);
    }
    if (!polygons.length) throw new TypeError(`Binary scene object ${object.id} has no outer ring`);
    return {...object, vertices: polygons[0], holes: polygons.slice(1)} as SceneObject;
  });
  if (point !== pointCount || word !== ringWords) throw new TypeError('Binary scene buffers have unused data');
  return {...packed.meta, objects} as Scene;
}
