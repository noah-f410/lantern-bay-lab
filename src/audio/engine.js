const BUSIEST = 90;
const QUIET = 0.0001;

/** How loud each overtone of a cast bell is, and how long it rings compared to the main note. */
const BELL = [
  [0.5, 0.5, 1],
  [1, 0.8, 0.82],
  [1.19, 0.55, 0.62],
  [1.5, 0.3, 0.45],
  [2, 0.6, 0.4],
  [2.74, 0.24, 0.24],
  [3.01, 0.16, 0.18],
  [4.17, 0.1, 0.1],
];

/** Sound up to the knee passes untouched. Anything louder is rounded off below the ceiling. */
const KNEE = 0.6;
const CEILING = 0.95;
const HEADROOM = 3;

function rounded() {
  const curve = new Float32Array(6145);
  for (let i = 0; i < curve.length; i += 1) {
    const loud = ((i / (curve.length - 1)) * 2 - 1) * HEADROOM;
    const size = Math.abs(loud);
    const over = CEILING - KNEE;
    curve[i] = Math.sign(loud) * (size < KNEE ? size : KNEE + over * Math.tanh((size - KNEE) / over));
  }
  return curve;
}

/** The few building blocks every sound is made from: tones, hiss and bells in a shared room. */
export class Engine {
  constructor(context = new AudioContext({ latencyHint: 'interactive' })) {
    this.context = context;
    this.voices = 0;
    this.out = this.gain(0.9);
    const limiter = context.createDynamicsCompressor();
    Object.assign(limiter.threshold, { value: -15 });
    Object.assign(limiter.ratio, { value: 6 });
    Object.assign(limiter.attack, { value: 0.004 });
    Object.assign(limiter.release, { value: 0.2 });
    // Cannon fire gets past the compressor, so the last step keeps it from crackling.
    const round = context.createWaveShaper();
    round.curve = rounded();
    this.out.connect(limiter).connect(this.gain(1 / HEADROOM)).connect(round).connect(context.destination);
    this.music = this.gain(0.7, this.out);
    this.effects = this.gain(0.9, this.out);
    this.white = this.#noise(2, () => Math.random() * 2 - 1);
    let last = 0;
    this.brown = this.#noise(6, () => {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      return last * 3.4;
    });
    // Stone walls and open water: a room made of fading noise.
    const room = context.createConvolver();
    room.buffer = this.#room(2.6);
    this.musicRoom = this.gain(1, room);
    this.effectsRoom = this.gain(1, room);
    room.connect(this.gain(0.55, this.out));
  }

  get now() {
    return this.context.currentTime;
  }

  gain(value, to = null) {
    const node = this.context.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  }

  #noise(seconds, next) {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, seconds * sampleRate, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = next();
    // Blend the end into the start, so a loop has no click.
    const seam = Math.floor(sampleRate * 0.05);
    for (let i = 0; i < seam; i += 1) {
      const k = i / seam;
      data[data.length - seam + i] = data[data.length - seam + i] * (1 - k) + data[i] * k;
    }
    return buffer;
  }

  #room(seconds) {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(2, seconds * sampleRate, sampleRate);
    for (let side = 0; side < 2; side += 1) {
      const data = buffer.getChannelData(side);
      let soft = 0;
      for (let i = 0; i < data.length; i += 1) {
        const t = i / data.length;
        soft += (Math.random() * 2 - 1 - soft) * (0.75 - 0.6 * t);
        data[i] = soft * (1 - t) ** 3.2 * 0.5;
      }
    }
    return buffer;
  }

  /** Fades a voice in and out, places it left or right, and sends some of it to the room. */
  #voice(source, { at, attack, hold, release, gain, pan, wet, music, filter }) {
    const { context } = this;
    const end = at + attack + hold + release;
    const amp = this.gain(0);
    amp.gain.setValueAtTime(QUIET, at);
    amp.gain.exponentialRampToValueAtTime(Math.max(QUIET, gain), at + attack);
    amp.gain.setValueAtTime(Math.max(QUIET, gain), at + attack + hold);
    amp.gain.exponentialRampToValueAtTime(QUIET, end);
    let node = source;
    if (filter) {
      const shape = context.createBiquadFilter();
      shape.type = filter.type ?? 'lowpass';
      shape.Q.value = filter.q ?? 0.8;
      shape.frequency.setValueAtTime(filter.from, at);
      if (filter.to) shape.frequency.exponentialRampToValueAtTime(filter.to, at + (filter.over ?? end - at));
      node = node.connect(shape);
    }
    node = node.connect(amp);
    if (pan) {
      const side = context.createStereoPanner();
      side.pan.value = Math.max(-1, Math.min(1, pan));
      node = node.connect(side);
    }
    node.connect(music ? this.music : this.effects);
    if (wet) node.connect(this.gain(wet, music ? this.musicRoom : this.effectsRoom));
    source.start(at);
    source.stop(end + 0.02);
    this.voices += 1;
    source.onended = () => {
      this.voices -= 1;
      node.disconnect();
    };
  }

  tone({ freq, to = freq, type = 'sine', at = this.now, attack = 0.004, hold = 0, release = 0.2, gain = 0.2, pan = 0, wet = 0, detune = 0, music = false, filter = null, wobble = null }) {
    if (this.voices > BUSIEST) return;
    const source = this.context.createOscillator();
    source.type = type;
    source.detune.value = detune;
    source.frequency.setValueAtTime(freq, at);
    if (to !== freq) source.frequency.exponentialRampToValueAtTime(to, at + attack + hold + release);
    if (wobble) {
      const slow = this.context.createOscillator();
      slow.frequency.value = wobble.rate;
      const depth = this.gain(wobble.depth);
      slow.connect(depth).connect(source.frequency);
      slow.start(at);
      slow.stop(at + attack + hold + release);
    }
    this.#voice(source, { at, attack, hold, release, gain, pan, wet, music, filter });
  }

  hiss({ at = this.now, attack = 0.004, hold = 0, release = 0.2, gain = 0.2, pan = 0, wet = 0, music = false, low = false, filter = null }) {
    if (this.voices > BUSIEST) return;
    const source = this.context.createBufferSource();
    source.buffer = low ? this.brown : this.white;
    source.loop = true;
    source.loopStart = Math.random();
    this.#voice(source, { at, attack, hold, release, gain, pan, wet, music, filter });
  }

  bell({ freq, at = this.now, ring = 2.4, gain = 0.2, pan = 0, wet = 0.4, music = false, bright = 1 }) {
    for (const [ratio, power, length] of BELL) {
      if (ratio > 2 && bright < 0.5) continue;
      this.tone({ freq: freq * ratio, at, attack: 0.003, release: ring * length, gain: gain * power * (ratio > 1 ? bright : 1), pan, wet, music });
    }
  }

  /** A sound that never stops, with a volume that can be moved. */
  loop({ low = true, filter }) {
    const source = this.context.createBufferSource();
    source.buffer = low ? this.brown : this.white;
    source.loop = true;
    const shape = this.context.createBiquadFilter();
    shape.type = filter.type ?? 'lowpass';
    shape.frequency.value = filter.from;
    shape.Q.value = filter.q ?? 0.6;
    const level = this.gain(0, this.effects);
    source.connect(shape).connect(level);
    source.start();
    return { level: level.gain, tone: shape.frequency };
  }
}
