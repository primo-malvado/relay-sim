# Spec: SPDT relay drawn as its top view (footprint) — V1

Status: approved (2026-12-14)

## Objective

In the editor, the SPDT relay (`relay_spdt`) is drawn today as a schematic symbol: the contact on top
(COM left, NC/NO right) and the A1/A2 coil below, in a 176×142 px card ([app.ts:299-305](../src/app/app.ts#L299-L305)).

The user, the designer of the relay CPU, wants every relay drawn as the **physical part seen from above**:
a rectangle with its 5 pins where the holes of the real relay are. This makes the editor match the board
that `tools/export-kicad.mjs` and `tools/kicad-pcb.py` produce.

The part is the one the project already uses, the Songle/Sanyou SRD-05VDC-SL-C, KiCad footprint
`Relay_THT:Relay_SPDT_SANYOU_SRD_Series_Form_C`. Its pads in mm, from the footprint file, with the body
outline from (−1.3, −7.7) to (18.3, 7.7):

| Pad | Simulator pin | Position (mm) | Place on the body |
|---|---|---|---|
| 5 | A1 | (1.95, −5.95) | top left |
| 1 | COM | (0, 0) | middle left |
| 2 | A2 | (1.95, 6.05) | bottom left |
| 4 | NC | (14.2, −6) | top right |
| 3 | NO | (14.15, 6.05) | bottom right |

Inside the rectangle, a line from COM goes to **NC when the relay is off** and to **NO when it is energized**.
The line moves with the simulation, the same way the switch arm moves in the current symbol.

## Assumptions (correct these before planning)

1. **Replace, not add.** The new drawing replaces the schematic symbol of `relay_spdt`. There is no option
   to switch back to it. The `relay` type (coil only) is not changed.
2. **To scale.** The body keeps the 19.6 × 15.4 mm aspect ratio, scaled so its width stays 176 px
   (≈ 8.98 px/mm, height ≈ 138 px). The pins are at the scaled pad positions, rounded to whole pixels, so
   they sit **inside** the rectangle, not on its edge. The scale is one constant, so changing it is one edit.
3. **Saved circuits keep working.** Wires refer to pins by name (COM/NC/NO/A1/A2), so they reattach on
   their own. Only where they are drawn changes. No migration of local storage or of `public/*.json`.
4. **The coil swap stays.** `coilSwaps()` / `swappedRelayPins` ([app.ts:2783](../src/app/app.ts#L2783)) keep
   choosing which coil pin is A1. With the new layout, a swap exchanges A1 and A2 between the top-left and
   bottom-left holes. That is the same thing `SWAPPED_PIN` already does in `export-kicad.mjs`, and it is
   correct because the coil has no polarity.
5. **Rotation stays.** 0/90/180/270 and the automatic flow rotation (`relayFlowRotations`) work as today
   and turn the whole part.
6. **Active state.** The COM line is the only indicator inside the body. The "· active" label and the
   existing energized styling stay as they are.
7. **Pin hover names stay.** NF, NA, Bobina A1 and Bobina A2 are kept. Visible labels next to the holes
   are optional and must not overlap the wires.

## Tech Stack

Angular 22 standalone, TypeScript 6, inline SVG strings in `COMPONENT_ARTWORK`, Vitest with jsdom. No
new dependencies.

## Commands

```
Dev:   npm start           (http://localhost:4200/)
Test:  npm test
Build: npm run build
```

## Project Structure (files this touches)

```
src/app/app.ts       → COMPONENT_ARTWORK.relay_spdt (inactive/active SVG), relayPins,
                       swappedRelayPins, relay card size (componentSize, ~line 3330)
src/app/app.html     → only if the relay card needs a different label position
src/styles.css       → relay card / terminal styles, if the pins inside the body need them
src/app/app.spec.ts  → tests that assert relay pin x/y or the 176×142 size
```

## Code Style

Follow what is already there. The artwork is an SVG string with `inactive` and `active` variants, and the
pins are a `TerminalPin[]`:

```ts
{ side: 'COM', name: 'COM', label: '', x: 12, y: 69, labelX: ..., labelY: ..., align: 'right-label' },
```

Derive the pin pixels from the mm table with one scale constant, not with hand-tuned numbers spread around.

## Testing Strategy

- Update the existing Vitest specs that assert the old geometry (A1 at `x: 176`, size 176×142, around
  lines 2155, 2304, 2471-2598 of `app.spec.ts`) to the new positions.
- Add one test: for an unswapped relay at rotation 0, the pin order matches the footprint. A1 and A2 share
  the left column above and below COM, NC is top right, and NO is bottom right.
- Add one test: the active artwork draws COM→NO and the inactive artwork draws COM→NC.
- Manual check in `npm start`: open the CPU (`public/program-asm.json`), run the fibonacci program, and
  watch the COM lines flip with the relays.

## Boundaries

- Always: keep pin names and wire semantics the same; run `npm test` before committing.
- Ask first: changing the size of other components; changing `tools/layout-asm.mjs` spacing (the
  `COLUMN = 260` constant) if the new card crowds the generated CPU layout.
- Never: change the simulation logic, the KiCad export pin mapping, or the stored circuit format.

## Success Criteria

1. Every `relay_spdt` in the editor shows a rectangle in the footprint's aspect ratio, with 5 pins at the
   footprint hole positions (A1 top left, COM middle left, A2 bottom left, NC top right, NO bottom right).
2. A line connects COM to NC while the relay is off and to NO while it is energized, and it updates live
   during the simulation.
3. Existing circuits, including the generated CPU, open with every wire still attached to the same named
   pin, and the three example programs give the same results.
4. Coil swap and rotation still work; a swapped relay shows A1/A2 exchanged between the two left holes.
5. `npm test` and `npm run build` pass.

## Out of Scope (Deferred)

- A toggle between schematic and top-view drawing: not asked for. Add it if the schematic view is missed.
- Drawing the relay's internal coil inside the body: only the contact state was asked for.
- Other relay models or footprints: the project uses only the SRD.
- Placing components in mm on a PCB-like grid in the editor: that's a bigger change; KiCad already does
  the board layout.

## Decisions (were Open Questions)

1. Width stays 176 px.
2. Pin names stay on hover only, as today; the existing editable pin labels stay beside the body.
