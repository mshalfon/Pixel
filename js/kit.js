// The drum kit: where each piece sits, and how it sounds.

// Sizes are those of real drums, in shoulder widths (about 36 cm): a 14 inch snare
// is one shoulder width across. Places are where a drummer sets them up:
//   up     height on the torso, 0 at the shoulders and 1 at the hips
//   side   distance from the middle of the body, plus
//   reach  this share of the player's arm length
// Left is minus, as in the mirrored picture. body.js turns this into pixels.
export const PIECES = [
  { id: 'kick',  name: 'Kick',      key: ' ', rx: 0.76, ry: 0.74, kind: 'kick' }, // 22 inch
  { id: 'crash', name: 'Crash',     key: 'y', up: -0.22, side: -0.5,  reach: -0.42, rx: 0.56, ry: 0.15, kind: 'cymbal' }, // 16
  { id: 'ride',  name: 'Ride',      key: 'l', up: 0.12,  side: 0.5,   reach: 0.66,  rx: 0.68, ry: 0.18, kind: 'cymbal' }, // 20
  { id: 'tom1',  name: 'High tom',  key: 'u', up: 0.56,  side: -0.44, reach: 0,     rx: 0.42, ry: 0.15, depth: 0.34, kind: 'drum' }, // 12
  { id: 'tom2',  name: 'Mid tom',   key: 'i', up: 0.56,  side: 0.47,  reach: 0,     rx: 0.46, ry: 0.16, depth: 0.38, kind: 'drum' }, // 13
  { id: 'hat',   name: 'Hi-hat',    key: 'j', up: 0.74,  side: -0.5,  reach: -0.62, rx: 0.48, ry: 0.13, kind: 'cymbal' }, // 14
  { id: 'snare', name: 'Snare',     key: 'f', up: 1.08,  side: -0.38, reach: 0,     rx: 0.5,  ry: 0.18, depth: 0.2, kind: 'drum' }, // 14
  { id: 'floor', name: 'Floor tom', key: 'k', up: 1.1,   side: 0.5,   reach: 0.42,  rx: 0.56, ry: 0.2,  depth: 0.58, kind: 'drum' }, // 16
];

