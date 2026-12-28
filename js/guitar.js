// Guitar mode: the hand on the neck picks a chord, the other hand strums it.
import { KEYS, SCALES, chordsIn, pitches, describe, guess, average, alongNeck } from './chords.js';
import { StrokeDetector } from './strokes.js';

const $ = id => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- sound ----------
const RECORDED = {
  nylon: [40, 43, 47, 50, 53, 56, 59, 62, 65, 69, 73],
  electric: [36, 41, 45, 48, 52, 55, 59, 64, 67, 71, 74],
};
const files = {};
function download() { // only once the guitar is wanted
  for (const [name, notes] of Object.entries(RECORDED)) files[name] ??= notes.map(async note => {
    const res = await fetch(new URL(`../sounds/${name}-${note}.wav`, import.meta.url));
    if (!res.ok) throw new Error(`Guitar sound: HTTP ${res.status}`);
    return res.arrayBuffer();
  });
}

class GuitarSound {
  constructor(drums) { // shares the drums' output and room
    const { ctx, master, send } = drums;
    this.ctx = ctx;
    this.clean = new GainNode(ctx, { gain: 0.8 });
    this.clean.connect(master);
    this.clean.connect(send);
    // An overdriven amplifier, and the loudspeaker that takes the fizz off it.
    this.drive = new GainNode(ctx, { gain: 5 });
    const tube = new WaveShaperNode(ctx, { oversample: '2x', curve: Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 3)) });
    const cut = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 });
    const speaker = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4200 });
    const out = new GainNode(ctx, { gain: 0.32 });
    this.drive.connect(cut).connect(tube).connect(speaker).connect(out).connect(master);
    out.connect(send);
    this.strings = Array(6).fill(null);
    this.samples = {};
    this.ready = Promise.all(Object.entries(files).map(async ([name, list]) => {
      this.samples[name] = await Promise.all(list.map(async f => ctx.decodeAudioData((await f).slice(0))));
    }));
  }

  strum(voicing, down, force, tone) {
    const name = tone === 'nylon' ? 'nylon' : 'electric', samples = this.samples[name];
    if (!samples) return;
    const { ctx } = this, start = ctx.currentTime;
    this.mute();
    let sounding = pitches(voicing).map((note, string) => ({ note, string })).filter(q => q.note !== null);
    if (!down) sounding = sounding.reverse().slice(0, 5); // an upstroke rarely reaches the lowest string
    const gap = 0.006 + 0.014 * (1 - force); // a fast strum crosses the strings faster
    sounding.forEach(({ note, string }, i) => {
      const nearest = RECORDED[name].reduce((a, b, k, all) => Math.abs(b - note) < Math.abs(all[a] - note) ? k : a, 0);
      const src = new AudioBufferSourceNode(ctx, { buffer: samples[nearest], playbackRate: 2 ** ((note - RECORDED[name][nearest]) / 12) });
      const soft = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500 + 9000 * force });
      const gain = new GainNode(ctx, { gain: (down ? 0.55 : 0.45) * force ** 1.2 * (0.92 + Math.random() * 0.16) });
      src.connect(soft).connect(gain).connect(tone === 'drive' ? this.drive : this.clean);
      src.start(start + i * gap);
      this.strings[string] = { src, gain };
    });
  }

  mute() {
    const t = this.ctx.currentTime;
    this.strings.forEach((s, i) => {
      if (!s) return;
      s.gain.gain.setTargetAtTime(0, t, 0.012);
      s.src.stop(t + 0.1);
      this.strings[i] = null;
    });
  }
}

// ---------- settings ----------
for (const k of KEYS) $('key').add(new Option(k, k));
for (const [id, [name]] of Object.entries(SCALES)) $('scale').add(new Option(name, id));
$('key').value = 'G';

const TAUGHT = 'air-drums-chords';
let taught = {};
try { taught = JSON.parse(localStorage.getItem(TAUGHT) || '{}'); } catch { /* start without */ }
function keepTaught() {
  try { localStorage.setItem(TAUGHT, JSON.stringify(taught)); } catch { /* lasts until the page closes */ }
  $('forget').hidden = !Object.keys(taught).length;
}

// ---------- playing ----------
const strumStroke = () => new StrokeDetector({ minSpeed: 1.5, minTravel: 0.12, fullSpeed: 7, deadTime: 80 });

