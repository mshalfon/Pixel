// Measures the player, and works out where a real kit would stand around them.
//
// Lengths are in shoulder widths, because that is what the camera sees best.

const TYPICAL = { torso: 1.4, arm: 1.45 }; // an average adult, used before anyone is measured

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

  const arm = (deep(w[11], w[13]) + deep(w[13], w[15]) + deep(w[12], w[14]) + deep(w[14], w[16])) / 2;
  const feet = inside(p[27]) && inside(p[28]);
  const torso = clamp(deep(wS, wH) / shoulders, 1.1, 1.9);
  return {
    // Hips stay put while the shoulders sway with playing, so stand the kit on them.
    x: hips ? H.x * 0.7 + S.x * 0.3 : S.x,
    y: S.y,
    unit,
    torso: hips ? clamp(flat(S, H) / unit, 0.8, 1.9) : torso, // as seen, so the snare meets the hips
    arm: clamp(arm / shoulders, 1.1, 1.9),
    floor: feet ? Math.max(p[27].y, p[28].y, p[31].y, p[32].y) : null,
    feetX: feet ? mid(p[27], p[28]).x : null,
  };
}

const KEYS = ['x', 'y', 'unit', 'torso', 'arm', 'floor', 'feetX'];

// The middle value of several measurements, which ignores the odd bad one.
export function typical(bodies) {
  return Object.fromEntries(KEYS.map(k => {
    const v = bodies.map(b => b[k]).filter(n => n !== null).sort((a, b) => a - b);
    return [k, v.length * 2 >= bodies.length && v.length ? v[v.length >> 1] : null];
  }));
}

// Moves the kit after the player. Swaying is ignored; walking is followed.
export function follow(at, to, seconds) {
  const away = Math.hypot(to.x - at.x, to.y - at.y) / at.unit;
  const grown = Math.abs(to.unit / at.unit - 1);
  const near = away < 0.15 && grown < 0.06;
  const step = 1 - Math.exp(-seconds / (away > 0.8 || grown > 0.35 ? 0.25 : near ? 6 : 0.9));
  return Object.fromEntries(KEYS.map(k =>
    [k, at[k] === null || to[k] === null ? to[k] : at[k] + (to[k] - at[k]) * step]));
}

// A stand-in player for the empty stage.
export function nobody(w, h) {
  const unit = Math.min(w / 4.6, h / 3.9);
  return { x: w / 2 - unit * 0.05, y: h / 2 - unit * 1.35, unit, ...TYPICAL, floor: h / 2 + unit * 1.75, feetX: null };
}

// Places every piece for one body. Heights follow the torso (0 is the shoulders,
// 1 the hips) and side pieces follow the arm's reach. flip is -1 for left-handers.
export function arrange(pieces, body, frame, flip = 1) {
  const { unit, torso, arm } = body;
  const margin = unit * 0.1;
  const hipLine = body.y + torso * unit;
  const floor = Math.min(body.floor ?? hipLine + unit * 1.35, frame.h - margin / 2);
  // Sitting close to the camera, the hips are below the picture. Then squeeze the
  // whole kit upward together, so that it keeps its order.
  const lowest = Math.max(...pieces.filter(p => p.kind !== 'kick').map(p => p.up * torso + p.ry + 0.1));
  const squeeze = clamp((frame.h - margin - body.y) / (lowest * unit), 0.3, 1);

  for (const p of pieces) {
    p.unit = unit;
    p.floor = floor;
    p.prx = p.rx * unit;
    p.pry = p.ry * unit;
    if (p.kind === 'kick') { // stands on the floor between the feet
      p.cx = body.feetX ?? body.x + 0.05 * unit * flip;
      p.cy = floor - p.pry;
    } else {
      p.cx = body.x + (p.side + p.reach * arm) * unit * flip;
      p.cy = body.y + p.up * torso * unit * (p.up > 0 ? squeeze : 1);
    }
    const m = p.prx * 0.7; // keep every piece reachable inside the picture
    p.cx = clamp(p.cx, m, Math.max(m, frame.w - m));
    p.cy = clamp(p.cy, p.pry + margin, frame.h - p.pry - margin / 2);
  }
}
