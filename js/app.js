import { PIECES, pieceAt, DrumSound } from './kit.js';
import { handStroke, footStroke } from './strokes.js';

const $ = id => document.getElementById(id);
const view = $('view'), video = $('video'), stage = $('stage');
const g = view.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const say = text => { if ($('status').textContent !== text) $('status').textContent = text; };

// ---------- settings ----------
const SAVED = ['kit', 'leftfoot', 'volume', 'sens', 'lefty', 'bpm'];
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
  layout();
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

// ---------- layout ----------
// All drawing happens in "frame" pixels: those of the video, or of the stage without one.
let frame = { w: 1280, h: 720 };
let anchor = null; // where the player is: {x, y, scale}, once fitted
let hatOpen = false;
const pieces = PIECES.map(p => ({ ...p, hitAt: -1e9, force: 0 }));

function layout() {
  const { w, h } = frame;
  const scale = anchor?.scale ?? Math.min(w / 4.2, h / 4);
  const ax = anchor?.x ?? w / 2, ay = anchor?.y ?? h / 2 - scale * 1.18;
  const flip = $('lefty').checked ? -1 : 1;
  for (const p of pieces) {
    p.prx = p.rx * scale;
    p.pry = p.ry * scale;
    const m = p.prx * 0.75; // keep every piece reachable inside the picture
    p.cx = Math.min(w - m, Math.max(m, ax + p.x * scale * flip));
    p.cy = Math.min(h - p.pry - scale * 0.08, Math.max(p.pry + scale * 0.1, ay + p.y * scale));
    p.scale = scale;
  }
}

function resize() {
  const r = stage.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  view.width = Math.max(1, Math.round(r.width * dpr));
  view.height = Math.max(1, Math.round(r.height * dpr));
  if (!live) {
    const room = $('intro').hidden ? 0 : $('intro').offsetHeight;
    frame = { w: r.width, h: Math.max(160, r.height - room) };
  }
  layout();
}
function transform() {
  const introH = live || $('intro').hidden ? 0 : $('intro').offsetHeight * view.width / stage.clientWidth;
  const h = view.height - introH;
  const k = Math.min(view.width / frame.w, h / frame.h);
  return { k, x: (view.width - frame.w * k) / 2, y: (h - frame.h * k) / 2 };
}

// ---------- playing ----------
function strike(id, force = 0.8) {
  const p = pieces.find(q => q.id === id);
  p.hitAt = performance.now();
  p.force = force;
  sound?.play(id === 'hat' && hatOpen ? 'hatOpen' : id, force, $('lefty').checked);
}
view.addEventListener('pointerdown', async e => {
  const r = view.getBoundingClientRect(), t = transform(), q = view.width / r.width;
  const x = ((e.clientX - r.left) * q - t.x) / t.k, y = ((e.clientY - r.top) * q - t.y) / t.k;
  // The piece drawn on top wins; the shell below a drum head counts too.
  const p = [...pieces].reverse().find(p => {
    const dy = p.kind === 'drum' && y > p.cy ? Math.max(0, y - p.cy - p.depth * p.scale) : y - p.cy;
    return Math.hypot((x - p.cx) / p.prx, dy / Math.max(p.pry, 16 / t.k)) < 1.1;
  });
  await wakeSound();
  if (p) strike(p.id);
});
addEventListener('keydown', async e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('button,input,select')) return;
  const p = PIECES.find(q => q.key === e.key.toLowerCase());
  if (!p) return;
  e.preventDefault();
  await wakeSound();
  strike(p.id);
});

// ---------- body tracking ----------
let landmarker = null, live = false, stream = null, fileUrl = null, session = 0;