export class Guitar {
  constructor() {
    this.down = strumStroke();
    this.up = strumStroke();
    this.likely = Array(7).fill(0);
    this.current = 0;
    this.last = { at: -1e9, down: true, force: 0 };
    this.strums = 0;
    this.lesson = null;
    this.setChords();
    keepTaught();
  }

  setChords() {
    const id = $('key').value + $('scale').value;
    if (id === this.id) return;
    this.id = id;
    this.chords = chordsIn($('key').value, $('scale').value);
    this.current = 0;
    this.likely.fill(0);
    this.lesson = null;
  }

  async prepare(drums) {
    download();
    this.sound ??= new GuitarSound(drums);
    await this.sound.ready;
  }

  reset() {
    this.down.reset();
    this.up.reset();
    this.seenAt = null;
    this.neck = null;
  }

  // Which wrist is where. A right-handed player strums with the right hand.
  get sides() { return $('lefty').checked ? { fret: [16, 20], strum: [15, 19] } : { fret: [15, 19], strum: [16, 20] }; }

  // p: body landmarks in picture pixels, mirrored.
  move(p, body, t, seen) {
    const { fret, strum } = this.sides, { unit } = body;
    this.unit = unit;
    // The bridge lies in front of the belly, a little toward the strumming hand.
    const out = $('lefty').checked ? -1 : 1;
    this.bridge = { x: body.x + 0.3 * unit * out, y: body.y + 0.85 * body.torso * unit };

    const hand = p[fret[1]].v > seen ? { x: (p[fret[0]].x + p[fret[1]].x) / 2, y: (p[fret[0]].y + p[fret[1]].y) / 2 } : null;
    if (hand) {
      const dx = hand.x - this.bridge.x, dy = hand.y - this.bridge.y, long = Math.hypot(dx, dy) || 1;
      const k = this.neck ? 0.35 : 1, before = this.neck ?? { x: dx / long, y: dy / long, far: long / unit };
      const x = before.x + (dx / long - before.x) * k, y = before.y + (dy / long - before.y) * k, n = Math.hypot(x, y) || 1;
      this.neck = { x: x / n, y: y / n, far: before.far + (long / unit - before.far) * k };
      this.neckAt = t;
      if ($('chordby').value === 'place') this.byPlace();
    } else if (t - (this.neckAt ?? 0) > 1500) this.neck = null;

    const w = p[strum[0]], i = p[strum[1]];
    this.strumming = null;
    if (w.v > seen) {
      const y = ((w.y + i.y) / 2 - body.y) / unit;
      const down = this.down.update(t, y, +$('sens').value), up = this.up.update(t, -y, +$('sens').value);
      if (y > 0.1 && y < body.torso + 1.1) { // near the strings
        this.strumming = { x: (w.x + i.x) / 2, y: (w.y + i.y) / 2 };
        if (down) this.strum(true, down); else if (up) this.strum(false, up);
      }
    } else { this.down.reset(); this.up.reset(); }

    if (this.lesson) this.teach(t);
    return { hand: !!hand, strum: !!this.strumming };
  }

  // The square of the picture that holds the hand on the neck, to look at closely.
  crop(p, unit, seen) {
    const [wrist, knuckle] = this.sides.fret.map(i => p[i]);
    if (wrist.v < seen) return null;
    return { x: wrist.x + (knuckle.x - wrist.x) * 0.9, y: wrist.y + (knuckle.y - wrist.y) * 0.9, size: unit * 1.15 };
  }

  // world: 21 hand landmarks in metres, mirrored, or null when no hand was found.
  fingers(world, t) {
    if (!world || !this.neck) { this.hand = null; return; }
    const along = { x: this.neck.x, y: this.neck.y };
    const across = along.x < 0 ? { x: along.y, y: -along.x } : { x: -along.y, y: along.x }; // always downward
    this.hand = { ...describe(world, along, across, this.neck.far), t };
    if ($('chordby').value !== 'shape' || this.lesson) return;
    const now = guess(this.hand, this.chords, taught);
    // Follow quickly, but do not jump at a single odd picture.
    const k = this.seenAt ? 1 - Math.exp(-(t - this.seenAt) / 110) : 1;
    this.seenAt = t;
    this.likely = this.likely.map((l, i) => l + (now[i] - l) * k);
    const best = this.likely.indexOf(Math.max(...this.likely));
    if (this.likely[best] > this.likely[this.current] + 0.08) this.current = best;
  }

