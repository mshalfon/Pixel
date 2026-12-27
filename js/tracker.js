// Finds the body in a picture, with Google's MediaPipe. Runs inside
// tracker-worker.js, or on the page itself where workers are unavailable.
import { PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const at = file => new URL(`../vendor/mediapipe/${file}`, import.meta.url).href;
const SLOW = 28; // ms per picture

let model, landmarker, other = null, delegate, times = [];

async function make(kind) {
  // MediaPipe looks for its loader here, and clears it after each use.
  globalThis.ModuleFactory = (await import(at('vision_wasm_module_internal.js'))).default;
  return PoseLandmarker.createFromOptions(
    { wasmLoaderPath: '', wasmBinaryPath: at('vision_wasm_module_internal.wasm') },
    {
      baseOptions: { modelAssetBuffer: model.slice(), delegate: kind },
      runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
    });
}

export async function load() {
  const res = await fetch(at('pose_landmarker_lite.task'));
  if (!res.ok) throw new Error(`Tracking model: HTTP ${res.status}`);
  model = new Uint8Array(await res.arrayBuffer());
  try {
    landmarker = await make('GPU');
    delegate = 'GPU';
  } catch (e) {
    console.warn('GPU tracking unavailable, using CPU', e);
    landmarker = await make('CPU');
    delegate = 'CPU';
    other = 'none';
  }
}

const usual = () => [...times].sort((a, b) => a - b)[times.length >> 1];

// Some phones track faster without their graphics chip. If the first pictures are
// slow, try that way as well and keep the faster of the two.
async function chooseFaster() {
  if (times.length < 8 || other === 'none') return;
  const mine = usual();
  times = [];
  if (other) {
    if (mine > other.ms) { landmarker.close(); landmarker = other.landmarker; delegate = 'GPU'; } else other.landmarker.close();
    other = 'none';
  } else if (mine > SLOW) {
    const cpu = await make('CPU').catch(() => null);
    if (!cpu) { other = 'none'; return; }
    other = { landmarker, ms: mine };
    landmarker = cpu;
    delegate = 'CPU';
  } else other = 'none';
}

export async function detect(image, t) {
  const start = performance.now();
  const { landmarks: [points], worldLandmarks: [metres] } = landmarker.detectForVideo(image, t);
  times.push(performance.now() - start);
  const ms = times.at(-1);
  if (times.length > 40) times.shift();
  await chooseFaster();
  return { points, metres, ms, delegate };
}
