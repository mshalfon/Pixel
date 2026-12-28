// Moves hits onto the beat of the click. Times are in seconds.
//
// A live hit can be held back until a grid line, but not moved to an earlier one.
// So a hit just after a line sounds at once, and any other waits for the next line.

const JUST_AFTER = 0.035; // too little to hear as late

export class Grid {
  constructor() {
    this.beat = null; // the time of one click, and the length of a beat
    this.length = 0.6;
    this.late = 0; // how long after the lines this player usually lands
    this.last = {};
  }

  set(beat, length) { this.beat = beat; this.length = length; }

  // When a hit arriving now should sound, or null to drop it because the same piece
  // already sounds on that line. part: the grid in beats, for example 0.25.
  snap(now, part, piece) {
    const step = this.length * part;
    const line = this.beat + Math.ceil((now - JUST_AFTER - this.beat) / step) * step;
    // Landing a little before a line is fine, so only the time after one counts.
    const after = now - this.beat - Math.floor((now - this.beat) / step) * step;
    this.late += 0.12 * ((after < Math.min(0.11, step * 0.7) ? after : 0) - this.late);
    const before = this.last[piece];
    if (before !== undefined && Math.abs(before - line) < step / 2) return null;
    this.last[piece] = line;
    return Math.max(now, line);
  }
}
