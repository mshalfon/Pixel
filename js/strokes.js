// Turns a stream of vertical positions into drum strokes.
//
// A stroke is a fast downward movement. It fires in mid-swing, as soon as the hand
// stops speeding up, and not when the hand stops: the camera, the tracking and the
// speaker each add a delay, and this head start makes up for part of it. Once it
// knows how fast a player usually strikes, it fires sooner still.
//
// Units: y grows downward and is measured in shoulder widths; time is in ms.

export class StrokeDetector {
  constructor({ minSpeed, minTravel, fullSpeed, deadTime = 90 }) {
    Object.assign(this, { minSpeed, minTravel, fullSpeed, deadTime });
    this.lastHit = -Infinity;
    this.usual = Infinity; // the player's usual top speed
    this.reset();
  }

  reset() {
    this.t = null;
    this.peak = 0;
    this.fired = false;
    this.bottom = this.rise = null; // since the last stroke
  }

  // Whether the hand has been lifted since the last stroke.
  get lifted() { return this.rise > this.minTravel; }

  // Returns a loudness from 0.25 to 1 when a stroke is played, otherwise 0.
  // sensitivity above 1 accepts smaller, slower strokes.
  update(t, y, sensitivity = 1) {
    if (this.t === null || t - this.t > 250) {
      this.reset();
      this.t = t;
      this.y = this.top = y;
      return 0;
    }
    if (t <= this.t) return 0;
    const dt = Math.max(t - this.t, 12) / 1000; // bunched frames must not look fast
    const v = (y - this.y) / dt;
    const lowest = Math.max(y, this.y);
    this.t = t;
    this.y = y;
    this.speed = v;

    if (v > this.peak) this.peak = v;
    this.bottom = Math.max(this.bottom ?? y, y);
    this.rise = Math.max(this.rise ?? 0, this.bottom - y);
    const sure = v < this.peak * 0.93 || v > this.usual * 0.7;
    let loudness = 0;
    if (
      !this.fired && sure &&
      this.peak * sensitivity > this.minSpeed &&
      (lowest - this.top) * sensitivity > this.minTravel &&
      t - this.lastHit > this.deadTime
    ) {
      const top = this.usual < Infinity ? Math.max(this.peak, this.usual * 0.9) : this.peak;
      loudness = Math.min(1, 0.25 + 0.75 * (top * sensitivity - this.minSpeed) / (this.fullSpeed - this.minSpeed));
      this.fired = true;
      this.lastHit = t;
      this.bottom = y;
      this.rise = 0;
    }
    if (v <= 0) { // moving up again: ready for the next stroke
      if (this.fired) this.usual = this.usual < Infinity ? this.usual + (this.peak - this.usual) * 0.4 : this.peak;
      this.peak = 0;
      this.fired = false;
      this.top = y;
    }
    return loudness;
  }
}

export const handStroke = () => new StrokeDetector({ minSpeed: 2.0, minTravel: 0.14, fullSpeed: 9 });
export const footStroke = () => new StrokeDetector({ minSpeed: 1.0, minTravel: 0.07, fullSpeed: 4.5, deadTime: 130 });
