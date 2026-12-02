# Pillared Halls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Subsections with 6 or more rooms of paragraphs become one large pillared hall (side bays, floor-to-ceiling pillars, 6.5 m ceiling) instead of room chains.

**Architecture:** Planning (`planRoomChains`, renamed `planAisles`) tags each aisle `kind: 'chain' | 'hall'`. A hall's `rooms` are its slices, laid out by a new `layoutSlice` and filled by the existing `hangPictures`. A new `buildPillaredHall` builds halls. `buildWingRoom` stacks each side's aisles separately, each as wide as it needs.

**Tech Stack:** Three.js 0.187, Vite 8.4, plain ES modules. There's no test runner. Checks are console scripts run in the dev server's page (`import('/src/museum.js')`, `getMuseum()`, `player`, `debug`), plus screenshots and `npm run build`.

**Spec:** `docs/superpowers/specs/2026-12-02-pillared-halls-design.md`

## Global Constraints

- Hall when a subsection has **≥ 6 rooms**. 2–5 rooms stay a room chain (and 1 too, for now).
- A hall holds at most **10 slices**. Longer subsections split **evenly** into "(cont.)" halls (13 → 7 + 6).
- Inside width **12 m** (`PILLARED_HALF = 6`). Ceiling **6.5 m** (`PILLARED_H`).
- Fins are **1.5 m** deep (`FIN_D`), full height, and **0.4 m** thick (`FIN_T`). **Nothing spans the hall** between the left and right fins.
- Each pillar has the display block's footprint (`KIOSK_D` × `KIOSK_W`), runs floor to ceiling, and has thin trim at the top and bottom.
- Clearance: ≥ 3.2 m between a pillar and the fin tips, and ≥ 5.4 m between pillars.
- Doors and plaques are unchanged (3.7 m pitch, 8 doors per room). The display faces keep their current pictures and text panels at eye level.
- A high row of pictures goes above the doors on the bay walls, above the plaque tops (4.3 m).
- Directory signs keep counting rooms (one per slice).

## Review Focus

1. **A chain beside a hall:** the chain must stay 9 m wide, with no gaps in the walls between them and no wall poking through a 4.5 m ceiling where you can see it.
2. **Walking:** colliders on the fins and pillars. You can walk the full hall and can't get stuck between a fin and a pillar.
3. **The hall entrance from the spine:** the doorway wall is 6.5 m tall. Nothing above the spine ceiling should be visible from the spine.
4. **Pictures:** slices hang their own paragraph's images first, and halls don't repeat an image within a slice (same rules as rooms).
5. **Back doors and arrival** (`spotBeforeDoor`, `onDoor`): these still work for doors inside halls.

---

### Task 1: Plan halls

**Files:** Modify `src/museum.js` (constants near the room constants; planning section `planRoomChains` through `layoutRoom`)

