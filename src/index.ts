// SPDX-License-Identifier: MIT
import {prepareScene} from './geometry.js';
import {mountRenderer, type View} from './renderer.js';
import {template} from './template.js';
import type {RenderObject, Scene, Selection, ViewerHandle, ViewerOptions} from './types.js';
export {prepareScene, validateScene} from './geometry.js';
export {packScene, unpackScene, BINARY_FORMAT} from './transfer.js';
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
  let displayed: RenderObject[] = [];
  const onSelect = (objectId: string) => {
    selected = objectId;
    const object = displayed.find(item => item.id === objectId);
    const selection: Selection | null = object ? {objectId, name: object.name, kind: object.kind,
      metadata: structuredClone(object.metadata)} : null;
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
    if (colours) {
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
      active!.colourBy(colours);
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
