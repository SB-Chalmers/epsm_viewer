// SPDX-License-Identifier: MIT
import {mountViewer} from './index.js';
import {unpackScene, type PackedScene} from './transfer.js';

interface WidgetModel {
  get(name: '_scene_format'): PackedScene['format'];
  get(name: '_scene_meta'): PackedScene['meta'];
  get(name: '_scene_coordinates' | '_scene_rings'): DataView;
  get(name: 'height'): number;
  get(name: 'selected_surface'): string;
  set(name: string, value: unknown): void;
  save_changes(): void;
  on(name: string, callback: () => void): void;
  off(name: string, callback: () => void): void;
}
const SCENE_TRAITS = ['_scene_format', '_scene_meta', '_scene_coordinates', '_scene_rings'] as const;
/**
 * Anywidget frontend. The scene travels through the kernel, without a local
 * server: JSON metadata plus binary coordinate buffers (see transfer.ts).
 */
export function render({model, el}: {model: WidgetModel; el: HTMLElement}) {
  let applyingModel = false;
  const scene = () => unpackScene({format: model.get('_scene_format'), meta: model.get('_scene_meta'),
    coordinates: model.get('_scene_coordinates'), rings: model.get('_scene_rings')});
  const onSelect = (selection: import('./types.js').Selection | null) => {
    const id = selection?.objectId ?? '';
    if (!applyingModel && model.get('selected_surface') !== id) {
      model.set('selected_surface', id);
      model.save_changes();
    }
  };
  let viewer = mountViewer(el, scene(), {
    height: `${model.get('height')}px`,
    onSelect
  });
  const select = () => {
    applyingModel = true;
    try {viewer.setSelection(model.get('selected_surface') || null);}
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      viewer.setSelection(null);
    }
    finally {applyingModel = false;}
  };
  // One kernel update changes up to four scene traits; redraw once after all of them.
  let drawQueued = false;
  const draw = () => {
    if (drawQueued) return;
    drawQueued = true;
    queueMicrotask(() => {
      drawQueued = false;
      applyingModel = true;
      try {viewer.setScene(scene());}
      finally {applyingModel = false;}
      select();
    });
  };
  const resize = () => {
    viewer.dispose();
    viewer = mountViewer(el, scene(), {
      height: `${model.get('height')}px`,
      onSelect
    });
    select();
  };
  select();
  for (const name of SCENE_TRAITS) model.on(`change:${name}`, draw);
  model.on('change:height', resize);
  model.on('change:selected_surface', select);
  return () => {
    for (const name of SCENE_TRAITS) model.off(`change:${name}`, draw);
    model.off('change:height', resize);
    model.off('change:selected_surface', select);
    viewer.dispose();
  };
}