async function loadTracker() {
  if (landmarker) return;
  const { PoseLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
  const at = f => new URL(`../vendor/mediapipe/${f}`, import.meta.url).href;
  const res = await fetch(at('pose_landmarker_lite.task'));
  if (!res.ok) throw new Error(`Tracking model: HTTP ${res.status}`);
  const model = new Uint8Array(await res.arrayBuffer());
  const files = { wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') };
  const make = delegate => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: model.slice(), delegate },
    runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { landmarker = await make('GPU'); } catch (e) { console.warn('GPU tracking unavailable, using CPU', e); landmarker = await make('CPU'); }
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
let pose = null, lastSeen = 0, still = [], strayed = 0;

function readBody(points, t) {
  // Mirror, so that the picture behaves like a mirror.
  const p = points.map(q => ({ x: (1 - q.x) * frame.w, y: q.y * frame.h, v: q.visibility ?? 1 }));
  pose = p;
  lastSeen = t;
  const ls = p[11], rs = p[12];
  if (ls.v > SEEN && rs.v > SEEN) fit(p, t);
  if (!anchor) return;
  const unit = anchor.scale, sens = +$('sens').value;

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
    const force = h.stroke.update(t, h.tip.y / unit, sens);
    if (force) {
      const target = pieceAt(pieces, h.tip.x, h.tip.y);
      if (target) strike(target.id, force);
    }
  }

  for (const f of limbs.feet) {
    const toe = p[f.toe], knee = p[f.knee];
    let force = 0;
    f.at = toe.v > SEEN && toe.y < frame.h ? toe : null;
    if (f.at) force = f.toeStroke.update(t, toe.y / unit, sens); else f.toeStroke.reset();
    if (knee.v > SEEN && knee.y < frame.h) force = Math.max(force, f.kneeStroke.update(t, knee.y / unit, sens)); else f.kneeStroke.reset();
    const role = f.side === ($('lefty').checked ? 0 : 1) ? 'kick' : $('leftfoot').value;

    if (role === 'hat' && f.at) {
      // Floor level: drops at once with the foot, forgets slowly while it is raised.
      const y = toe.y / unit;
      f.floor = f.floor === null ? y : Math.max(y, f.floor - 0.0015);
      hatOpen = f.floor - y > 0.14;
    } else if (role !== 'kick') hatOpen = false;

    if (force && t - f.last > 150 && role !== 'off') { // toe and knee report the same stomp
      f.last = t;
      if (role === 'kick') strike('kick', Math.max(0.55, force));
      else {
        hatOpen = false;
        const hat = pieces.find(q => q.id === 'hat');
        hat.hitAt = t; hat.force = 0.4;
        sound?.play('pedal', Math.max(0.6, force), $('lefty').checked);
      }
    }
  }

  const feet = limbs.feet.some(f => f.at), knees = p[25].v > SEEN && p[25].y < frame.h;
  say(!limbs.hands.some(h => h.tip) ? 'Show your hands to the camera'
    : feet ? 'Playing: hands and feet in view'
    : knees ? 'Playing: feet out of view, following your knees'
    : 'Hands ready. Step back until your feet show to play the kick');
}

// Puts the kit around the player once they hold still, and again if they move away.
function fit(p, t) {
  const [a, b, c, d] = [p[11], p[12], p[23], p[24]];
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let scale = Math.hypot(a.x - b.x, a.y - b.y);
  if (c.v > SEEN && d.v > SEEN) // turned sideways, shoulders look narrow; the torso does not
    scale = Math.max(scale, 0.65 * Math.hypot(mid.x - (c.x + d.x) / 2, mid.y - (c.y + d.y) / 2));
  if (scale < 8) return;
  const now = { ...mid, scale, t };
  still.push(now);
  while (still.length && t - still[0].t > 1500) still.shift();
  if (anchor) {
    const ratio = scale / anchor.scale;
    const away = Math.hypot(mid.x - anchor.x, mid.y - anchor.y) > anchor.scale * 0.8 || ratio > 1.35 || ratio < 0.72;
    if (!away) { strayed = t; return; }
    if (t - strayed < 1200) return;
  } else say('Hold still for a moment while the kit fits to you');
  if (still.length < 3 || t - still[0].t < 700) return;
  if (still.some(s => Math.hypot(s.x - mid.x, s.y - mid.y) > scale * 0.25 || Math.abs(s.scale / scale - 1) > 0.2)) return;
  const middle = key => still.map(s => s[key]).sort((m, n) => m - n)[still.length >> 1];
  anchor = { x: middle('x'), y: middle('y'), scale: middle('scale') };
  strayed = t;
  forgetMotion();
  layout();
}
function forgetMotion() {
  for (const h of limbs.hands) { h.stroke.reset(); h.trail = []; }
  for (const f of limbs.feet) { f.toeStroke.reset(); f.kneeStroke.reset(); f.floor = null; }
  hatOpen = false;
}

let lastFrame = -1;
function track() {
  if (!live || !landmarker || video.readyState < 2 || video.currentTime === lastFrame) return;
  lastFrame = video.currentTime;
  if (frame.w !== video.videoWidth || frame.h !== video.videoHeight) { // first frame, or a rotated phone
    frame = { w: video.videoWidth, h: video.videoHeight };
    anchor = null; still = [];
    layout();
  }
  const t = performance.now();
  const found = landmarker.detectForVideo(video, t).landmarks[0];
  if (found) readBody(found, t);
  else if (t - lastSeen > 600) {
    pose = null;
    for (const h of limbs.hands) h.tip = null;
    forgetMotion();
    say('Step into the picture');
  }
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
    anchor = null; still = []; lastFrame = -1; lastSeen = performance.now();
    forgetMotion();
    $('intro').hidden = true;
    $('stop').hidden = $('refit').hidden = false;
    say('Step into the picture');
    resize();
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
  pose = anchor = null;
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
    video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 60, min: 15 } },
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
$('refit').addEventListener('click', () => { anchor = null; still = []; layout(); });

