// The schedule: one row per machine, one bar per job. When the plan changes the
// bars slide from the old plan to the new one, so you see the week reorganise.
import { MACHINES, T0, PAST, MODELS, ROUTE } from './data.js';
import { NM, advance } from './engine.js';
import { clamp, when, money, plural } from './util.js';
import { machineName } from './trace.js';

const DAYS = 5, HOURS = 1080; // 6 AM to midnight, so a late shift has somewhere to go
export class Gantt {
  constructor(cv, tip, { onScrub, onOrder, canMove, onLift, onDrop }) {
    Object.assign(this, { cv, tip, cur: null, old: null, k: 1, open: false, late: new Set(), focus: -1, marked: null, x0: 0, ghost: null });
    let drag = false, press = null;
    const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => { const [x, y] = at(e), h = this.hit(x, y); if (this.open && h >= 0) { press = { h, x, y }; try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic */ } return; } drag = true; try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic */ } onScrub(this.toWall(x)); });
    cv.addEventListener('pointermove', (e) => {
      const [x, y] = at(e); if (drag) return onScrub(this.toWall(x));
      // Pull a job more than a few pixels and it comes along.
      if (press && !this.ghost && Math.hypot(x - press.x, y - press.y) > 5) this.lift(press, canMove, onLift);
      if (this.ghost) return this.carry(x, y);
      if (press) return;
      const h = this.hit(x, y); tip.hidden = h < 0; if (h < 0) return;
      const { st, plan } = this.cur, o = st.ops[h], od = st.orders[o.order];
      tip.textContent = `${od.customer} · ${o.qty} × ${ROUTE[o.step].part.toLowerCase()} · ${machineName(plan.mach[h])} · ${when(st.cal.wall(plan.start[h]))} to ${when(st.cal.end(plan.end[h]))}`;
      const w = cv.clientWidth; tip.style.left = clamp(x, 130, w - 130) + 'px'; tip.style.top = y - 34 + 'px';
    });
    cv.addEventListener('pointerup', () => {
      const g = this.ghost, p = press; drag = false; press = null; this.ghost = null;
      if (g) { tip.hidden = true; cv.style.cursor = ''; if (g.ok) onDrop(g); } else if (p && !p.held) onOrder(this.cur.st.ops[p.h].order);
    });
    cv.addEventListener('pointercancel', () => { drag = false; press = null; this.ghost = null; tip.hidden = true; }); cv.addEventListener('pointerleave', () => { tip.hidden = true; });
  }
  // ---- moving a job by hand
  lift(press, canMove, onLift) {
    if (press.held) return; press.held = true;
    const { st, plan } = this.cur, i = press.h; if (!canMove()) return;
    const t = onLift(); if (plan.start[i] < t || plan.mach[i] >= NM) { this.say(press.x, press.y, plan.mach[i] >= NM ? 'This one is at the partner shop' : 'This job has already started'); return; }
    import('./lists.js').then(({ tryMove }) => {
      if (!this.cur || this.cur.plan !== plan) return;
      const now = advance(st, plan, t), a = this.pos(st.cal.wall(plan.start[i])), b = this.pos(st.cal.end(plan.end[i])), grab = (press.x - this.x0) / this.sx - a;
      this.ghost = { i, t, st: now, plan, tryMove, grab, len: b - a, x: press.x, y: press.y, ok: false, m: plan.mach[i], cost: plan.fees, tried: new Map() }; this.cv.style.cursor = 'grabbing';
    });
  }
  carry(x, y) {
    const g = this.ghost, { st, plan } = this.cur, row = clamp(Math.floor((y - this.y0) / this.rh), 0, NM - 1); g.x = x; g.y = y;
    if (MACHINES[row].g !== st.ops[g.i].g) { g.ok = false; const names = MACHINES.filter((m) => m.g === st.ops[g.i].g).map((m) => m.name.toLowerCase()); return this.say(x, y, `This job needs the ${names.length > 2 ? names.slice(0, -1).join(', ') + ' or ' + names.at(-1) : names.join(' or ')}`); }
    // It goes before the first open job that starts later than where it is held.
    const at = this.toWall(clamp(x - g.grab * this.sx, this.x0, this.W)), rest = st.ops.map((_, k) => k).filter((k) => k !== g.i && plan.mach[k] === row && plan.start[k] >= g.t).sort((a, b) => plan.start[a] - plan.start[b]);
    const next = rest.find((k) => st.cal.wall((plan.start[k] + plan.end[k]) / 2) > at) ?? null, id = `${row}/${next}`;
    if (!g.tried.has(id)) g.tried.set(id, g.tryMove(g.st, plan, g.i, row, next));
    const r = g.tried.get(id); Object.assign(g, { m: row, before: next, ok: r.ok, seq: r.seq, turn: r.turn, res: r.res });
    if (!r.ok) return this.say(x, y, 'It can’t go there: its parts wouldn’t be ready');
    const d = r.res.fees - plan.fees;
    this.say(x, y, Math.abs(d) < 1 ? 'Costs nothing' : d > 0 ? `Costs ${money(d)}, ${plural(r.res.late, 'order')} late` : `Saves ${money(-d)}`);
  }
  say(x, y, text) { const w = this.cv.clientWidth; this.tip.hidden = false; this.tip.textContent = text; this.tip.style.left = clamp(x, 130, w - 130) + 'px'; this.tip.style.top = y - 40 + 'px'; }
  set(st, plan, animate) { this.old = animate && this.cur ? this.cur : null; this.cur = { st, plan }; this.k = this.old ? 0 : 1; this.t0 = performance.now(); }
  // Position on the axis, in days since Monday 6 AM.
  pos(wall) { const d = Math.floor(wall / 1440), wd = d - PAST * 7; return clamp(wd, 0, DAYS) + (wd < 0 ? 0 : wd >= DAYS ? 0 : clamp((wall - d * 1440 - 360) / HOURS, 0, 1)); }
  toWall(x) { const p = clamp((x - this.x0) / (this.W - this.x0), 0, 0.9999) * DAYS, d = Math.floor(p); return (PAST * 7 + d) * 1440 + 360 + (p - d) * HOURS; }
  rows() { return this.cur && this.cur.plan.mach.includes(NM) ? NM + 1 : NM; }
  hit(x, y) {
    if (!this.cur || !this.W) return -1;
    const { st, plan } = this.cur, r = Math.floor((y - this.y0) / this.rh); if (r < 0 || r >= this.rows()) return -1;
    const w = this.toWall(x);
    for (let i = 0; i < st.ops.length; i++) if (plan.mach[i] === r && st.cal.wall(plan.start[i]) <= w && st.cal.end(plan.end[i]) >= w) return i;
    return -1;
  }
  draw(nowWall) {
    const { cv, cur } = this; if (!cur) return;
    const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    this.W = W; const x0 = this.x0 = this.open ? (W < 700 ? 88 : 124) : 0, n = this.rows(), y0 = this.y0 = 18, rh = this.rh = (H - y0 - 2) / n, sx = this.sx = (W - x0) / DAYS;
    const e = this.old ? clamp((performance.now() - this.t0) / 1300, 0, 1) : 1; if (e >= 1) this.old = null; const k = e * e * (3 - 2 * e);
    x.font = '500 11px Inter,system-ui,sans-serif'; x.textBaseline = 'middle';
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].forEach((d, i) => { x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(x0 + i * sx, 0, 1, H); x.fillStyle = '#6b6b70'; x.fillText(d, x0 + i * sx + 7, 9); });
    if (this.open) MACHINES.concat([{ name: 'Partner shop' }]).slice(0, n).forEach((m, i) => { x.fillStyle = i % 2 ? 'rgba(0,0,0,.018)' : 'rgba(0,0,0,.035)'; x.fillRect(0, y0 + i * rh, W, rh); x.fillStyle = '#4b4b50'; x.fillText(W < 700 ? m.name.replace('Assembly bench', 'Bench') : m.name, 4, y0 + (i + 0.5) * rh); });
    const { st, plan } = cur, seg = (S, P, i) => [this.pos(S.cal.wall(P.start[i])), this.pos(S.cal.end(P.end[i])), P.mach[i]];
    for (let i = 0; i < st.ops.length; i++) {
      if (plan.end[i] < T0 && !this.old) continue;
      let [a, b, r] = seg(st, plan, i);
      if (this.old) { const O = this.old, j = i < O.st.ops.length ? i : st.ops[i].cont; if (j != null && j < O.plan.start.length) { const [c, d, q] = seg(O.st, O.plan, j); a = c + (a - c) * k; b = d + (b - d) * k; r = q + (r - q) * k; } }
      if (b <= a + 0.0005) continue;
      const o = st.ops[i].order, hot = this.marked?.has(o), h = Math.max(1.5, rh - (this.open ? 4 : 1.4));
      x.fillStyle = hot ? '#ff7a1a' : o === this.focus ? '#0b0b0c' : this.late.has(o) ? '#e5484d' : plan.mach[i] === NM ? '#7d9bf5' : ['#c3c6cc', '#a9adb5', '#8f949d'][st.orders[o].model];
      x.globalAlpha = this.ghost?.i === i ? 0.25 : (this.focus >= 0 && o !== this.focus) || (this.marked && !hot) ? 0.35 : 1;
      const X = x0 + a * sx, Y = y0 + r * rh + (rh - h) / 2, w = Math.max(1, (b - a) * sx - 1); x.beginPath(); x.roundRect(X, Y, w, h, Math.min(3, h / 2, w / 2)); x.fill();
      if (this.open && w > 74 && rh > 13) { x.fillStyle = o === this.focus || this.late.has(o) || hot ? '#fff' : '#1b1c1f'; x.save(); x.beginPath(); x.rect(X + 4, Y, w - 8, h); x.clip(); x.fillText(st.orders[o].customer, X + 6, Y + h / 2 + 0.5); x.restore(); }
      x.globalAlpha = 1;
    }
    for (const [m, u] of this.down || []) { const c = u[2] ? '59,91,253' : '229,72,77'; const a = this.pos(st.cal.wall(u[0])), b = this.pos(st.cal.wall(u[1])); x.fillStyle = `rgba(${c},.16)`; x.fillRect(x0 + a * sx, y0 + m * rh, (b - a) * sx, rh); x.strokeStyle = `rgba(${c},.6)`; x.lineWidth = 1; x.strokeRect(x0 + a * sx + 0.5, y0 + m * rh + 0.5, (b - a) * sx - 1, Math.max(1, rh - 1)); }
    const g = this.ghost;
    if (g) { // the rows it may go to, and the job in your hand
      MACHINES.forEach((m, k) => { if (m.g === st.ops[g.i].g) { x.fillStyle = 'rgba(59,91,253,.09)'; x.fillRect(x0, y0 + k * rh, W, rh); } });
      if (g.ok && g.before != null) { x.fillStyle = '#3b5bfd'; x.fillRect(x0 + this.pos(st.cal.wall(plan.start[g.before])) * sx - 2, y0 + g.m * rh, 3, rh); }
      x.globalAlpha = 0.92; x.fillStyle = g.ok ? '#3b5bfd' : '#8f949d'; x.beginPath(); x.roundRect(g.x - g.grab * sx, g.y - rh / 2, Math.max(6, g.len * sx), Math.max(8, rh - 3), 4); x.fill(); x.globalAlpha = 1;
    }
    const nx = x0 + this.pos(nowWall) * sx; x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(x0, y0, nx - x0, H); x.fillStyle = '#0b0b0c'; x.fillRect(nx - 1, 0, 2, H); x.beginPath(); x.arc(nx, 6, 5, 0, 7); x.fill();
  }
}
