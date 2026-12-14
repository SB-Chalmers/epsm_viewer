// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import {NO_VALUE, SEQUENTIAL, scaleColour, valueColours} from '../dist/scale.js';

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const object = (id, building, kind = 'surface') => ({id, name: id, kind, vertices: [], holes: [], metadata: {building_id: building}});

test('the scale runs from the light stop to the dark stop and only gets darker', () => {
  assert.equal(scaleColour(0), SEQUENTIAL[0]);
  assert.equal(scaleColour(1), SEQUENTIAL.at(-1));
  assert.equal(scaleColour(-3), SEQUENTIAL[0]);
  let previous = Infinity;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const current = luminance(scaleColour(t));
    assert.ok(current < previous, `lightness rises at ${t}`);
    previous = current;
  }
});

test('values colour every object of a building, grey the rest and leave context alone', () => {
  const objects = [object('w1', 'b1'), object('w2', 'b1'), object('w3', 'b2'), object('w4', 'b3'), object('n1', 'b1', 'context')];
  const result = valueColours(objects, {b1: 100, b2: 200}, {key: 'building_id'});
  assert.deepEqual(result.range, [100, 200]);
  assert.equal(result.colours.w1, SEQUENTIAL[0]);
  assert.equal(result.colours.w2, SEQUENTIAL[0]);
  assert.equal(result.colours.w3, SEQUENTIAL.at(-1));
  assert.equal(result.colours.w4, NO_VALUE);
  assert.equal(result.missing, 1);
  assert.ok(!('n1' in result.colours));
});

test('a fixed range keeps colours comparable between packages', () => {
  const objects = [object('w1', 'b1')];
  const before = valueColours(objects, {w1: 150}, {range: [100, 200]});
  const after = valueColours(objects, {w1: 150}, {range: [100, 200]});
  assert.equal(before.colours.w1, scaleColour(0.5));
  assert.equal(after.colours.w1, before.colours.w1);
  assert.deepEqual(valueColours(objects, {w1: 7}).colours, {w1: scaleColour(0.5)});
});

test('non-finite values and inverted ranges are refused', () => {
  assert.throws(() => valueColours([], {a: NaN}), /finite/);
  assert.throws(() => valueColours([], {a: '1'}), /finite/);
  assert.throws(() => valueColours([], {a: 1}, {range: [2, 1]}), /Range/);
});
