import test from 'node:test';
import assert from 'node:assert/strict';
import { Grid } from '../js/grid.js';

const grid = (bpm = 100) => { const g = new Grid(); g.set(10, 60 / bpm); return g; };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('an early hit waits for its line, on every grid', () => {
  near(grid().snap(10.1, 0.25, 'snare'), 10.15); // quarter beats at 100 bpm are 150 ms apart
  near(grid().snap(10.1, 0.5, 'snare'), 10.3);
  near(grid().snap(10.1, 1, 'snare'), 10.6);
  near(grid().snap(9.5, 0.25, 'snare'), 9.55); // lines before the known click count too
});
test('every hit sounds within 35 ms of a line, and waits a quarter beat at most', () => {
  for (const bpm of [60, 100, 180]) for (let t = 10; t < 11; t += 0.007) {
    const step = 15 / bpm, at = grid(bpm).snap(t, 0.25, 'snare'), off = (at - 10) / step;
    assert.ok(at >= t && at - t <= step, `${t} -> ${at}`);
    assert.ok((off - Math.floor(off + 1e-6)) * step <= 0.0351, `${t} -> ${at}`);
  }
});
test('the same piece sounds once on a line, other pieces join it', () => {
  const g = grid();
  near(g.snap(10.11, 0.25, 'snare'), 10.15);
  assert.equal(g.snap(10.14, 0.25, 'snare'), null);
  near(g.snap(10.14, 0.25, 'kick'), 10.15);
  near(g.snap(10.28, 0.25, 'snare'), 10.3);
});
test('only a player who keeps landing late is told so', () => {
  const after = ms => { const g = grid(); for (let i = 0; i < 40; i++) g.snap(10 + i * 0.3 + ms / 1000, 0.25, 'snare'); return g.late; };
  near(after(80), 0.08, 0.002);
  assert.ok(after(10) < 0.045 && after(-25) < 0.045);
});
