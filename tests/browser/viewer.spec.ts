// SPDX-License-Identifier: MIT
import {test, expect, type Page} from '@playwright/test';

const sample = () => ({schema: 'epsm.scene/1', units: 'm', up_axis: 'Z',
  report: {geometry_only: true}, diagnostics: {}, preparation: null, internal_mass: {}, objects: [
    {id: 'wall', name: 'Wall <img src=x onerror=alert(1)>', kind: 'surface',
      vertices: [[0,0,0],[8,0,0],[8,0,6],[0,0,6]], holes: [[[2,0,1],[4,0,1],[4,0,3],[2,0,3]]],
      metadata: {physical_element_id: 'physical-wall', storey: 1}, epjson: {surface_type: 'Wall'}},
    {id: 'context-roof', name: 'Neighbour roof', kind: 'context',
      vertices: [[12,0,5],[18,0,5],[18,7,5],[12,7,5]], holes: [], metadata: {surface_type: 'Roof'}}
  ]});

test('embedded viewer renders, selects safely, isolates instances and releases canvases', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(scene => (window as any).create(scene), sample());
  await expect(page.locator('#viewer canvas')).toHaveCount(1);
  await expect(page.locator('#viewer #status')).toContainText('2 geometry objects');
  await page.evaluate(() => (window as any).viewer.select('wall'));
  await expect(page.locator('#viewer #details')).toContainText('physical-wall');
  await expect(page.locator('#viewer #details img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).selections.at(-1).objectId)).toBe('wall');
  await page.locator('#viewer #cutaway').check();
  await expect(page.locator('#viewer #clip')).toBeEnabled();
  await page.locator('#viewer #fit-context').click();
  await page.locator('#viewer #context').uncheck();
  await page.evaluate(scene => (window as any).createSecond(scene), sample());
  await expect(page.locator('#second #context')).toBeChecked();
  await page.screenshot({path: 'test-results/embedded-viewer.png', fullPage: true});
  await page.evaluate(() => {(window as any).viewer.dispose(); (window as any).viewer.dispose(); (window as any).second.dispose();});
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('scene updates handle empty drafts and reject invalid replacement without losing current data', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(scene => (window as any).create(scene), sample());
  const message = await page.evaluate(() => {
    try {(window as any).viewer.setScene({schema: 'bad'});} catch (error) {return String(error);}
  });
  expect(message).toContain('schema');
  await expect(page.locator('#viewer #objects option')).toHaveCount(3);
  await page.evaluate(scene => (window as any).viewer.setScene({...scene, objects: []}), sample());
  await expect(page.locator('#viewer #status')).toContainText('0 geometry objects');
  await expect(page.locator('#viewer canvas')).toHaveCount(1);
  await page.evaluate(() => (window as any).viewer.fit());
  await page.evaluate(() => (window as any).viewer.dispose());
});

test('Core-generated draft payload is consumed unchanged by the browser package', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(async () => {
    const scene = await fetch('/tests/fixtures/core-scene.json').then(response => response.json());
    (window as any).create(scene);
  });
  await expect(page.locator('#viewer canvas')).toHaveCount(1);
  await expect(page.locator('#viewer #status')).toContainText('geometry objects');
  await page.screenshot({path: 'test-results/core-draft.png'});
  await page.evaluate(() => (window as any).viewer.dispose());
});

test('current Core facade and context scene renders, picks and filters', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  const scene = await page.evaluate(async () => {
    const value = await fetch('/tests/fixtures/core-facade-scene.json').then(response => response.json());
    (window as any).create(value);
    return value;
  });
  await expect(page.locator('#viewer #status')).toContainText(`${scene.objects.length} geometry objects`);
  await expect(page.locator('#viewer #fit-context')).toBeEnabled();
  const opening = scene.objects.find((object: any) => object.kind === 'opening');
  await page.evaluate(id => (window as any).viewer.select(id), opening.id);
  await expect(page.locator('#viewer #details')).toContainText(opening.name);
  await page.locator('#viewer #reveals').uncheck();
  await page.locator('#viewer #overhangs').uncheck();
  await page.screenshot({path: 'test-results/core-facade.png'});
  await page.evaluate(() => (window as any).viewer.dispose());
  expect(errors).toEqual([]);
});

