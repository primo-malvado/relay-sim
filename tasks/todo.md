# Todo: SPDT relay top view

- [x] T1: Geometry and drawing
  - Acceptance: `relayPins` come from an `SRD_PADS_MM` table times the scale; the card is 176×138 in
    `componentSize` and `styles.css`; `COMPONENT_ARTWORK.relay_spdt` draws the body outline, 5 holes, and a
    COM→NC line (inactive) or COM→NO line (active). `swappedRelayPins` exchanges A1/A2 by y.
  - Verify: `npm start`, place a relay, toggle its coil, and watch the line flip.
  - Files: src/app/app.ts, src/styles.css

- [x] T2: Wire exits for interior pins
  - Acceptance: `pinOnLeft` helper; `directionForPin` uses it; the router starts and ends at the exit
    point (the hole snapped to the near edge), and the drawn path begins at the hole. Other components
    are unchanged.
  - Verify: a new test checks that a wire from relay COM to a lamp is not blocked and its path starts at
    the COM hole; open `public/program-asm.json` and confirm no relay wire is blocked.
  - Files: src/app/app.ts, src/app/app.spec.ts

- [x] T3: Markers and labels on the right side
  - Acceptance: the power markers, input marker group and pin label inputs use the left/right side
    (`pinOnLeft`), not `pin.x === 0`, and sit outside the body next to their pin's row.
  - Verify: connect V+ to COM and an input to NO; the markers appear outside the left and right edges.
  - Files: src/app/app.html, src/app/app.ts

- [x] T4: Regression
  - Acceptance: the old geometry tests (A1 at x 176, size 176×142; app.spec.ts ~2155, 2304, 2471-2598)
    assert the new layout; two new tests from the spec (footprint pin order; active/inactive line) pass.
  - Verify: `npm test`, `npm run build`; run fibonacci in the CPU and compare its output with master.
  - Files: src/app/app.spec.ts
