# TMNT Fighter — Architecture Design Brief

**Status:** Draft  
**Author:** Architect  
**Date:** 2026-06-20  
**Spec Reference:** /work/tmnt-fighter/spec.md

---

## 1. Problem Shape

Build a single-page browser-based 2D fighting game in the TMNT universe where the player controls a turtle character defending against waves of Foot Clan ninjas. The game must support two input modalities — camera hand tracking (MediaPipe Hand Landmarker via CDN) as the primary control, with keyboard fallback. It needs a title screen, gameplay canvas with HUD, pause overlay, and game over screen. Enemies spawn from the right edge with scaling difficulty across infinite waves. The game runs entirely client-side with no build step, no external frameworks beyond MediaPipe, and must stay under 500KB (excluding MediaPipe WASM). E2E testing via Playwright verifies all acceptance criteria.

---

## 2. Selected Matrix Facets

| Facet | Value | Rationale |
|-------|-------|-----------|
| game-2d-fighter | yes | Side-scrolling beat-em-up with AABB collision, hitboxes, wave-based enemy spawning |
| canvas-ui | yes | All game rendering on a single `<canvas>` element via Canvas 2D API |
| camera-input | yes | Primary control via webcam + MediaPipe Hand Landmarker gesture detection |
| event-driven | yes | Input events (keyboard, gesture) drive game actions; game loop emits state changes |
| game-loop | yes | requestAnimationFrame-driven fixed-timestep loop with update + render separation |
| browser | yes | Single-page HTML/CSS/JS, no build step, targets Chrome/Firefox/Edge 90+ |
| mediapipe-cdn | yes | Hand Landmarker loaded from jsDelivr CDN at runtime via Tasks Vision bundle |

---

## 3. System Boundaries

### Included (in scope for v1)

- Single-player game loop: title → playing → paused → game over → restart
- One playable turtle sprite with colored mask (blue/Leo default)
- Enemy spawning system with wave progression (spec §4.1, §4.2)
- Combat: punch, heavy attack, combo kick, dodge (spec §4.4)
- AABB collision detection (player attacks vs enemies, enemies vs player)
- Health system (10 HP player, per-enemy HP varying by wave)
- Score system with wave multiplier and combo bonuses (spec §4.5)
- Wave system: infinite waves with scaling difficulty (spec §4.2 table)
- Hand gesture input: right-swipe (punch), left-swipe (dodge), fist (heavy attack), open palm (block)
- Keyboard fallback: Space/Enter (attack), Shift (heavy), ←/A (dodge), →/D (step), Escape (pause)
- MediaPipe CDN integration with graceful degradation
- Camera PIP overlay (small canvas in corner showing webcam + landmarks)
- HUD: score, wave, health bar, combo counter, gesture indicator
- Screens: title, game, pause, game over
- Graceful fallback when camera unavailable (keyboard-only, info banner)
- Static file server (server.py) using Python http.server
- Playwright E2E test suite covering 17 test cases

### Excluded (out of scope for v1)

- Mobile/touch controls
- Character selection screen
- Power-ups / pickups
- Boss enemies
- Sound effects and music
- Multiplayer / co-op
- Leaderboard / persistence
- Accessibility features (color-blind mode, reduced motion)
- WebGL rendering
- Build tooling or bundlers
- Server-side logic

---

## 4. Data And State Model

### 4.1 Game State (singleton, managed by game.js)

```
GameState {
  screen: 'title' | 'playing' | 'paused' | 'game_over'
  score: int
  wave: int
  combo: { count: int, timer: float }
  enemiesDefeated: int
  isPaused: bool
  deltaTime: float
  frameCount: int
}
```

### 4.2 Entity State

```
Player {
  x, y: float          // position (left-anchored, x bounded to left half)
  width, height: int   // sprite bounding box
  health: int          // starts 10
  maxHealth: int       // 10
  state: 'idle' | 'attacking' | 'heavy_attacking' | 'dodging' | 'hit' | 'dead'
  stateTimer: float    // cooldown for current state
  invincible: bool     // true during i-frames after taking damage
  invincibleTimer: float
  dodgeCooldown: float
  facingRight: bool    // always true (player faces right)
}

Enemy {
  id: int
  x, y: float
  width, height: int
  health: int
  maxHealth: int
  speed: float
  state: 'spawning' | 'walking' | 'attacking' | 'hit' | 'dead'
  stateTimer: float
  damageCooldown: float
  type: 'foot_clan'   // single type for v1
}
```

