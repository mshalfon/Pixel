import test from 'node:test';
import assert from 'node:assert/strict';
import { handStroke, footStroke } from '../js/strokes.js';

// Feeds y(t) at a frame rate and returns the hits.
function play(detector, y, ms, fps = 30, sensitivity = 1) {
  const hits = [];
  for (let t = 0; t <= ms; t += 1000 / fps) {
    const force = detector.update(t, y(t), sensitivity);
    if (force) hits.push({ t, force });
  }
  return hits;
}
const swing = (period, height) => t => 1 - height * (1 + Math.cos(2 * Math.PI * t / period)) / 2; // starts at the top

for (const fps of [24, 30, 60]) {
  test(`steady eighth notes give one hit each at ${fps} fps`, () => {
    const hits = play(handStroke(), swing(250, 0.5), 2490, fps);
    assert.equal(hits.length, 10);
    for (const [i, h] of hits.entries()) // the stroke lands at 125 ms into each swing
      assert.ok(Math.abs(h.t - (i * 250 + 125)) <= 1000 / fps + 1, `hit ${i} at ${h.t}`);
  });
}
test('a still hand with tracking jitter is silent', () => {
  let s = 7;
  const jitter = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.04;
  assert.equal(play(handStroke(), () => 1 + jitter(), 10000).length, 0);
});
test('lowering a hand slowly is silent', () => {
  assert.equal(play(handStroke(), t => Math.min(t / 1000, 1.5), 3000).length, 0);
});
test('one long fast move down hits once, at the bottom', () => {
  const hits = play(handStroke(), t => Math.min(t / 200, 1) * 1.5, 1000);
  assert.equal(hits.length, 1);
  assert.ok(hits[0].t >= 200);
});
test('harder strokes are louder', () => {
  const soft = play(handStroke(), swing(400, 0.45), 390)[0], hard = play(handStroke(), swing(400, 1.2), 390)[0];
  assert.ok(hard.force > soft.force);
});
test('a small foot tap counts', () => {
  assert.equal(play(footStroke(), swing(400, 0.2), 1590).length, 4);
});
test('losing sight of a hand does not cause a hit', () => {
  const d = handStroke();
  d.update(0, 0); d.update(33, 0);
  assert.equal(d.update(600, 1.5), 0);
  assert.equal(d.update(633, 1.5), 0);
});
