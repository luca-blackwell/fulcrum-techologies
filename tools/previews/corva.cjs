// Retakes Corva's moving picture on the homepage from the real app: the
// receptionist takes the 2:14 AM call and the caller's lead moves to "Won".
//   cd public && python3 -m http.server 8123
//   node tools/previews/corva.cjs /tmp/corva-frames     (needs Playwright)
//   python3 tools/previews/save.py corva /tmp/corva-frames
const { chromium } = require('playwright');
const { mkdirSync } = require('fs');
const out = process.argv[2] || '/tmp/corva-frames', at = process.argv[3] || 'http://localhost:8123';

// How far each picture is: lines said, steps done, and whether the lead is won.
const FRAMES = [[2, 0], [3, 2], [5, 3], [7, 6], [8, 7], [9, 8], [9, 9, true]];

const CSS = `
#shot{position:fixed;inset:0;z-index:99999;overflow:hidden;background:url(/img/glass-curves.jpg) center/cover;font-size:14px}
#shot *{animation:none!important;transition:none!important}
#shot .win{position:absolute;left:44px;top:40px;width:1112px;height:700px;background:#fff;border-radius:22px;box-shadow:0 30px 70px -20px #0005,0 0 0 1px #0000000d;overflow:hidden}
#shot .hd{display:flex;align-items:center;gap:14px;height:78px;padding:0 26px;border-bottom:1px solid var(--line)}
#shot .hd .lg{width:36px;height:36px;border-radius:10px;background:#0b0b0c;color:#fff;display:grid;place-items:center;font-weight:700;font-size:17px}
#shot .hd b{font-size:23px;letter-spacing:-.02em}#shot .hd span{color:var(--mute);font-size:18px}
#shot .pipe{position:absolute;zoom:1.3;top:74px;right:15px;width:826px;display:grid;grid-template-columns:repeat(5,1fr);gap:9px;overflow:visible;margin:0;padding:0}
#shot .pcol{min-width:0;height:480px}
#shot .pcol:nth-child(-n+2){visibility:hidden}#shot .pcol h4 span{display:none}
#shot .lead b{font-size:14.5px}#shot .lsig{display:none}
#shot .lead.won{box-shadow:0 0 0 2px var(--ai),0 14px 26px -10px #0d948880}
#shot .callbox{position:absolute;left:20px;top:88px;width:348px;height:410px;min-height:0;zoom:1.32;box-shadow:0 30px 60px -18px #000a,0 0 0 1px #ffffff1a;border-radius:18px;padding:16px 18px 0}
#shot .cb-lines{min-height:0;max-height:none;overflow:hidden;justify-content:flex-end;padding:14px 0 18px}
#shot .cb-ctl{display:none}#shot .cl p{font-size:14.5px}
#shot .did{position:absolute;right:26px;bottom:18px;width:404px;zoom:1.3;background:#fff;border-radius:16px;box-shadow:0 26px 50px -16px #0006,0 0 0 1px #0000000f;overflow:hidden}
#shot .stp{align-items:center;padding:10px 14px}#shot .stp:last-child{border:0}#shot .stp b{font-weight:600;font-size:14.5px}#shot .stp small{font-size:12.5px}#shot .stp small.mono{display:none}
#shot .aic{background:var(--ai2);color:var(--ai)}`;

(async () => {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1200, height: 675 }, deviceScaleFactor: 2 });
  await page.clock.setFixedTime(new Date('2026-10-14T15:20:00Z')); // always the same Wednesday
  await page.addInitScript(() => { localStorage.setItem('guide-seen-corva', '1'); localStorage.setItem('corva-hint', 'x'); });
  await page.goto(at + '/corva/#office');
  await page.waitForSelector('#nav [data-r=leads]', { state: 'attached' });
  const open = (r) => page.evaluate((x) => document.querySelector(`#nav [data-r=${x}]`).click(), r);
  const grab = async (sel) => { await page.waitForSelector(sel, { state: 'attached' }); return page.evaluate((s) => document.querySelector(s).outerHTML, sel); };
  await open('leads'); const before = await grab('.pipe');
  await open('desk'); await page.waitForSelector('#n-skip', { state: 'attached' });
  await page.evaluate(() => document.getElementById('n-skip').click());
  await page.waitForFunction(() => document.querySelectorAll('#n-steps .stp').length >= 9);
  const call = await grab('.callbox'), steps = await grab('#n-steps');
  await open('leads'); const after = await grab('.pipe');
  await page.addStyleTag({ content: CSS });
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="shot"></div>'));
  for (const [i, [lines, done, won]] of FRAMES.entries()) {
    await page.evaluate(({ lines, done, won, pipe, call, steps, i }) => {
      const shot = document.getElementById('shot');
      shot.innerHTML = `<div class="win"><div class="hd"><div class="lg">C</div><b>Leads</b><span>Corva Facilities</span></div>${pipe}</div>${call}<div class="did">${steps}</div>`;
      const cl = [...shot.querySelectorAll('.cl')]; cl.forEach((e, k) => { e.classList.toggle('now', k === lines - 1); if (k >= lines) e.remove(); });
      shot.querySelector('#n-lines #n-job')?.remove();
      const now = cl[lines - 1], st = [...shot.querySelectorAll('.stp')];
      st.forEach((e, k) => { if (k >= done || k < done - 2) e.remove(); });
      shot.querySelectorAll('.stp small.muted').forEach((e) => { e.textContent = e.textContent.split('. ')[0]; }); // the first sentence is enough here
      shot.querySelectorAll('.lead small').forEach((e) => { e.textContent = e.textContent.split(' · ')[0]; });
      if (!done) shot.querySelector('.did').remove();
      shot.querySelector('#n-state').textContent = won ? 'Call ended' : 'On the phone';
      const wave = shot.querySelector('.wave'); wave.dataset.who = now.classList.contains('c') ? 'c' : 's';
      [...wave.children].forEach((b, k) => { b.style.transform = `scaleY(${won ? 0.1 : (0.15 + 0.8 * Math.abs(Math.sin(k * 1.7 + i * 2)) * Math.sin(((k + 1) / 27) * Math.PI)).toFixed(2)})`; });
      if (won) [...shot.querySelectorAll('.lead')].find((e) => e.textContent.includes('Juniper')).classList.add('won');
    }, { lines, done, won, pipe: won ? after : before, call, steps, i });
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/${i}.png` });
  }
  await browser.close();
})();
