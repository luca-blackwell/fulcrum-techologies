// Works out a few weak spots on a background thread. See risk.js.
import { exposure, revive } from './risk.js';

onmessage = ({ data }) => { const s = revive(data.s); for (const m of data.list) postMessage(exposure(s, data.t, m)); };
