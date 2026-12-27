export const TITLE = 'Ebb & Toll';
export const HARBOR = 'Varrow Harbor';

export const DIFFICULTIES = {
  calm: {
    id: 'calm',
    label: 'Calm sea',
    note: 'Gentler creatures, faster mending.',
    creatureHealth: 0.95,
    creatureDamage: 1,
    bossHealth: 0.9,
    mend: 1.4,
    attackers: 3,
  },
  rough: {
    id: 'rough',
    label: 'Rough sea',
    note: 'The night as the keepers tell it.',
    creatureHealth: 1.3,
    creatureDamage: 1.8,
    bossHealth: 1.25,
    mend: 0.7,
    attackers: 4,
  },
};

/** Turning back the watch: how far it reaches and how it fills (a full watch is 1). */
export const ECHO = {
  window: 8,
  shortest: 1.5,
  gainPerSecond: 0.013,
  gainPerDamage: 0.0008,
  slow: 0.9,
};

export const KEEPERS = [
  {
    id: 'oda',
    name: 'Oda Brack',
    role: 'Bellringer',
    color: '#e9a94b',
    maxHp: 160,
    speed: 5.1,
    poise: true,
    attack: {
      kind: 'melee',
      label: 'Bell swing',
      range: 2.4,
      arc: 2.3,
      lunge: 1.8,
      push: 5.5,
      pace: 0.35,
      steps: [
        { duration: 0.56, hitAt: 0.25, damage: 22 },
        { duration: 0.56, hitAt: 0.25, damage: 22 },
        { duration: 0.82, hitAt: 0.42, damage: 40, push: 9, arc: 3 },
      ],
    },
    ability: {
      kind: 'toll',
      label: 'Toll',
      hint: 'Rings out a wave that stuns and cracks shells.',
      cooldown: 8,
      duration: 0.9,
      hitAt: 0.42,
      radius: 7.5,
      damage: 26,
      push: 7,
      stun: 1.8,
      crack: 6,
    },
    dodge: { cooldown: 1, distance: 4.4 },
  },
  {
    id: 'pell',
    name: 'Pell Wick',
    role: 'Lamplighter',
    color: '#e8604f',
    maxHp: 100,
    speed: 5.4,
    attack: {
      kind: 'bolt',
      label: 'Ember shot',
      range: 40,
      speed: 38,
      push: 2,
      pace: 0.6,
      steps: [{ duration: 0.3, hitAt: 0.09, damage: 15 }],
    },
    ability: {
      kind: 'flare',
      label: 'Flare',
      hint: 'Lobs a flare that burns the ground where it lands.',
      cooldown: 10,
      duration: 0.62,
      hitAt: 0.3,
      reach: 16,
      radius: 3.6,
      burn: 5,
      damage: 24,
    },
    dodge: { cooldown: 0.9, distance: 4.8 },
  },
  {
    id: 'suri',
    name: 'Suri Tarn',
    role: 'Netcaster',
    color: '#86aaff',
    maxHp: 115,
    speed: 6,
    attack: {
      kind: 'melee',
      label: 'Gaff hook',
      range: 2,
      arc: 2,
      lunge: 2.6,
      push: 2.5,
      pace: 0.5,
      steps: [
        { duration: 0.32, hitAt: 0.13, damage: 14 },
        { duration: 0.32, hitAt: 0.13, damage: 14 },
        { duration: 0.5, hitAt: 0.22, damage: 26, push: 5, arc: Math.PI * 2 },
      ],
    },
    ability: {
      kind: 'net',
      label: 'Cast net',
      hint: 'Pins creatures ahead of you and leaves them open to hits.',
      cooldown: 9,
      duration: 0.6,
      hitAt: 0.24,
      range: 8.5,
      arc: 1.3,
      damage: 8,
      root: 3,
      expose: 1.5,
    },
    dodge: { cooldown: 0.55, distance: 5.2 },
  },
];

export const CREATURES = {
  murkling: { hp: 46, speed: 4.3, radius: 0.5, height: 1.05, damage: 9, weight: 1 },
  brinespit: { hp: 62, speed: 3, radius: 0.55, height: 1.9, damage: 13, weight: 1.2 },
  wrackback: { hp: 210, speed: 2.4, radius: 1, height: 1.6, damage: 24, weight: 3, armor: 0.3 },
};

export const UNDERTOW = { hp: 4200, second: 0.66, dark: 0.35, slam: 26, spit: 14, swell: 22 };
