# Plan: SPDT relay drawn as its top view

Spec: [spec/SPEC-relay-top-view.md](../spec/SPEC-relay-top-view.md)

## Geometry

Scale = 176 px / 19.6 mm ≈ 8.98 px/mm. Origin at the body's top-left corner (−1.3, −7.7) mm. Card size
**176 × 138** (was 176 × 142).

| Pin | mm | px (rounded) |
|---|---|---|
| A1 | (1.95, −5.95) | (29, 16) |
| COM | (0, 0) | (12, 69) |
| A2 | (1.95, 6.05) | (29, 123) |
| NC | (14.2, −6) | (139, 15) |
| NO | (14.15, 6.05) | (139, 123) |

The numbers are computed from one `SRD_PADS_MM` table and one scale constant, not typed by hand.

## The real risk: pins are no longer on the card edge

Three places assume a pin sits on the left edge (`x === 0`) or the right edge (`x > 0`):

1. `directionForPin` ([app.ts:2884](../src/app/app.ts#L2884)) uses `pin.x > 0` to say the wire leaves to
   the right. COM at x = 12 would leave **into** the body.
2. The router ([app.ts:3134](../src/app/app.ts#L3134)) treats every card, including the wire's own, as an
   obstacle. A start point inside the card fails, so the wire is shown as blocked.
3. The template places the power markers, input markers and pin labels with `pin.x === 0`
   ([app.html:276-300](../src/app/app.html#L276)).

**Approach:** each relay pin gets an *exit point*, its hole moved horizontally to the nearer side edge
(x = 0 for A1/COM/A2, x = 176 for NC/NO). The router and the markers use the exit point. The drawn wire is
`hole → exit point → routed path`, so the router stays unchanged. For every other component, the exit
point is the pin itself, so nothing else changes.

Concretely: one helper `pinOnLeft(item, pin)` (`pin.x < width / 2`) replaces the `x === 0` / `x > 0`
checks. A `pinExit` position (the pin's y, with x snapped to 0 or the width, then rotated like
`positionForPin`) feeds the router. `wireRoute` and `plainCurve` prepend the hole → exit segment for relay
pins.

## Order

1. **Geometry + drawing** (T1): pins, card size and new SVG artwork. This can be checked on its own: the
   relay looks right, but wires to it may be blocked.
2. **Wire exits** (T2): the exit point in the router and `directionForPin`. Wires reach the holes again.
3. **Markers and labels** (T3): power and input markers and pin labels on the correct side.
4. **Regression** (T4): update the old geometry tests, run the CPU programs, and do a manual check.

Strictly in order: each step depends on the one before. Nothing runs in parallel; it's one file.

## Checkpoints

- After T1: `npm test` (the old geometry tests are expected to fail, and they are listed in T4).
- After T2: open `public/program-asm.json`; no relay wire is drawn as blocked.
- After T4: all green, `npm run build` OK, fibonacci gives the same output.

## Other risks

- **Generated CPU layout** (`tools/layout-asm.mjs`, `COLUMN = 260`): the card is 4 px shorter and the
  same width, so there should be no impact. If the layout gets crowded, ask before changing it (spec
  boundary).
- **Coil swap** now mirrors the x of A1/A2 (`176 - x`). With the new layout, A1/A2 are both on the left,
  so the swap has to exchange **y** (top ↔ bottom) instead. `swappedRelayPins` changes, and
  `chooseCoilSwaps`'s heuristic must still pick the shorter wiring. Check it with the existing coil-swap
  tests.