  // The other way to choose: seven places along the neck, the first at the far end.
  byPlace() {
    const place = clamp((FAR - this.neck.far) / (FAR - NEAR) * 7, 0, 6.99);
    if (Math.abs(place - (this.current + 0.5)) > 0.7) this.current = Math.floor(place); // no flicker at the borders
    this.likely = this.likely.map((_, i) => i === this.current ? 1 : 0);
  }

  strum(down = true, force = 0.75) {
    if (this.lesson) return;
    this.sound?.strum(this.chords[this.current].voicing, down, force, $('tone').value);
    this.last = { at: performance.now(), down, force };
    this.strums++;
  }

  // ---------- lessons ----------
  startLesson() {
    $('chordby').value = 'shape';
    this.lesson = { i: 0, from: null, hands: [] };
  }
  teach(t) {
    const l = this.lesson, READY = 2500, HOLD = 1500;
    l.from ??= t;
    if (t - l.from < READY) { l.wait = Math.ceil((READY - (t - l.from)) / 1000); return; }
    l.wait = 0;
    if (this.hand && this.hand.t !== l.seen && t - this.hand.t < 400) { l.hands.push(this.hand); l.seen = this.hand.t; }
    // Time counts only while the hand is seen.
    l.done = Math.min(l.hands.length / 6, (t - l.from - READY) / HOLD, 1);
    if (l.done < 1) return;
    taught[this.chords[l.i].name] = average(l.hands);
    keepTaught();
    if (l.i === 6) { this.lesson = null; } else this.lesson = { i: l.i + 1, from: t, hands: [] };
  }

  // ---------- drawing ----------
  // The row of chords along the top of the stage, clear of the hands.
  cells(v) {
    const w = (v.r - v.l) / 7, h = Math.min((v.b - v.t) * 0.2, w * 1.1);
    return this.chords.map((c, i) => ({ l: v.l + i * w, t: v.t, w, h }));
  }
  press(v, x, y) { // a click: on a chord, or on the strings
    const cells = this.cells(v);
    if (y < cells[0].t + cells[0].h) {
      this.current = clamp(Math.floor((x - v.l) / cells[0].w), 0, 6);
      this.likely = this.likely.map((_, i) => i === this.current ? 1 : 0);
      this.strum(true);
    } else this.strum(!this.last.down);
  }

  draw(g, v, now, live, frame) {
    const size = Math.min(v.r - v.l, v.b - v.t), age = (now - this.last.at) / 1000;
    const glow = Math.max(0, 1 - age / 0.35);
    this.drawGuitar(g, v, live, frame, age);
    if (this.strumming) {
      g.fillStyle = '#ff6a4d'; g.strokeStyle = '#230810'; g.lineWidth = size * 0.008;
      g.beginPath(); g.arc(this.strumming.x, this.strumming.y, size * (0.022 + 0.02 * glow), 0, 7); g.fill(); g.stroke();
    }

    const text = (s, x, y, px, colour = '#fff6ee', weight = 600, max) => {
      g.font = `${weight} ${px}px Outfit, system-ui, sans-serif`;
      g.lineJoin = 'round'; g.strokeStyle = '#230810'; g.lineWidth = px * 0.2;
      g.strokeText(s, x, y, max); g.fillStyle = colour; g.fillText(s, x, y, max);
    };
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const cells = this.cells(v);
    cells.forEach((c, i) => {
      const chord = this.chords[i], on = i === this.current;
      g.fillStyle = on ? '#ff6a4d' : '#3a0f1ae6';
      g.fillRect(c.l, c.t, c.w, c.h);
      if (on && glow) { g.globalAlpha = glow * 0.8; g.fillStyle = '#fff6ee'; g.fillRect(c.l, c.t, c.w, c.h); g.globalAlpha = 1; }
      g.fillStyle = on ? '#fff6ee' : '#19b8ae'; // how sure the guess is
      g.fillRect(c.l, c.t, c.w * this.likely[i], c.h * 0.07);
      g.strokeStyle = '#fff6ee'; g.lineWidth = size * 0.005;
      g.strokeRect(c.l, c.t, c.w, c.h);
      text(chord.name, c.l + c.w / 2, c.t + c.h * 0.48, Math.min(c.w * 0.32, c.h * 0.38), '#fff6ee', 600, c.w * 0.9);
      text(chord.roman + (taught[chord.name] ? ' ✓' : ''), c.l + c.w / 2, c.t + c.h * 0.8, Math.min(c.w * 0.18, c.h * 0.2), '#e2b9b4', 400);
    });

    const top = v.t + cells[0].h, room = v.b - top, big = Math.min(room * 0.26, (v.r - v.l) * 0.14);
    if (this.lesson) return this.drawLesson(g, v, top, text);
    // The chord in hand, how to finger it, and the last strum.
    const chord = this.chords[this.current], right = $('lefty').checked ? v.l + (v.r - v.l) * 0.16 : v.r - (v.r - v.l) * 0.16;
    text(chord.name, right, top + room * 0.2, big * (1 + glow * 0.2), glow ? '#ff6a4d' : '#fff6ee', 600, (v.r - v.l) * 0.3);
    if (age < 0.6) {
      const s = big * 0.3, y = top + room * 0.2 + big * 0.95, d = this.last.down ? 1 : -1;
      g.globalAlpha = 1 - age / 0.6; g.fillStyle = '#ff6a4d'; g.strokeStyle = '#230810'; g.lineWidth = s * 0.2;
      g.beginPath(); g.moveTo(right - s, y - s * 0.6 * d); g.lineTo(right + s, y - s * 0.6 * d); g.lineTo(right, y + s * 0.8 * d); g.closePath();
      g.stroke(); g.fill(); g.globalAlpha = 1;
    } else drawFingering(g, chord.voicing, right, top + room * 0.2 + big * 0.7, big * 1.1);
  }

