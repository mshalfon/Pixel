import { PIECES, DrumSound } from './kit.js';
import { measure, typical, follow, crossing, zoneAt } from './body.js';
import { handStroke, footStroke } from './strokes.js';

const $ = id => document.getElementById(id);
const view = $('view'), video = $('video'), stage = $('stage');
const g = view.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const say = text => { if ($('status').textContent !== text) $('status').textContent = text; };

// ---------- settings ----------
const SAVED = ['kit', 'zone0', 'zone1', 'zone2', 'zone3', 'leftfoot', 'volume', 'sens', 'lefty', 'bpm'];
try {
  const s = JSON.parse(localStorage.getItem('air-drums') || '{}');
  for (const id of SAVED) if (id in s) $(id).type === 'checkbox' ? $(id).checked = s[id] : $(id).value = s[id];
} catch { /* storage unavailable: defaults are fine */ }
$('controls').addEventListener('submit', e => e.preventDefault());
$('controls').addEventListener('input', () => {
  applySettings();
  try {
    localStorage.setItem('air-drums', JSON.stringify(Object.fromEntries(
      SAVED.map(id => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value]))));
  } catch { /* as above */ }
});

// ---------- sound ----------
let sound = null;
function wakeSound() { // browsers allow audio only after a click or key press
  sound ??= new DrumSound();
  if (sound.ctx.state !== 'running') sound.ctx.resume().catch(() => {});
  applySettings();
  return sound.ready.catch(e => { console.error(e); say('Some drum sounds did not load. Check the connection and reload'); });
}
function applySettings() {
  if (sound) { sound.volume = +$('volume').value; sound.kit = $('kit').value; }
}

let nextClick = 0, beat = 0;
$('click').addEventListener('change', () => { if ($('click').checked) { wakeSound(); nextClick = 0; } });
setInterval(() => {
  if (!sound || !$('click').checked || sound.ctx.state !== 'running') return;
  const now = sound.ctx.currentTime;
  const bpm = Math.min(240, Math.max(40, +$('bpm').value || 100));
  if (nextClick < now) { nextClick = now + 0.06; beat = 0; }
  while (nextClick < now + 0.15) { sound.click(nextClick, beat++ % 4 === 0); nextClick += 60 / bpm; }
}, 40);

// ---------- zones ----------
// Positions are in "frame" pixels: those of the video, or of the stage without one.
// Zones 0 to 3 are for the hands (see zoneAt), 4 and 5 for the feet, left and right.
let frame = { w: 1280, h: 720 };
let body = null; // the player's place and size, once measured
let cross = crossing(null, frame); // where the hand zones meet
let hatOpen = false;
const zones = Array.from({ length: 6 }, () => ({ hitAt: -1e9, force: 0, hits: 0, x: 0, y: 0 }));

function pieceIn(zone) {
  const lefty = $('lefty').checked;
  if (zone < 4) return $(`zone${lefty ? zone ^ 1 : zone}`).value; // left-handed: sides swapped
  if (zone === (lefty ? 4 : 5)) return 'kick';
  return { hat: 'pedal', kick: 'kick', off: null }[$('leftfoot').value];
}

function transform() {
  const introH = $('intro').hidden ? 0 : $('intro').offsetHeight * view.width / stage.clientWidth;
  const h = Math.max(1, view.height - introH);
  const k = Math.min(view.width / frame.w, h / frame.h);
  const x = (view.width - frame.w * k) / 2, y = (h - frame.h * k) / 2;
  // l, t, r, b: the edges of the visible stage
  return { k, x, y, l: -x / k, t: -y / k, r: (view.width - x) / k, b: (h - y) / k };
}

// The rectangle of each zone.
function areas(v) {
  const padH = (v.b - v.t) * 0.15, padW = Math.min((v.r - v.l) * 0.22, padH * 2.4), bottom = v.b - padH;
  return [
    { l: v.l, t: v.t, r: cross.x, b: cross.y }, { l: cross.x, t: v.t, r: v.r, b: cross.y },
    { l: v.l, t: cross.y, r: cross.x, b: v.b }, { l: cross.x, t: cross.y, r: v.r, b: v.b },
    { l: cross.x - padW, t: bottom, r: cross.x, b: v.b }, { l: cross.x, t: bottom, r: cross.x + padW, b: v.b },
  ];
}