### 4.3 Input State

```
InputState {
  keyboard: {
    attack: bool
    heavyAttack: bool
    dodge: bool
    moveForward: bool
    pause: bool
  }
  gesture: {
    type: 'right_swipe' | 'left_swipe' | 'fist' | 'open_palm' | 'none'
    lastDetected: float       // timestamp of last gesture match
    confidence: float
  }
  cameraAvailable: bool
  lastGestureName: string     // display label for UI
}
```

### 4.4 Session State

```
SessionState {
  startTime: float
  elapsedTime: float
  waveStartTime: float
  enemiesInWave: int
  enemiesSpawnedInWave: int
  enemiesAlive: int
  spawnTimer: float
  waveAnnounceTimer: float
  isWaveAnnouncing: bool
}
```

---

## 5. Public Interfaces

### Game API (from game.js — exported for Playwright testing)

```js
// Initialize the game: create canvas, load assets, start loop
Game.init(canvasElementId: string) → void

// Start/resume gameplay from title screen
Game.start() → void

// Pause / unpause
Game.pause() → void

// Restart from game over state
Game.restart() → void

// Trigger an attack action programmatically (for testing)
Game.attack(type: 'punch' | 'heavy') → void

// Get current full game state snapshot (for testing / debug)
Game.getState() → GameStateSnapshot
```

### Hand Tracker API (from hand-tracker.js — consumed by game.js)

```js
// Initialize hand tracking: load MediaPipe, request camera, start processing
HandTracker.init(videoElementId: string, pipCanvasId: string) → Promise<boolean>

// Register callback for gesture events
HandTracker.onGesture(callback: (gesture: GestureEvent) => void) → void

// Start/stop processing
HandTracker.start() → void
HandTracker.stop() → void

// Check if camera + MediaPipe are operational
HandTracker.isAvailable() → boolean

// Get current gesture label for UI display
HandTracker.getLastGestureName() → string
```

---

## 6. Execution Plan

Each step references the applicable Architecture Capability.

| Step | Description | Capability | Depends On |
|------|-------------|------------|------------|
| 1 | Scaffold project files: index.html, game.js, hand-tracker.js, style.css, server.py, tests/ dir | browser-game-engine | — |
| 2 | Implement static HTTP server (server.py) with correct MIME types and CORS headers | browser-game-engine | Step 1 |
| 3 | Build game state machine (title → playing → paused → game over → title), canvas setup, and requestAnimationFrame game loop | browser-game-engine | Step 1 |
| 4 | Render static background (city rooftop / sewer palette), ground platform, and player sprite on canvas | canvas-2d-rendering | Step 3 |
| 5 | Implement enemy class with spawning system, wave manager, and AABB collision detection | browser-game-engine | Step 3 |
| 6 | Implement player combat: punch, heavy attack, combo kick with hitbox AABB detection and damage system | browser-game-engine | Step 4, 5 |
| 7 | Implement health system, damage to player, invincibility frames, and dodge mechanic | browser-game-engine | Step 5, 6 |
| 8 | Implement score system with wave multiplier, combo tracking, and game over logic | browser-game-engine | Step 6, 7 |
| 9 | Implement HUD rendering: score, wave, health bar, combo counter | canvas-2d-rendering | Step 6, 7, 8 |
| 10 | Implement all screens: title, pause overlay, game over with tally | canvas-2d-rendering | Step 8 |
| 11 | Integrate MediaPipe Hand Landmarker: CDN loading, WASM init, webcam stream, frame processing | mediapipe-hand-tracking | Step 1 |
| 12 | Implement gesture classifier: swipe detection (velocity over rolling window), static gestures (fist, open palm via landmark distances) | gesture-recognition | Step 11 |
| 13 | Wire gesture events into game input controller alongside keyboard | browser-game-engine, gesture-recognition | Step 11, 12 |
| 14 | Implement camera PIP overlay: secondary canvas drawing landmarks from webcam feed | canvas-2d-rendering | Step 11 |
| 15 | Implement graceful degradation: camera unavailable → keyboard-only + info banner | browser-game-engine | Step 11 |
| 16 | Write Playwright E2E test suite (17 test cases from spec §7.1) covering core gameplay, keyboard, MediaPipe loading, and fallback | playwright-test-runner | All prior steps |
| 17 | Manual QA: verify gesture detection, performance (>30fps), and all acceptance criteria in browser | playwright-test-runner | Step 16 |

