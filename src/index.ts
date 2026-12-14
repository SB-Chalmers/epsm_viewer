// SPDX-License-Identifier: MIT
import {prepareScene} from './geometry.js';
import {mountRenderer, type View} from './renderer.js';
import {template} from './template.js';
import {NO_VALUE, SEQUENTIAL, checkValues, valueColours, valueOf, type ValueOptions} from './scale.js';
import type {RenderObject, Scene, Selection, ViewerHandle, ViewerOptions} from './types.js';
export {prepareScene, validateScene} from './geometry.js';
export {packScene, unpackScene, BINARY_FORMAT} from './transfer.js';
export {scaleColour, SEQUENTIAL, NO_VALUE} from './scale.js';
export type {ValueOptions} from './scale.js';
export type {PackedScene} from './transfer.js';
export type {Scene, SceneObject, Selection, ViewerHandle, ViewerOptions, Vec3} from './types.js';

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/** Display controls kept when a scene is replaced: checkboxes and the opacity slider. */
const KEPT_CONTROLS = 'input[type=checkbox], #opacity';

/**
 * Embed a metric scene in an isolated DOM root. No fetch, simulation or saving occurs.
 * The caller owns the container and must call dispose when it is removed.
 *
 * @example
 * const viewer = mountViewer(container, scene, {onSelect: selection => inspect(selection)});
 * viewer.setScene(updatedScene);
 * viewer.colourBy({'wall-1': '#d7301f'});
 * viewer.select('wall-1');
 * viewer.dispose();
 */
export function mountViewer(container: HTMLElement, scene: Scene, options: ViewerOptions = {}): ViewerHandle {
  const host = document.createElement('div');
  host.style.cssText = `display:block;width:100%;min-width:0;height:${options.height ?? '600px'}`;
  container.appendChild(host);
  const root = host.attachShadow({mode: 'open'});
  let active: ReturnType<typeof mountRenderer> | undefined;
  let disposed = false;
  let selected: string | null = null;
  let colours: Record<string, string> | null = null;
  let results: {values: Record<string, number>; options: ValueOptions} | null = null;
  const format = new Intl.NumberFormat(undefined, {maximumSignificantDigits: 3});
  /** Show or hide the value legend. Text stays in text colours; only the bar is coloured. */
  const legend = (range?: [number, number], missing = 0) => {
    const element = root.getElementById('value-legend');
    if (!element) return;
    element.hidden = !results;
    if (!results || !range) return;
    const {label, unit} = results.options;
    element.replaceChildren();
    const title = document.createElement('b');
    title.textContent = [label || 'Value', unit && `(${unit})`].filter(Boolean).join(' ');
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.style.background = `linear-gradient(to right, ${SEQUENTIAL.join(', ')})`;
    const ends = document.createElement('div');
    ends.className = 'ends';
    for (const value of range) {
      const text = document.createElement('span');
      text.textContent = format.format(value);
      ends.appendChild(text);
    }
    element.append(title, bar, ends);
    if (missing) {
      const none = document.createElement('div');
      const swatch = document.createElement('i');
      swatch.style.background = NO_VALUE;
      none.append(swatch, ' No value');
      element.appendChild(none);
    }
  };
  /** Recolour from the stored results after a new scene or new values. */
  let displayed: RenderObject[] = [];
  /** The selected object's result, or undefined while no results are shown. */
  const resultOf = (object: RenderObject | undefined): Selection['result'] => {
    if (!results || !object || object.kind === 'context') return undefined;
    const {label, unit} = results.options;
    return {value: valueOf(object, results.values, results.options) ?? null, label, unit};
  };
  /** Show the selected object's result at the top of the details panel. */
  const showResult = () => {
    root.getElementById('selected-result')?.remove();
    const result = resultOf(displayed.find(item => item.id === selected));
    const details = root.getElementById('details');
    if (!result || !details) return;
    const line = document.createElement('p');
    line.id = 'selected-result';
    line.textContent = `${result.label || 'Value'}: ${result.value === null ? 'No value'
      : [format.format(result.value), result.unit].filter(Boolean).join(' ')}`;
    details.prepend(line);
  };
  const applyResults = () => {
    if (!results) return;
    const mapped = valueColours(displayed, results.values, results.options);
    colours = mapped.colours;
    active!.colourBy(colours);
    legend(mapped.range, mapped.missing);
    showResult();
  };
  const onSelect = (objectId: string) => {
    selected = objectId;
    const object = displayed.find(item => item.id === objectId);
    const result = resultOf(object);
    const selection: Selection | null = object ? {objectId, name: object.name, kind: object.kind,
      metadata: structuredClone(object.metadata), ...(result && {result})} : null;
    showResult();
    options.onSelect?.(selection);
  };
  const ensureActive = () => {if (disposed) throw new Error('Viewer has been disposed');};
  const draw = (value: Scene) => {
    const prepared = prepareScene(value); // Invalid updates leave the current scene intact.
    const view: View | undefined = active?.view();
    const controls = Array.from(root.querySelectorAll<HTMLInputElement>(KEPT_CONTROLS)).map(input => [input.id, input.checked, input.value] as const);
    active?.dispose();
    displayed = prepared.objects;
    root.innerHTML = template;
    for (const [id, checked, value] of controls) {
      const input = root.getElementById(id) as HTMLInputElement | null;
      if (input) {input.checked = checked; input.value = value;}
    }
    active = mountRenderer(root, prepared, onSelect, view);
    const ids = new Set(displayed.map(object => object.id));
    if (results) applyResults();
    else if (colours) {
      colours = Object.fromEntries(Object.entries(colours).filter(([id]) => ids.has(id)));
      active.colourBy(colours);
    }
    if (selected !== null) {
      if (ids.has(selected)) active.select(selected);
      else {selected = null; options.onSelect?.(null);}
    }
  };
  try {draw(scene);} catch (error) {active?.dispose(); host.remove(); throw error;}
  const select = (id: string | null) => {
    ensureActive();
    if (id !== null && !displayed.some(object => object.id === id)) {
      throw new RangeError(`Unknown scene object ${id}`);
    }
    selected = id;
    active!.select(id);
    if (id === null) options.onSelect?.(null);
  };
  return {
    setScene(value) {ensureActive(); draw(value);},
    select,
    setSelection: select,
    colourBy(value) {
      ensureActive();
      if (value !== null) {
        const ids = new Set(displayed.map(object => object.id));
        for (const [id, colour] of Object.entries(value)) {
          if (!ids.has(id)) throw new RangeError(`Unknown scene object ${id}`);
          if (typeof colour !== 'string' || !HEX.test(colour)) throw new TypeError(`Colour for ${id} must be a hex string such as '#d7301f'`);
        }
      }
      colours = value === null ? null : {...value};
      results = null;
      legend();
      showResult();
      active!.colourBy(colours);
    },
    colourByValue(values, valueOptions = {}) {
      ensureActive();
      checkValues(values, valueOptions);
      results = {values: {...values}, options: {...valueOptions}};
      applyResults();
    },
    fit(includeContext = false) {ensureActive(); active!.fit(includeContext);},
    dispose() {
      if (disposed) return;
      disposed = true;
      active?.dispose();
      host.remove();
    }
  };
}