function resize() {
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, live ? 1.25 : 2); // fewer pixels while playing: speed first
  view.width = Math.max(1, Math.round(r.width * dpr));
  view.height = Math.max(1, Math.round(r.height * dpr));
  if (!live) {
    frame = { w: r.width, h: Math.max(120, r.height - ($('intro').hidden ? 0 : $('intro').offsetHeight)) };
    cross = crossing(null, frame);
  }
}

// ---------- playing ----------
function strike(zone, force = 0.8, x = null, y = null) {
  const piece = pieceIn(zone), z = zones[zone];
  if (!piece) return;
  if (piece === 'pedal') hatOpen = false;
  sound?.play(piece === 'hat' && hatOpen ? 'hatOpen' : piece, force, $('lefty').checked);
  Object.assign(z, { hitAt: performance.now(), force, hits: z.hits + 1, x, y });
}
view.addEventListener('pointerdown', async e => {
  const r = view.getBoundingClientRect(), v = transform(), q = view.width / r.width;
  const x = ((e.clientX - r.left) * q - v.x) / v.k, y = ((e.clientY - r.top) * q - v.y) / v.k;
  await wakeSound();
  const foot = areas(v).findIndex((a, i) => i > 3 && pieceIn(i) && x > a.l && x < a.r && y > a.t);
  strike(foot > 0 ? foot : zoneAt(cross, x, y), 0.8, x, y);
});
addEventListener('keydown', async e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('button,input,select')) return;
  const id = Object.keys(PIECES).find(p => PIECES[p].key === e.key.toLowerCase());
  if (!id) return;
  e.preventDefault();
  await wakeSound();
  const zone = [5, 4, 0, 1, 2, 3].find(i => pieceIn(i) === id);
  if (zone === undefined) sound.play(id, 0.8); else strike(zone);
});

// ---------- body tracking ----------
let live = false, stream = null, fileUrl = null, session = 0;

// tracker.detect(t) looks at the current picture and resolves to what it found.
let tracker = null;

function workerTracker() {
  return new Promise((ready, fail) => {
    const worker = new Worker(new URL('./tracker-worker.js', import.meta.url), { type: 'module' });
    let answer = null;
    worker.onerror = e => { worker.terminate(); fail(new Error(e.message || 'worker did not start')); };
    worker.onmessage = ({ data }) => {
      if (data.loaded) ready({
        async detect(t) {
          const small = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight)); // plenty for tracking
          const image = await createImageBitmap(video, {
            resizeWidth: Math.round(video.videoWidth * small), resizeHeight: Math.round(video.videoHeight * small), resizeQuality: 'low',
          });
          return new Promise((done, lost) => {
            answer = { done, lost };
            worker.onerror = e => lost(new Error(e.message));
            worker.postMessage({ image, t }, [image]);
          });
        },
      });
      else if (!answer) { worker.terminate(); fail(new Error(data.error)); }
      else if (data.error) answer.lost(new Error(data.error));
      else answer.done(data);
    };
    worker.postMessage({ load: true });
  });
}
async function loadTracker() {
  if (tracker) return;
  try { tracker = await workerTracker(); } catch (e) {
    console.warn('Tracking on the page itself', e);
    const direct = await import('./tracker.js');
    await direct.load();
    tracker = { detect: t => direct.detect(video, t) };
  }
}

const SEEN = 0.5;
const limbs = {
  hands: [ // landmark numbers: elbow, wrist, index knuckle
    { elbow: 13, wrist: 15, index: 19, stroke: handStroke(), tip: null, trail: [] },
    { elbow: 14, wrist: 16, index: 20, stroke: handStroke(), tip: null, trail: [] },
  ],
  feet: [ // side 0 is the player's left. The toe and the knee are both watched.
    { knee: 25, heel: 29, toe: 31, side: 0 },
    { knee: 26, heel: 30, toe: 32, side: 1 },
  ].map(f => ({ ...f, toeStroke: footStroke(), kneeStroke: footStroke(), last: -1e9, floor: null, at: null })),
};
let pose = null, lastSeen = 0, seen = [], rate = [];

