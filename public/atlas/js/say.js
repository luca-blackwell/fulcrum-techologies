// Words on screen: one title, one line under it, a few buttons, labels on the map.
const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Say {
  #count = 0;
  #labels = [];
  #box = document.querySelector('.say');
  constructor(city, wait) { this.city = city; this.wait = wait; }

  tell(title, sub = '') {
    const mine = ++this.#count;
    const put = () => {
      if (mine !== this.#count) return;
      $('title').textContent = title;
      $('sub').textContent = sub;
      this.#box.classList.remove('swap');
    };
    if (calm || $('title').textContent === title) { put(); return; }
    this.#box.classList.add('swap');
    this.wait(260).then(put);
  }

  sub(text) { $('sub').textContent = text; }

  /** main and more are lists of [words, action]; the first of main is the white one.
   * picks are rows of switches, [name, [words, on, action], ...]. */
  buttons(main = [], more = [], hint = '', picks = []) {
    const make = ([text, run], cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.className = cls;
      b.addEventListener('click', () => run(b));
      return b;
    };
    const row = document.createElement('div');
    row.className = 'more';
    row.append(...more.map((m) => make(m, 'link')));
    if (hint) row.append(hint);
    const rows = picks.map(([name, ...list]) => {
      const el = document.createElement('div');
      el.className = 'picks';
      el.role = 'group';
      el.ariaLabel = name;
      el.append(...list.map(([text, on, run]) => {
        const b = make([text, run], 'pick');
        b.setAttribute('aria-pressed', on);
        return b;
      }));
      return el;
    });
    $('acts').replaceChildren(...rows, ...main.map((m, i) => make(m, i ? '' : 'go')), row);
  }

  get resting() { return Boolean($('acts').querySelector('button')); }

  /** The part of the screen free of words and buttons. */
  room(buttons = true) {
    const top = this.#box.getBoundingClientRect().bottom, foot = document.querySelector('footer').getBoundingClientRect().top;
    const side = Math.max(26, innerWidth * 0.08);
    return { left: side, right: innerWidth - side, top: top + 70, bottom: (buttons ? $('acts').getBoundingClientRect().top : foot) - 50 };
  }

  labels(list) {
    this.#labels = list.map(([p, text, below, cls]) => {
      const el = document.createElement('div');
      el.textContent = text;
      if (cls) el.className = cls;
      return { p, el, below };
    });
    $('labels').replaceChildren(...this.#labels.map((l) => l.el));
    for (const l of this.#labels) l.half = l.el.offsetWidth / 2;
  }

  place() {
    const some = this.#labels.length, under = some ? this.#box.getBoundingClientRect().bottom : 0, over = some && this.resting ? $('acts').getBoundingClientRect().top : innerHeight;
    for (const { p, el, below, half } of this.#labels) {
      const [x, y, front] = this.city.screen(p);
      el.hidden = !front || x < -30 || x > innerWidth + 30 || y + (below ? 50 : -30) > over || y - (below ? 0 : 50) < under; // never on top of the words
      const cx = Math.min(innerWidth - half - 8, Math.max(half + 8, x));
      el.style.transform = `translate(${cx}px,${y}px) translate(-50%,${below ? '22px' : 'calc(-100% - 22px)'})`;
    }
  }
}
