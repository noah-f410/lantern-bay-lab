import { Vector3 } from 'three';
import { KEEPERS, UNDERTOW } from '../config.js';
import { clamp, damp, flatDistance } from '../core/math.js';
import { h } from './dom.js';
import { ICONS } from './icons.js';

const SPEAKERS = Object.fromEntries(KEEPERS.map((def) => [def.id, def]));
const DIAL = 2 * Math.PI * 21;
const REACH = 58;
/** Closer than this, a creature needs no sign to be found. */
const BESIDE = 9;
/** Room one sign needs at the edge of the screen, in pixels. */
const SIGN_HEIGHT = 62;

const TICKS = Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * Math.PI * 2;
  const at = (r) => `${(30 + Math.sin(a) * r).toFixed(2)} ${(30 - Math.cos(a) * r).toFixed(2)}`;
  return `M${at(14.5)}L${at(17)}`;
}).join('');

const WATCH = `<svg viewBox="0 0 60 60" aria-hidden="true">
  <path class="crown" d="M27 5.5h6M30 5.5V3M25.5 1.8a4.5 4.5 0 0 1 9 0"/>
  <circle class="rim" cx="30" cy="30" r="21"/>
  <circle class="charge" cx="30" cy="30" r="21" transform="rotate(-90 30 30)" stroke-dasharray="${DIAL}" stroke-dashoffset="${DIAL}"/>
  <path class="ticks" d="${TICKS}"/>
  <path class="hand" d="M30 31.5V17.5"/>
</svg>`;

/** Everything drawn over the picture while a night is being played. */
export class Hud {
  constructor(parent) {
    this.root = h('div', { class: 'hud', hidden: true });
    parent.append(this.root);
    this.point = new Vector3();
    this.marks = [];
    this.offs = [];
    this.seen = {};
    this.lineLeft = 0;
    this.bannerLeft = 0;
    this.hurt = 0;
    this.build();
  }

  build() {
    this.edges = h('div', { class: 'edges' });
    this.sight = h('div', { class: 'sight' }, h('i'), h('i'), h('i'), h('i'));
    this.goal = h('p', { class: 'goal-text', 'aria-live': 'polite' });
    this.pips = h('div', { class: 'pips' });
    this.wave = h('p', { class: 'wave' });
    this.bossFill = h('div', { class: 'fill' });
    this.bossLag = h('div', { class: 'lag' });
    this.boss = h(
      'div',
      { class: 'boss' },
      h('p', {}, 'The Undertow'),
      h('div', { class: 'bar' }, this.bossLag, this.bossFill, h('b', { style: `left:${UNDERTOW.second * 100}%` }), h('b', { style: `left:${UNDERTOW.dark * 100}%` })),
    );
    this.banner = h('div', { class: 'banner' }, h('strong'), h('span'));
    this.marksRoot = h('div', { class: 'marks' });

    this.crew = KEEPERS.map((def, i) => {
      const fill = h('div', { class: 'fill' });
      const row = h(
        'li',
        { style: `--tone:${def.color}` },
        h('kbd', {}, String(i + 1)),
        h('span', { class: 'icon', html: ICONS[def.id] }),
        h('div', { class: 'who' }, h('strong', {}, def.name), h('div', { class: 'bar' }, fill)),
        h('span', { class: 'ready', title: 'Ability ready' }),
      );
      return { def, row, fill };
    });

    const slot = (name, key) => {
      const label = h('span', { class: 'label' });
      const icon = h('span', { class: 'icon' });
      const wait = h('span', { class: 'wait' });
      const root = h('div', { class: `slot ${name}` }, h('div', { class: 'face' }, icon, wait), label, h('kbd', {}, key));
      return { root, label, icon, wait };
    };
    this.slots = { attack: slot('attack', 'Click'), ability: slot('ability', 'Q'), dodge: slot('dodge', 'Space') };
    this.slots.dodge.label.textContent = 'Roll';
    this.slots.dodge.icon.innerHTML = ICONS.dodge;
    this.watch = h('div', { class: 'slot watch' }, h('div', { class: 'dial', html: WATCH }), h('span', { class: 'label' }, 'Turn back'), h('kbd', {}, 'R'));
    this.charge = this.watch.querySelector('.charge');
    this.hand = this.watch.querySelector('.hand');

    this.promptFill = h('div', { class: 'fill' });
    this.promptText = h('span');
    this.prompt = h('div', { class: 'prompt' }, h('kbd', {}, 'E'), h('div', {}, this.promptText, h('div', { class: 'bar' }, this.promptFill)));
    this.line = h('p', { class: 'line', 'aria-live': 'polite' });

    this.root.append(
      this.edges,
      this.marksRoot,
      this.sight,
      h('div', { class: 'goal' }, this.goal, this.pips, this.wave),
      this.boss,
      this.banner,
      h('div', { class: 'low' }, this.prompt, this.line),
      h('ul', { class: 'crew' }, this.crew.map(({ row }) => row)),
      h('div', { class: 'slots' }, this.slots.attack.root, this.slots.ability.root, this.slots.dodge.root, this.watch),
    );
  }

