import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, SCALES, chordsIn, pitches, alongNeck, guess } from '../js/chords.js';

const names = (key, scale) => chordsIn(key, scale).map(c => c.name).join(' ');
test('scales hold the right chords, spelled the usual way', () => {
  assert.equal(names('G', 'major'), 'G Am Bm C D Em F#dim');
  assert.equal(names('F', 'major'), 'F Gm Am Bb C Dm Edim');
  assert.equal(names('A', 'minor'), 'Am Bdim C Dm Em F G');
  assert.equal(names('A', 'harmonic'), 'Am Bdim Caug Dm E F G#dim');
  assert.equal(chordsIn('C', 'major').map(c => c.roman).join(' '), 'I ii iii IV V vi vii°');
});
test('every fingering in every key sounds its own chord, and can be played', () => {
  for (const key of KEYS) for (const scale of Object.keys(SCALES)) for (const c of chordsIn(key, scale)) {
    const label = `${key} ${scale} ${c.name} ${c.voicing.frets}`;
    const notes = pitches(c.voicing).filter(n => n !== null);
    assert.deepEqual([...new Set(notes.map(n => n % 12))].sort(), [...c.notes].sort(), label);
    assert.equal(notes[0] % 12, c.root, label); // root in the bass
    const held = c.voicing.fingers.map(f => f[2]);
    assert.ok(Math.max(...held) - Math.min(...held) <= 3, label);
    for (const [, s, f] of c.voicing.fingers) assert.equal(c.voicing.frets[s], f, label);
  }
});

let seed = 5;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const noise = size => size * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
// A hand holding a chord as the book says, seen with an error of `error` cm.
function hold({ voicing }, error) {
  const first = Math.min(...voicing.fingers.map(f => f[2]));
  const tips = [0, 1, 2, 3].map(i => [alongNeck(first + i * 0.7), 2.5 + noise(1)]); // idle fingers hover
  for (const [finger, string, fret] of voicing.fingers) tips[finger - 1] = [alongNeck(fret - 0.4), string * 0.85];
  return {
    tips: tips.map(([a, b]) => [a - 40 + noise(error), b + noise(error)]),
    straight: [0, 1, 2, 3].map(i => (i === 0 && voicing.barre ? 0.98 : 0.82) + noise(0.05)),
    neck: alongNeck(first) / 36 * 0.85 - 0.25 + noise(0.15),
  };
}
function score(error, taught) {
  let right = 0, all = 0;
  for (const key of ['C', 'G', 'D', 'A', 'E']) {
    const chords = chordsIn(key, 'major');
    const known = taught ? Object.fromEntries(chords.map(c => [c.name, hold(c, 0.1)])) : {};
    for (let n = 0; n < 40; n++) for (const [i, c] of chords.entries()) {
      const p = guess(hold(c, error), chords, known);
      right += p.indexOf(Math.max(...p)) === i;
      all++;
    }
  }
  return right / all;
}
test('book fingerings are recognised when the hand is seen clearly', () => {
  const s = [0.2, 0.5, 0.8].map(e => score(e, false));
  console.log('book shapes, error 0.2/0.5/0.8 cm:', s.map(n => n.toFixed(2)).join(' '));
  assert.ok(s[0] > 0.9 && s[1] > 0.7);
});
test('likelihoods add up to one', () => {
  const chords = chordsIn('C', 'major'), p = guess(hold(chords[0], 0.2), chords);
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-9);
});
test('taught shapes are told apart, whatever they are', () => {
  // Seven different hands that have nothing to do with real fingerings.
  const chords = chordsIn('G', 'major');
  const hands = chords.map(() => ({ tips: [0, 1, 2, 3].map(() => [noise(2.5), noise(2.5)]), straight: [0, 1, 2, 3].map(() => 0.6 + random() * 0.4), neck: 1 }));
  const taught = Object.fromEntries(chords.map((c, i) => [c.name, hands[i]]));
  let right = 0;
  for (let n = 0; n < 50; n++) hands.forEach((h, i) => {
    const seen = { tips: h.tips.map(q => q.map(k => k + noise(0.6))), straight: h.straight.map(k => k + noise(0.05)), neck: 1 + noise(0.1) };
    const p = guess(seen, chords, taught);
    right += p.indexOf(Math.max(...p)) === i;
  });
  assert.ok(right / 350 > 0.95, `${right} of 350`);
});
