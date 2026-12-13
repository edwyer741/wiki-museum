# Longer Skylights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** skylights grow with the length of ordinary rooms, pillared-hall gaps and central halls.

**Architecture:** the sizing rules move into a new pure module `src/skylights.js` (no three.js), tested with node --test. `src/museum.js` calls it where it builds each kind of skylight and for the floor glow.

**Tech Stack:** Vite + Three.js, node --test.

**Spec:** docs/superpowers/specs/2026-12-13-longer-skylights-design.md

## Global Constraints

- Ordinary room: length = max(2, roomLength − 5). Width 2.
- Pillared hall: centred between pillars; length = max(2, pillarGap − 1.6 − 2 × 1.2). Width 3.
- Central hall: length = max(2.4, min(5, spacing − 4)). Width 1.6.
- Floor glow per side: size ≤ 3 → size × 1.5; else size + 1.5.
- Entrance hallways and cabinets unchanged.

## Review Focus

- A pillared hall whose two neighbouring slices differ in length: the skylight must sit midway between the pillars, not at the slice boundary.
- The shortest rooms (7 m rooms, 7 m slices): must not get smaller than today.
- A central hall short enough for only one skylight: spacing below 6.4 m must keep 2.4 m.
- The bench check in pillared halls measures to the old skylight position; benches must still sit under a skylight.
- Floor glow of a long skylight must stay inside its room.

---

### Task 1: Sizing rules, wired into the museum

**Files:**
- Create: `src/skylights.js`, `test/skylights.test.js`
- Modify: `src/museum.js` (buildRoomChain, buildPillaredHall, the central hall in the wing builder, addSkylights)

**Interfaces:**
- Produces: `roomSkylightLength(roomLength) -> number`, `hallSkylight(at, prevLength, nextLength) -> { u, length }` (u = centre, measured from the spine like `at`), `spineSkylightLength(spacing) -> number`, `glowSize(size) -> number`.

- [ ] **Step 1: failing tests** in `test/skylights.test.js`: roomSkylightLength(7) = 2, (20) = 15, (4) = 2; hallSkylight(10, 7, 7) = { u: 10, length: 3 }; hallSkylight(10, 7, 11) → u = 11, length = 9 − 4 = 5; hallSkylight with gap 5 → length 2; spineSkylightLength(9) = 5, (6) = 2.4, (8.5) = 4.5; glowSize(2) = 3, glowSize(3) = 4.5, glowSize(15) = 16.5.
- [ ] **Step 2:** run `node --test test/skylights.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3:** implement `src/skylights.js` with named constants for the margins.
- [ ] **Step 4:** run it again. Expected: PASS.
- [ ] **Step 5:** use the functions in museum.js. Room chain: `d` stays 2, `w` = roomSkylightLength (along x). Pillared hall: `x: x(u)`, `w` = length. Central hall: `d` = spineSkylightLength((z0 − zEnd) / count). addSkylights: glow uses glowSize for each side.
- [ ] **Step 6:** `npm test` and `npm run build`. Expected: all pass, build succeeds.
- [ ] **Step 7:** commit.

### Task 2: Look at it

- [ ] Open the dev server from the worktree, walk into a long room, a pillared hall and a central hall, and check that no skylight, beam or glow touches a wall, doorway or pillar. Take a screenshot for the user.
