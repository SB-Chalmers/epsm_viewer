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

/**
 * Budget for a 1,000-building portfolio (40,000 objects, 200,000 triangles).
 * Draw calls and idle frames do not depend on the machine. Time limits are for
 * SwiftShader software rendering on a CI runner, about three times the values
 * measured in a 4-core container; see docs/performance.md.
 */
const BUDGET = {drawCalls: 10, idleFramesPerSecond: 0, mountMs: 5000, frameMs: 1500, pickMs: 50};

test('a 1,000-building portfolio stays within the performance budget', async ({page}) => {
  test.setTimeout(600_000);
  const buildings = Number(process.env.EPSM_BENCHMARK_BUILDINGS ?? 1000);
  const result = await measure(page, buildings);
  console.log(JSON.stringify(result));
  expect(result.objects).toBe(buildings * 40);
  expect(result.picked).toBeGreaterThan(0);
  if (buildings > 1000) return; // Larger runs only report.
  expect(result.drawCalls).toBeLessThanOrEqual(BUDGET.drawCalls);
  expect(result.idleFramesPerSecond).toBeLessThanOrEqual(BUDGET.idleFramesPerSecond);
  expect(result.mountMs).toBeLessThanOrEqual(BUDGET.mountMs);
  expect(result.frameMs).toBeLessThanOrEqual(BUDGET.frameMs);
  expect(result.pickMs).toBeLessThanOrEqual(BUDGET.pickMs);
});