// Which piece a stick tip at (x, y) is aiming at. pieces carry cx, cy, prx, pry in pixels.
export function pieceAt(pieces, x, y) {
  let best = null, bestD = 1.75;
  for (const p of pieces) {
    if (p.kind === 'kick') continue;
    // Tracking is less certain vertically, so the target is taller than the drawing.
    const d = Math.hypot((x - p.cx) / p.prx, (y - p.cy) / (p.prx * 0.75));
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

const RATE = 44100;

async function render(seconds, build) {
  const c = new OfflineAudioContext(1, Math.ceil(RATE * seconds), RATE);
  const noiseBuf = c.createBuffer(1, c.length, RATE);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  const env = (level, decay, attack = 0.001) => {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, 0);
    g.gain.exponentialRampToValueAtTime(level, attack);
    g.gain.exponentialRampToValueAtTime(0.0001, attack + decay);
    return g;
  };
  const chain = (...nodes) => {
    nodes.reduce((a, b) => (a.connect(b), b)).connect(c.destination);
  };
  const filter = (type, frequency, Q = 0.7) => new BiquadFilterNode(c, { type, frequency, Q });
  const tone = (from, to, drop, level, decay, type = 'sine') => {
    const o = new OscillatorNode(c, { type, frequency: from });
    o.frequency.setValueAtTime(from, 0);
    o.frequency.exponentialRampToValueAtTime(to, drop);
    chain(o, env(level, decay));
    o.start();
  };
  const noise = (level, decay, filters, attack) => {
    const n = new AudioBufferSourceNode(c, { buffer: noiseBuf });
    chain(n, ...filters, env(level, decay, attack));
    n.start();
  };
  // Clashing square waves give cymbals their metal.
  const metal = (freqs, level, decay, filters) => {
    const mix = new GainNode(c, { gain: 1 / freqs.length });
    for (const frequency of freqs) {
      const o = new OscillatorNode(c, { type: 'square', frequency });
      o.connect(mix);
      o.start();
    }
    chain(mix, ...filters, env(level, decay));
  };
  build({ tone, noise, metal, filter });

  const buf = await c.startRendering();
  const out = buf.getChannelData(0);
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak;
  return buf;
}

const CRASH = [263, 401, 587, 733, 1049, 1381, 1733, 2217];

// The drum machine is synthesised.
const MACHINE = {
  kick: [1.1, s => { s.tone(130, 42, 0.06, 1, 0.95); s.noise(0.2, 0.01, [s.filter('highpass', 1000)]); }],
  snare: [0.4, s => { s.tone(240, 180, 0.02, 0.6, 0.12); s.noise(0.7, 0.18, [s.filter('highpass', 2500)]); }],
  tom1: [0.6, s => s.tone(330, 210, 0.15, 1, 0.4)],
  tom2: [0.7, s => s.tone(250, 150, 0.18, 1, 0.5)],
  floor: [0.9, s => s.tone(170, 95, 0.2, 1, 0.7)],
  hat: [0.1, s => s.metal([205, 304, 370, 523, 540, 800], 1, 0.05, [s.filter('bandpass', 10000), s.filter('highpass', 7000)])],
  hatOpen: [0.6, s => s.metal([205, 304, 370, 523, 540, 800], 1, 0.45, [s.filter('bandpass', 10000), s.filter('highpass', 7000)])],
  pedal: [0.06, s => s.noise(0.5, 0.03, [s.filter('highpass', 6000)])],
  crash: [1.8, s => { s.metal(CRASH, 0.6, 1.4, [s.filter('highpass', 6000)]); s.noise(0.6, 1.4, [s.filter('highpass', 6500)]); }],
  ride: [0.5, s => { s.tone(562, 560, 0.1, 0.6, 0.3, 'square'); s.tone(845, 842, 0.1, 0.6, 0.3, 'square'); }],
};

// The real drums are recordings: how many loudness levels each piece has. Every
// level has two takes, so that repeated hits do not sound identical.
const RECORDED = { kick: 3, snare: 3, tom1: 3, floor: 3, hat: 3, hatOpen: 2, pedal: 1, crash: 3, ride: 3 };
const TAKES = 2;

// Starts as soon as the page opens, so the drums are ready for the first click.
const recordings = Object.fromEntries(Object.entries(RECORDED).map(([id, levels]) => [id,
  Array.from({ length: levels }, (_, l) => Array.from({ length: TAKES }, async (_, t) => {
    const res = await fetch(new URL(`../sounds/${id}-${l + 1}-${t + 1}.wav`, import.meta.url));
    if (!res.ok) throw new Error(`Drum sound ${id}: HTTP ${res.status}`);
    return res.arrayBuffer();
  }))]));
for (const file of Object.values(recordings).flat(2)) file.catch(() => {}); // reported when played

const LEVEL = { kick: 1, snare: 0.8, tom1: 0.75, tom2: 0.8, floor: 0.9, hat: 0.35, hatOpen: 0.35, pedal: 0.25, crash: 0.5, ride: 0.35 };
const PAN = { crash: -0.5, hat: -0.45, hatOpen: -0.45, pedal: -0.45, snare: -0.1, tom1: -0.25, tom2: 0.2, floor: 0.45, ride: 0.5, kick: 0 };

export class DrumSound {
  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    const limiter = new DynamicsCompressorNode(this.ctx, { threshold: -10, ratio: 6, attack: 0.002, release: 0.12 });
    this.master.connect(limiter).connect(this.ctx.destination);
    // A short synthetic room, so the drums sound like one kit.
    const len = Math.round(this.ctx.sampleRate * 0.7);
    const room = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = room.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
    }
    const reverb = new ConvolverNode(this.ctx, { buffer: room });
    this.send = new GainNode(this.ctx, { gain: 0.14 });
    this.send.connect(reverb).connect(this.master);
    // samples[kit][piece][loudness level][take]
    this.samples = { studio: {}, machine: {} };
    const { studio, machine } = this.samples;
    this.ready = Promise.all([
      ...Object.entries(recordings).map(async ([id, levels]) => {
        studio[id] = await Promise.all(levels.map(takes => Promise.all(
          takes.map(async file => this.ctx.decodeAudioData((await file).slice(0))))));
      }),
      ...Object.entries(MACHINE).map(async ([id, [sec, build]]) => { machine[id] = [[await render(sec, build)]]; }),
    ]);
    this.kit = 'studio';
  }

  set volume(v) { this.master.gain.value = v; }

  play(id, loudness = 0.8, mirrored = false) {
    const real = this.kit === 'studio';
    // There is no recorded mid tom: it is the high tom tuned down.
    const tuneDown = real && id === 'tom2';
    const levels = this.samples[this.kit][tuneDown ? 'tom1' : id];
    if (!levels) return;
    const takes = levels[Math.min(levels.length - 1, Math.floor(loudness * levels.length))];
    this.take = (this.take ?? 0) + 1;
    const buffer = takes[this.take % takes.length];
    const { ctx } = this;
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: (tuneDown ? 0.8 : 1) * (0.99 + Math.random() * 0.02) });
    const gain = new GainNode(ctx, { gain: LEVEL[id] * loudness ** 1.4 });
    // Softer hits are duller. The recordings have that already.
    const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: real ? 20000 : 2500 + 17000 * loudness });
    const pan = new StereoPannerNode(ctx, { pan: PAN[id] * (mirrored ? -1 : 1) });
    src.connect(tone).connect(gain).connect(pan);
    pan.connect(this.master);
    pan.connect(this.send);
    if (id === 'hat' || id === 'hatOpen' || id === 'pedal') {
      this.openHat?.gain.setTargetAtTime(0, ctx.currentTime, 0.015); // cymbals close
      this.openHat = id === 'hatOpen' ? gain : null;
    }
    src.start();
  }

  click(time, accent) {
    const o = new OscillatorNode(this.ctx, { type: 'triangle', frequency: accent ? 1760 : 1175 });
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.3, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    o.connect(g).connect(this.master);
    o.start(time);
    o.stop(time + 0.06);
  }
}
