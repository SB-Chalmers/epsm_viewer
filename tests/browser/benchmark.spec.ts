// SPDX-License-Identifier: MIT
import {test, expect, type Page} from '@playwright/test';

/** Median of positive numeric samples. */
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : NaN;
};

async function measure(page: Page, buildings: number) {
  await page.goto('/tests/benchmark.html');
  await page.waitForFunction(() => (window as any).ready);
  const objects = await page.evaluate(count => {
    (window as any).scene = (window as any).portfolioScene(count);
    return (window as any).scene.objects.length;
  }, buildings);
  const mountMs = await page.evaluate(() => (window as any).mount((window as any).scene));
  await page.waitForFunction(() => (window as any).frames.length > 0);
  const canvas = page.locator('#viewer canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // Camera motion: each wheel step zooms and needs a new frame.
  const drawn = await page.evaluate(() => (window as any).frames.length);
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(0, i % 2 ? 40 : -40);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(500);
  const moving = await page.evaluate(start => (window as any).frames.slice(start), drawn);
  // Idle: no input for one second.
  const idleStart = await page.evaluate(() => (window as any).frames.length);
  await page.waitForTimeout(1000);
  const idleFrames = await page.evaluate(start => (window as any).frames.length - start, idleStart);
  // Picking: time from the click event to the selection callback.
  const picks: number[] = [];
  for (const [fx, fy] of [[0.5, 0.5], [0.4, 0.45], [0.6, 0.55], [0.45, 0.6], [0.55, 0.4]]) {
    const before = await page.evaluate(() => {
      const canvas = document.getElementById('viewer')!.firstElementChild!.shadowRoot!.querySelector('canvas')!;
      canvas.addEventListener('click', () => {(window as any).clickAt = performance.now();}, {capture: true, once: true});
      return (window as any).selections.length;
    });
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    const ms = await page.evaluate(count => {
      const list = (window as any).selections;
      return list.length > count ? list.at(-1).at - (window as any).clickAt : null;
    }, before);
    if (ms !== null) picks.push(ms);
  }
  await page.evaluate(() => (window as any).viewer.dispose());
  return {buildings, objects, mountMs: Math.round(mountMs), drawCalls: median(moving.map((f: any) => f.calls)),
    frameMs: Math.round(median(moving.map((f: any) => f.ms))), idleFramesPerSecond: idleFrames,
    pickMs: Math.round(median(picks)), picked: picks.length};
}

// Opt-in until the budget is set: `npm run bench` (EPSM_BENCHMARK_BUILDINGS, default 1000).
test('portfolio benchmark', async ({page}) => {
  test.skip(!process.env.EPSM_BENCHMARK_BUILDINGS, 'Set EPSM_BENCHMARK_BUILDINGS to run the benchmark');
  test.setTimeout(600_000);
  const buildings = Number(process.env.EPSM_BENCHMARK_BUILDINGS);
  const result = await measure(page, buildings);
  console.log(JSON.stringify(result));
  expect(result.objects).toBeGreaterThan(0);
});
