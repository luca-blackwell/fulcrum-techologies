// Serves part of a file when the browser asks for part of it. Static files are always
// sent whole, and without this Safari may not play a clip and no browser can loop one.
export async function part(req, whole) {
  if (whole.status !== 200) return whole;
  const h = new Headers(whole.headers); h.set('accept-ranges', 'bytes');
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || ''), same = req.headers.get('if-range');
  if (req.method !== 'GET' || !m || (!m[1] && !m[2]) || (same && same !== h.get('etag'))) return new Response(whole.body, { status: 200, headers: h });
  const b = await whole.arrayBuffer(), n = b.byteLength;
  const from = m[1] ? +m[1] : Math.max(0, n - +m[2]), to = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (from >= n || from > to) { h.delete('content-length'); h.set('content-range', `bytes */${n}`); return new Response(null, { status: 416, headers: h }); }
  h.set('content-range', `bytes ${from}-${to}/${n}`); h.set('content-length', String(to - from + 1));
  return new Response(b.slice(from, to + 1), { status: 206, headers: h });
}