function readBody(points, metres, t) {
  // Mirror, so that the picture behaves like a mirror.
  const p = points.map(q => ({ x: (1 - q.x) * frame.w, y: q.y * frame.h, v: q.visibility ?? 1 }));
  pose = p;
  lastSeen = t;
  locate(measure(p, metres, frame.h), t);
  if (!body) return;
  const { unit } = body, sens = +$('sens').value;
  // Strokes are movements relative to the body, so walking about plays nothing.
  const height = y => (y - body.y) / unit;

  for (const h of limbs.hands) {
    const e = p[h.elbow], w = p[h.wrist], i = p[h.index];
    if (w.v < SEEN) { h.tip = null; h.trail = []; h.stroke.reset(); continue; }
    // The stick continues the forearm and hand. A forearm aimed at the camera
    // looks short, and so does its stick.
    let dx = (w.x - e.x) * 0.66 + (i.x - w.x) * 1.3, dy = (w.y - e.y) * 0.66 + (i.y - w.y) * 1.3;
    const len = Math.hypot(dx, dy), max = unit * 0.85;
    if (len > max) { dx *= max / len; dy *= max / len; }
    h.grip = w;
    h.tip = { x: w.x + dx, y: w.y + dy };
    h.trail.push(h.tip);
    if (h.trail.length > 6) h.trail.shift();
    const force = h.stroke.update(t, height(h.tip.y), sens);
    if (force) { // it fires in mid-swing, so look ahead to where the stick will land
      const land = Math.min(frame.h, h.tip.y + Math.max(0, h.stroke.speed) * unit * 0.05);
      strike(zoneAt(cross, h.tip.x, land), force, h.tip.x, land);
    }
  }

  for (const f of limbs.feet) {
    const toe = p[f.toe], knee = p[f.knee], piece = pieceIn(4 + f.side);
    let force = 0;
    f.at = toe.v > SEEN && toe.y < frame.h ? toe : null;
    if (f.at) force = f.toeStroke.update(t, height(toe.y), sens); else f.toeStroke.reset();
    if (knee.v > SEEN && knee.y < frame.h) force = Math.max(force, f.kneeStroke.update(t, height(knee.y), sens)); else f.kneeStroke.reset();
    if (piece === 'pedal' && f.at) {
      // Floor level: drops at once with the foot, forgets slowly while it is raised.
      const y = height(toe.y);
      f.floor = f.floor === null ? y : Math.max(y, f.floor - 0.0015);
      hatOpen = f.floor - y > 0.14;
    }
    if (force && t - f.last > 150) { // toe and knee report the same stomp
      f.last = t;
      strike(4 + f.side, Math.max(0.6, force));
    }
  }
  if ($('leftfoot').value !== 'hat') hatOpen = false;

  const feet = limbs.feet.some(f => f.at), knees = p[25].v > SEEN && p[25].y < frame.h;
  const speed = rate.length > 5 ? `, ${Math.round((rate.length - 1) * 1000 / (rate.at(-1) - rate[0]))} pictures a second` : '';
  say(!limbs.hands.some(h => h.tip) ? 'Show your hands to the camera'
    : (feet ? 'Hands and feet in view' : knees ? 'Feet out of view, following your knees'
    : 'Step back until your feet show to play the kick') + speed);
}

// Centres the zones on the player after a moment of measuring, then moves them along.
function locate(now, t) {
  if (!now) return;
  const before = seen.at(-1)?.t ?? t;
  seen.push({ ...now, t });
  while (t - seen[0].t > 1500) seen.shift();
  if (body) {
    body = follow(body, typical(seen), Math.min(0.25, (t - before) / 1000));
  } else {
    say('Finding you…');
    if (seen.length < 3 || t - seen[0].t < 400) return;
    body = typical(seen);
    forgetMotion();
  }
  cross = crossing(body, frame);
}
function forgetMotion() {
  for (const h of limbs.hands) { h.stroke.reset(); h.trail = []; }
  for (const f of limbs.feet) { f.toeStroke.reset(); f.kneeStroke.reset(); f.floor = null; }
  hatOpen = false;
}

