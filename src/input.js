import { idle } from './game/intent.js';

const KEYS = {
  KeyW: 'ahead', ArrowUp: 'ahead',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyF: 'attack', KeyE: 'interact',
  KeyQ: 'ability', Space: 'dodge', ShiftLeft: 'dodge', KeyR: 'echo',
  Digit1: 'first', Digit2: 'second', Digit3: 'third', Tab: 'next',
};
const BUTTONS = { 0: 'attack', 2: 'ability' };
const PICKS = ['first', 'second', 'third'];
const LOOK = 0.0023;
/** A single jump bigger than this is the browser catching up, not a hand moving. */
const JUMP = 260;

/** Keyboard and mouse, turned into what the keeper in play should do. */
export class Input {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.active = false;
    this.held = new Set();
    this.pressed = new Set();
    this.turned = { x: 0, y: 0 };
    this.onPause = () => {};
    this.onMute = () => {};
    window.addEventListener('keydown', (event) => this.#key(event, true));
    window.addEventListener('keyup', (event) => this.#key(event, false));
    window.addEventListener('blur', () => this.#letGo());
    window.addEventListener('mousemove', (event) => this.#move(event));
    window.addEventListener('mouseup', (event) => this.held.delete(BUTTONS[event.button]));
    canvas.addEventListener('mousedown', (event) => this.#click(event));
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      // Escape leaves pointer lock without a key event, so this is where a pause starts.
      if (!this.locked && this.wasLocked && this.active) this.onPause();
      this.wasLocked = this.locked;
    });
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  /** Hides the pointer and reads the mouse directly. Without it, the pointer still steers. */
  async lock() {
    if (this.locked || !this.canvas.requestPointerLock) return;
    try {
      await this.canvas.requestPointerLock();
    } catch {
      // Browsers refuse for a moment after Escape. The next click tries again.
    }
  }

  start() {
    this.#letGo();
    this.active = true;
  }

  stop() {
    this.active = false;
    this.#letGo();
    if (this.locked) document.exitPointerLock();
  }

  #letGo() {
    this.held.clear();
    this.pressed.clear();
    this.turned = { x: 0, y: 0 };
  }

  #key(event, down) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (down && !event.repeat) {
      if (event.code === 'KeyM') this.onMute();
      if (this.active && (event.code === 'Escape' || event.code === 'KeyP')) {
        this.onPause();
        return;
      }
    }
    const action = KEYS[event.code];
    if (!action || !this.active) return;
    event.preventDefault();
    if (!down) this.held.delete(action);
    else if (!event.repeat) {
      this.held.add(action);
      this.pressed.add(action);
    }
  }

  #click(event) {
    if (!this.active) return;
    event.preventDefault();
    this.lock();
    const action = BUTTONS[event.button];
    if (!action) return;
    this.held.add(action);
    this.pressed.add(action);
  }

  #move({ movementX, movementY }) {
    if (!this.active || Math.abs(movementX) > JUMP || Math.abs(movementY) > JUMP) return;
    this.turned.x += movementX;
    this.turned.y += movementY;
  }

  /** Turns the camera, then says what to do relative to where it now points. */
  read(rig, game) {
    const intent = idle();
    if (!this.active) return intent;
    const { mouse, invert } = this.settings;
    rig.look(this.turned.x * LOOK * mouse, this.turned.y * LOOK * mouse * (invert ? -1 : 1));
    this.turned = { x: 0, y: 0 };

    const has = (name) => (this.held.has(name) ? 1 : 0);
    const ahead = has('ahead') - has('back');
    const side = has('right') - has('left');
    const length = Math.hypot(ahead, side) || 1;
    const s = Math.sin(rig.yaw);
    const c = Math.cos(rig.yaw);
    intent.move = { x: (s * ahead - c * side) / length, z: (c * ahead + s * side) / length };
    intent.aimYaw = rig.yaw;
    intent.aimPoint = rig.aim(game);
    intent.attack = this.held.has('attack') || this.pressed.has('attack');
    intent.interact = this.held.has('interact');
    intent.ability = this.pressed.has('ability');
    intent.dodge = this.pressed.has('dodge');
    intent.echo = this.pressed.has('echo');
    intent.switchTo = PICKS.findIndex((name) => this.pressed.has(name));
    if (this.pressed.has('next')) intent.switchTo = this.#next(game);
    this.pressed.clear();
    return intent;
  }

  #next({ heroes, active }) {
    const at = heroes.indexOf(active);
    for (let i = 1; i < heroes.length; i += 1) {
      const pick = (at + i) % heroes.length;
      if (heroes[pick].standing) return pick;
    }
    return -1;
  }
}
