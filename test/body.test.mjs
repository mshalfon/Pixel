import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECES, pieceAt } from '../js/kit.js';
import { measure, typical, follow, nobody, arrange } from '../js/body.js';

const frame = { w: 960, h: 720 };
const kit = (body, flip, f = frame) => {
  const pieces = PIECES.map(p => ({ ...p }));
  arrange(pieces, body, f, flip);
  return Object.assign(pieces, Object.fromEntries(pieces.map(p => [p.id, p])));
};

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

test('drums sit at the matching height on the body', () => {
  const k = kit(measure(...person({})));
  const shoulders = 200, hips = 200 + 150;
  near(k.snare.cy, hips, 20);
  near(k.floor.cy, hips, 20);
  for (const tom of [k.tom1, k.tom2]) assert.ok(tom.cy > shoulders + 50 && tom.cy < hips - 50);
  assert.ok(k.crash.cy < shoulders);
  assert.ok(k.hat.cy > k.tom1.cy && k.hat.cy < k.snare.cy);
  near(k.snare.prx * 2, 0.36 * 300, 3); // a 14 inch drum is as wide as the shoulders
});
test('a player twice as near gets a kit twice as big', () => {
  const far = kit(measure(...person({ size: 150 }))), close = kit(measure(...person({ size: 300 })));
  for (const [i, p] of far.entries()) near(close[i].prx, p.prx * 2, 0.5);
  near(close.snare.cy - 200, (far.snare.cy - 200) * 2, 1);
});
test('longer arms move the side pieces out, a longer torso moves the snare down', () => {
  const a = kit(measure(...person({}))), b = kit(measure(...person({ arm: 0.62 }))), c = kit(measure(...person({ torso: 0.6 })));
  assert.ok(b.hat.cx < a.hat.cx && b.ride.cx > a.ride.cx);
  near(b.snare.cx, a.snare.cx, 0.5);
  assert.ok(c.snare.cy > a.snare.cy + 20);
});
test('turning a little does not shrink the kit', () => {
  near(measure(...person({ turn: 0.7 })).unit, measure(...person({})).unit, 1);
});
test('with the hips out of the picture the drums stay in it, in order', () => {
  const [p, w] = person({ y: 420, size: 620 });
  const k = kit(measure(p, w, frame.h));
  for (const q of k) assert.ok(q.cy + q.pry <= frame.h && q.cy >= 0, q.id);
  assert.ok(k.tom1.cy < k.hat.cy && k.hat.cy < k.snare.cy);
});
test('left-handed is the mirror image', () => {
  const body = { ...measure(...person({})), x: 480, feetX: null }, r = kit(body), l = kit(body, -1);
  for (const [i, p] of r.entries()) near(p.cx - 480, 480 - l[i].cx, 0.01);
});
test('the kit ignores swaying, and catches up with a player who walks', () => {
  const at = measure(...person({}));
  const sway = follow(at, measure(...person({ x: 490 })), 0.2);
  near(sway.x, at.x, 1);
  let b = at;
  for (let i = 0; i < 90; i++) b = follow(b, measure(...person({ x: 700 })), 1 / 30);
  near(b.x, 700, 0.16 * at.unit);
});
test('one bad measurement is outvoted', () => {
  const good = measure(...person({}));
  near(typical([good, { ...good, unit: 900, floor: null }, good]).unit, good.unit, 0.01);
});
test('each piece is the target at its own centre, the kick never is', () => {
  for (const pieces of [kit(nobody(1280, 720), 1, { w: 1280, h: 720 }), kit(measure(...person({})))]) {
    for (const p of pieces) if (p.kind !== 'kick') assert.equal(pieceAt(pieces, p.cx, p.cy).id, p.id);
    assert.notEqual(pieceAt(pieces, pieces.kick.cx, pieces.kick.cy)?.id, 'kick');
    assert.equal(pieceAt(pieces, 9999, 9999), null);
  }
});