  drawLesson(g, v, top, text) {
    const l = this.lesson, chord = this.chords[l.i], w = v.r - v.l, h = v.b - top, cx = (v.l + v.r) / 2, u = Math.min(w * 0.7, h) ;
    g.fillStyle = '#230810c0'; g.fillRect(v.l, top, w, h);
    text(`Chord ${l.i + 1} of 7`, cx, top + h * 0.12, u * 0.07, '#e2b9b4', 400);
    text(chord.name, cx, top + h * 0.3, u * 0.24);
    drawFingering(g, chord.voicing, cx, top + h * 0.45, u * 0.3);
    text(l.wait ? `Get ready: ${l.wait}` : this.hand ? 'Hold it…' : 'Show your chord hand', cx, top + h * 0.9, u * 0.075, '#fff6ee', 600, w * 0.9);
    if (!l.wait) { g.fillStyle = '#ff6a4d'; g.fillRect(v.l, v.b - h * 0.03, w * (l.done ?? 0), h * 0.03); }
  }

  drawGuitar(g, v, live, frame, age) {
    const flip = $('lefty').checked ? -1 : 1;
    let u = this.unit, at = this.bridge, dir = this.neck;
    if (!live) { // the empty stage: a guitar on its own
      u = Math.min(frame.w / 4.4, frame.h / 2.3);
      at = { x: frame.w / 2 + u * 0.95 * flip, y: frame.h * 0.68 };
    } else if (!at) return;
    if (!dir) dir = { x: -0.97 * flip, y: -0.24, far: null };
    const cm = u / 36;
    g.save();
    // Draw along the x axis: the bridge at 0, the headstock toward plus.
    g.translate(at.x, at.y); g.rotate(Math.atan2(dir.y, dir.x));
    if (dir.x < 0) g.scale(1, -1); // keep the low string on top
    g.globalAlpha = live ? 0.72 : 1;
    const wood = $('tone').value === 'nylon' ? ['#d99a4e', '#8a4a1f'] : $('tone').value === 'drive' ? ['#ff6a4d', '#230810'] : ['#19b8ae', '#0b6964'];
    g.fillStyle = wood[0]; g.strokeStyle = wood[1]; g.lineWidth = cm * 1.2;
    g.beginPath();
    g.moveTo(-14 * cm, 0);
    g.bezierCurveTo(-15 * cm, -23 * cm, 6 * cm, -22 * cm, 12 * cm, -12.5 * cm);
    g.bezierCurveTo(17 * cm, -18 * cm, 33 * cm, -17 * cm, 32 * cm, 0);
    g.bezierCurveTo(33 * cm, 17 * cm, 17 * cm, 18 * cm, 12 * cm, 12.5 * cm);
    g.bezierCurveTo(6 * cm, 22 * cm, -15 * cm, 23 * cm, -14 * cm, 0);
    g.fill(); g.stroke();
    g.fillStyle = '#230810';
    if ($('tone').value === 'nylon') { g.beginPath(); g.arc(17 * cm, 0, 5 * cm, 0, 7); g.fill(); }
    else for (const x of [6, 13, 20]) g.fillRect(x * cm, -3.6 * cm, 2 * cm, 7.2 * cm);
    g.fillRect(-1.5 * cm, -5 * cm, 2 * cm, 10 * cm);
    g.fillStyle = '#4a2113'; g.fillRect(24 * cm, -3 * cm, (65 - 24) * cm, 6 * cm); // the fingerboard
    g.fillStyle = wood[1]; g.fillRect(65 * cm, -4 * cm, 14 * cm, 8 * cm);
    g.fillStyle = '#fff6ee'; g.fillRect(64.6 * cm, -3 * cm, 0.8 * cm, 6 * cm);
    g.strokeStyle = '#d8d2cf'; g.lineWidth = cm * 0.3;
    for (let f = 1; f <= 14; f++) { const x = alongNeck(f) * cm; g.beginPath(); g.moveTo(x, -3 * cm); g.lineTo(x, 3 * cm); g.stroke(); }
    if (live && $('chordby').value === 'place') { // seven places along the neck
      const w = (FAR - NEAR) * 36 * cm / 7;
      for (let i = 0; i < 7; i++) {
        g.globalAlpha = i === this.current ? 0.85 : 0.3; g.fillStyle = i % 2 ? '#19b8ae' : '#fff6ee';
        if (i === this.current) g.fillStyle = '#ff6a4d';
        g.fillRect(FAR * 36 * cm - (i + 1) * w, -4.5 * cm, w * 0.94, 9 * cm);
      }
      g.globalAlpha = 0.9;
    }
    const wobble = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.exp(-age * 3) * this.last.force * 0.5;
    const frets = this.chords[this.current].voicing.frets;
    for (let s = 0; s < 6; s++) {
      const y = (s - 2.5) * 0.9 * cm, end = frets[s] ? alongNeck(frets[s]) * cm : 65 * cm;
      const bend = frets[s] === null ? 0 : wobble * Math.sin(age * 90 + s) * 2.4 * cm;
      g.strokeStyle = '#fff6ee'; g.lineWidth = cm * (0.42 - s * 0.045);
      g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(end / 2, y + bend, end, y); g.lineTo(65 * cm, y); g.stroke();
    }
    g.restore();
  }
}

