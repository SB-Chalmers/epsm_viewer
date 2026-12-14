// SPDX-License-Identifier: MIT
import {mountViewer} from './index.js';
import {unpackScene, type PackedScene} from './transfer.js';
import type {Selection} from './types.js';
import type {ValueOptions} from './scale.js';

interface WidgetModel {
  get(name: '_scene_format'): PackedScene['format'];
  get(name: '_scene_meta'): PackedScene['meta'];
  get(name: '_scene_coordinates' | '_scene_rings'): DataView;
  get(name: 'height'): number;
  get(name: 'selected_surface'): string;
  get(name: 'colours'): Record<string, string>;
  get(name: 'results'): {values?: Record<string, number>} & ValueOptions;
  set(name: string, value: unknown): void;
  save_changes(): void;
  on(name: string, callback: (...args: any[]) => void): void;
  off(name: string, callback: (...args: any[]) => void): void;
}
const SCENE_TRAITS = ['_scene_format', '_scene_meta', '_scene_coordinates', '_scene_rings'] as const;

/**
 * Anywidget frontend: a thin host over mountViewer. Each synchronized trait maps
 * to one ViewerHandle method, so the notebook and Studio share one scene API:
 *
 * | Python                      | Trait or message        | ViewerHandle      |
 * | --------------------------- | ----------------------- | ----------------- |
 * | ``widget.scene = scene``    | packed scene traits     | ``setScene``      |
 * | ``widget.select(id)``       | ``selected_surface``    | ``select``        |
 * | ``widget.colour_by(map)``   | ``colours``             | ``colourBy``      |
 * | ``widget.colour_by_value()``| ``results``             | ``colourByValue`` |
 * | ``widget.fit(context)``     | ``{type: 'fit'}`` message | ``fit``         |
 *
 * The scene travels through the kernel as JSON metadata plus binary coordinate
 * buffers (see transfer.ts), without a local server.
 */
export function render({model, el}: {model: WidgetModel; el: HTMLElement}) {
  let applyingModel = false;
  const scene = () => unpackScene({format: model.get('_scene_format'), meta: model.get('_scene_meta'),
    coordinates: model.get('_scene_coordinates'), rings: model.get('_scene_rings')});
  const onSelect = (selection: Selection | null) => {
    const id = selection?.objectId ?? '';
    if (!applyingModel && model.get('selected_surface') !== id) {
      model.set('selected_surface', id);
      model.save_changes();
    }
  };
  // The widget owns the height; the viewer fills it, so a new height needs no remount.
  const frame = document.createElement('div');
  const size = () => {frame.style.height = `${model.get('height')}px`;};
  size();
  el.appendChild(frame);
  const viewer = mountViewer(frame, scene(), {height: '100%', onSelect});
  // One kernel update can change several traits. Apply them once, in a fixed order:
  // scene first, so colours and selection refer to the objects that are drawn.
  let sceneChanged = false, queued = false;
  const apply = () => {
    queued = false;
    applyingModel = true;
    try {
      if (sceneChanged) {sceneChanged = false; viewer.setScene(scene());}
      // The kernel drops colours of removed objects; skip any that arrive first.
      const ids = new Set(model.get('_scene_meta').objects.map(object => object.id));
      const colours = Object.entries(model.get('colours') ?? {}).filter(([id]) => ids.has(id));
      const {values, ...valueOptions} = model.get('results') ?? {};
      if (values) viewer.colourByValue(values, valueOptions);
      else viewer.colourBy(colours.length ? Object.fromEntries(colours) : null);
      try {viewer.select(model.get('selected_surface') || null);}
      catch (error) {
        if (!(error instanceof RangeError)) throw error;
        viewer.select(null);
      }
    } finally {applyingModel = false;}
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(apply);
  };
  const sceneUpdate = () => {sceneChanged = true; queue();};
  const message = (content: {type?: string; include_context?: boolean}) => {
    if (content?.type === 'fit') viewer.fit(Boolean(content.include_context));
  };
  apply();
  for (const name of SCENE_TRAITS) model.on(`change:${name}`, sceneUpdate);
  model.on('change:height', size);
  model.on('change:selected_surface', queue);
  model.on('change:colours', queue);
  model.on('change:results', queue);
  model.on('msg:custom', message);
  return () => {
    for (const name of SCENE_TRAITS) model.off(`change:${name}`, sceneUpdate);
    model.off('change:height', size);
    model.off('change:selected_surface', queue);
    model.off('change:colours', queue);
    model.off('change:results', queue);
    model.off('msg:custom', message);
    viewer.dispose();
    frame.remove();
  };
}