**Interfaces:**
- Produces: `export function planAisles(section, pool = [])` → `aisle[]`. Each aisle is `{ kind: 'chain' | 'hall', name, rooms, length, width }`, where `width` is the inside width (9 for a chain, 12 for a hall). For halls, each room (slice) gets `room.walls` (two bay walls of `{cluster|image, t, width}` items, `t` measured from the slice's start) and `room.spots` (with kinds `'kiosk'`, `'far'`, `'entrance'`, `'fin'` `{side, end}`, `'high'` `{wall, t}`, and the wall gap items). Keep `planRoomChains` as an alias until Task 3 renames its callers.
- Constants: `HALL_MIN_ROOMS = 6`, `HALL_MAX_SLICES = 10`, `PILLARED_HALF = 6`, `PILLARED_H = 6.5`, `FIN_D = 1.5`, `FIN_T = 0.4`, `MIN_SLICE = 7`, `HIGH_FIT = { w: 2.4, h: 1.4, y: 5.4 }`, `FIN_FIT = { w: 1.1, h: 1.6, y: 1.9 }`, and a high-row spacing of about 3.5 m.

- [ ] **Step 1:** Write the console check (run in the page at `?article=Tea`):

```js
const w = await import('/src/wiki.js'); const m = await import('/src/museum.js');
const a = await w.fetchArticle('Tea');
const intro = m.planAisles(a.sections[0], []);
const culture = m.planAisles(a.sections.find(s => s.title === 'Tea culture'), []);
console.assert(intro.length === 1 && intro[0].kind === 'hall' && intro[0].rooms.length === 10);
console.assert(culture.filter(x => x.kind === 'hall').map(x => x.rooms.length).join() === '7,6');
console.assert(culture[1].name === 'Tea culture (cont.)');
console.assert(intro[0].rooms.every(r => r.length >= 7 && r.spots.some(s => s.kind === 'fin' || s.kind === 'high')));
```

- [ ] **Step 2:** Run it and confirm it fails (`planAisles` is not a function).
- [ ] **Step 3:** Implement. Group rooms per subsection as now. If there are ≥ `HALL_MIN_ROOMS` rooms, split them into `ceil(n / 10)` halls of even size. Otherwise make one chain, using the existing `MAX_ROOMS` split. Add `layoutSlice(room, first, last)`:
  - The bay wall span is `length − FIN_T − DOOR_START − DOOR_END`.
  - Doors are placed with `fillWall` as in `layoutRoom`.
  - Spots, in order: the kiosk front; the far wall (last slice only, using the dead-end trio); the kiosk back; both kiosk ends; the fin faces toward this slice (2 sides × the fins that exist); the high row (both walls); the entrance (first slice only); then the wall gaps.
- [ ] **Step 4:** Run the check again (it passes). Also run it on `Mona Lisa` and confirm that `Description` and `Legacy` are halls of 6 and all other aisles are chains.
- [ ] **Step 5:** Commit: `Plan pillared halls for long subsections`.

### Task 2: Wing layout with aisles of different widths

**Files:** Modify `src/museum.js` `buildWingRoom` (currently lines ~555–612) and `doorway` (add a `height = WING_H` parameter).

**Interfaces:**
- Consumes: `planAisles` → `aisle.width`, `aisle.kind`.
- Produces: `buildWingRoom` calls `buildRoomChain(ctx, aisle, s, top, bottom)` for chains and `buildPillaredHall(ctx, aisle, s, top, bottom)` for halls. In this task, the latter is a stub that calls `buildRoomChain`.

- [ ] **Step 1:** Define the check in the page at `?article=Banana`. Walk the `3. Evolution` wing with scripted `player.setPosition`, and screenshot the "Taxonomy" doorway from the spine. Expected: each side's aisles sit edge to edge, using slot width `aisle.width + WALL_T`. The spine is as long as the longer side. The walls between aisles are `max(height)` tall and `max(length)` long.
- [ ] **Step 2:** Implement. Stack each side (left = even indices, right = odd) independently along z: `zEnd = z0 − 2 − max(sideLength)`. The spine side wall runs from the last aisle on that side to `zEnd`. The wall between aisles is as tall as the taller of the two (`PILLARED_H` if either is a hall). The doorway from the spine into a hall is built at `PILLARED_H`.
- [ ] **Step 3:** Run the check. Chains look exactly as before. In a hall slot (still built as a stand-in chain), the walls rise above the chain's ceiling and can't be seen from inside the chain. `npm run build` passes.
- [ ] **Step 4:** Commit: `Wing layout: each side stacks aisles of their own width`.

### Task 3: Build the pillared hall

**Files:** Modify `src/museum.js`: add `buildPillaredHall` after `buildRoomChain`, give `buildKiosk` a `height = KIOSK_H` parameter, and rename `planRoomChains` callers to `planAisles`.

**Interfaces:**
- Consumes: Task 1's slices (`walls`, `spots`) and Task 2's call site.
- Produces: `function buildPillaredHall(ctx, aisle, s, top, bottom)`.

- [ ] **Step 1:** Define the checks at `?article=Tea`, in the Introduction hall:
  - Screenshots from the hall entrance, mid-hall looking along it, and across a bay.
  - Scripted walk: from the entrance down the middle to the far wall, never blocked. From a pillar's side toward the fin tips, free for at least 3 m.
  - Hover check (`debug.reader`) on a door in a bay: it names the door.
  - `onDoor` fires when walking into a bay door.
- [ ] **Step 2:** Implement:
  - The floor and ceiling at `PILLARED_H`.
  - The far end wall, which is solid.
  - Per slice:
    - A pillar via `buildKiosk(..., PILLARED_H)` at the slice's middle.
    - Bay-wall doors and gap pictures (as in `buildRoomChain`, using `SIDE_FIT`).
    - High-row pictures (`HIGH_FIT`).
    - A fin between this slice and the next on both walls, using `frame.box` with colliders. Fins are `FIN_D` deep, full height, and `FIN_T` along the hall.
    - Fin-face pictures (`FIN_FIT`), centered at `FIN_D / 2` out from the wall.
  - Far and entrance pictures as in the room chain, with `CROSS_FIT`.
  - The aisle's name sign over the doorway, as now.
- [ ] **Step 3:** Run the checks and look at the screenshots against the anti-goals: does it read as one room, with an open walkway and no crowding? Check Tea culture's "(cont.)" hall too. Check the console for errors, and run `npm run build`.
- [ ] **Step 4:** Commit: `Pillared halls: one big room for long subsections`.

### Task 4: Docs

**Files:** Modify `docs/DESIGN.md` §3.1 (inside an aisle), §3.3 (move pillared hall out of "ideas"), §9 (mark the step built).

- [ ] **Step 1:** Describe the hall in DESIGN.md with a small sketch like the spec's. Note the size bands (1 / 2–5 / 6+) and the 10-slice even split.
- [ ] **Step 2:** Commit: `Docs: pillared halls`.
