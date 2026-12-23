# Thermal Breaker

A neon arcade brick-breaker game built with HTML5 Canvas and vanilla JavaScript using the Sweetie 16 color palette.

## Overview

Thermal Breaker challenges you to clear escalating waves of neon bricks with 5 lives and an energy ball whose speed ramps with each wave. Later waves introduce gaps and 2-HP armored bricks, while lucky brick breaks activate a temporary **Overdrive** powerup that doubles points, boosts ball speed, and saves a life if the ball slips past your paddle.

The game pre-renders off-screen HiDPI sprites for crisp performance across desktop and mobile viewports in both portrait and landscape orientations. All sound effects are synthesized locally with the Web Audio API (zero external libraries or audio assets), and high scores persist in your browser's `localStorage`.

### Key Features

- **Progressive wave system**: Increasing rows, gap patterns starting Wave 3, and cracked 2-HP armored bricks starting Wave 5.
- **Reliable circle-vs-AABB physics**: Sub-stepped closest-hit brick collision with positional separation, directional reflections, paddle edge-angle control, minimum vertical speed enforcement, and under-paddle scoop prevention.
- **Overdrive powerup**: Rare 30-second powerup granting `2×` brick points, increased speed, and a single bottom-edge life-save shield.
- **Live high-score tracking**: Saves high scores safely in `localStorage` as they are achieved, with a true new-record indicator on Game Over.
- **Self-contained Web Audio SFX**: Synthesized start cue, ball launch whoosh, edge-pitched paddle bounce, wall tick, metallic armored-brick clang, row-and-combo-escalating brick shatter, powerup activate/save/expire cues, wave clear fanfare, life lost alarm, and game-over/new-high-score fanfares, with a persisted mute toggle.
- **Zero external dependencies**: Pure HTML5, CSS, and vanilla JavaScript with an inline SVG favicon.

## File Structure

```text
thermal-breaker/
├── index.html   # Full-viewport HTML5 shell, inline SVG favicon, and palette styles
├── game.js      # Off-screen sprite cache, collision physics, waves, rendering, input, and Web Audio SFX
├── .gitignore   # Git ignore rules for local tooling and test artifacts
└── README.md    # Project documentation
```

## How to Play

1. Open `index.html` in any modern web browser (or serve the directory locally via HTTP).
2. Press a non-modifier action key, click, or tap on the title screen to start.
3. Launch the energy ball with **Enter**, **Space**, or a click/tap.
4. Move the paddle with **← / →** (or **A / D**) or by dragging with your mouse or finger to keep the ball in play.
5. Shatter every brick to earn a wave-clear bonus and advance to the next wave. You have 5 lives per run.
6. Toggle audio at any time with **M** or the HUD mute button.

### Controls

| Action | Keyboard | Mouse / Touch |
| --- | --- | --- |
| Start / Restart | Action key (`Enter` / `Space`) | Click / Tap |
| Move paddle | `←` / `→` or `A` / `D` | Click & drag / Touch drag |
| Launch ball | `Enter` or `Space` | Click / Tap |
| Mute / Unmute SFX | `M` | HUD Mute pill |

## Color Palette

This game strictly uses the **Sweetie 16** palette (16 colors) from [Lospec](https://lospec.com/palette-list/sweetie-16):

`#1a1c2c`, `#5d275d`, `#b13e53`, `#ef7d57`, `#ffcd75`, `#a7f070`, `#38b764`, `#257179`, `#29366f`, `#3b5dc9`, `#41a6f6`, `#73eff7`, `#f4f4f4`, `#94b0c2`, `#566c86`, `#333c57`