const FAR = 1.75, NEAR = 0.75; // the reach of the hand along the neck, in shoulder widths

// A chord diagram: strings upright, the headstock at the top.
function drawFingering(g, { frets, fingers }, cx, top, w) {
  const first = Math.max(...frets) > 4 ? Math.min(...fingers.map(f => f[2])) : 1;
  const dx = w / 6.5, dy = w / 5, x = s => cx + (s - 2.5) * dx, y = f => top + w * 0.16 + f * dy;
  g.save();
  g.fillStyle = '#230810c0'; g.fillRect(cx - w * 0.56, top, w * 1.12, w * 1.05);
  g.strokeStyle = g.fillStyle = '#fff6ee';
  for (let f = 0; f <= 4; f++) { g.lineWidth = w * (f || first > 1 ? 0.012 : 0.04); g.beginPath(); g.moveTo(x(0), y(f)); g.lineTo(x(5), y(f)); g.stroke(); }
  g.lineWidth = w * 0.012;
  g.font = `600 ${w * 0.12}px Outfit, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  frets.forEach((f, s) => {
    g.beginPath(); g.moveTo(x(s), y(0)); g.lineTo(x(s), y(4)); g.stroke();
    if (!f) g.fillText(f === 0 ? '○' : '×', x(s), top + w * 0.08);
    else { g.beginPath(); g.arc(x(s), y(f - first + 0.5), w * 0.058, 0, 7); g.fill(); }
  });
  if (first > 1) g.fillText(first, x(0) - dx * 0.75, y(0.5));
  g.restore();
}

export function forgetTaught() { taught = {}; keepTaught(); }
