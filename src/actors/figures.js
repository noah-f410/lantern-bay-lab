import { KeeperFigure } from './keeper-figure.js';
import { BrinespitFigure, MurklingFigure, WrackbackFigure } from './creature-figures.js';
import { ArmFigure, UndertowFigure } from './undertow-figure.js';
import {
  BoltFigure,
  FlareFigure,
  GlobFigure,
  NetFigure,
  RingFigure,
  ShotFigure,
  SwellFigure,
  WarningFigure,
} from './effect-figures.js';

const CREATURES = {
  murkling: MurklingFigure,
  brinespit: BrinespitFigure,
  wrackback: WrackbackFigure,
};

/** Lends out models and takes them back, so nothing is rebuilt in the middle of a fight. */
export class Figures {
  #shelves = new Map();

  constructor(materials) {
    this.materials = materials;
  }

  #lend(kind, make) {
    const figure = this.#shelves.get(kind)?.pop() ?? make();
    figure.root.visible = true;
    figure.root.scale.setScalar(1);
    return figure;
  }

  give(figure) {
    figure.root.removeFromParent();
    if (!this.#shelves.has(figure.kind)) this.#shelves.set(figure.kind, []);
    this.#shelves.get(figure.kind).push(figure);
  }

  keeper(def) {
    return this.#lend(`keeper/${def.id}`, () => new KeeperFigure(def, this.materials));
  }

  echo(def) {
    return this.#lend(`echo/${def.id}`, () => new KeeperFigure(def, this.materials, { ghost: true }));
  }

  creature(kind) {
    return this.#lend(`creature/${kind}`, () => new CREATURES[kind](this.materials));
  }

  undertow() {
    return this.#lend('undertow', () => new UndertowFigure(this.materials));
  }

  arm() {
    return this.#lend('arm', () => new ArmFigure(this.materials));
  }

  warning(spec) {
    const figure = this.#lend('warning', () => new WarningFigure(this.materials));
    figure.place(spec);
    return figure;
  }

  bolt() {
    const figure = this.#lend('bolt', () => new BoltFigure(this.materials));
    figure.root.scale.set(1, 1, 4.2);
    return figure;
  }

  glob() {
    return this.#lend('glob', () => new GlobFigure(this.materials));
  }

  ring() {
    return this.#lend('ring', () => new RingFigure());
  }

  flare() {
    return this.#lend('flare', () => new FlareFigure(this.materials));
  }

  net() {
    return this.#lend('net', () => new NetFigure());
  }

  swell() {
    return this.#lend('swell', () => new SwellFigure(this.materials));
  }

  shot() {
    return this.#lend('shot', () => new ShotFigure(this.materials));
  }
}
