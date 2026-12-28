// Chords: which ones a scale holds, how to finger them, and which one a hand looks like.

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], NATURAL = [0, 2, 4, 5, 7, 9, 11];
export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const SCALES = {
  major: ['Major', [0, 2, 4, 5, 7, 9, 11]],
  minor: ['Minor', [0, 2, 3, 5, 7, 8, 10]],
  harmonic: ['Harmonic minor', [0, 2, 3, 5, 7, 8, 11]],
  dorian: ['Dorian', [0, 2, 3, 5, 7, 9, 10]],
  phrygian: ['Phrygian', [0, 1, 3, 5, 7, 8, 10]],
  lydian: ['Lydian', [0, 2, 4, 6, 7, 9, 11]],
  mixolydian: ['Mixolydian', [0, 2, 4, 5, 7, 9, 10]],
};
const QUALITY = { '4,7': '', '3,7': 'm', '3,6': 'dim', '4,8': 'aug' };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

const pitchOf = name => (NATURAL[LETTERS.indexOf(name[0])] + (name[1] === '#' ? 1 : name[1] === 'b' ? 11 : 0)) % 12;

// The seven chords of a key and scale: {name, roman, root, quality, notes, voicing}.
export function chordsIn(key, scale) {
  const tonic = pitchOf(key), steps = SCALES[scale][1], first = LETTERS.indexOf(key[0]);
  return steps.map((step, i) => {
    const up = n => (steps[(i + n) % 7] - step + 12) % 12;
    const quality = QUALITY[`${up(2)},${up(4)}`];
    const root = (tonic + step) % 12;
    // Each degree takes the next letter, so that F major has Bb and not A#.
    const letter = (first + i) % 7, bend = (root - NATURAL[letter] + 18) % 12 - 6;
    const note = Math.abs(bend) > 1 ? KEYS[root] : LETTERS[letter] + ['b', '', '#'][bend + 1];
    const roman = quality === '' || quality === 'aug' ? ROMAN[i] : ROMAN[i].toLowerCase();
    return {
      name: note + quality, roman: roman + (quality === 'dim' ? '°' : quality === 'aug' ? '+' : ''),
      root, quality, notes: [root, (root + up(2)) % 12, (root + up(4)) % 12], voicing: voicing(root, quality),
    };
  });
}

// ---------- fingerings ----------
// frets: strings from low E to high E, null for a string left out.
// fingers: [finger 1-4, string 0-5, fret]; a barre is finger 1 on its lowest string.
const v = (frets, fingers, barre = false) => ({ frets, fingers, barre });
const x = null;
const OPEN = {
  '0': v([x, 3, 2, 0, 1, 0], [[3, 1, 3], [2, 2, 2], [1, 4, 1]]),
  '9': v([x, 0, 2, 2, 2, 0], [[1, 2, 2], [2, 3, 2], [3, 4, 2]]),
  '7': v([3, 2, 0, 0, 0, 3], [[2, 0, 3], [1, 1, 2], [3, 5, 3]]),
  '4': v([0, 2, 2, 1, 0, 0], [[2, 1, 2], [3, 2, 2], [1, 3, 1]]),
  '2': v([x, x, 0, 2, 3, 2], [[1, 3, 2], [3, 4, 3], [2, 5, 2]]),
  '9m': v([x, 0, 2, 2, 1, 0], [[2, 2, 2], [3, 3, 2], [1, 4, 1]]),
  '4m': v([0, 2, 2, 0, 0, 0], [[2, 1, 2], [3, 2, 2]]),
  '2m': v([x, x, 0, 2, 3, 1], [[2, 3, 2], [3, 4, 3], [1, 5, 1]]),
  '9dim': v([x, 0, 1, 2, 1, x], [[1, 2, 1], [3, 3, 2], [2, 4, 1]]),
};
function voicing(root, quality) {
  const open = OPEN[root + quality];
  if (open) return open;
  const e = (root - 4 + 12) % 12, a = (root - 9 + 12) % 12; // root on the low E or the A string
  if (quality === 'dim') return v([x, a, a + 1, a + 2, a + 1, x], [[1, 1, a], [2, 2, a + 1], [4, 3, a + 2], [3, 4, a + 1]]);
  if (quality === 'aug') {
    const f = a < 2 ? a + 12 : a;
    return v([x, f, f - 1, f - 2, f - 2, x], [[4, 1, f], [3, 2, f - 1], [1, 3, f - 2], [2, 4, f - 2]].filter(q => q[2]));
  }
  if (e < a) {
    return quality === ''
      ? v([e, e + 2, e + 2, e + 1, e, e], [[1, 0, e], [3, 1, e + 2], [4, 2, e + 2], [2, 3, e + 1]], true)
      : v([e, e + 2, e + 2, e, e, e], [[1, 0, e], [3, 1, e + 2], [4, 2, e + 2]], true);
  }
  return quality === ''
    ? v([x, a, a + 2, a + 2, a + 2, a], [[1, 1, a], [2, 2, a + 2], [3, 3, a + 2], [4, 4, a + 2]], true)
    : v([x, a, a + 2, a + 2, a + 1, a], [[1, 1, a], [3, 2, a + 2], [4, 3, a + 2], [2, 4, a + 1]], true);
}
const TUNING = [40, 45, 50, 55, 59, 64];
export const pitches = voicing => voicing.frets.map((f, s) => f === null ? null : TUNING[s] + f);

