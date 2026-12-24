// Plays recorded lines one after another and says where it is, so the text
// and the pictures can follow. Works the same with sound off.

let info = null;
export async function voices() { return (info ||= await fetch('/corva/voice/voice.json').then((r) => { if (!r.ok) throw new Error('voice'); return r.json(); })); }

export function playLines(keys, { onLine = () => {}, onTime = () => {}, onEnd = () => {}, gap = 0.35, muted = false } = {}) {
  let i = -1, raf = 0, stopped = false, paused = false, audio = new Audio(), base = 0, mark = 0, silent = muted;
  audio.preload = 'auto';
  const dur = () => info[keys[i]].dur;
  const now = () => (silent ? base + (paused ? 0 : (performance.now() - mark) / 1000) : audio.currentTime);
  function next() {
    if (stopped) return; i++;
    if (i >= keys.length) { stop(); onEnd(); return; }
    base = 0; mark = performance.now(); onLine(i, keys[i]);
    if (!silent) { audio.src = `/corva/voice/${keys[i]}.mp3?v=${info[keys[i]].hash}`; audio.play().catch(() => { if (!stopped && !paused) { silent = true; mark = performance.now(); } }); }
    if (keys[i + 1] && !silent) fetch(`/corva/voice/${keys[i + 1]}.mp3?v=${info[keys[i + 1]].hash}`).catch(() => {});
    cancelAnimationFrame(raf); tick();
  }
  function tick() {
    if (stopped) return; const t = now(), d = dur();
    onTime(i, Math.min(t, d), d, info[keys[i]].level[Math.floor(t * 20)] / 9 || 0);
    if (!paused && (silent ? t >= d + gap : audio.ended)) { if (silent) return next(); setTimeout(next, gap * 1000); return; }
    raf = requestAnimationFrame(tick);
  }
  function stop() { stopped = true; cancelAnimationFrame(raf); audio.pause(); audio.removeAttribute('src'); }
  // The first play() has to happen inside the click, or Safari keeps it quiet.
  next();
  return {
    stop, get i() { return i; }, get paused() { return paused; },
    pause() { if (paused) return; base = now(); paused = true; audio.pause(); },
    resume() { if (!paused) return; paused = false; mark = performance.now(); if (!silent) audio.play().catch(() => {}); },
    mute(v) { if (v === silent) return; if (v) { base = audio.currentTime; mark = performance.now(); audio.pause(); silent = true; } else { silent = false; audio.src = `/corva/voice/${keys[i]}.mp3?v=${info[keys[i]].hash}`; const at = now(); audio.currentTime = at || 0; audio.play().catch(() => { silent = true; }); } },
  };
}

// The browser's own voice, for sentences that change every time. Only voices
// that live on the device are used, so nothing is sent anywhere.
export function speak(text, { onWord = () => {}, onEnd = () => {} } = {}) {
  const S = globalThis.speechSynthesis; if (!S) return null;
  const list = S.getVoices().filter((v) => v.localService && /^en/i.test(v.lang)), v = list.find((x) => /Samantha|Ava|Allison|Aria|Jenny|Zira/i.test(x.name)) || list.find((x) => /en.US/i.test(x.lang)) || list[0];
  if (!v) return null;
  S.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = 1.02;
  u.onboundary = (e) => { if (e.name !== 'sentence') onWord(e.charIndex); }; u.onend = onEnd; u.onerror = onEnd; S.speak(u);
  return { stop() { u.onend = u.onerror = null; S.cancel(); } };
}
globalThis.speechSynthesis?.getVoices(); // some browsers only load the list after being asked once
