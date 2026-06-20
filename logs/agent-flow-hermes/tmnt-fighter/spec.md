# TMNT Fighting Game — Product Specification

**Status:** Draft v1
**Author:** Product Manager
**Target Build:** Single-page HTML/CSS/JS game with Canvas + MediaPipe hand tracking
**Testing:** Playwright E2E

---

## 1. Game Overview

A side-scrolling beat-em-up / fighting game set in the Teenage Mutant Ninja Turtles universe. The player controls a turtle defending against waves of enemies that spawn from the right side of the screen. The primary input mechanism is **camera hand tracking** via MediaPipe Hand Landmarker (loaded from CDN), with keyboard controls as a fallback.

**Core loop:** Enemies spawn from right → move toward the player → player attacks via hand gesture → enemies take damage and are defeated → score increases → stronger waves arrive → game over when health depletes.

### 1.1 Character

The game features one playable turtle (representative of the TMNT — unified sprite, no individual character selection at this stage). The turtle stands on the left side of the canvas oriented to the right.

Design direction: recognizable turtle silhouette with colored mask band (blue/red/orange/purple cycling or default blue for Leonardo as the de facto leader).

### 1.2 Enemies

- Generic foot clan ninjas as primary enemy type
- Spawn from the right edge of the canvas at regular intervals
- Move left toward the player at a constant walk speed
- Have a health bar (can take multiple hits before defeat)
- Deal damage to the player on contact

### 1.3 Environment

- Scrollable or fixed-width city rooftop / sewer backdrop
- Ground platform at the bottom for both player and enemies
- Dark night-time color palette (purples, dark blues, greys)
- Simple parallax or static layered background

---

## 2. Controls

### 2.1 Primary — Hand Gesture Tracking (MediaPipe)

| Gesture | Action | Detection Logic |
|---------|--------|-----------------|
| Rightward swipe (hand moves right rapidly) | Attack / Punch | Hand x-velocity exceeds threshold in rightward direction |
| Open palm held still | Idle / block | All fingers extended, minimal movement |
| Fist / closed hand | Heavy attack | Fingers curled into palm, detected via landmark distances |
| Leftward swipe (hand moves left rapidly) | Dodge / dash backward | Hand x-velocity exceeds threshold in leftward direction |

**Gesture detection flow:**
1. MediaPipe Hand Landmarker returns 21 hand landmarks every frame
2. Gesture classifier evaluates landmark positions against known gesture templates
3. Swipe detector tracks hand centroid velocity over the last N frames (N=5)
4. On gesture match → emit game action → debounce for 200ms to prevent double-fire

### 2.2 Fallback — Keyboard

| Key | Action |
|-----|--------|
| Space / Enter | Attack |
| Shift | Heavy attack |
| Arrow Left / A | Dodge backward |
| Arrow Right / D | Move forward (short step) |
| Escape | Pause |

Keyboard controls are always active alongside hand tracking. If the camera is unavailable (permission denied, no camera), the game still functions via keyboard with a banner noting "Camera not available — using keyboard controls."

### 2.3 Touch / Mobile (future consideration)

No touch controls in v1. The game targets desktop browsers with a webcam.

---

## 3. UI Layout

```
┌──────────────────────────────────────────────────────┐
│  SCORE: 2450    WAVE: 3     HEALTH: ████░░░░░   │  ← HUD bar
│                                                      │
│                                                      │
│   ┌──────┐                    ┌──────┐ ┌──────┐     │
│   │TURTLE│                    │ENEMY3│ │ENEMY2│     │  ← Game canvas
│   │      │◄──── attacks ─────│      │ │      │     │
│   └──────┘                    └──────┘ └──────┘     │
│         ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░      │  ← Ground
│                                                      │
│  [CAMERA FEED OVERLAY — small PIP in bottom-right]   │
│  (Hand landmarks drawn over user's webcam feed)      │
└──────────────────────────────────────────────────────┘
```

### 3.1 Screens

**Title Screen:**
- Game title "TMNT FIGHTER" in styled text
- "Press SPACE or SWIPE to start" prompt
- Brief instructions: "Use hand gestures or keyboard to fight"

**Game Screen:**
- Full canvas with HUD overlay
- Camera PIP (picture-in-picture) in bottom-right corner showing the user's webcam feed with hand landmarks drawn on it
- Gesture indicator text showing what gesture was last detected (e.g., "Punch!", "Blocking...")