// ---------- reading a hand ----------
// A hand is described along the neck (toward the headstock) and across it (from the
// low string to the high one), in centimetres, so that it can be laid on a fretboard:
//   tips      [along, across] of the index, middle, ring and little fingertips
//   straight  how stretched each of those fingers is, 1 being a straight line
//   neck      how far the hand is from the guitar's body, in shoulder widths

const NECK = 65, STRING = 0.85; // a full size guitar: string length, string spacing
export const alongNeck = fret => NECK * 2 ** (-fret / 12); // from the bridge

const TIPS = [8, 12, 16, 20];
// world: 21 hand landmarks in metres. along, across: unit vectors in the picture.
export function describe(world, along, across, neck) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return {
    tips: TIPS.map(i => [along, across].map(d => (world[i].x * d.x + world[i].y * d.y) * 100)),
    straight: TIPS.map(i => dist(world[i], world[i - 3]) /
      (dist(world[i], world[i - 1]) + dist(world[i - 1], world[i - 2]) + dist(world[i - 2], world[i - 3]))),
    neck,
  };
}

const sq = n => n * n;

// How badly a hand fits the standard fingering of a chord.
function misfitShape(hand, { fingers, barre }) {
  const at = fingers.map(([finger, string, fret]) => ({
    seen: hand.tips[finger - 1], want: [alongNeck(fret - 0.4), string * STRING],
  }));
  let sum = 0;
  for (const d of [0, 1]) { // only the shape counts, not where the hand is
    const shift = at.reduce((s, q) => s + q.seen[d] - q.want[d], 0) / at.length;
    for (const q of at) sum += sq(q.seen[d] - q.want[d] - shift);
  }
  const nearest = Math.min(...fingers.map(f => f[2]));
  return sum / Math.max(1, at.length - 1)
    + (4 - at.length) * 0.5 // fewer fingers fit more easily
    + sq((hand.straight[0] - (barre ? 0.98 : 0.82)) / 0.13)
    + sq((hand.neck - (alongNeck(nearest) / 36 * 0.85 - 0.25)) / 0.4);
}

// How badly it fits a shape this player has taught.
function misfitTaught(hand, taught) {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    sum += (sq(hand.tips[i][0] - taught.tips[i][0]) + sq(hand.tips[i][1] - taught.tips[i][1])) / 2;
    sum += sq((hand.straight[i] - taught.straight[i]) / 0.12) / 4;
  }
  return sum + sq((hand.neck - taught.neck) / 0.25);
}

// The likelihood of each chord, adding up to 1. taught maps chord names to hands.
export function guess(hand, chords, taught = {}) {
  const misfit = chords.map(c => taught[c.name] ? misfitTaught(hand, taught[c.name]) : misfitShape(hand, c.voicing));
  const best = Math.min(...misfit);
  const weight = misfit.map(m => Math.exp((best - m) / 2));
  const total = weight.reduce((a, b) => a + b);
  return weight.map(w => w / total);
}

export function average(hands) {
  const mean = pick => hands.reduce((s, h) => s + pick(h), 0) / hands.length;
  return {
    tips: [0, 1, 2, 3].map(i => [mean(h => h.tips[i][0]), mean(h => h.tips[i][1])]),
    straight: [0, 1, 2, 3].map(i => mean(h => h.straight[i])),
    neck: mean(h => h.neck),
  };
}