---

## 7. Risk Model

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Gesture false positives (ambient hand movement triggers attacks) | Medium | Medium | Debounce (200ms between gesture actions); velocity threshold tuning; open-palm = block (idle state) |
| Camera permission denied / no camera available | Medium | Low | Graceful fallback to keyboard-only with info banner; game fully functional without camera |
| MediaPipe CDN unavailable (jsDelivr down, WASM fails to load) | Low | Medium | Graceful fallback; load error detected during init → keyboard-only mode; game loop unaffected |
| Gesture detection latency / dropped frames | Medium | Medium | Process every other video frame; decouple MediaPipe callback from game loop (async); separate PIP canvas to avoid main canvas overhead |
| Browser compatibility (non-Chromium, older Firefox) | Low | Medium | Target Chrome/Firefox/Edge 90+; MediaPipe WASM requires WebAssembly + WebGL for GPU compute — test on Firefox explicitly |
| Performance below 30fps with 5 enemies + hand tracking | Medium | High | Skip frames on MediaPipe processing; limit sprite detail to simple geometric shapes; profile with DevTools; reduce PIP resolution if needed |
| Memory leak from MediaPipe WASM allocations | Low | Medium | Ensure HandLandmarker `close()` on state transitions; no persistent allocations in gesture classifier hot path |
| Multiple rapid gestures overloading input | Low | Low | Input debounce (200ms) per action type; gesture events are fire-and-forget, no queue buildup |

---

## 8. Verification Strategy

Mapping spec acceptance criteria to verification methods:

| AC # | Criterion | Method | Tool |
|------|-----------|--------|------|
| 1 | Game loads with no console errors | Playwright: listen for `pageerror` events + console error count | Playwright |
| 2 | Canvas renders game world | Playwright screenshot + pixel assertion | Playwright |
| 3 | Enemies spawn from right edge | Playwright: assert enemy elements appear at x > canvas.width - 100 | Playwright |
| 4 | Enemies move left | Playwright frame sequence: assert enemy.x decreasing over frames | Playwright |
| 5 | Player attack animation and hitbox | Playwright keyboard input → assert state change | Playwright |
| 6 | Attack connects, enemy takes damage | Playwright: assert enemy HP < max HP after attack | Playwright |
| 7 | Enemy removed at 0 HP | Playwright: assert enemy count decreases | Playwright |
| 8 | Score increments on defeat | Playwright: assert score text changes after enemy death | Playwright |
| 9 | Wave advances on wave clear | Playwright: assert wave number increments | Playwright |
| 10 | Player takes damage on enemy contact | Playwright: assert health bar decreases | Playwright |
| 11 | Game over at 0 HP | Playwright: assert game-over screen visible | Playwright |
| 12 | Restart from game over | Playwright: key press → game re-enters play state | Playwright |
| 13 | Keyboard controls work | Playwright: dispatch key events → assert game actions | Playwright |
| 14 | MediaPipe loads without errors | Playwright: assert no CDN-load related console errors | Playwright |
| 15 | Webcam feed + landmarks detected | Manual: visual verification of green dots on camera PIP | Manual |
| 16 | Right swipe triggers attack | Playwright + simulated MediaPipe events → assert attack emitted | Playwright |
| 17 | Graceful degradation without camera | Playwright: deny camera permission → assert game playable via keyboard | Playwright |
| 18 | Score resets on restart | Playwright: assert score = 0 after restart | Playwright |
| 19 | Enemy limit enforced (max 5) | Playwright: count enemies during heavy spawn wave | Playwright |
| 20 | Performance >30fps with 5 enemies | Manual: DevTools Performance panel recording | Manual |

Playwright tests cover 17/20 criteria automatically. Criteria 15 and 20 require manual verification in a browser.

---

## 9. Selected Architecture Capabilities

| Capability | Role | Evidence |
|------------|------|----------|
| browser-game-engine | Core game loop, state machine, entity management, collision, spawning, combat | game.js — all game logic |
| mediapipe-hand-tracking | MediaPipe Hand Landmarker CDN integration, webcam stream, frame processing | hand-tracker.js — init + frame loop |
| playwright-test-runner | E2E test suite for all acceptance criteria | tests/game.test.js — 17 test cases |
| canvas-2d-rendering | Canvas rendering: background, sprites, HUD, screens, PIP overlay | game.js (render pipeline) + style.css |
| gesture-recognition | Gesture classifier: swipe velocity detection, static pose (fist/open-palm) from 21 landmarks | hand-tracker.js — gesture classifier module |