**Pause Screen:**
- Semi-transparent overlay
- "PAUSED" text
- "Press ESC to resume"

**Game Over Screen:**
- "GAME OVER" text
- Final score display
- "Press SPACE or SWIPE to restart" prompt
- Tally: enemies defeated, waves survived, longest combo

### 3.2 HUD Elements

- **Score** — top-left, integer counter, increments on enemy defeat
- **Wave** — top-center, current wave number
- **Health** — top-right, visual bar (full = green, mid = yellow, low = red)
- **Combo counter** — appears center-screen briefly on consecutive kills (e.g., "3x COMBO!")
- **Gesture indicator** — bottom-left below canvas, shows detected gesture name

---

## 4. Game Mechanics

### 4.1 Spawning System

- Enemies spawn from the right edge of the canvas (x = canvas.width + 50)
- Initial spawn interval: every 2.5 seconds
- At wave start, spawn a burst of 2–3 enemies, then continue at regular interval
- Maximum enemies on screen at once: 5 (configurable)
- Spawn position y varies slightly (ground level ±10px) for visual variety

### 4.2 Wave System

| Wave | Enemies | Spawn Interval | Enemy HP | Enemy Speed | Notes |
|------|---------|---------------|----------|-------------|-------|
| 1 | 5 total | 2.5s | 1 hit | 1.0x | Introduction wave |
| 2 | 8 total | 2.2s | 1 hit | 1.1x | More enemies |
| 3 | 10 total | 2.0s | 2 hits | 1.15x | Tougher enemies |
| 4 | 12 total | 1.8s | 2 hits | 1.25x | Faster spawn |
| 5+ | 12 + 3 per wave | 1.5s (cap) | 3 hits | 1.3x (cap) | Scaling difficulty |

- 3-second pause between waves with "WAVE N" announcement text
- Wave advances when all enemies in current wave are defeated
- Infinite waves (no victory condition — player plays until game over)

### 4.3 Movement

**Player:**
- Stationary by default (stands on left side of canvas)
- Can dodge backward (short leftward dash) on left-swipe / arrow-left
- Dodge has a brief cooldown (500ms) and invincibility frames (200ms)
- Cannot move right past center of screen (anchored on left side)

**Enemies:**
- Walk left at constant speed (varies by wave)
- Stop when within attack range of the player (~80px)
- Attack the player on contact or when stopped in range for 1 second
- Enemy attack deals damage to player

### 4.4 Combat System

**Player Attacks:**

| Attack | Gesture / Key | Damage | Cooldown | Effect |
|--------|--------------|--------|----------|--------|
| Punch | Right swipe / Space | 1 HP | 300ms | Hit enemies in front of player (range 100px) |
| Heavy attack | Fist / Shift | 2 HP | 800ms | Slower but stronger, wider range (130px) |
| Kick (combo) | Right swipe ×2 quickly | 1.5 HP | — | Second punch in combo, extended range |

**Attack hitbox:** A rectangle extending from the player's fist position rightward. Enemies whose hitbox overlaps with the attack hitbox take damage.

**Damage to player:**
- Enemy contact: 1 HP damage + brief knockback animation
- Player health starts at 10 HP
- 500ms invincibility after taking damage (flashing sprite)

### 4.5 Score System

- Enemy defeat: 100 points × wave multiplier (wave × 100)
- Combo bonus: consecutive kills within 3 seconds add 50% per kill (2nd kill: 150, 3rd: 200, etc.)
- Heavy attack kills: +50 bonus points
- Score displayed and updated in real-time

### 4.6 Game Over

Conditions:
- Player health reaches 0
- Screen fades to red briefly, then shows Game Over screen
- Score, enemies defeated, and waves survived are displayed
- Any gesture or key press restarts the game from wave 1

---

## 5. Hand Tracking Integration (MediaPipe)

### 5.1 CDN Loading

Load from the MediaPipe Tasks Vision CDN:
```
https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm/vision_bundle.js
```

Key dependencies:
- `@mediapipe/tasks-vision` (HandLandmarker)
- WASM files loaded automatically from CDN

### 5.2 Initialization Sequence

1. Wait for the `FilesetResolver` for vision tasks to load
2. Create `HandLandmarker` instance with options:
   - `baseOptions.modelAssetPath`: CDN link to hand_landmarker_lite.task
   - `runningMode`: "VIDEO" (for continuous frame processing)
   - `numHands`: 1 (single hand tracking is sufficient)
