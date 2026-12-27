// Keeps body tracking off the page's own thread, so drawing and sound never wait for it.
import { load, detect } from './tracker.js';

onmessage = async ({ data }) => {
  try {
    if (data.load) {
      await load();
      postMessage({ loaded: true });
    } else {
      const found = await detect(data.image, data.t);
      data.image.close();
      postMessage({ ...found, t: data.t });
    }
  } catch (e) {
    data.image?.close();
    postMessage({ error: String(e?.message ?? e), t: data.t });
  }
};
