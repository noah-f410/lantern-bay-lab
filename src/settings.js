const KEY = 'ebb-and-toll';

const gentle = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const DEFAULTS = () => ({
  difficulty: 'calm',
  music: 0.7,
  effects: 0.9,
  mouse: 1,
  invert: false,
  shake: gentle() ? 0.25 : 1,
  quality: 'auto',
  infiniteHealth: false,
  muted: false,
  best: {},
});

/** What the player chose, kept between visits when the browser allows it. */
export class Settings {
  constructor() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
    } catch {
      // Private windows can refuse storage. The defaults still work.
    }
    Object.assign(this, DEFAULTS(), saved);
  }

  set(name, value) {
    this[name] = value;
    try {
      localStorage.setItem(KEY, JSON.stringify(this));
    } catch {
      // Nothing to do: the choice still holds until the page closes.
    }
  }

  /** Records a finished night and says whether it is the quickest so far. */
  finished(difficulty, seconds) {
    const before = this.best[difficulty];
    if (before !== undefined && before <= seconds) return false;
    this.set('best', { ...this.best, [difficulty]: seconds });
    return true;
  }
}