---

## 10. Decision

**Status: Approved**

This architecture is approved for implementation. The modular split between game.js (core engine) and hand-tracker.js (input module) enables independent development, testing, and graceful degradation. No build step, no frameworks, and a clear 17-step execution plan with mapped capabilities.

---

# Architecture Contract

## Selected Architecture

**Component-based single-page browser game** with two primary modules:

- **game.js** — owns the game loop, state machine, entity management, canvas rendering, collision, waves, scoring, and HUD
- **hand-tracker.js** — owns MediaPipe lifecycle, webcam management, gesture classification, and camera PIP

Communication between modules is event-driven: hand-tracker emits gesture events (via `onGesture` callback), game.js's input controller consumes them alongside keyboard events. Both modules are loaded from `<script>` tags in `index.html` and communicate via a shared global `Game` and `HandTracker` namespace (window-level objects).

No external dependencies beyond the MediaPipe Tasks Vision CDN bundle. No build step. Raw ES6 JavaScript targeting Chrome 90+/Firefox 90+/Edge 90+.

---

## Rejected Alternatives

| Alternative | Reason for Rejection |
|-------------|---------------------|
| WebGL / Three.js rendering | Overkill for 2D sprites with AABB collision; adds complexity, file size, and potential compatibility issues. Canvas 2D is sufficient and simpler. |
| React / Vue SPA framework | Single-page game doesn't benefit from virtual DOM; game loop needs direct canvas control. Adds 30KB+ overhead and a build step. |
| Game engine library (Phaser, PixiJS) | Adds external dependency and file size (>500KB budget). The game's rendering needs are simple enough for raw Canvas 2D. |
| WebSocket / server-authoritative model | No multiplayer, no server-side state. All logic runs client-side. A static file server is sufficient. |
| TensorFlow.js for hand tracking | MediaPipe Hand Landmarker is purpose-built for hand tracking, better performance, smaller WASM bundle, and straightforward CDN integration. |
| Web Workers for MediaPipe processing | Adds complexity of message passing; MediaPipe's async callback pattern is already non-blocking. Performance testing will determine if frame-skipping suffices. |

---

## Module Boundaries

### index.html

Owner: **Implementation (general)**

Responsibility: HTML shell — canvas element, secondary PIP canvas, HUD container divs, screen overlay divs, CDN script tags for MediaPipe, and local script tags loading hand-tracker.js then game.js.

Constraints:
- Must load MediaPipe CDN `<script>` tag before local scripts
- Must contain exactly: one main `<canvas>`, one small PIP `<canvas>`, div containers for HUD (score, health, wave, combo), div containers for screen overlays (title, pause, game-over)
- No inline JavaScript (all logic in separate JS files)
- No external CSS frameworks

### game.js

Owner: **Implementation (game engine)**

Responsibility: Core game engine — state machine (title → playing → paused → game over), game loop via requestAnimationFrame, entity management (player, enemies), collision detection (AABB), wave spawning and progression, combat system (attack hitboxes, damage, combos), scoring, HUD rendering, screen rendering, input controller (merges keyboard + gesture events).

Exports: `window.Game` object with methods: `init()`, `start()`, `pause()`, `restart()`, `attack()`, `getState()`.

Constraints:
- MUST NOT directly call MediaPipe APIs — depends on hand-tracker.js for gesture events
- MUST NOT write to the secondary PIP canvas — that is hand-tracker.js responsibility
- Must use `requestAnimationFrame` for the game loop
- Must implement fixed-timestep update logic (frame-rate independent)
- Must use Canvas 2D API only (no WebGL)

### hand-tracker.js

Owner: **Implementation (hand tracking)**

Responsibility: MediaPipe Hand Landmarker lifecycle (CDN load → WASM init → create HandLandmarker instance), webcam stream management via `getUserMedia`, frame processing loop feeding video frames to HandLandmarker, gesture classification (swipe velocity detection, static gesture recognition from 21 landmarks), secondary canvas PIP rendering (draw landmarks on small canvas), graceful degradation detection.

Exports: `window.HandTracker` object with methods: `init()`, `start()`, `stop()`, `isAvailable()`, `onGesture()`, `getLastGestureName()`.