test('clicking picks visible building surfaces and skips hidden or cut-away ones', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  const ids = await page.evaluate(async () => {
    const value = await fetch('/tests/fixtures/core-facade-scene.json').then(response => response.json());
    (window as any).create(value);
    return Object.fromEntries(value.objects.map((object: any) => [object.id, object.kind]));
  });
  await page.locator('#viewer #reset').click();
  const canvas = page.locator('#viewer canvas');
  const box = (await canvas.boundingBox())!;
  const click = async () => {
    const before = await page.evaluate(() => (window as any).selections.length);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    return page.evaluate(count => (window as any).selections.slice(count).at(-1)?.objectId ?? null, before);
  };
  const first = await click();
  expect(first).not.toBeNull();
  expect(ids[first]).not.toBe('context');
  await expect(page.locator('#viewer #objects')).toHaveValue(first);
  // Hiding every storey but a missing one leaves only context to pick.
  await page.locator('#viewer #storey').evaluate((select: HTMLSelectElement) => {
    select.add(new Option('none', '99')); select.value = '99'; select.dispatchEvent(new Event('input'));
  });
  const hidden = await click();
  expect(hidden === null || ids[hidden] === 'context').toBe(true);
  await page.locator('#viewer #storey').evaluate((select: HTMLSelectElement) => {select.value = 'all'; select.dispatchEvent(new Event('input'));});
  await page.locator('#viewer #cutaway').check();
  await page.locator('#viewer #clip').evaluate((input: HTMLInputElement) => {input.value = input.min; input.dispatchEvent(new Event('input'));});
  const cut = await click();
  expect(cut === null || ids[cut] === 'context').toBe(true);
  await page.evaluate(() => (window as any).viewer.dispose());
});

test('a still view draws nothing until the camera, filters or selection change', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(scene => {
    (window as any).draws = 0;
    const proto = WebGL2RenderingContext.prototype as any;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = proto[name];
      proto[name] = function (...args: unknown[]) {(window as any).draws++; return original.apply(this, args);};
    }
    (window as any).create(scene);
  }, sample());
  const drawsAfter = async (action: () => Promise<unknown>) => {
    await page.waitForTimeout(300);
    await page.evaluate(() => {(window as any).draws = 0;});
    await action();
    await page.waitForTimeout(300);
    return page.evaluate(() => (window as any).draws);
  };
  expect(await page.evaluate(() => (window as any).draws)).toBeGreaterThan(0);
  expect(await drawsAfter(() => page.waitForTimeout(700))).toBe(0);
  expect(await drawsAfter(() => page.locator('#viewer #roofs').uncheck())).toBeGreaterThan(0);
  expect(await drawsAfter(() => page.evaluate(() => (window as any).viewer.select('wall')))).toBeGreaterThan(0);
  const box = (await page.locator('#viewer canvas').boundingBox())!;
  expect(await drawsAfter(async () => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -100);
  })).toBeGreaterThan(0);
  expect(await drawsAfter(() => page.waitForTimeout(700))).toBe(0);
  await page.evaluate(() => (window as any).viewer.dispose());
});

/** Fraction of pixels whose colour differs by more than 32 in any channel. */
async function changedFraction(page: Page, first: string, second: string) {
  return page.evaluate(async ([a, b]) => {
    const load = async (data: string) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    };
    const [x, y] = [await load(a), await load(b)];
    let changed = 0;
    for (let i = 0; i < x.length; i += 4)
      if (Math.abs(x[i] - y[i]) > 32 || Math.abs(x[i + 1] - y[i + 1]) > 32 || Math.abs(x[i + 2] - y[i + 2]) > 32) changed++;
    return changed / (x.length / 4);
  }, [first, second]);
}

