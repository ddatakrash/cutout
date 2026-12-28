import test from 'node:test';
import assert from 'node:assert/strict';
import { boxBlur, cleanAlpha, cutOut } from '../docs/matting.js';
import plugin from '../plugin/code.js';

test('box blur matches the plain average, borders included', () => {
  const w = 7, h = 5, r = 2, src = Float32Array.from({ length: w * h }, (_, i) => (i * 37) % 11);
  const got = new Float32Array(w * h);
  boxBlur(src, w, h, r, got, new Float32Array(w * h));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, count = 0;
    for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) { sum += src[j * w + i]; count++; }
    assert.ok(Math.abs(got[y * w + x] - sum / count) < 1e-4, `at ${x},${y}`);
  }
});

test('alpha extremes are snapped', () => {
  const alpha = cleanAlpha(Uint8ClampedArray.from([2, 0, 0, 255, 128, 0, 0, 255, 254, 0, 0, 255]), 3);
  assert.deepEqual([alpha[0], alpha[2]], [0, 1]);
  assert.ok(alpha[1] > 0.5 && alpha[1] < 0.51);
});

test('soft edge recovers the subject colour instead of keeping the backdrop', () => {
  // red subject on a green screen, with a ten pixel ramp between them
  const w = 200, h = 40, alpha = new Float32Array(w * h), rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = Math.min(1, Math.max(0, ((i % w) - 95) / 10));
    alpha[i] = a;
    rgba.set([200 * a, 180 * (1 - a), 0, 255], 4 * i);
  }
  const out = cutOut(rgba, alpha, w, h), edge = 4 * (20 * w + 100);
  assert.ok(rgba[edge + 1] >= 90, 'the photo has green on the edge');
  assert.ok(out[edge] > 180 && out[edge + 1] < 20, `edge is rgb(${out.slice(edge, edge + 3)})`);
  assert.equal(out[edge + 3], 128);
  const solid = 4 * (20 * w + 150);
  assert.deepEqual([...out.slice(solid, solid + 4)], [200, 0, 0, 255]);
});

test('a photo used twice is processed once, and only its fill changes', () => {
  global.figma = { mixed: Symbol('mixed') };
  const photo = { type: 'IMAGE', imageHash: 'a', scaleMode: 'CROP' }, paint = { type: 'SOLID' };
  const one = { fills: [paint, photo] }, two = { fills: [photo] }, mixed = { fills: global.figma.mixed };
  const uses = plugin.imagesIn([{ children: [one, two, mixed] }]);
  assert.deepEqual([...uses.keys()], ['a']);
  plugin.swap(uses.get('a'), 'a', 'b');
  assert.deepEqual(one.fills, [paint, { ...photo, imageHash: 'b' }]);
  delete global.figma;
});