// Always works on the newest picture, and skips those that arrive while it is busy.
let fresh = null, busy = false, faults = 0;
function watch(mine) {
  if (mine !== session) return;
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => { fresh = performance.now(); track(mine); watch(mine); });
  else requestAnimationFrame(() => {
    if (video.currentTime !== watch.last) { watch.last = video.currentTime; fresh = performance.now(); track(mine); }
    watch(mine);
  });
}
async function track(mine) {
  if (busy || fresh === null || mine !== session || !live || video.readyState < 2) return;
  const t = fresh;
  fresh = null;
  busy = true;
  try {
    if (frame.w !== video.videoWidth || frame.h !== video.videoHeight) { // first picture, or a rotated phone
      frame = { w: video.videoWidth, h: video.videoHeight };
      recentre();
    }
    const { points, metres } = await tracker.detect(t);
    faults = 0;
    if (mine !== session) return;
    rate.push(t);
    if (rate.length > 30) rate.shift();
    if (points) readBody(points, metres, t);
    else if (t - lastSeen > 600) {
      pose = null;
      for (const h of limbs.hands) h.tip = null;
      forgetMotion();
      say('Step into the picture');
    }
  } catch (e) {
    console.error(e);
    if (++faults > 20 && mine === session) { end(); tracker = null; say('Body tracking stopped working. Press Start to try again'); }
  } finally {
    busy = false;
  }
  track(mine);
}
function recentre() {
  body = null;
  seen = [];
  cross = crossing(null, frame);
}

// ---------- start and stop ----------
async function begin(open) {
  const mine = ++session;
  $('start').disabled = $('pick').disabled = true;
  wakeSound();
  try {
    say('Opening the picture…');
    await open();
    if (mine !== session) return;
    say('Loading body tracking (about 20 MB the first time)…');
    await loadTracker();
    if (mine !== session) return;
    await video.play();
    await sound.ready;
    live = true;
    lastSeen = performance.now();
    rate = [];
    fresh = null;
    faults = 0;
    recentre();
    forgetMotion();
    for (const z of zones) z.hits = 0;
    $('intro').hidden = true;
    $('stop').hidden = $('refit').hidden = false;
    stage.classList.add('live');
    say('Step into the picture');
    resize();
    watch(mine);
  } catch (e) {
    console.error(e);
    end();
    say({
      NotAllowedError: 'The camera is blocked here. Allow it and press Start again, or use a video file',
      NotFoundError: 'No camera found. Connect one, or use a video file',
      NotReadableError: 'Another app is using the camera. Close it and press Start again',
      NotSupportedError: 'This browser cannot play that video file',
    }[e.name] ?? `Could not start: ${e.message}`);
  } finally {
    $('start').disabled = $('pick').disabled = false;
  }
}
function end() {
  session++;
  live = false;
  stream?.getTracks().forEach(s => s.stop());
  stream = null;
  video.pause();
  video.srcObject = null;
  video.removeAttribute('src');
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = null;
  stage.classList.remove('live');
  pose = body = null;
  for (const h of limbs.hands) h.tip = null;
  forgetMotion();
  $('intro').hidden = false;
  $('stop').hidden = $('refit').hidden = true;
  say('Click the drums, or start the camera');
  resize();
}
$('start').addEventListener('click', () => begin(async () => {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera access'), { name: 'NotAllowedError' });
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    // Frame rate matters more than detail: fast strokes last only a few frames.
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60, min: 15 } },
  });
  stream.getVideoTracks()[0].addEventListener('ended', () => { end(); say('The camera was disconnected'); });
  video.srcObject = stream;
}));
$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (f) begin(async () => { fileUrl = URL.createObjectURL(f); video.loop = true; video.src = fileUrl; });
});
$('stop').addEventListener('click', end);
$('refit').addEventListener('click', recentre);

