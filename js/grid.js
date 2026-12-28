// Puts hits on the beat of the click. Times are in seconds, in the audio clock.
//
// A hit reaches the app late: the sound takes time to leave the speaker, and the
// camera and the tracking take time to see the hand. So a hit is matched to the line
// the player was hearing when they struck. By then that line has usually passed, and
// the hit sounds at once. But when a player repeats a piece evenly, its next line is
// known in advance and can sound exactly in time; the late hit then only confirms it.

export class Grid {
  constructor() {
    this.beat = null; // the time of one click, and the length of a beat
    this.length = 0.6;
    this.habit = 0; // how much later this player lands than the measured delay
    this.parts = {}; // per piece: lines = where it was struck, ahead = sounded early, not yet struck
  }

  set(beat, length) {
    if (Math.abs(length - this.length) > 1e-6) this.parts = {};
    this.beat = beat;
    this.length = length;
  }
  stop() { this.beat = null; this.parts = {}; }

  // A hit seen now. part: the grid in beats, for example 0.25. delay: how old it is.
  // Returns when it should sound, or null if that line has sounded already.
  // follow: learn from this hit, and expect more like it.
  hit(now, part, piece, delay, follow) {
    const step = this.length * part, p = this.parts[piece] ??= { lines: [], ahead: [] };
    const meant = now - delay - (follow ? this.habit : 0);
    let line = this.beat + Math.round((meant - this.beat) / step) * step;
    const early = p.ahead.find(a => Math.abs(a - meant) < step * 0.75);
    if (early !== undefined) line = early;
    const sounded = early !== undefined || Math.abs((p.last ?? -1e9) - line) < step / 2;
    if (follow) {
      this.habit = Math.min(0.2, Math.max(-0.2, this.habit + 0.08 * (meant - line)));
      p.ahead = p.ahead.filter(a => a > line + step / 2);
      if (!p.lines.length || line - p.lines.at(-1) > step / 2) p.lines = [...p.lines.slice(-2), line];
    }
    if (sounded) return null;
    p.last = line;
    return Math.max(now, line);
  }

  // Pieces to sound ahead of the hand: [{ piece, when }]. lifted(piece) tells whether
  // a hand or foot is raised to strike it, so that nothing sounds once the player stops.
  ahead(now, part, delay, lifted) {
    const step = this.length * part, found = [];
    for (const [piece, p] of Object.entries(this.parts)) {
      if (p.ahead.length && now > p.ahead[0] + delay + this.habit + step * 0.75) { // it never came
        p.ahead = [];
        p.lines = [];
      }
      if (p.lines.length < 3) continue;
      const [a, b, c] = p.lines, gap = c - b;
      if (Math.abs(gap - (b - a)) > step / 2 || gap > this.length * 2.1) continue;
      const next = (p.ahead.at(-1) ?? c) + gap;
      if (next - now > 0.03 || now - next > 0.015 || next - (p.last ?? -1e9) < step / 2 || !lifted(piece)) continue;
      p.ahead.push(next);
      p.last = next;
      found.push({ piece, when: Math.max(now, next) });
    }
    return found;
  }
}

// Learns a player's delay from hits on every click. hits: arrival times.
// Returns { delay, spread }.
export function timing(hits, beat, length) {
  // A hit comes from a little before its click to well after it.
  const late = hits.map(t => { const x = t - beat + 0.1; return x - Math.floor(x / length) * length - 0.1; });
  // Around a clock face, so that hits near the turn do not cancel out.
  const angle = late.map(x => x / length * 2 * Math.PI);
  let middle = Math.atan2(angle.reduce((s, a) => s + Math.sin(a), 0), angle.reduce((s, a) => s + Math.cos(a), 0)) / (2 * Math.PI) * length;
  if (middle < -0.1) middle += length;
  const off = late.map(x => { const d = Math.abs(x - middle) % length; return Math.min(d, length - d); }).sort((a, b) => a - b);
  return { delay: middle, spread: off[off.length >> 1] };
}