3. Connect to webcam via `navigator.mediaDevices.getUserMedia({ video: true })`
4. Feed video frames to the HandLandmarker at ~30fps
5. On each result, pass landmarks to the gesture classifier

### 5.3 Gesture Classification

After MediaPipe returns 21 hand landmarks (each with x, y, z coordinates), the gesture classifier evaluates:

**Swipe detection:**
- Track the wrist landmark (landmark 0) x-coordinate over a rolling window of 5 frames
- Calculate velocity = (x_n - x_{n-5}) / time_delta
- If velocity > SWIPE_THRESHOLD_RIGHT → right swipe (attack)
- If velocity < -SWIPE_THRESHOLD_LEFT → left swipe (dodge)

**Static gesture detection:**
- Open palm: all five finger tips are further from the palm center than their respective MCP joints (extended fingers), and the palm area is "flat" (minimal z variation among palm landmarks)
- Fist: all finger tips are close to their MCP joints (curled fingers), distance < FIST_THRESHOLD

### 5.4 Fallback and Graceful Degradation

- If camera permission is denied → game works with keyboard only, show info banner
- If camera is unavailable (no device) → same fallback
- If MediaPipe fails to load (CDN down, WASM unsupported) → same fallback
- If hand tracking is lost mid-game (hand leaves frame) → last gesture state decays over 1 second
- If hand tracking is re-acquired → resume normal gesture detection immediately

### 5.5 Performance Considerations

- Process every other video frame (skip frames) to reduce CPU load
- Disable MediaPipe processing while game is paused
- Camera PIP overlay: draw landmarks on a small (160×120) canvas element, not the main canvas
- Use `requestAnimationFrame` for the game loop; MediaPipe processes on a separate async callback

---

## 6. File Structure

```
/work/tmnt-fighter/
├── index.html           # Game entry point — HTML shell, canvas, CDN script tags
├── game.js              # Main game engine — Canvas rendering, game loop, state machine
├── hand-tracker.js      # MediaPipe integration — webcam, landmark detection, gesture classifier
├── style.css            # Page styling — layout, HUD, screen formatting
├── server.py            # Python HTTP server for local development
├── spec.md              # This specification document
└── tests/
    └── game.test.js     # Playwright E2E tests — full game scenario coverage
```

### 6.1 File Responsibilities

**index.html** — Minimal HTML with:
- A `<canvas>` element for game rendering
- A small secondary `<canvas>` for camera PIP overlay
- HUD container divs (score, health, wave)
- Screen divs (title, pause, game-over) — shown/hidden via CSS classes
- Script tags loading MediaPipe CDN then local JS files

**game.js** — Core game logic:
- Game state machine: TITLE → PLAYING → PAUSED → GAME_OVER → TITLE (loop)
- Player object (position, health, state, animations)
- Enemy class (spawn, move, attack, take damage, die)
- Wave manager (spawn schedule, wave progression)
- Collision detection (rect-based AABB)
- Canvas rendering (background, sprites, effects, HUD)
- Input controller: receives events from both keyboard and hand-tracker
- Game loop via requestAnimationFrame

**hand-tracker.js** — Hand tracking module:
- MediaPipe HandLandmarker initialization
- Webcam stream management
- Frame processing loop feeding landmarks to gesture classifier
- Gesture detection (swipe, fist, open-palm)
- Emits gesture events consumed by game.js input controller
- Camera PIP rendering (optional — draw landmarks on secondary canvas)
- Graceful fallback on failure

**style.css** — All CSS:
- Canvas sizing (responsive, centered)
- HUD styling (positioned overlay, typography)
- Screen transition effects
- Health bar visual styling
- Camera PIP positioning

**server.py** — Simple HTTP server:
- Serves static files with correct MIME types for .js and .wasm
- CORS headers (if needed for CDN loading)
- `python server.py` → listens on port 8080

### 6.2 Development Workflow

1. `python server.py` starts the dev server
2. Open `http://localhost:8080` in a browser
3. Allow camera permissions when prompted
4. Wave hand in front of camera to control the turtle
5. Run `npx playwright test` for E2E verification

---

## 7. Acceptance Criteria

All numbered items must pass for the implementation to be considered complete.