// ---------- drawing ----------
const ellipse = (x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };

function drawPiece(p, now) {
  const age = (now - p.hitAt) / 1000;
  const glow = Math.max(0, 1 - age / 0.28) * (0.4 + 0.6 * p.force);
  const { cx, cy, prx: rx, pry: ry, scale: u } = p;
  g.save();
  g.lineWidth = u * 0.03;
  if (p.kind === 'cymbal') {
    const tilt = calm.matches ? 0 : Math.sin(age * 22) * Math.exp(-age * 4) * 0.22 * p.force;
    g.strokeStyle = '#d8d2cf';
    g.beginPath(); g.moveTo(cx, cy - ry * 0.6); g.lineTo(cx, cy + u * 0.75); g.stroke();
    const plate = (dy, a) => {
      g.save();
      g.translate(cx, cy + dy); g.rotate(a);
      const brass = g.createLinearGradient(-rx, 0, rx, 0);
      [[0, '#a8721c'], [.25, '#ffe08a'], [.45, '#c98f2b'], [.7, '#fff0b5'], [1, '#a06a18']].forEach(s => brass.addColorStop(...s));
      g.fillStyle = brass;
      ellipse(0, 0, rx, ry); g.fill();
      g.strokeStyle = '#7a4d0e80'; g.lineWidth = u * 0.008;
      for (const s of [0.8, 0.6, 0.4]) { ellipse(0, 0, rx * s, ry * s); g.stroke(); }
      g.fillStyle = '#ffe9a6'; ellipse(0, -ry * 0.25, rx * 0.2, ry * 0.4); g.fill();
      if (glow) { g.globalAlpha = glow; g.fillStyle = '#fff'; ellipse(0, 0, rx, ry); g.fill(); }
      g.restore();
    };
    if (p.id === 'hat') plate(ry * 0.55 + (hatOpen ? u * 0.09 : 0), 0);
    plate(0, tilt);
  } else if (p.kind === 'kick') {
    const r = 1 + glow * 0.05;
    g.fillStyle = '#0e7f79'; ellipse(cx, cy, rx * r, ry * r); g.fill();
    g.strokeStyle = '#e9e4e1'; g.lineWidth = u * 0.045; g.stroke();
    g.fillStyle = '#fff6ee'; ellipse(cx, cy, rx * 0.87 * r, ry * 0.87 * r); g.fill();
    if (glow) { g.globalAlpha = glow; g.fillStyle = '#ff6a4d'; g.fill(); g.globalAlpha = 1; }
    g.fillStyle = '#3a0f1a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${u * 0.24}px Shrikhand, Georgia, serif`;
    g.fillText('Air', cx, cy - u * 0.13);
    g.fillText('drums', cx, cy + u * 0.13);
  } else {
    const d = p.depth * u, dip = calm.matches ? 0 : glow * u * 0.03;
    const lacquer = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    const c = p.id === 'snare' ? ['#8f8a8a', '#f5f1ef', '#b5afae'] : ['#0b6964', '#3fe0d4', '#0d7a74'];
    lacquer.addColorStop(0, c[0]); lacquer.addColorStop(0.3, c[1]); lacquer.addColorStop(1, c[2]);
    g.fillStyle = lacquer;
    g.beginPath();
    g.moveTo(cx - rx, cy); g.lineTo(cx - rx, cy + d);
    g.ellipse(cx, cy + d, rx, ry, 0, Math.PI, 0, true);
    g.lineTo(cx + rx, cy); g.closePath(); g.fill();
    g.strokeStyle = '#f0eae7';
    g.beginPath(); g.ellipse(cx, cy + d, rx, ry, 0, 0, Math.PI); g.stroke();
    for (const a of [0.2, 0.4, 0.6, 0.8]) {
      const x = cx + Math.cos(a * Math.PI) * rx, y = cy + Math.sin(a * Math.PI) * ry;
      g.beginPath(); g.moveTo(x, y + d * 0.15); g.lineTo(x, y + d * 0.85); g.stroke();
    }
    g.fillStyle = '#fff6ee'; ellipse(cx, cy + dip, rx, ry); g.fill();
    if (glow) { g.globalAlpha = glow; g.fillStyle = '#ff6a4d'; g.fill(); g.globalAlpha = 1; }
    g.lineWidth = u * 0.045; ellipse(cx, cy, rx, ry); g.stroke();
  }
  g.restore();
  if (glow && !calm.matches) {
    g.save();
    g.globalAlpha = glow; g.strokeStyle = '#ff6a4d'; g.lineWidth = u * 0.05 * glow;
    const s = 1.1 + age * 2.2;
    ellipse(cx, cy, rx * s, ry * s); g.stroke();
    g.restore();
  }
}