Constraints:
- MUST NOT directly modify game state — emits gesture events only
- MUST NOT write to the main game canvas — only to the secondary PIP canvas
- Must handle all failure modes: camera permission denied, no camera device, CDN load failure, WASM initialization failure
- Must not block the main game loop — all MediaPipe processing is async/callback-based

### style.css

Owner: **Implementation (styling)**

Responsibility: All visual styling — canvas sizing (responsive, centered), HUD layout (overlay positioning, typography, colors), health bar gradient (green → yellow → red), screen overlay transitions (fade in/out), camera PIP positioning (bottom-right), info banner styling.

Constraints:
- Must use CSS custom properties (variables) for the color palette
- No CSS preprocessors
- Must support responsive centering of the game canvas
- Screen overlays must use `position: absolute` with semi-transparent backgrounds

### server.py

Owner: **Implementation (tooling)**

Responsibility: Minimal Python HTTP server serving static files from project root on port 8080. Must serve `.js` with `application/javascript` MIME type and `.wasm` with `application/wasm`. Must include CORS headers for CDN resources.

Constraints:
- Must use only Python standard library (`http.server`)
- Single file, no dependencies

---

## Data And State Flow

```
┌──────────────────────────────────────────────────────────────┐
│                        index.html                            │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  MediaPipe CDN (vision_bundle.js + hand_landmarker)     │  │
│  └────────────────────┬───────────────────────────────────┘  │
│                       │ WASM loaded                          │
│  ┌────────────────────▼──────────────────────────────────┐  │
│  │              hand-tracker.js                          │  │
│  │  ┌─────────────┐  ┌──────────────┐  ┌─────────────┐  │  │
│  │  │ Webcam       │  │ HandLand-    │  │ Gesture     │  │  │
│  │  │ Stream       │──▶│ marker      │──▶│ Classifier  │  │  │
│  │  │ (getUserMed) │  │ (MediaPipe   │  │ (21 land-   │  │  │
│  │  └─────────────┘  │  inference)  │  │ marks →     │  │  │
│  │                   └──────────────┘  │ gesture)    │  │  │
│  │                                     └──────┬──────┘  │  │
│  │  ┌────────────────────────────┐            │          │  │
│  │  │ PIP Canvas (landmark viz) │            │          │  │
│  │  └────────────────────────────┘            │          │  │
│  └────────────────────────────────────────────┼──────────┘  │
│                                               │             │
│                                   gesture events            │
│                                               │             │
│  ┌────────────────────────────────────────────▼──────────┐  │
│  │                   game.js                             │  │
│  │                                                       │  │
│  │  ┌─────────┐  ┌──────────┐  ┌──────────────────┐    │  │
│  │  │ Input   │──▶│ Game    │──▶│ Render Pipeline  │    │  │
│  │  │ Ctrl    │  │ Loop    │  │ (Canvas 2D)      │    │  │
│  │  │ (keyb + │  │ (rAF)   │  │ • Background     │    │  │
│  │  │ gesture)│  │         │  │ • Player + Enemies│    │  │
│  │  └─────────┘  │ State   │  │ • Hitboxes       │    │  │
│  │                │ Machine │  │ • HUD overlays   │    │  │
│  │                │ Entity  │  │ • Screens        │    │  │
│  │                │ Mgmt    │  └──────────────────┘    │  │
│  │                │ Collis. │                          │  │
│  │                │ Wave    │  ┌──────────────────┐    │  │
│  │                │ Scoring │  │ Main Canvas      │    │  │
│  │                └─────────┘  │ (<canvas id=     │    │  │
│  │                              │  "gameCanvas">)  │    │  │
│  │                              └──────────────────┘    │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  style.css (HUD positioning, canvas sizing, colors)  │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  server.py (static file server, CORS, MIME types)    │  │
│  └──────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

**Data flow summary:**

1. `hand-tracker.js` receives webcam frames, feeds them to MediaPipe HandLandmarker
2. HandLandmarker returns 21 landmarks → gesture classifier determines the gesture
3. Gesture events emitted via `HandTracker.onGesture` callback → consumed by game.js input controller
4. Keyboard events captured via `document.addEventListener('keydown')` → merged into input controller
5. Input controller updates game state (player state, attack triggers, dodge, pause)
6. Game loop (rAF) runs update phase: enemy AI movement, collision detection, wave management, scoring, combo timer
7. Game loop runs render phase: draw background → draw entities → draw HUD → draw screen overlays → draw combo text
8. Hand-tracker independently renders landmarks on the secondary PIP canvas (no interference with main game canvas)

---

## Public Contracts

### game.js — Public API

```js
interface GameAPI {
  init(canvasId: string): void
  start(): void
  pause(): void
  restart(): void
  attack(type: 'punch' | 'heavy'): void
  getState(): {
    screen: string
    score: number
    wave: number
    health: number
    maxHealth: number
    enemiesAlive: number
    enemiesDefeated: number
    combo: number
    isPaused: boolean
    cameraAvailable: boolean
  }
}
```

### hand-tracker.js — Public API

```js
interface HandTrackerAPI {
  init(videoContainerId: string, pipCanvasId: string): Promise<boolean>
  start(): void
  stop(): void
  isAvailable(): boolean
  onGesture(callback: (event: GestureEvent) => void): void
  getLastGestureName(): string
}