  listen(game) {
    this.quiet();
    this.game = game;
    const on = (type, run) => this.offs.push(game.on(type, run));
    on('objective', ({ text, stage }) => {
      this.goal.textContent = text;
      this.stage = stage;
      this.wave.textContent = '';
      this.root.dataset.stage = stage;
    });
    on('wave', ({ number, of }) => {
      this.wave.textContent = `Wave ${number} of ${of}`;
    });
    on('say', ({ who, text }) => this.say(who, text));
    on('banner', ({ title, detail }) => {
      this.banner.children[0].textContent = title;
      this.banner.children[1].textContent = detail;
      this.banner.classList.add('on');
      this.bannerLeft = 4.6;
    });
    on('impact', ({ source }) => {
      if (source === game.active) this.#blink(this.sight, 'hit');
    });
    on('heroHit', ({ hero, amount }) => {
      if (hero === game.active) this.hurt = Math.min(1, this.hurt + 0.3 + amount * 0.015);
    });
    on('echoDenied', () => this.#blink(this.watch, 'no'));
    on('switch', () => {
      this.hurt = 0;
      this.#dress(game.active.def);
    });
    this.#dress(game.active.def);
    this.pips.replaceChildren(...game.braziers.map(() => h('span', { html: ICONS.brazier })));
  }

  quiet() {
    for (const off of this.offs) off();
    this.offs = [];
    this.seen = {};
    this.hurt = 0;
    this.lag = 1;
    this.lineLeft = 0;
    this.bannerLeft = 0;
    this.line.classList.remove('on');
    this.banner.classList.remove('on');
    this.wave.textContent = '';
  }

  show(on) {
    this.root.hidden = !on;
  }

  say(who, text) {
    const { name, color } = SPEAKERS[who];
    this.line.replaceChildren(h('strong', { style: `color:${color}` }, name.split(' ')[0]), ` ${text}`);
    this.line.classList.add('on');
    this.lineLeft = Math.max(3.1, 1.2 + text.length * 0.055);
  }

  /** Restarts a short animation, even if it is already running. */
  #blink(element, name) {
    element.classList.remove(name);
    void element.offsetWidth;
    element.classList.add(name);
  }

