import test from 'node:test';
import assert from 'node:assert/strict';
import { Grid, timing } from '../js/grid.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const grid = (bpm = 100) => { const g = new Grid(); g.set(10, 60 / bpm); return g; };

// Plays hits meant for given moments, seen `delay` later; returns what sounds.
function session(g, meant, { delay = 0.12, measured = delay, part = 0.25, until = 0, lifted = () => true, piece = 'snare' } = {}) {
  const out = [], queue = [...meant];
  for (let t = 10; t < Math.max(until, meant.at(-1) + 0.5); t += 0.008) {
    while (queue.length && queue[0] + delay <= t) {
      queue.shift();
      const when = g.hit(t, part, piece, measured, true);
      if (when !== null) out.push(when);
    }
    for (const a of g.ahead(t, part, measured, lifted)) out.push(a.when);
  }
  return out;
}
const every = (gap, n, jitter = 0) => Array.from({ length: n }, (_, i) => 10.6 + i * gap + jitter * Math.sin(i * 7));

test('a late hit is never pushed to the next line', () => {
  for (const late of [0.02, 0.06, 0.1, 0.14, 0.2, 0.28]) near(grid().hit(10.6 + late, 0.25, 'snare', late, true), 10.6 + late);
});
test('a hit seen before its line waits for it', () => near(grid().hit(10.58, 0.25, 'snare', 0.01, true), 10.6));
test('steady hits sound on the line from the fourth on, once each', () => {
  for (const [gap, delay] of [[0.6, 0.12], [0.6, 0.25], [0.3, 0.12], [0.3, 0.2], [0.15, 0.1], [1.2, 0.15]]) {
    // This player's hand never drops, so one more may follow the last hit, or two in a roll
    // so fast that the second is due before the first is missed.
    const all = session(grid(), every(gap, 12, 0.015), { delay }), sounds = all.filter(s => s < 10.6 + 11.5 * gap);
    assert.ok(all.length <= (gap < 0.2 ? 14 : 13), `gap ${gap}, delay ${delay}: ${all.map(s => ((s - 10.6) / gap).toFixed(2))}`);
    assert.equal(sounds.length, 12, `gap ${gap}, delay ${delay}: ${sounds.length} sounds`);
    sounds.slice(4).forEach((s, i) => near(s, 10.6 + (i + 4) * gap, 0.016));
  }
});
test('nothing sounds after the player stops with the hand down', () => {
  const last = 10.6 + 7 * 0.6;
  let now = 0;
  const g = grid(), ahead = g.ahead.bind(g);
  g.ahead = (t, ...rest) => { now = t; return ahead(t, ...rest); };
  assert.equal(session(g, every(0.6, 8), { until: 20, lifted: () => now < last + 0.1 }).length, 8);
});
test('at most one extra hit if the hand stays up', () => {
  assert.equal(session(grid(), every(0.6, 8), { until: 20 }).length, 9);
});
test('uneven hits are never guessed', () => {
  const meant = [10.6, 10.9, 11.5, 11.65, 12.4, 12.7, 13.6];
  assert.equal(session(grid(), meant, { until: 16 }).length, meant.length);
});
test('the player’s habit is learned while playing', () => {
  const g = grid();
  session(g, every(0.6, 40), { delay: 0.16, measured: 0.11 });
  near(g.habit, 0.05, 0.012);
});
test('timing is found from hits on every click', () => {
  for (const delay of [-0.04, 0.05, 0.15, 0.3]) for (const bpm of [70, 100, 140]) {
    const L = 60 / bpm, hits = Array.from({ length: 8 }, (_, i) => 10 + i * L + delay + 0.02 * Math.sin(i * 5));
    const r = timing(hits, 10 + 20 * L, L);
    near(r.delay, delay, 0.012);
    assert.ok(r.spread < 0.025);
  }
  assert.ok(timing([10, 10.21, 10.47, 10.9, 11.13, 11.7, 12.05, 12.31], 10, 0.6).spread > 0.06);
});
