# Window Sea Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a faint sea with islands, seen only through windows.

**Architecture:** `src/landscape.js` paints the panorama as plain pixels (testable in node) and builds the three.js pieces: the window-pane material (writes stencil 1, draws no colour) and the panorama sphere (draws only where stencil is 1, no depth test, no fog). museum.js adds a pane to each window in `buildWindow`; main.js adds the sphere to the scene and keeps it centred on the camera.

**Tech Stack:** Vite + Three.js, node --test.

**Spec:** docs/superpowers/specs/2026-12-13-window-sea-design.md

## Global Constraints

- Islands at most 3° above the horizon; every pixel above that is see-through.
- Colours: at least 60% haze colour (SKY_HORIZON) in every opaque pixel.
- Skylights unchanged; no change to sky, fog or lights.
- Render order: building (0) → panes (1) → sea (2) → transparent beams.

## Review Focus

- Window bars and frame posts must stay in front of the sea.
- Light beams and floor glows near windows must still draw over the sea.
- A window seen from behind a pillar or wall must not show sea on the pillar.
- Rooms not active (hidden) must not leave panes behind.
- Cracks from the PS1 wobble around a window must not show sea on walls.

---

### Task 1: the panorama and its materials

**Files:** Create `src/landscape.js`, `test/landscape.test.js`.

**Interfaces — produces:** `paintSea(width, height) -> Uint8ClampedArray` (RGBA, row 0 at the top, horizon at row height/2); `seaPanorama() -> THREE.Mesh`; `windowPaneMaterial() -> THREE.Material`.

- [ ] Failing tests: every pixel more than 3° above the horizon has alpha 0; every pixel below the horizon has alpha 255; some pixels just above the horizon are opaque (islands); every opaque pixel is within 40% of SKY_HORIZON per channel; pane material: colorWrite false, depthWrite false, stencil ref 1 with Replace on pass; sea material: stencilFunc Equal, ref 1, depthTest false, fog false, renderOrder 2 on the mesh.
- [ ] Run `node --test test/landscape.test.js`: FAIL (module missing).
- [ ] Implement; run again: PASS.

### Task 2: wire it in

**Files:** Modify `src/museum.js` (shared materials, `buildWindow`), `src/main.js` (scene, `step`).

- [ ] Pane: a plane the size of the window opening plus 0.05 m each side, in the middle of the wall, renderOrder 1.
- [ ] Sea: added to the scene; its position follows the camera in `step`.
- [ ] `npm test`, `npm run build`: pass.
- [ ] Browser: a dead-end window, a pillared-hall window and a central-hall window show the sea; looking up a long skylight shows only sky. Commit.
