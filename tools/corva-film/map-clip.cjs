// Records the map clip of the sales film from Corva's own live map: a van driving
// through the real streets of Austin, with the camera behind it.
//   (serve public/ on port 8123)  node map-clip.cjs frames-folder 140
const { chromium } = require('playwright'), fs = require('fs'), [, , out, n] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.route('**/map-clip', (r) => r.fulfill({ contentType: 'text/html', body: '<body style="margin:0"><div id="b" style="width:1280px;height:720px"></div>' })); await p.goto('http://localhost:8123/map-clip'); fs.mkdirSync(out, { recursive: true });
  await p.evaluate(async () => {
    const N = await import('/corva/js/map/net.js'), M = await import('/corva/js/map/scene.js'), get = async (f) => N.unzip(await (await fetch(`/corva/map/${f}`)).arrayBuffer());
    const g = N.parse(await get('roads.gz')), S = M.makeScene(document.getElementById('b'), g, M.parseCity(await get('city.gz'))); S.start(() => {});
    const a = N.snap(g, ...N.xy(-97.7506, 30.2592)), z = N.snap(g, ...N.xy(-97.7405, 30.2742)), l = N.line(g, N.steps(g, N.reach(g, a, null, [z]), z)), run = [0]; for (let i = 1; i < l.p.length; i++) run.push(run[i - 1] + Math.hypot(l.p[i][0] - l.p[i - 1][0], l.p[i][1] - l.p[i - 1][1]));
    const at = (m) => { let i = run.findIndex((x) => x >= m); if (i < 1) i = m <= 0 ? 1 : run.length - 1; const k = Math.min(1, (m - run[i - 1]) / (run[i] - run[i - 1] || 1)), [p0, p1] = [l.p[i - 1], l.p[i]]; return [p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k]; }, soft = (m, w) => { let x = 0, y = 0; for (let i = -8; i <= 8; i++) { const q = at(Math.max(0, Math.min(run.at(-1), m + i * w / 8))); x += q[0] / 17; y += q[1] / 17; } return [x, y]; };
    window.step = async (f) => {
      const m = run.at(-1) * (0.06 + 0.8 * f), [x, y] = at(m), [ax, ay] = soft(m - 25, 22), [bx, by] = soft(m + 25, 22), [cx, cy] = soft(m, 320), turn = -0.5 + f * 0.24;
      S.vans([{ x, y, turn: Math.atan2(by - ay, bx - ax), big: true, c: '#3cc7b8' }]); S.route('r', { key: 'r', lines: [{ p: l.p }], color: '#3b5bfd', width: 3, flow: 3, from: m });
      S.go({ at: [cx + 230 * Math.cos(turn), cy + 230 * Math.sin(-turn)], d: 13.5 - 2 * f, tilt: 0.98, turn }, 0); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
    };
    window.meters = run.at(-1);
  });
  for (let i = 0; i < 12; i++) { await p.evaluate(() => step(0)); await p.waitForTimeout(400); }
  for (let i = 0; i < +n; i++) { await p.evaluate((f) => step(f), i / (n - 1)); await p.screenshot({ path: `${out}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 95 }); if (n < 9) console.log(i, Math.round(await p.evaluate(() => meters)), 'm'); }
  await b.close();
})();