// ---------- drawing ----------
const ellipse = (x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };

function drawPiece(id, cx, cy, r, age, force) {
  const { kind, depth } = PIECES[id];
  const glow = Math.max(0, 1 - age / 0.3) * (0.5 + 0.5 * force);
  if (kind === 'cymbal') {
    const ry = r * 0.27, tilt = calm.matches ? 0 : Math.sin(age * 22) * Math.exp(-age * 4) * 0.22 * force;
    g.strokeStyle = '#d8d2cf'; g.lineWidth = r * 0.05;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy + r * 0.8); g.stroke();
    const plate = (dy, a) => {
      g.save();
      g.translate(cx, cy + dy); g.rotate(a);
      const brass = g.createLinearGradient(-r, 0, r, 0);
      [[0, '#a8721c'], [.25, '#ffe08a'], [.45, '#c98f2b'], [.7, '#fff0b5'], [1, '#a06a18']].forEach(s => brass.addColorStop(...s));
      g.fillStyle = brass;
      ellipse(0, 0, r, ry); g.fill();
      g.strokeStyle = '#7a4d0e80'; g.lineWidth = r * 0.015;
      for (const s of [0.8, 0.6, 0.4]) { ellipse(0, 0, r * s, ry * s); g.stroke(); }
      g.fillStyle = '#ffe9a6'; ellipse(0, -ry * 0.25, r * 0.2, ry * 0.4); g.fill();
      g.restore();
    };
    if (id === 'hat') plate(ry * 0.55 + (hatOpen ? r * 0.2 : 0), 0);
    plate(0, tilt);
    return;
  }
  const ry = r * 0.36, d = depth * r;
  const lacquer = g.createLinearGradient(cx - r, 0, cx + r, 0);
  const c = id === 'snare' ? ['#8f8a8a', '#f5f1ef', '#b5afae'] : ['#0b6964', '#3fe0d4', '#0d7a74'];
  lacquer.addColorStop(0, c[0]); lacquer.addColorStop(0.3, c[1]); lacquer.addColorStop(1, c[2]);
  g.lineWidth = r * 0.07;
  g.fillStyle = lacquer;
  g.beginPath();
  g.moveTo(cx - r, cy); g.lineTo(cx - r, cy + d);
  g.ellipse(cx, cy + d, r, ry, 0, Math.PI, 0, true);
  g.lineTo(cx + r, cy); g.closePath(); g.fill();
  g.strokeStyle = '#f0eae7';
  g.beginPath(); g.ellipse(cx, cy + d, r, ry, 0, 0, Math.PI); g.stroke();
  for (const a of [0.2, 0.4, 0.6, 0.8]) {
    const x = cx + Math.cos(a * Math.PI) * r, y = cy + Math.sin(a * Math.PI) * ry;
    g.beginPath(); g.moveTo(x, y + d * 0.15); g.lineTo(x, y + d * 0.85); g.stroke();
  }
  g.fillStyle = '#fff6ee'; ellipse(cx, cy + (calm.matches ? 0 : glow * r * 0.06), r, ry); g.fill();
  ellipse(cx, cy, r, ry); g.stroke();
}