test('shared scene API colours, selects and keeps the view and filters across scenes', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(scene => (window as any).create(scene), sample());
  const pixel = async () => (await page.locator('#viewer canvas').screenshot()).toString('base64');
  const errorsOf = (call: string) => page.evaluate(code => {
    try {new Function('viewer', code)((window as any).viewer); return null;} catch (error) {return (error as Error).name;}
  }, call);
  expect(await errorsOf("viewer.colourBy({missing: '#000000'})")).toBe('RangeError');
  expect(await errorsOf("viewer.colourBy({wall: 'red'})")).toBe('TypeError');
  const before = await pixel();
  await page.evaluate(() => (window as any).viewer.colourBy({wall: '#d7301f'}));
  await page.waitForTimeout(200);
  expect(await changedFraction(page, before, await pixel())).toBeGreaterThan(0.01);
  await page.evaluate(() => (window as any).viewer.select('wall'));
  expect(await page.evaluate(() => (window as any).selections.at(-1).objectId)).toBe('wall');
  // Orbit, hide context, then replace the scene: view, filter, colour and selection survive.
  const box = (await page.locator('#viewer canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(400);
  await page.locator('#viewer #context').uncheck();
  const view = await pixel();
  await page.evaluate(scene => (window as any).viewer.setScene(scene), sample());
  await page.waitForTimeout(200);
  await expect(page.locator('#viewer #context')).not.toBeChecked();
  await expect(page.locator('#viewer #objects')).toHaveValue('wall');
  // Same camera: at most a few edge pixels differ by antialiasing.
  expect(await changedFraction(page, view, await pixel())).toBeLessThan(0.002);
  await page.evaluate(() => {(window as any).viewer.colourBy(null); (window as any).viewer.select(null); (window as any).viewer.fit(true);});
  await page.evaluate(() => (window as any).viewer.dispose());
  expect(errors).toEqual([]);
});

test('colouring by result draws a scale legend that survives scene updates', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(scene => (window as any).create(scene), sample());
  await expect(page.locator('#viewer #value-legend')).toBeHidden();
  const before = await page.locator('#viewer canvas').screenshot();
  await page.evaluate(() => (window as any).viewer.colourByValue({'physical-wall': 182.4}, {key: 'physical_element_id',
    label: 'Heating demand', unit: 'kWh/m²', range: [50, 200]}));
  const legend = page.locator('#viewer #value-legend');
  await expect(legend).toBeVisible();
  await expect(legend).toContainText('Heating demand (kWh/m²)');
  await expect(legend).toContainText('50');
  await expect(legend).toContainText('200');
  await expect(legend).not.toContainText('No value');
  await page.evaluate(() => (window as any).viewer.select('wall'));
  await expect(page.locator('#viewer #selected-result')).toHaveText('Heating demand: 182 kWh/m²');
  expect(await page.evaluate(() => (window as any).selections.at(-1).result)).toEqual(
    {value: 182.4, label: 'Heating demand', unit: 'kWh/m²'});
  await page.screenshot({path: 'test-results/value-colours.png'});
  expect(await changedFraction(page, before.toString('base64'), (await page.locator('#viewer canvas').screenshot()).toString('base64'))).toBeGreaterThan(0.01);
  // A scene without the valued wall greys the building and says so in the legend.
  const next = sample(); next.objects[0].metadata.physical_element_id = 'other-wall';
  await page.evaluate(scene => (window as any).viewer.setScene(scene), next);
  await expect(legend).toContainText('No value');
  await expect(page.locator('#viewer #selected-result')).toHaveText('Heating demand: No value');
  const refused = await page.evaluate(() => {
    try {(window as any).viewer.colourByValue({a: Number.NaN}); return null;} catch (error) {return (error as Error).name;}
  });
  expect(refused).toBe('TypeError');
  await expect(legend).toContainText('Heating demand');
  await page.evaluate(() => (window as any).viewer.colourBy(null));
  await expect(legend).toBeHidden();
  await expect(page.locator('#viewer #selected-result')).toHaveCount(0);
  await page.evaluate(() => (window as any).viewer.dispose());
  expect(errors).toEqual([]);
});

test('duplicate labels select their distinct IDs', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  const scene = sample();
  scene.objects.forEach(object => object.name = 'Same display label');
  await page.evaluate(scene => (window as any).create(scene), scene);
  await page.locator('#viewer #objects').selectOption({index: 1});
  expect(await page.evaluate(() => (window as any).selections.at(-1).objectId)).toBe('wall');
  await page.locator('#viewer #objects').selectOption({index: 2});
  expect(await page.evaluate(() => (window as any).selections.at(-1).objectId)).toBe('context-roof');
  await page.evaluate(() => (window as any).viewer.dispose());
});

