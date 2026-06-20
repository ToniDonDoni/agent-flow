# Architecture Design Brief — TMNT Fighter

**Status:** Approved
**Author:** Architect
**Date:** 2026-06-20
**Spec Reference:** /work/tmnt-fighter/spec.md

## Summary

Architecture design & contract completed for TMNT Fighting Game. Full design brief in /work/tmnt-fighter/architecture.md (34KB).

### Selected Architecture Facets
- game-2d-fighter, canvas-ui, camera-input, event-driven, game-loop
- browser, mediapipe-cdn

### Risk Gates
- gesture-false-positive, camera-permission, browser-compat, performance-60fps

### Verification Gates
- playwright-e2e, visual-proof, gesture-test

### Architecture Capabilities
- browser-game-engine, mediapipe-hand-tracking, playwright-test-runner
- canvas-2d-rendering, gesture-recognition

## Lane Boundaries
- allowed: ["architecture.md", "*.md"]
- forbidden: ["*.html", "*.js", "*.css", "tests/*"]

## Engineering Simplicity
- status: pass
- checks: no-extra-work ✓, stdlib-native-first ✓, existing-helper-first ✓
- dependency-justified ✓ (mediapipe CDN only), abstraction-justified ✓
- smallest-working-diff ✓, tests-fit-risk ✓

## Verdict
pass — Architecture contract delivered. Ready for implementation lanes.
