// Keeps tracking off the page's own thread, so drawing and sound never wait for it.
import { createTracker } from './tracker.js';

let tracker;

onmessage = async ({ data }) => {
  try {
    if (data.load) {
      tracker = createTracker(data.load);
      await tracker.load();
      postMessage({ loaded: true });
    } else {
      const found = await tracker.detect(data.image, data.t);
      data.image.close();
      postMessage({ ...found, t: data.t });
    }
  } catch (e) {
    data.image?.close();
    postMessage({ error: String(e?.message ?? e), t: data.t });
  }
};
