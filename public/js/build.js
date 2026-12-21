// "How it's built" pages: detail-level switch and the section highlight in the nav.
(() => {
  const btns = document.querySelectorAll('.mode button');
  const set = (m) => {
    document.body.classList.toggle('plainonly', m === 'plain');
    btns.forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
    try { localStorage.setItem('build-mode', m); } catch { /* private mode */ }
  };
  btns.forEach((b) => b.addEventListener('click', () => set(b.dataset.mode)));
  try { if (localStorage.getItem('build-mode') === 'plain') set('plain'); } catch { /* ignore */ }

  const links = [...document.querySelectorAll('#toc a')];
  if (!links.length || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
  }, { rootMargin: '-40% 0px -55% 0px' });
  links.forEach((a) => { const s = document.querySelector(a.getAttribute('href')); if (s) io.observe(s); });
})();