interface GestureEvent {
  type: 'right_swipe' | 'left_swipe' | 'fist' | 'open_palm' | 'none'
  timestamp: number
}
```

### Input Contract

game.js expects gesture events with the following mapping:

| GestureEvent.type | Game Action | Notes |
|-------------------|-------------|-------|
| `right_swipe` | `ATTACK` (punch) | Standard attack, 300ms cooldown |
| `fist` | `HEAVY_ATTACK` | Heavy attack, 800ms cooldown |
| `left_swipe` | `DODGE` | Backward dash, 500ms cooldown |
| `open_palm` | `BLOCK` | Reduces incoming damage (future), idle stance indicator |

Keyboard keys map to the same actions:

| Key | Game Action |
|-----|-------------|
| Space / Enter | `ATTACK` |
| Shift | `HEAVY_ATTACK` |
| ArrowLeft / A | `DODGE` |
| ArrowRight / D | `MOVE_FORWARD` |
| Escape | `PAUSE` |

### Rendering Contract

- **game.js** owns all rendering on the main `<canvas id="gameCanvas">`
- **hand-tracker.js** owns all rendering on the secondary `<canvas id="pipCanvas">`
- Neither module writes to the other's canvas
- style.css positions `.pip-canvas` absolutely in bottom-right corner

---

## Worker Ownership

| Artifact | Primary Owner | Review Required By |
|----------|--------------|-------------------|
| index.html | Implementation (general) | Architect |
| game.js | Implementation (game engine) | Architect + Reviewer |
| hand-tracker.js | Implementation (hand tracking) | Architect + Reviewer |
| style.css | Implementation (styling) | Architect |
| server.py | Implementation (tooling) | Architect |
| tests/game.test.js | Implementation (testing) | Reviewer |
| architecture.md | Architect | Reviewer |

**Responsibility matrix:**

| Concern | Who Decides | Who Implements | Who Verifies |
|---------|------------|---------------|-------------|
| Game state machine | Architect | Game engine | Reviewer + Playwright |
| Entity design | Architect | Game engine | Reviewer |
| Collision system | Architect | Game engine | Reviewer + Playwright |
| Wave/scoring math | Architect | Game engine | Reviewer + Playwright |
| Gesture thresholds | Architect | Hand tracking | Manual QA |
| MediaPipe init flow | Architect | Hand tracking | Manual + Playwright |
| Camera PIP rendering | Architect | Hand tracking | Manual |
| Graceful degradation | Architect | Both modules | Playwright + Manual |
| Canvas rendering perf | Architect | Game engine | Manual (DevTools) |
| CSS layout | Architect | Styling | Reviewer |

---

## Forbidden Changes

The following changes are NOT permitted without architect review and spec amendment:

1. **Adding external dependencies.** No React, jQuery, PixiJS, Phaser, or any npm package. Only MediaPipe Tasks Vision CDN is permitted.
2. **Introducing a build step.** No webpack, vite, babel, or bundler. Raw HTML/CSS/JS only.
3. **Changing the input architecture.** hand-tracker.js must emit events consumed by game.js — no direct game state mutation from hand-tracker.js.
4. **Adding server-side game logic.** server.py must remain a static file server only. No WebSocket, no API endpoints, no game state on the server.
5. **Changing the game loop from requestAnimationFrame.** No setInterval/setTimeout-based game loops.
6. **Adding character selection or multiplayer in v1.** These are explicitly out of scope.
7. **Removing keyboard fallback.** Keyboard controls must remain fully functional even with camera tracking active.
8. **Adding sound or music.** File size budget and scope constraints prohibit audio in v1.
9. **Modifying the Canvas 2D rendering to WebGL.** The game must render using Canvas 2D API only (spec §8).
10. **Changing the 2D fighting-game facet to another genre.** The game is a side-scrolling beat-em-up; no platformer, RPG, or puzzle mechanics.

---

## QA Gates

### Acceptance Criteria Cross-Reference

| Gate ID | AC IDs Covered | Verification Artifact | Module Under Test |
|---------|---------------|----------------------|-------------------|
| QA-GAME-1 | AC1, AC2 | Playwright: page load, canvas render | index.html, game.js |
| QA-GAME-2 | AC3, AC4 | Playwright: enemy spawn + movement | game.js (enemy class) |
| QA-GAME-3 | AC5, AC6, AC7 | Playwright: attack → damage → defeat cycle | game.js (combat) |
| QA-GAME-4 | AC8, AC9 | Playwright: score + wave progression | game.js (scoring, wave mgmt) |
| QA-GAME-5 | AC10, AC11, AC12 | Playwright: damage → game over → restart | game.js (health, state machine) |
| QA-GAME-6 | AC13 | Playwright: keyboard controls | game.js (input controller) |
| QA-GAME-7 | AC18, AC19 | Playwright: score reset, enemy limit | game.js |
| QA-GAME-8 | AC14, AC16, AC17 | Playwright: MediaPipe load + gesture event + fallback | hand-tracker.js |
| QA-MANUAL-1 | AC15 | Manual: verify landmark overlay on camera PIP | hand-tracker.js |
| QA-MANUAL-2 | AC20 | Manual: DevTools performance recording | Both modules |

### Test Verification Commands

```
# Run all Playwright tests
npx playwright test