function drawPlayer() {
  const u = anchor?.scale ?? frame.h / 6;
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
  const now = performance.now();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, view.width, view.height);
  const t = transform();
  g.setTransform(t.k, 0, 0, t.k, t.x, t.y);
  if (live && video.readyState >= 2) {
    g.save(); g.translate(frame.w, 0); g.scale(-1, 1);
    g.drawImage(video, 0, 0, frame.w, frame.h);
    g.restore();
    g.fillStyle = '#23081040'; g.fillRect(0, 0, frame.w, frame.h);
  } else {
    // An empty stage: a rug under a pool of light.
    const { w, h } = frame, light = g.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, Math.max(w, h) * 0.6);
    light.addColorStop(0, '#8a2f3f'); light.addColorStop(1, '#23081000');
    g.fillStyle = light; g.fillRect(-w, -h, w * 3, h * 3);
    const u = pieces[0].scale, floor = pieces[0].cy + pieces[0].pry * 0.95;
    g.fillStyle = '#6b1f2f'; ellipse(w / 2, floor, u * 2.1, u * 0.3); g.fill();
    g.strokeStyle = '#d98a72'; g.lineWidth = u * 0.025; ellipse(w / 2, floor, u * 1.98, u * 0.25); g.stroke();
  }
  // Over the picture the kit is slightly see-through, so the player stays visible.
  for (const p of pieces) {
    g.globalAlpha = live ? 0.78 : 1;
    drawPiece(p, now);
  }
  g.globalAlpha = 1;
  if (live && pose) drawPlayer();
}

let trackingFault = 0;
function loop() {
  try { track(); trackingFault = 0; } catch (e) {
    console.error(e);
    if (++trackingFault > 30) { trackingFault = 0; end(); say('Body tracking stopped working. Press Start to try again'); }
  }
  draw();
  requestAnimationFrame(loop);
}

const watchSize = new ResizeObserver(resize);
watchSize.observe(stage);
watchSize.observe($('intro'));
resize();
loop();
