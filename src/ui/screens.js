import { DIFFICULTIES, KEEPERS, TITLE } from '../config.js';
import { clock, h } from './dom.js';
import { ICONS } from './icons.js';

const [FIRST, SECOND] = TITLE.split(' & ');

/** Two tides, then the water goes out and stays out. */
const TIDE = `<svg class="tide" viewBox="0 0 420 60" aria-hidden="true" fill="none">
  <path class="mean" d="M0 26h420"/>
  <path class="sea" pathLength="1" d="M0 26c20-24 40-24 60 0s40 24 60 0 40-24 60 0 40 24 60 0 40-24 60 0 34 27 62 27h58"/>
  <path class="marks" d="M30 5v5M90 42v5M150 5v5M210 42v5M270 5v5"/>
  <circle cx="420" cy="53" r="3.4"/>
</svg>`;

const CONTROLS = [
  ['Move', ['W A S D']],
  ['Look and aim', ['Mouse']],
  ['Attack', ['Left click', 'F']],
  ['Ability', ['Right click', 'Q']],
  ['Roll', ['Space']],
  ['Light, help, fire', ['Hold E']],
  ['Turn back the watch', ['R']],
  ['Change keeper', ['1 2 3', 'Tab']],
  ['Pause', ['Esc', 'P']],
  ['Sound on or off', ['M']],
];

const ADVICE = [
  'A lit brazier mends any keeper standing close to it.',
  'Red marks on the ground show where something is about to land. Gold lanes stay safe.',
  'The watch fills as you fight. Turn it back to return to where you stood eight seconds ago, while your past self fights those seconds again beside you.',
  'A fallen keeper gets up after ten seconds, or sooner if you help. The night is lost when all three are down.',
  'A wrackback has a hard shell in front. Toll the bell to crack it, or get behind.',
];

const wordmark = (tag = 'h1') => h(tag, { class: 'wordmark' }, FIRST, h('span', {}, ' & '), SECOND);
const link = (label, click) => h('button', { class: 'link', type: 'button', click }, label);
const main = (label, click) => h('button', { class: 'main', type: 'button', 'data-first': true, click }, label);

/** Every page that is not the game itself. */
export class Screens {
  constructor(parent, settings, act) {
    this.settings = settings;
    this.act = act;
    this.root = h('div', { class: 'screens' });
    parent.append(this.root);
    this.back = null;
    window.addEventListener('keydown', (event) => {
      if (event.code !== 'Escape' || !this.back) return;
      event.preventDefault();
      this.back();
    });
  }

