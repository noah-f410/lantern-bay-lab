# Ebb & Toll

A 3D action game for the browser. The tide has gone out of Varrow Harbor and has not come back.
Three keepers have one night to light the lamps, hold the quay and send home whatever drank the sea.

The world, characters, story, music and sound are original to this game.

## Play

You need [Node.js](https://nodejs.org) 22.12 or newer, a keyboard, a mouse and a browser with WebGL 2.

```sh
npm install
npm run dev
```

Open the address it prints, usually <http://localhost:5173>.

| Do this | With |
| --- | --- |
| Move | `W` `A` `S` `D` or the arrow keys |
| Look | Mouse |
| Attack | Left click or `F` |
| Ability | Right click or `Q` |
| Roll | `Space` or `Shift` |
| Turn back the watch | `R` |
| Light a brazier, help a keeper up, fire the gun | Hold `E` |
| Switch keeper | `1` `2` `3` or `Tab` |
| Pause | `Esc` or `P` |
| Sound on or off | `M` |

### The keepers

- **Oda Brack, bellringer.** Slow, heavy swings. Her toll stuns a crowd and cracks shells.
- **Pell Wick, lamplighter.** Shoots embers from a distance. His flare burns the ground.
- **Suri Tarn, netcaster.** Quick with a gaff hook. Her net pins creatures and leaves them open.

You play one and the other two fight beside you.

### Infinite health

Turn on infinite health in Settings, before a night or in the middle of one, and no keeper loses any
health. Hits still land and push. A night that used it does not count as your quickest.

### The watch

Turning back the watch returns the keeper you are playing to where they stood eight seconds ago, with
the health they had then. Those eight seconds happen again beside you: an echo walks the same steps
and lands the same blows.

## Build

```sh
npm run build    # writes dist/, which any static host can serve
npm run preview  # serves dist/ locally
npm test         # plays whole nights without drawing them
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/game` | The rules: keepers, creatures, waves, the Undertow, echoes. Nothing here draws. |
| `src/actors` | Characters and creatures, modeled and animated in code |
| `src/view` | The harbor, sky, water, camera, light and effects |
| `src/world` | Where everything stands, and what can be walked on |
| `src/audio` | Music and sound, made in code as they play |
| `src/ui` | Everything drawn over the picture |
| `tests` | A player that finishes nights by itself, and checks on the rules |
| `tools/assets` | Downloads the Poly Haven files and shrinks them for the web |

Waves, health and damage are set in `src/config.js` and `src/game/director.js`.

## Credits

Harbor models, materials and skies are from [Poly Haven](https://polyhaven.com), free under
[CC0](https://polyhaven.com/license). [CREDITS.md](CREDITS.md) lists every file and its artist.
