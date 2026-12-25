// Runs the big networks on a background thread, so the map never stutters.
import { finder, namer } from './eye.js';

const nets = {};
onmessage = async ({ data: { id, net, face, picture } }) => {
  try {
    const n = await (nets[net] ||= (face ? namer : finder)(net)), t = performance.now(), r = n.look(picture);
    postMessage({ id, ...r, ms: performance.now() - t, size: n.size });
  } catch (e) { postMessage({ id, error: String(e) }); }
};