  #open(name, page, back = null) {
    this.root.dataset.screen = name;
    this.root.replaceChildren(page);
    this.back = back;
    page.querySelector('[data-first]')?.focus({ preventScroll: true, focusVisible: false });
  }

  close() {
    this.root.removeAttribute('data-screen');
    this.root.replaceChildren();
    this.back = null;
  }

  loading() {
    const fill = h('div', { class: 'fill' });
    this.#open('loading', h('section', { class: 'loading' }, wordmark(), h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Loading' }, fill), h('p', {}, 'Loading the harbor')));
    return (share) => (fill.style.transform = `scaleX(${share})`);
  }

  failed(message) {
    this.#open('loading', h('section', { class: 'loading' }, wordmark(), h('p', { class: 'trouble' }, message), main('Try again', () => window.location.reload())));
  }

  title() {
    const { settings } = this;
    const note = h('p', { class: 'note' }, DIFFICULTIES[settings.difficulty].note);
    const best = h('p', { class: 'best' });
    const show = () => {
      note.textContent = DIFFICULTIES[settings.difficulty].note;
      const time = settings.best[settings.difficulty];
      best.textContent = time === undefined ? '' : `Quickest night on a ${DIFFICULTIES[settings.difficulty].label.toLowerCase()}: ${clock(time)}`;
    };
    show();
    const seas = Object.values(DIFFICULTIES).map(({ id, label }) =>
      h('label', {}, h('input', { type: 'radio', name: 'sea', value: id, checked: settings.difficulty === id, change: () => { settings.set('difficulty', id); show(); } }), h('span', {}, label)),
    );
    const handheld = !window.matchMedia('(any-pointer: fine)').matches;
    this.#open(
      'title',
      h(
        'section',
        { class: 'title' },
        wordmark(),
        h('div', { html: TIDE }),
        h('p', { class: 'tagline' }, 'One night on the quay at Varrow Harbor'),
        handheld ? h('p', { class: 'trouble' }, 'You need a keyboard and a mouse to play.') : null,
        main('Light the lamps', () => this.act.start()),
        h('fieldset', {}, h('legend', {}, 'The sea tonight'), h('div', { class: 'seas' }, seas), note),
        h('nav', {}, link('How to play', () => this.guide(() => this.title())), link('Settings', () => this.options(() => this.title()))),
        best,
      ),
    );
  }

  /** Tells the opening a line at a time. Any key or click moves on. */
  tell(lines) {
    return new Promise((resolve) => {
      const words = h('p', { 'aria-live': 'polite' });
      const page = h('section', { class: 'intro' }, words, h('small', {}, 'Click or press a key to go on'));
      this.#open('intro', page);
      let at = -1;
      let timer = 0;
      const next = () => {
        clearTimeout(timer);
        at += 1;
        if (at >= lines.length) {
          window.removeEventListener('keydown', press);
          window.removeEventListener('mousedown', next);
          this.close();
          resolve();
          return;
        }
        words.textContent = lines[at];
        words.classList.remove('in');
        void words.offsetWidth;
        words.classList.add('in');
        timer = setTimeout(next, 6200);
      };
      const press = (event) => {
        if (event.repeat) return;
        event.preventDefault();
        next();
      };
      window.addEventListener('keydown', press);
      window.addEventListener('mousedown', next);
      next();
    });
  }

  pause() {
    this.#open(
      'pause',
      h(
        'section',
        { class: 'sheet small', role: 'dialog', 'aria-label': 'Paused' },
        h('h2', {}, 'Paused'),
        main('Back to the quay', () => this.act.resume()),
        h(
          'nav',
          {},
          link('How to play', () => this.guide(() => this.pause())),
          link('Settings', () => this.options(() => this.pause())),
          link('Start the night over', () => this.act.start()),
          link('Leave for the title', () => this.act.leave()),
        ),
      ),
      () => this.act.resume(),
    );
  }

  guide(back) {
    const keys = (list) => list.flatMap((key, i) => [i ? ' or ' : '', h('kbd', {}, key)]);
    this.#open(
      'guide',
      h(
        'section',
        { class: 'sheet', role: 'dialog', 'aria-label': 'How to play' },
        h('h2', {}, 'How to play'),
        h('p', { class: 'lead' }, 'Light the three braziers, hold the quay, and find out what took the tide. All three keepers fight at once. You play one, and the other two look after themselves.'),
        h('div', { class: 'columns' },
          h('dl', { class: 'keys' }, CONTROLS.map(([what, list]) => h('div', {}, h('dt', {}, what), h('dd', {}, keys(list))))),
          h('ul', { class: 'cast' }, KEEPERS.map((def) =>
            h('li', { style: `--tone:${def.color}` }, h('span', { class: 'icon', html: ICONS[def.id] }), h('div', {}, h('strong', {}, def.name), h('em', {}, def.role), h('p', {}, h('b', {}, `${def.ability.label}. `), def.ability.hint))))),
        ),
        h('ul', { class: 'advice' }, ADVICE.map((line) => h('li', {}, line))),
        main('Back', back),
      ),
      back,
    );
  }

  options(back) {
    const { settings } = this;
    const change = (name, value) => {
      settings.set(name, value);
      this.act.changed(name);
    };
    const slider = (label, name, low, high) => {
      const shown = h('output', {}, `${Math.round(settings[name] * 100)}%`);
      const input = h('input', { type: 'range', min: low, max: high, step: 0.05, value: settings[name], 'aria-label': label });
      input.addEventListener('input', () => {
        shown.textContent = `${Math.round(input.value * 100)}%`;
        change(name, Number(input.value));
      });
      return h('label', { class: 'row' }, h('span', {}, label), input, shown);
    };
    const pick = (label, name, choices) =>
      h('div', { class: 'row', role: 'radiogroup', 'aria-label': label }, h('span', {}, label), h('div', { class: 'choices' }, choices.map(([value, text]) =>
        h('label', {}, h('input', { type: 'radio', name, checked: settings[name] === value, change: () => change(name, value) }), h('span', {}, text)))));
    this.#open(
      'options',
      h(
        'section',
        { class: 'sheet', role: 'dialog', 'aria-label': 'Settings' },
        h('h2', {}, 'Settings'),
        pick('Sound', 'muted', [[false, 'On'], [true, 'Off']]),
        slider('Music', 'music', 0, 1),
        slider('Effects', 'effects', 0, 1),
        slider('Mouse speed', 'mouse', 0.2, 2.5),
        pick('Look up and down', 'invert', [[false, 'Normal'], [true, 'Inverted']]),
        slider('Camera shake', 'shake', 0, 1),
        pick('Picture', 'quality', [['auto', 'Automatic'], ['low', 'Light'], ['medium', 'Full'], ['high', 'Sharp']]),
        pick('Infinite health', 'infiniteHealth', [[false, 'Off'], [true, 'On']]),
        main('Back', back),
      ),
      back,
    );
  }

  lost({ canRetry, seconds }) {
    this.#open(
      'lost',
      h(
        'section',
        { class: 'sheet small' },
        h('h2', {}, 'The harbor went dark'),
        h('p', { class: 'lead' }, `The keepers held for ${clock(seconds)}.`),
        canRetry ? main('Go back to the last light', () => this.act.retry()) : main('Start the night over', () => this.act.start()),
        h('nav', {}, canRetry ? link('Start the night over', () => this.act.start()) : null, link('Leave for the title', () => this.act.leave())),
      ),
    );
  }

  won({ seconds, stats, quickest, difficulty }) {
    const total = Object.values(stats.damage).reduce((sum, amount) => sum + amount, 0) || 1;
    const rows = [
      ['Length of the night', clock(seconds)],
      ['Creatures sent back', stats.felled],
      ['Times the watch was turned', stats.echoes],
      ['Times a keeper fell', stats.falls],
    ];
    this.#open(
      'won',
      h(
        'section',
        { class: 'sheet small dawn' },
        h('h2', {}, 'The tide is in'),
        h('p', { class: 'lead' }, quickest ? `Your quickest night on a ${DIFFICULTIES[difficulty].label.toLowerCase()}.` : 'Varrow Harbor kept its lights until morning.'),
        h('dl', { class: 'tally' }, rows.map(([what, value]) => h('div', {}, h('dt', {}, what), h('dd', {}, String(value))))),
        h('ul', { class: 'shares' }, KEEPERS.map((def) => {
          const share = stats.damage[def.id] / total;
          return h('li', { style: `--tone:${def.color}` }, h('span', {}, def.name.split(' ')[0]), h('div', { class: 'bar' }, h('div', { class: 'fill', style: `transform:scaleX(${share.toFixed(3)})` })), h('span', {}, `${Math.round(share * 100)}%`));
        })),
        main('Play another night', () => this.act.start()),
        h('nav', {}, link('Leave for the title', () => this.act.leave())),
      ),
    );
  }
}