function drawZones(v, now) {
  const size = Math.min(v.r - v.l, v.b - v.t), line = size * 0.008;
  const all = areas(v), padH = v.b - all[5].t;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  all.forEach((a, i) => {
    const id = pieceIn(i);
    if (!id) return;
    const z = zones[i], age = (now - z.hitAt) / 1000, glow = Math.max(0, 1 - age / 0.35);
    const w = a.r - a.l, h = a.b - a.t, cx = (a.l + a.r) / 2, foot = i > 3;
    if (foot) { g.fillStyle = '#3a0f1ae0'; g.fillRect(a.l, a.t, w, h); }
    if (glow) { // the whole zone lights up
      g.globalAlpha = glow * (0.55 + 0.35 * z.force);
      g.fillStyle = '#ff6a4d';
      g.fillRect(a.l, a.t, w, h);
      g.globalAlpha = 1;
    }
    g.strokeStyle = '#fff6ee'; g.lineWidth = glow ? line * 2.5 : line;
    g.strokeRect(a.l, a.t, w, h);

    const text = size * (foot ? 0.036 : 0.06) * (1 + (calm.matches ? 0 : glow * 0.25));
    const free = foot ? h : i > 1 ? h - padH : h; // above the pedals
    let y = a.t + free * 0.5;
    if (!foot) {
      const r = Math.min(w * 0.3, free * 0.34);
      g.globalAlpha = live ? 0.85 : 1;
      drawPiece(id, cx, a.t + free * 0.36, r, age, z.force);
      g.globalAlpha = 1;
      y = a.t + free * 0.36 + r * (PIECES[id].kind === 'cymbal' ? 0.95 : PIECES[id].depth + 0.42) + text * 0.6;
      y = Math.min(y, a.t + free - text * 0.6);
    }
    g.font = `600 ${text}px Outfit, system-ui, sans-serif`;
    g.lineWidth = text * 0.22; g.lineJoin = 'round'; g.strokeStyle = '#230810';
    const label = PIECES[id].name + (z.hits ? `  ${z.hits}` : '');
    g.strokeText(label, cx, y, w * 0.92);
    g.fillStyle = '#fff6ee';
    g.fillText(label, cx, y, w * 0.92);
  });
  // A ring where each stroke landed.
  if (!calm.matches) for (const z of zones) {
    const age = (now - z.hitAt) / 1000;
    if (z.x === null || age > 0.35) continue;
    g.globalAlpha = 1 - age / 0.35; g.strokeStyle = '#fff'; g.lineWidth = line * 3;
    ellipse(z.x, z.y, size * (0.03 + age * 0.4), size * (0.03 + age * 0.4)); g.stroke();
    g.globalAlpha = 1;
  }
}

function drawPlayer() {
  const u = body?.unit ?? frame.h / 6;
  g.lineCap = 'round';
  for (const h of limbs.hands) {
    if (!h.tip) continue;
    g.strokeStyle = '#ff6a4d';
    for (let i = 1; i < h.trail.length; i++) {
      g.globalAlpha = i / h.trail.length * 0.5; g.lineWidth = u * 0.06 * i / h.trail.length;
      g.beginPath(); g.moveTo(h.trail[i - 1].x, h.trail[i - 1].y); g.lineTo(h.trail[i].x, h.trail[i].y); g.stroke();
    }
    g.globalAlpha = 1;
    for (const [c, w] of [['#230810', 0.085], ['#f3cf9b', 0.055]]) {
      g.strokeStyle = c; g.lineWidth = u * w;
      g.beginPath(); g.moveTo(h.grip.x, h.grip.y); g.lineTo(h.tip.x, h.tip.y); g.stroke();
    }
    g.fillStyle = '#f3cf9b'; ellipse(h.tip.x, h.tip.y, u * 0.055, u * 0.055); g.fill();
  }
  for (const f of limbs.feet) {
    if (!f.at) continue;
    const pulse = Math.max(0, 1 - (performance.now() - f.last) / 250);
    g.strokeStyle = pulse ? '#ff6a4d' : '#3fe0d4'; g.lineWidth = u * (0.09 + pulse * 0.08);
    g.beginPath(); g.moveTo(pose[f.heel].x, pose[f.heel].y); g.lineTo(f.at.x, f.at.y); g.stroke();
  }
}

function draw() {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, view.width, view.height);
  const v = transform();
  g.setTransform(v.k, 0, 0, v.k, v.x, v.y);
  if (!live) { // an empty stage under a pool of light
    const { w, h } = frame, light = g.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.6);
    light.addColorStop(0, '#8a2f3f'); light.addColorStop(1, '#23081000');
    g.fillStyle = light; g.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
  }
  drawZones(v, performance.now());
  if (live && pose) drawPlayer();
  requestAnimationFrame(draw);
}

const watchSize = new ResizeObserver(resize);
watchSize.observe(stage);
watchSize.observe($('intro'));
resize();
draw();