test('failed early renderer setup releases its GPU context', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  const result = await page.evaluate(scene => {
    const contexts: WebGLRenderingContext[] = [];
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(...args: any[]) {
      const context = (original as any).apply(this,args);
      if (args[0] === 'webgl2' && context) contexts.push(context);
      return context;
    } as any;
    const observer = window.ResizeObserver;
    window.ResizeObserver = class {constructor() {throw new Error('fixture setup failure');}} as any;
    let failed = false;
    try {(window as any).create(scene);} catch {failed = true;}
    finally {window.ResizeObserver = observer; HTMLCanvasElement.prototype.getContext = original;}
    return {failed, count: contexts.length, released: contexts.every(context => context.isContextLost())};
  }, sample());
  expect(result).toEqual({failed: true, count: 1, released: true});
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('notebook model batch updates retain requested selection and resize cleanly', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(async scene => {
    const {render} = await import('/dist/standalone/widget.js');
    const {packScene} = await import('/dist/viewer.bundle.js');
    // The kernel sends the scene packed, as epsm_viewer.transfer.encode_scene does.
    const traits = (value: any) => {
      const packed = packScene(value);
      return {_scene_format: packed.format, _scene_meta: packed.meta,
        _scene_coordinates: packed.coordinates, _scene_rings: packed.rings};
    };
    const values: Record<string,any> = {...traits(scene), height: 500, selected_surface: 'wall', colours: {wall: '#d7301f'}};
    const listeners = new Map<string,Set<() => void>>();
    const model = {
      get: (name: string) => values[name],
      set(name: string,value: any) {values[name] = value; for(const callback of listeners.get('change:'+name) ?? []) callback();},
      save_changes() {},
      send(content: any) {for(const callback of listeners.get('msg:custom') ?? []) (callback as any)(content);},
      on(name: string,callback: () => void) {if(!listeners.has(name)) listeners.set(name,new Set()); listeners.get(name)!.add(callback);},
      off(name: string,callback: () => void) {listeners.get(name)?.delete(callback);}
    };
    const cleanup = render({model,el: document.getElementById('viewer')!});
    (window as any).widgetFixture = {model,values,listeners,cleanup,traits,
      batch(changes: Record<string,any>) {Object.assign(values,changes); for(const key of Object.keys(changes)) for(const callback of listeners.get('change:'+key) ?? []) callback();}};
  }, sample());
  await expect(page.locator('#viewer #objects')).toHaveValue('wall');
  const next = sample(); next.objects[0].id = 'new-wall';
  await page.evaluate(scene => (window as any).widgetFixture.batch({...(window as any).widgetFixture.traits(scene),selected_surface:'new-wall'}),next);
  expect(await page.evaluate(() => (window as any).widgetFixture.values.selected_surface)).toBe('new-wall');
  await expect(page.locator('#viewer #objects')).toHaveValue('new-wall');
  const canvas = await page.locator('#viewer canvas').elementHandle();
  await page.evaluate(() => (window as any).widgetFixture.model.set('height',450));
  await expect(page.locator('#viewer canvas')).toHaveCount(1);
  // A new height resizes the same viewer instead of mounting a new one.
  expect(await page.evaluate(old => old!.isConnected, canvas)).toBe(true);
  await expect.poll(() => page.locator('#viewer canvas').evaluate(element => element.getBoundingClientRect().height)).toBeLessThan(450);
  await page.evaluate(() => (window as any).widgetFixture.model.send({type: 'fit', include_context: true}));
  await page.evaluate(() => (window as any).widgetFixture.model.set('results', {values: {'new-wall': 3}, label: 'Cost'}));
  await expect(page.locator('#viewer #value-legend')).toContainText('Cost');
  await page.evaluate(() => {(window as any).widgetFixture.model.set('results', {}); (window as any).widgetFixture.model.set('colours', {});});
  await expect(page.locator('#viewer #value-legend')).toBeHidden();
  await expect(page.locator('#viewer #objects')).toHaveValue('new-wall');
  await page.evaluate(() => (window as any).widgetFixture.cleanup());
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await page.evaluate(() => [...(window as any).widgetFixture.listeners.values()].every((callbacks: any) => callbacks.size === 0))).toBe(true);
});

