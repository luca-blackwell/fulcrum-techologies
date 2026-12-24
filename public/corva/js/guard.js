// The rules every change must pass before it is stored or shown. The same file
// runs on the server (src/worker.js imports it) and in the browser, so a
// change that one side would refuse, the other side refuses too.
//
// A change is plain data: short strings, numbers, booleans, and small nested
// objects and lists. Images are only accepted as base64 JPEG or PNG data, so
// nothing a visitor sends can become a script, a link to somewhere else or a
// way into another object's prototype.

export const TYPES = new Set(['job.update', 'job.create', 'sync.log', 'rec.create', 'rec.update']);
export const COLLS = new Set(['quotes', 'contracts', 'pos', 'tsok', 'autos', 'runs', 'reviews', 'customers', 'acts', 'agents', 'calls', 'leads', 'posts', 'bills', 'shop']);
export const IMAGE = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
const KEY = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const ACTOR = /^(u\d{1,3}|t\d{1,3}|system|client:c\d{1,4})$/;
const ID = /^[a-z0-9]{6,40}$/;
const JOB = /^J-\d{1,7}$/;
const REC = /^(Q-\d{1,7}|PO-\d{1,7}|CT-\d{1,7}|AU-\d{1,3}|RN-\d{1,7}|RV-\d{1,7}|AC-\d{1,7}|AG-\d{1,2}|CL-\d{1,7}|LD-\d{1,7}|PT-\d{1,7}|BL-\d{1,7}|SH-\d{1,3}|c\d{1,4}|t\d{1,3}-[\w-]{1,24})$/;
const LIMITS = { text: 5000, image: 450 * 1024, depth: 6, keys: 64, items: 200, total: 1200 * 1024 };

// Returns null if the change is fine, or a short reason it was refused.
export function check(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return 'not an object';
  if (!TYPES.has(e.type)) return 'unknown type';
  if (typeof e.id !== 'string' || !ID.test(e.id)) return 'bad id';
  if (e.actor != null && (typeof e.actor !== 'string' || !ACTOR.test(e.actor))) return 'bad actor';
  if (e.jobId != null && (typeof e.jobId !== 'string' || !JOB.test(e.jobId))) return 'bad job id';
  if (e.type.startsWith('rec.') && (!COLLS.has(e.coll) || typeof e.recId !== 'string' || !REC.test(e.recId))) return 'bad record';
  if (e.type.startsWith('job.') && !e.jobId) return 'missing job id';
  let size = 0;
  const walk = (v, depth, key) => {
    if (depth > LIMITS.depth) return 'too deep';
    if (v == null || typeof v === 'boolean') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? null : 'bad number';
    if (typeof v === 'string') {
      size += v.length;
      if (v.startsWith('data:')) return v.length <= LIMITS.image && IMAGE.test(v) ? null : 'bad image';
      if (v.length > LIMITS.text) return 'text too long';
      if (/^\s*(javascript|vbscript|data):/i.test(v)) return 'script url';
      return null;
    }
    if (Array.isArray(v)) {
      if (v.length > LIMITS.items) return 'list too long';
      for (const x of v) { const r = walk(x, depth + 1); if (r) return r; }
      return null;
    }
    if (typeof v === 'object') {
      const keys = Object.keys(v);
      if (keys.length > LIMITS.keys) return 'too many fields';
      for (const k of keys) {
        if (!KEY.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') return `bad field name`;
        const r = walk(v[k], depth + 1, k); if (r) return r;
      }
      return null;
    }
    return 'bad value';
  };
  const r = walk(e, 0);
  if (r) return r;
  if (size > LIMITS.total) return 'too large';
  return null;
}

// Images shown in the page go through this, even if they came from this device.
export const safeImg = (v) => (typeof v === 'string' && IMAGE.test(v) ? v : '');
