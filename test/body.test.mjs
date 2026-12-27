import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, typical, follow, crossing, zoneAt } from '../js/body.js';

const frame = { w: 960, h: 720 };
// A person facing the camera. size: pixels per metre; turn: radians away from it.
function person({ x = 480, y = 200, size = 300, shoulders = 0.36, torso = 0.5, arm = 0.52, turn = 0 }) {
  const w = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  const set = (i, side, down) => { w[i] = { x: side * Math.cos(turn), y: down - torso, z: side * Math.sin(turn) }; };
  const s = shoulders / 2;
  for (const [k, side] of [[0, -s], [1, s]]) {
    set(11 + k, side, 0); set(13 + k, side, arm / 2); set(15 + k, side, arm);
    set(23 + k, side * 0.7, torso); set(27 + k, side, torso + 0.8); set(31 + k, side, torso + 0.85);
  }
  return [w.map(q => ({ x: x + q.x * size, y: y + (q.y + torso) * size, v: 1 })), w, frame.h];
}
const near = (a, b, tolerance) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not near ${b}`);

test('the zones meet at the chest', () => {
  const c = crossing(measure(...person({})), frame);
  near(c.x, 480, 1);
  near(c.y, 275, 1); // half way from the shoulders at 200 to the hips at 350
});
test('no zone becomes small when the player stands at the edge or very near', () => {
  for (const who of [{ x: 60 }, { x: 900 }, { y: 20 }, { y: 420, size: 620 }]) {
    const c = crossing(measure(...person(who)), frame);
    assert.ok(c.x >= frame.w * 0.3 && c.x <= frame.w * 0.7 && c.y >= frame.h * 0.3 && c.y <= frame.h * 0.62);
  }
});
test('every point belongs to the zone it is in', () => {
  const c = { x: 100, y: 100 };
  assert.deepEqual([[50, 50], [150, 50], [50, 150], [150, 150]].map(([x, y]) => zoneAt(c, x, y)), [0, 1, 2, 3]);
});
test('turning a little does not change the measured size', () => {
  near(measure(...person({ turn: 0.7 })).unit, measure(...person({})).unit, 1);
});
test('the zones ignore swaying, and catch up with a player who walks', () => {
  const at = measure(...person({}));
  near(follow(at, measure(...person({ x: 490 })), 0.2).x, at.x, 1);
  let b = at;
  for (let i = 0; i < 90; i++) b = follow(b, measure(...person({ x: 700 })), 1 / 30);
  near(b.x, 700, 0.16 * at.unit);
});
test('one bad measurement is outvoted', () => {
  const good = measure(...person({}));
  near(typical([good, { ...good, unit: 900 }, good]).unit, good.unit, 0.01);
});
