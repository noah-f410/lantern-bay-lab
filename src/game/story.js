/** Everything anyone says. Kept in one place so the voice stays even. */
export const INTRO = [
  'On the longest night of the year the tide went out of Varrow Harbor, and it did not come back.',
  'The lamps drowned one after another. The boats stayed at sea, and the town barred its gate.',
  'Three keepers stayed on the quay with a bell, a lantern, a net, and a watch that gives back eight seconds.',
];

export const LINES = {
  start: [['oda', 'Three braziers, keepers. Light them all and the great lamp may catch.']],
  lamp1: [['pell', 'One lit. See that ship out there? No lamps aboard. No crew, either.']],
  lamp2: [['suri', "She hasn't drifted all night. No tide, no anchor chain, and she hasn't drifted."]],
  lamp3: [['oda', "That's three. Now they'll all come for the light. Backs together!"]],
  wave1: [['suri', "They're climbing the wall!"]],
  wave2: [['pell', 'Spitters! Mind the marks on the ground. Something is about to land there.']],
  wave3: [['oda', 'Wrackback! Toll my bell and its shell will crack.']],
  wave4: [['suri', 'Two of the big ones. Keep moving.']],
  hush: [
    ['suri', "Listen. There's no water. None at all."],
    ['oda', 'Keepers... that is not a ship.'],
  ],
  first: [['oda', 'Hit the arms when they fall. Pell, put a light in its eye!']],
  second: [['pell', "It's throwing the sea at us. Stand where the lanes are lit!"]],
  dark: [['oda', 'It has drawn the light out of all three!']],
  echoes: [
    ['pell', "Who's that at the brazier?"],
    ['suri', "That's us. From the start of the night."],
  ],
  beam: [['oda', "The great lamp! Now it can't look away."]],
  gun: [['oda', 'The signal gun. Go!']],
  won: [['suri', "Hear that? The tide's coming in."]],
};

export const OBJECTIVES = {
  lamps: 'Light the three braziers',
  hold: 'Hold the quay',
  hush: 'Stay together',
  undertow: 'Drive back the Undertow',
  dark: 'Last until the lamps are lit again',
  beam: 'The great lamp is catching',
  pinned: 'Fire the signal gun',
  finale: 'Fire the signal gun',
};
