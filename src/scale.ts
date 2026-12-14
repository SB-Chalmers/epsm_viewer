// SPDX-License-Identifier: MIT
/**
 * @file Colour objects by a numeric result, such as heating demand, embodied
 * carbon or cost, on one sequential scale.
 *
 * The scale is one hue from light (low) to dark (high), so a darker building
 * always means a larger value, also for colour-blind readers. Lightness rises
 * monotonically across the stops. Building objects without a value are drawn
 * in a neutral grey and listed in the legend; context keeps its own colour.
 */
import type {SceneObject} from './types.js';

/** Light-to-dark orange stops: one hue, lightness strictly decreasing. */
export const SEQUENTIAL = ['#fbb98a', '#f58f4f', '#e2611f', '#b8430c', '#7f2704'] as const;
/** Building objects that have no value. */
export const NO_VALUE = '#bdbdbd';

/** How values map to objects and how the legend describes them. */
export interface ValueOptions {
  /**
   * Which object property the value keys refer to: 'id' (the default) for
   * object IDs, or a metadata field, such as 'building_id', so that one value
   * colours every object of a building.
   */
  key?: string;
  /** What the values are, such as 'Heating demand'. */
  label?: string;
  /** Unit of the values, such as 'kWh/m²'. */
  unit?: string;
  /**
   * Values at the light and dark ends. Defaults to the smallest and largest
   * value given. Fix it to compare renovation packages on the same scale.
   */
  range?: [number, number];
}

/** Colours for each object, and what the legend needs. */
export interface ValueColours {
  colours: Record<string, string>;
  range: [number, number];
  /** Building objects drawn as NO_VALUE. */
  missing: number;
}

const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');
const rgb = (colour: string) => [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16));

/**
 * Colour at a position on the sequential scale.
 * @param t Position from 0 (light end) to 1 (dark end); clamped.
 * @returns Hex colour, interpolated between the neighbouring stops.
 * @example scaleColour(0); // '#fbb98a'
 */
export function scaleColour(t: number): string {
  const position = Math.min(Math.max(t, 0), 1) * (SEQUENTIAL.length - 1);
  const index = Math.min(Math.floor(position), SEQUENTIAL.length - 2), f = position - index;
  const [a, b] = [rgb(SEQUENTIAL[index]), rgb(SEQUENTIAL[index + 1])];
  return '#' + a.map((channel, i) => hex(channel + (b[i] - channel) * f)).join('');
}

/**
 * Check result values and options before anything is drawn.
 * @throws {TypeError} A value is not a finite number, or the range is not two
 * finite numbers with the first smaller than the second.
 */
export function checkValues(values: Readonly<Record<string, number>>, options: ValueOptions = {}): void {
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`Value for ${key} must be a finite number`);
  }
  const range = options.range;
  if (range !== undefined && (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) || !(range[0] < range[1]))) {
    throw new TypeError('Range must be two finite numbers, low then high');
  }
}

/**
 * Look up the result of one object.
 * @param object Scene object.
 * @param values Result per key; see ValueOptions.key.
 * @param options Which key the values use.
 * @returns The value, or undefined when the object has none.
 * @example valueOf(object, {b1: 120}, {key: 'building_id'});
 */
export function valueOf(object: SceneObject, values: Readonly<Record<string, number>>, options: ValueOptions = {}): number | undefined {
  const key = options.key === undefined || options.key === 'id' ? object.id : object.metadata[options.key];
  return typeof key === 'string' && Object.hasOwn(values, key) ? values[key] : undefined;
}

/**
 * Map result values onto scene objects.
 * @param objects Scene objects in drawing order.
 * @param values Result per key; see ValueOptions.key.
 * @param options Key, label, unit and range.
 * @returns Hex colour per object ID, the range used and the number of building
 * objects without a value. Context objects are left out and keep their colour.
 * @example
 * valueColours(scene.objects, {b1: 120, b2: 80}, {key: 'building_id'});
 */
export function valueColours(objects: readonly SceneObject[], values: Readonly<Record<string, number>>,
  options: ValueOptions = {}): ValueColours {
  checkValues(values, options);
  const numbers = Object.values(values);
  const low = options.range?.[0] ?? Math.min(...numbers), high = options.range?.[1] ?? Math.max(...numbers);
  const span = high - low;
  const colours: Record<string, string> = {};
  let missing = 0;
  for (const object of objects) {
    if (object.kind === 'context') continue;
    const value = valueOf(object, values, options);
    if (value === undefined) {missing++; colours[object.id] = NO_VALUE; continue;}
    colours[object.id] = scaleColour(span > 0 ? (value - low) / span : 0.5);
  }
  return {colours, range: numbers.length ? [low, high] : [0, 0], missing};
}