  #dress(def) {
    const { attack, ability } = this.slots;
    attack.label.textContent = def.attack.label;
    attack.icon.innerHTML = ICONS.strike;
    ability.label.textContent = def.ability.label;
    ability.icon.innerHTML = ICONS[def.id];
    this.root.style.setProperty('--tone', def.color);
  }

  /** Writes to the page only when something changed. */
  #put(key, value, write) {
    if (this.seen[key] === value) return;
    this.seen[key] = value;
    write(value);
  }

  update(dt, game, rig) {
    this.#crew(game);
    this.#slots(game);
    this.#goal(game);
    this.#boss(dt, game);
    this.#prompt(game);
    this.#mark(game, rig.camera);
    this.#put('target', rig.onTarget, (on) => this.sight.classList.toggle('on', on));

    this.lineLeft -= dt;
    this.#put('line', this.lineLeft > 0, (on) => on || this.line.classList.remove('on'));
    if (this.lineLeft > 0) this.seen.line = true;
    this.bannerLeft -= dt;
    if (this.bannerLeft <= 0) this.banner.classList.remove('on');

    const { active } = game;
    const low = active.standing ? clamp(1 - active.hp / active.maxHp / 0.35, 0, 1) : 1;
    this.hurt = Math.max(0, this.hurt - dt * 1.6);
    const edge = Math.max(this.hurt, low * (0.5 + 0.14 * Math.sin(performance.now() / 260)));
    this.#put('edge', Math.round(edge * 50), (value) => (this.edges.style.opacity = value / 50));
  }

  #crew(game) {
    game.heroes.forEach((hero, i) => {
      const { row, fill } = this.crew[i];
      const share = Math.round((hero.hp / hero.maxHp) * 200) / 200;
      this.#put(`hp${i}`, share, (value) => (fill.style.transform = `scaleX(${value})`));
      this.#put(`look${i}`, `${hero === game.active}${hero.standing}${share < 0.35}${hero.cooldowns.ability <= 0}`, () => {
        row.classList.toggle('active', hero === game.active);
        row.classList.toggle('down', !hero.standing);
        row.classList.toggle('low', share < 0.35);
        row.classList.toggle('charged', hero.cooldowns.ability <= 0);
      });
    });
  }

  #slots(game) {
    const { active } = game;
    const wait = (slot, key, left, full) => {
      this.#put(key, Math.ceil((left / full) * 60), (value) => {
        slot.wait.style.transform = `scaleY(${value / 60})`;
        slot.root.classList.toggle('waiting', value > 0);
      });
    };
    wait(this.slots.ability, 'ability', active.cooldowns.ability, active.def.ability.cooldown);
    wait(this.slots.dodge, 'dodge', active.cooldowns.dodge, active.def.dodge.cooldown + 0.46);
    this.#put('charge', Math.floor(game.echoCharge * 100), (value) => {
      this.charge.setAttribute('stroke-dashoffset', DIAL * (1 - value / 100));
      this.hand.setAttribute('transform', `rotate(${value * 3.6} 30 30)`);
      this.watch.classList.toggle('full', value >= 100);
    });
  }

  #goal(game) {
    const lamps = this.stage === 'lamps' || this.stage === 'dark';
    this.#put('lamps', lamps, (on) => (this.pips.hidden = !on));
    game.braziers.forEach(({ lit }, i) => this.#put(`pip${i}`, lit, (on) => this.pips.children[i].classList.toggle('lit', on)));
  }

  #boss(dt, { undertow }) {
    const on = undertow.visible && undertow.phase !== 'waking' && undertow.phase !== 'dying';
    this.#put('boss', on, (value) => this.boss.classList.toggle('on', value));
    if (!on) return;
    this.lag = damp(this.lag, undertow.share, 2.5, dt);
    this.#put('bossHp', Math.round(undertow.share * 500), (value) => (this.bossFill.style.transform = `scaleX(${value / 500})`));
    this.#put('bossLag', Math.round(this.lag * 500), (value) => (this.bossLag.style.transform = `scaleX(${value / 500})`));
    this.#put('bossShut', !undertow.vulnerable, (value) => this.boss.classList.toggle('shut', value));
  }

  #prompt({ interaction }) {
    this.#put('prompt', interaction?.label ?? '', (label) => {
      this.prompt.classList.toggle('on', Boolean(label));
      if (label) this.promptText.textContent = label;
    });
    if (interaction) this.#put('progress', Math.round(interaction.target.progress * 100), (value) => (this.promptFill.style.transform = `scaleX(${value / 100})`));
  }

  /** Pins a small sign over each place that matters, or to the edge when it is out of sight. */
  #mark(game, camera) {
    const wanted = game.marks();
    while (this.marks.length < wanted.length) {
      const icon = h('span', { class: 'icon' });
      const far = h('small');
      const arrow = h('i');
      const root = h('div', { class: 'mark' }, arrow, icon, far);
      this.marksRoot.append(root);
      this.marks.push({ root, icon, far, arrow, kind: null });
    }
    camera.updateMatrixWorld();
    const edges = [];
    this.marks.forEach((sign, i) => {
      const mark = wanted[i];
      sign.root.hidden = !mark;
      if (!mark) return;
      if (sign.kind !== mark.kind) {
        sign.kind = mark.kind;
        sign.icon.innerHTML = ICONS[mark.kind];
        sign.root.dataset.kind = mark.kind;
      }
      const at = this.point.set(mark.x, mark.y + 0.7, mark.z).applyMatrix4(camera.matrixWorldInverse);
      const behind = at.z > -0.2;
      let { x, y } = at;
      if (!behind) ({ x, y } = at.applyMatrix4(camera.projectionMatrix));
      const outside = behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.8;
      if (outside) {
        if (behind) y = -Math.abs(y) - 0.4;
        const k = Math.min(0.88 / Math.max(1e-3, Math.abs(x)), 0.66 / Math.max(1e-3, Math.abs(y)));
        x *= k;
        y *= k;
        sign.arrow.style.transform = `rotate(${Math.atan2(x * camera.aspect, y)}rad)`;
      }
      sign.root.classList.toggle('edge', outside);
      Object.assign(sign, { x, y });
      if (outside) edges.push(sign);
      const metres = Math.round(flatDistance(mark, game.active.pos));
      // A creature in plain sight already has its health above it.
      sign.root.hidden = mark.kind === 'creature' && !outside && metres < BESIDE;
      const label = mark.hero ? `${Math.max(0, Math.ceil(10 - mark.hero.downFor))}s` : `${Math.min(metres, REACH)} m`;
      if (sign.text !== label) {
        sign.text = label;
        sign.far.textContent = label;
      }
      sign.root.classList.toggle('near', !mark.hero && metres < 4);
    });
    this.#spread(edges);
    for (const { root, x, y } of this.marks) {
      if (!root.hidden) root.style.transform = `translate(${((x + 1) * 50).toFixed(2)}vw, ${((1 - y) * 50).toFixed(2)}vh)`;
    }
  }

  /** Moves signs down that would otherwise sit on top of another at the same edge. */
  #spread(signs) {
    const gap = (2 * SIGN_HEIGHT) / window.innerHeight;
    signs.sort((a, b) => b.y - a.y);
    signs.forEach((sign, i) => {
      for (const above of signs.slice(0, i)) {
        if (Math.abs(above.x - sign.x) < 0.12 && above.y - sign.y < gap) sign.y = above.y - gap;
      }
    });
  }
}
