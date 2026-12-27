// Measures the player, and splits the screen into hit zones around them.

const SEEN = 0.5;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 });
const flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const deep = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// p: landmarks in picture pixels {x, y, v}. w: the same landmarks in metres, in 3D.
// Returns null while the shoulders are hidden.
export function measure(p, w, frameH) {
  const [ls, rs, lh, rh] = [p[11], p[12], p[23], p[24]];
  if (ls.v < SEEN || rs.v < SEEN) return null;
  const inside = q => q.v > SEEN && q.y < frameH;
  const hips = inside(lh) && inside(rh);
  const S = mid(ls, rs), H = mid(lh, rh), wS = mid(w[11], w[12]), wH = mid(w[23], w[24]);

  // Pixels per metre. Comparing with the 3D pose keeps this right when the
  // player turns and the shoulders look narrow.
  const px = flat(ls, rs) + (hips ? flat(S, H) : 0);
  const metres = flat(w[11], w[12]) + (hips ? flat(wS, wH) : 0);
  const shoulders = deep(w[11], w[12]);
  if (metres < 0.05 || shoulders < 0.1) return null;
  const unit = px / metres * shoulders;
  if (unit < 8) return null;

  const torso = clamp(deep(wS, wH) / shoulders, 1.1, 1.9);
  return {
    x: hips ? H.x * 0.7 + S.x * 0.3 : S.x, // hips stay put while the shoulders sway
    y: S.y,
    unit, // one shoulder width, in pixels
    torso: hips ? clamp(flat(S, H) / unit, 0.8, 1.9) : torso, // in shoulder widths
  };
}

const KEYS = ['x', 'y', 'unit', 'torso'];

// The middle value of several measurements, which ignores the odd bad one.
export function typical(bodies) {
  return Object.fromEntries(KEYS.map(k => {
    const v = bodies.map(b => b[k]).sort((a, b) => a - b);
    return [k, v[v.length >> 1]];
  }));
}

// Moves the zones after the player. Swaying is ignored; walking is followed.
export function follow(at, to, seconds) {
  const away = Math.hypot(to.x - at.x, to.y - at.y) / at.unit;
  const grown = Math.abs(to.unit / at.unit - 1);
  const near = away < 0.15 && grown < 0.06;
  const step = 1 - Math.exp(-seconds / (away > 0.8 || grown > 0.35 ? 0.25 : near ? 6 : 0.9));
  return Object.fromEntries(KEYS.map(k => [k, at[k] + (to[k] - at[k]) * step]));
}

// Where the four hand zones meet: the middle of the player's chest, so that every
// zone is in reach, but never so far off centre that a zone becomes small.
export function crossing(body, frame) {
  if (!body) return { x: frame.w / 2, y: frame.h * 0.45 };
  return {
    x: clamp(body.x, frame.w * 0.3, frame.w * 0.7),
    y: clamp(body.y + 0.5 * body.torso * body.unit, frame.h * 0.3, frame.h * 0.62),
  };
}

// The hand zone holding a point: 0 top left, 1 top right, 2 bottom left, 3 bottom right.
export const zoneAt = (cross, x, y) => (y > cross.y ? 2 : 0) + (x > cross.x ? 1 : 0);
