const NOTES = { c: 0, 'c#': 1, d: 2, 'd#': 3, e: 4, f: 5, 'f#': 6, g: 7, 'g#': 8, a: 9, 'a#': 10, b: 11 };
const pitch = (name) => {
  const [, note, octave] = name.match(/^([a-g]#?)(\d)$/);
  return 440 * 2 ** ((NOTES[note] - 9) / 12 + Number(octave) - 4);
};

const CHORDS = {
  dm: ['d3', 'a3', 'd4', 'f4'],
  bb: ['a#2', 'f3', 'a#3', 'd4'],
  c: ['c3', 'g3', 'c4', 'e4'],
  gm: ['g2', 'd3', 'a#3', 'd4'],
  f: ['f2', 'c3', 'a3', 'c4'],
  a: ['a2', 'e3', 'a3', 'c#4'],
  d: ['d3', 'a3', 'd4', 'f#4'],
  g: ['g2', 'd3', 'b3', 'd4'],
  bm: ['b2', 'f#3', 'b3', 'd4'],
};

/** Each tune is eight bars of six beats. A dash holds the note before it, and a dot rests. */
const tune = (chords, text) => ({
  chords: chords.split(' '),
  bars: text.split('|').map((bar) => bar.trim().split(/\s+/)),
});

const TUNES = {
  watch: tune('dm dm bb c gm dm a a', 'd5 - f5 e5 - d5 | a4 - - . . . | a#4 - d5 c5 - a#4 | g4 - - e4 - - | a#4 c5 d5 g5 - - | f5 - e5 d5 - - | c#5 - d5 e5 - - | a4 - - - - .'),
  siege: tune('dm c bb a dm c gm a', 'a4 . a4 d5 - - | c5 - a#4 g4 - - | f4 . f4 a#4 - - | a4 - - c#5 - - | d5 . d5 f5 - - | e5 - c5 g4 - - | a#4 - a4 g4 - - | a4 - - - - .'),
  light: tune('f c gm dm bb f c a', 'a4 - c5 f5 - - | e5 - d5 c5 - - | d5 - a#4 g4 - - | a4 - d5 f5 - - | f5 e5 d5 a#4 - - | c5 - a4 f4 - - | g4 - c5 e5 - - | c#5 - - e5 - -'),
  morning: tune('d d g a bm g a d', 'd5 - f#5 e5 - d5 | a4 - - . . . | b4 - d5 c#5 - b4 | a4 - - e4 - - | b4 c#5 d5 f#5 - - | g5 - f#5 e5 - - | c#5 - d5 e5 - - | d5 - - - - -'),
};

/** What each part of the night sounds like. Beats are per minute; the rest are how loud each part plays. */
const MOODS = {
  quiet: { beats: 150, tune: 'watch' },
  title: { beats: 158, tune: 'watch', pad: 0.8, harp: 0.7, lead: 0.7 },
  lamps: { beats: 170, tune: 'watch', pad: 0.75, harp: 0.35, bass: 0.35 },
  hold: { beats: 252, tune: 'siege', pad: 0.5, bass: 0.8, drums: 0.75, strings: 0.55 },
  hush: { beats: 120, tune: 'watch', drone: 0.7 },
  undertow: { beats: 276, tune: 'siege', pad: 0.55, bass: 1, drums: 1, strings: 0.85, horn: 0.6 },
  dark: { beats: 146, tune: 'watch', drone: 0.55, box: 0.9, pulse: 0.8 },
  beam: { beats: 276, tune: 'light', pad: 0.9, bass: 0.9, drums: 0.8, strings: 0.7, horn: 1 },
  won: { beats: 164, tune: 'morning', pad: 0.95, harp: 0.8, lead: 0.85, bass: 0.4 },
  lost: { beats: 120, tune: 'watch', drone: 0.5, box: 0.35 },
};
const PARTS = ['pad', 'harp', 'lead', 'bass', 'drums', 'strings', 'horn', 'drone', 'box', 'pulse'];

const PATTERN = {
  low: [1, 0, 0, 0.75, 0, 0],
  mid: [0, 0, 0.5, 0, 0.3, 0.7],
  tick: [0.4, 0.2, 0.3, 0.5, 0.2, 0.35],
};
const AHEAD = 0.2;

/** Plays the score a moment ahead of time, one beat after another. */
export class Music {
  constructor(engine) {
    this.engine = engine;
    this.levels = Object.fromEntries(PARTS.map((part) => [part, 0]));
    this.boost = 0;
    this.play('quiet');
  }

  play(name) {
    if (this.name === name) return;
    const before = this.mood;
    this.name = name;
    this.mood = MOODS[name];
    if (before?.tune !== this.mood.tune || before?.beats !== this.mood.beats) {
      this.beat = 0;
      this.next = this.engine.now + 0.12;
    }
  }

  update() {
    const { engine } = this;
    // After a pause, start again from now instead of rushing to catch up.
    if (this.next < engine.now) this.next = engine.now + 0.03;
    while (this.next < engine.now + AHEAD) {
      this.#beat(this.next);
      this.next += 60 / this.mood.beats;
      this.beat += 1;
    }
  }

  #beat(at) {
    const { mood, levels, beat } = this;
    const length = 60 / mood.beats;
    for (const part of PARTS) {
      let goal = mood[part] ?? 0;
      if (part === 'drums' || part === 'bass') goal = Math.max(goal, this.boost * 0.5);
      levels[part] += (goal - levels[part]) * (goal > levels[part] ? 0.3 : 0.16);
    }
    const { chords, bars } = TUNES[mood.tune];
    const bar = Math.floor(beat / 6);
    const step = beat % 6;
    const chord = CHORDS[chords[bar % 8]].map(pitch);
    const strain = Math.floor(bar / 8);
    const heard = (part) => levels[part] > 0.03;

    if (step === 0 && heard('pad')) this.#pad(chord, at, length * 6, levels.pad);
    if (step === 0 && bar % 2 === 0 && heard('drone')) this.#drone(at, length * 12, levels.drone);
    if (heard('harp')) this.#harp(chord, step, bar, at, levels.harp);
    if (heard('bass')) this.#bass(chord[0], step, at, length, levels.bass);
    if (heard('strings')) this.#strings(chord, step, at, length, levels.strings);
    if (heard('drums')) this.#drums(step, bar, at, levels.drums);
    if (heard('pulse') && (step === 0 || step === 1)) this.#thump(at, 0.5 * levels.pulse * (step ? 0.6 : 1), 58);

    const note = bars[bar % 8][step];
    if (note === '-' || note === '.') return;
    let held = 1;
    while (step + held < 6 && bars[bar % 8][step + held] === '-') held += 1;
    const freq = pitch(note);
    if (heard('lead') && strain % 2 === 0) this.#lead(freq, at, held * length, levels.lead);
    if (heard('horn') && strain % 2 === 1) this.#horn(freq / 2, at, held * length, levels.horn);
    if (heard('box')) this.#box(freq, at, levels.box);
  }

  #pad(chord, at, length, level) {
    chord.forEach((freq, i) => {
      for (const detune of [-7, 6]) {
        this.engine.tone({ freq, type: 'sawtooth', detune, at, attack: length * 0.35, hold: length * 0.3, release: length * 0.75, gain: 0.021 * level, pan: (i - 1.5) * 0.35, wet: 0.5, music: true, filter: { from: 420, to: 780, over: length * 0.6 } });
      }
    });
  }

  #drone(at, length, level) {
    for (const [freq, detune] of [[36.71, 0], [36.71, 9], [55, -5], [73.42, 4]]) {
      this.engine.tone({ freq, detune, type: 'sawtooth', at, attack: length * 0.4, hold: length * 0.2, release: length * 0.8, gain: 0.075 * level, wet: 0.4, music: true, filter: { from: 120, to: 230, over: length * 0.7 } });
    }
  }

  #harp(chord, step, bar, at, level) {
    const order = bar % 2 ? [3, 1, 2, 3, 2, 1] : [0, 1, 2, 3, 2, 1];
    const freq = chord[order[step]] * (step === 3 ? 2 : 1);
    this.engine.tone({ freq, type: 'triangle', at, attack: 0.006, release: 1.1, gain: 0.075 * level * (step === 0 ? 1.2 : 0.85), pan: (step - 2.5) * 0.14, wet: 0.5, music: true });
    this.engine.tone({ freq: freq * 2, at, attack: 0.003, release: 0.4, gain: 0.02 * level, pan: (step - 2.5) * 0.14, wet: 0.5, music: true });
  }

  #bass(root, step, at, length, level) {
    if (step !== 0 && step !== 3 && !(step === 5 && level > 0.7)) return;
    const freq = root / (root > 100 ? 2 : 1);
    this.engine.tone({ freq, type: 'sawtooth', at, attack: 0.012, hold: length * 0.7, release: length * 1.1, gain: 0.13 * level, music: true, filter: { from: 340, to: 130 } });
    this.engine.tone({ freq: freq / 2 < 34 ? freq : freq / 2, at, attack: 0.012, hold: length * 0.8, release: length, gain: 0.13 * level, music: true });
  }

  #strings(chord, step, at, length, level) {
    const stress = [1, 0.5, 0.7, 0.9, 0.5, 0.75][step];
    const pair = [chord[1], chord[step % 3 === 2 ? 3 : 2]];
    pair.forEach((freq, i) => {
      this.engine.tone({ freq, type: 'sawtooth', detune: i ? 5 : -5, at, attack: 0.014, hold: length * 0.22, release: length * 0.55, gain: 0.042 * level * stress, pan: i ? 0.4 : -0.4, wet: 0.25, music: true, filter: { from: 1500, to: 620 } });
    });
  }

  #drums(step, bar, at, level) {
    const low = PATTERN.low[step] + (bar % 4 === 3 && step > 3 ? 0.6 : 0);
    if (low) this.#thump(at, 0.5 * low * level, 72);
    const mid = PATTERN.mid[step];
    if (mid) {
      this.engine.tone({ freq: 205, to: 96, at, release: 0.17, gain: 0.17 * mid * level, pan: step === 2 ? -0.35 : 0.35, wet: 0.2, music: true });
      this.engine.hiss({ at, release: 0.06, gain: 0.05 * mid * level, pan: step === 2 ? -0.35 : 0.35, music: true, filter: { from: 1500 } });
    }
    this.engine.hiss({ at, release: 0.045, gain: 0.032 * PATTERN.tick[step] * level, pan: 0.2, music: true, filter: { type: 'highpass', from: 6400 } });
  }

  #thump(at, gain, freq) {
    this.engine.tone({ freq: freq * 1.7, to: freq * 0.62, at, release: 0.34, gain, wet: 0.12, music: true });
    this.engine.hiss({ at, release: 0.05, gain: gain * 0.2, music: true, filter: { from: 700 } });
  }

  #lead(freq, at, length, level) {
    this.engine.tone({ freq, at, attack: 0.02, hold: length * 0.5, release: length * 0.5 + 0.7, gain: 0.085 * level, wet: 0.6, music: true, wobble: { rate: 5.1, depth: freq * 0.004 } });
    this.engine.tone({ freq: freq * 2, type: 'triangle', at, attack: 0.01, release: 0.5, gain: 0.016 * level, wet: 0.6, music: true });
  }

  #horn(freq, at, length, level) {
    for (const detune of [-6, 6]) {
      this.engine.tone({ freq, detune, type: 'sawtooth', at, attack: 0.05, hold: length * 0.7, release: length * 0.3 + 0.16, gain: 0.062 * level, pan: detune / 20, wet: 0.45, music: true, filter: { from: 420, to: 1250, over: 0.14 } });
    }
  }

  #box(freq, at, level) {
    this.engine.tone({ freq: freq * 2, at, attack: 0.002, release: 1.5, gain: 0.06 * level, pan: 0.15, wet: 0.7, music: true });
    this.engine.tone({ freq: freq * 5.4, at, attack: 0.001, release: 0.22, gain: 0.014 * level, pan: 0.15, wet: 0.7, music: true });
  }
}
