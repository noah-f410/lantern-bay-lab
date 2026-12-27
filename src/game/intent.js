/** What a keeper wants to do this frame, whoever is deciding: a player, a companion or a test. */
export const idle = () => ({
  move: { x: 0, z: 0 },
  aimYaw: Math.PI,
  aimPoint: null,
  attack: false,
  ability: false,
  dodge: false,
  interact: false,
  echo: false,
  switchTo: -1,
});