# Run specific test
npx playwright test --grep "test_enemy_spawns"

# Start dev server
python server.py
# Open http://localhost:8080 in browser for manual testing
```

---

## Reviewer Checklist

The reviewer must verify each item below before approving the implementation:

### Architecture Compliance
- [ ] architecture.md structure matches spec requirements
- [ ] All 10 architecture contract sections present
- [ ] Module boundaries clearly defined with no overlap
- [ ] Data flow diagram consistent with event-driven architecture
- [ ] Public interfaces correctly specified

### Spec Alignment
- [ ] All 9 spec sections addressed
- [ ] All 20 acceptance criteria have verification methods
- [ ] Gesture types match spec §2.1 table exactly
- [ ] Wave system table (spec §4.2) implementable as described
- [ ] File structure matches spec §6

### Risk & Mitigation
- [ ] All identified risks have mitigation strategies
- [ ] Graceful degradation path clearly defined
- [ ] Performance requirements documented

### Contract Integrity
- [ ] No forbidden changes listed in the contract
- [ ] Worker ownership matrix complete
- [ ] QA gates reference specific acceptance criteria IDs

### Constraints
- [ ] No build step required
- [ ] No external dependencies beyond MediaPipe CDN
- [ ] File size budget (<500KB) feasible
- [ ] Browser targets documented

---

## Stop Conditions

Implementation must STOP and the architect must be consulted if any of the following occur:

1. **MediaPipe CDN changes its API or URL** — the initialization sequence in hand-tracker.js depends on specific CDN paths and API shape. Breaking changes require architecture revision.

2. **Gesture recognition accuracy is below 70%** in manual testing with 3 different users. Architecture may need to add smoothing, adjust thresholds, or simplify gesture set.

3. **Canvas rendering performance drops below 20fps** with 5 enemies and hand tracking active. Mitigations: reduce PIP resolution, skip more video frames, simplify sprite rendering.

4. **Any acceptance criterion cannot be verified** by the planned method. If a criterion requires a fundamentally different verification approach, the architecture must be amended.

5. **Browser compatibility issue** prevents MediaPipe from running on any targeted browser (Chrome 90+, Firefox 90+, Edge 90+). Architecture may need an alternative hand-tracking approach or expanded keyboard fallback.

6. **File size exceeds 500KB** before MediaPipe WASM. Architecture must identify and remove unnecessary code.

7. **Security concern** arises from camera stream handling or CDN script loading. Must be reviewed before proceeding.