test('heated attics name their storey and a measured window selects as one', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(async () => {
    const value = await fetch('/tests/fixtures/core-new-geometry-scene.json').then(response => response.json());
    (window as any).create(value);
  });
  await expect(page.locator('#viewer #storey option[value="2"]')).toHaveText('Storey 2 (heated attic)');
  await expect(page.locator('#viewer #storey option[value="1"]')).toHaveText('Storey 1');
  await page.evaluate(() => (window as any).viewer.select('main.r0.e0_floor1_measured_stair_p1_main_main_1_wall_0_s0_z0'));
  await expect(page.locator('#viewer #details')).toContainText('"measured_window_panes": 2');
  await page.locator('#viewer #storey').selectOption('2');
  await page.screenshot({path: 'test-results/core-new-geometry.png'});
  await page.evaluate(() => (window as any).viewer.dispose());
  expect(errors).toEqual([]);
});

test('zone uses colour stacked storeys and name each storey use', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(async () => {
    const value = await fetch('/tests/fixtures/core-stacked-zoning-scene.json').then(response => response.json());
    (window as any).create(value);
  });
  const viewer = page.locator('#viewer');
  await expect(viewer.locator('#storey option[value="0"]')).toHaveText('Storey 0 (non-residential)');
  await expect(viewer.locator('#storey option[value="2"]')).toHaveText('Storey 2 (residential)');
  await expect(viewer.locator('#zone-uses')).toBeEnabled();
  await expect(viewer.locator('#use-legend')).toBeHidden();
  await viewer.locator('#zone-uses').check();
  await expect(viewer.locator('#use-legend')).toBeVisible();
  await expect(viewer.locator('#use-legend div')).toHaveText([
    'stacked use zoning (EPC heated-area shares): retail',
    'stacked use zoning (EPC heated-area shares): residential',
  ]);
  await page.screenshot({path: 'test-results/core-stacked-zoning.png'});
  // Host colours stay on top of the overlay, and the legend stays until the overlay is off.
  await page.evaluate(() => (window as any).viewer.colourBy({'part_0_main_0_wall_0_s0_z0': '#d7301f'}));
  await expect(viewer.locator('#use-legend')).toBeVisible();
  await viewer.locator('#zone-uses').uncheck();
  await expect(viewer.locator('#use-legend')).toBeHidden();
  await page.evaluate(() => (window as any).viewer.dispose());
  expect(errors).toEqual([]);
});

test('zone uses are unavailable without zone-use assignments', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(async () => {
    const value = await fetch('/tests/fixtures/core-new-geometry-scene.json').then(response => response.json());
    (window as any).create(value);
  });
  await expect(page.locator('#viewer #zone-uses')).toBeDisabled();
  await page.evaluate(() => (window as any).viewer.dispose());
});

test('on a narrow host the panel sits under the model, and wide hosts keep it beside', async ({page}) => {
  await page.goto('/tests/browser.html');
  await page.waitForFunction(() => (window as any).ready);
  const layout = async () => page.evaluate(() => {
    const root = document.getElementById('viewer')!.firstElementChild!.shadowRoot!;
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect().toJSON();
    return {scene: box('#scene'), aside: box('aside')};
  });
  await page.evaluate(scene => (window as any).create(scene), sample());
  const wide = await layout();
  expect(wide.aside.left).toBeGreaterThanOrEqual(wide.scene.right - 1);
  expect(wide.aside.width).toBe(350);
  await page.evaluate(() => (window as any).viewer.dispose());
  await page.setViewportSize({width: 390, height: 844});
  await page.evaluate(scene => {
    document.getElementById('viewer')!.style.width = '360px';
    (window as any).create(scene);
  }, sample());
  await expect(page.locator('#viewer canvas')).toHaveCount(1);
  const narrow = await layout();
  expect(narrow.scene.width).toBeGreaterThanOrEqual(358);
  expect(narrow.aside.top).toBeGreaterThanOrEqual(narrow.scene.bottom - 1);
  expect(narrow.aside.width).toBeGreaterThanOrEqual(358);
  const canvas = (await page.locator('#viewer canvas').boundingBox())!;
  expect(canvas.width).toBeGreaterThanOrEqual(358);
  await page.locator('#viewer').screenshot({path: 'test-results/narrow-viewer.png'});
  await page.evaluate(() => (window as any).viewer.dispose());
});