| # | Criterion | Verification Method |
|---|-----------|-------------------|
| 1 | Game loads in a browser with no console errors | Manual + Playwright |
| 2 | Canvas renders the game world (background, ground, player) | Playwright screenshot |
| 3 | Enemies spawn from the right edge of the canvas | Playwright DOM check + screenshot |
| 4 | Enemies move left toward the player | Playwright frame sequence check |
| 5 | Player can attack (punch animation plays, hitbox activates) | Playwright keyboard input test |
| 6 | Attack connects with enemy in range — enemy takes damage | Playwright: enemy HP reduced |
| 7 | Enemy HP reaches 0 — enemy is removed from canvas | Playwright: enemy count decreases |
| 8 | Score increments when enemy is defeated | Playwright: score element text changes |
| 9 | Wave advances when all enemies in current wave are defeated | Playwright: wave number increments |
| 10 | Player takes damage on enemy contact | Playwright: health bar decreases |
| 11 | Player health reaches 0 — game over screen appears | Playwright: game-over screen visible |
| 12 | Game can be restarted from game over screen | Playwright: key press + game re-enters play state |
| 13 | Keyboard controls work (Space = attack, ArrowLeft = dodge, Escape = pause) | Playwright: key press events verified |
| 14 | MediaPipe Hand Landmarker loads from CDN without errors | Playwright: check console for load errors |
| 15 | Webcam feed starts and landmarks are detected (when camera available) | Manual: verify green dots on hand in PIP |
| 16 | Right swipe gesture triggers an attack | Manual + Playwright (simulated): attack event emitted |
| 17 | Game degrades gracefully when camera is unavailable | Playwright: deny camera → game works with keyboard |
| 18 | Score resets to 0 on game restart | Playwright: score reads 0 after restart |
| 19 | Concurrent enemy limit is enforced (max 5 on screen) | Playwright: count enemies during wave spawn |
| 20 | Game performance stays above 30fps with 5 enemies on screen | Manual: DevTools performance panel |

### 7.1 Playwright Test Outline

The test suite should cover:

- `test_game_loads` — page loads, canvas exists, no errors
- `test_title_screen` — title screen visible on load
- `test_game_starts_on_space` — pressing Space transitions to playing
- `test_enemy_spawns` — enemies appear from right after game starts
- `test_enemy_moves_left` — enemy x position decreases over frames
- `test_attack_damages_enemy` — attack key reduces enemy HP
- `test_enemy_defeated_removed` — enemy with 0 HP is removed
- `test_score_increments` — score updates on enemy defeat
- `test_wave_progression` — wave number increases after all enemies defeated
- `test_player_takes_damage` — health decreases on enemy contact
- `test_game_over` — game over screen appears at 0 HP
- `test_restart` — game restarts on key press after game over
- `test_pause` — Escape pauses/unpauses
- `test_combo_system` — consecutive kills within window increase combo
- `test_enemy_limit` — no more than 5 enemies on screen simultaneously
- `test_keyboard_fallback` — game playable without camera
- `test_mediapipe_loads` — MediaPipe scripts load without error

---

## 8. Technical Constraints & Browser Support

- **Browsers:** Chrome 90+, Firefox 90+, Edge 90+ (Chromium-based preferred for MediaPipe WASM)
- **Canvas API:** 2D context (no WebGL requirement)
- **Camera resolution:** 640×480 (VGA) or native webcam resolution
- **No external dependencies beyond MediaPipe CDN** — no React, no jQuery, no game engine
- **File size budget:** < 500KB total (excluding MediaPipe WASM which loads separately)
- **No build step** — raw HTML/CSS/JS, served via static HTTP server

---

## 9. Open Questions / Future Enhancements

(Out of scope for v1, documented for roadmap awareness)

- Turtle selection screen (pick Leo, Don, Mike, or Raph with different stats)
- Power-ups dropped by enemies (health restore, temporary damage boost)
- Boss enemies at milestone waves (10, 20, 30)
- Sound effects and background music
- Multiplayer (co-op: second player joins with second hand)
- Leaderboard (localStorage-based high scores)
- Mobile touch controls
- Accessibility features (color-blind mode, reduced motion)

---

## Appendix A — Glossary

| Term | Definition |
|------|-----------|
| AABB | Axis-Aligned Bounding Box — rectangular collision detection |
| PIP | Picture-in-Picture — small overlay showing webcam feed |
| HUD | Heads-Up Display — score, health, wave information overlay |
| MediaPipe Hand Landmarker | Google's ML model that detects 21 3D hand landmarks from a video frame |
| WASM | WebAssembly — binary instruction format used by MediaPipe for ML inference |
| E2E | End-to-End test — tests the full application via browser automation |
