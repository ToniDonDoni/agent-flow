# Context

## Goal
Build a TMNT (Teenage Mutant Ninja Turtles) fighting game in HTML/CSS/JS with camera hand tracking via MediaPipe (CDN).

### Requirements
- Enemies spawn from the right side of the screen
- Turtle attacks trigger on hand swipe gesture
- MediaPipe Hand Landmarker loaded from CDN (no local model files)
- Playwright E2E tests covering all game mechanics
- Single HTML file or minimal static files

### Acceptance Criteria
1. Game loads in browser with canvas/UI displaying the game
2. MediaPipe hand tracking initializes from CDN
3. Enemies spawn from right side and move left
4. Hand swipe gesture detected triggers turtle attack
5. Turtle character attacks (animation + hit detection)
6. Enemies take damage and are removed on hit
7. Score tracking
8. Game over condition when enemies reach the left side
9. Playwright E2E tests covering spawn, attack, hit, score, game over, hand tracking init

## Project Structure
```
/work/tmnt-fighter/
  index.html          — main game file (HTML+CSS+JS)
  tests/
    game.spec.js      — Playwright E2E tests
  package.json        — Playwright dependency
  .agent-flow-hermes/ — agent run artifacts
```

## Budget
Release — full traceable run with architecture contract, QA, and reviewer gates.
