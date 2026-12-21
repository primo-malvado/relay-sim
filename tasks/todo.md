# Todo: Landing page

Spec: [spec/SPEC-landing-page.md](../spec/SPEC-landing-page.md). Do the tasks in order: each leaves the
app working, and T1–T2 do not change what users see at the root URL.

- [x] T1: Open an example from the URL
  - Acceptance: `App.ngOnInit`, after restoring the saved project, reads `example` from
    `location.search`. If it is present it calls `fetchExample(`${name}.json`)`. Unknown names fall
    through to the existing toast. `localStorage` is not written.
  - Verify: new tests in `app.spec.ts` (known name loads; unknown name shows the toast and keeps the
    restored project). Then `npm start` and open `/?example=latch-memory`.
  - Files: src/app/app.ts, src/app/app.spec.ts

- [x] T2: First example: a relay switches a lamp
  - Acceptance: `public/relay-lamp.json` (battery, switch, one SPDT relay, lamp, in the current file
    format) is imported and added to the `fetchExample` map. The Examples menu does not change.
  - Verify: a test loads it with no toast; simulating with the switch on lights the lamp. Manually open
    `/?example=relay-lamp`.
  - Files: public/relay-lamp.json, src/app/app.ts, src/app/app.spec.ts

- [x] T3: Landing component and the choice of page in main.ts
  - Acceptance: `src/app/landing.ts` matches the spec's "Landing page content" (title, text, 4 cards in
    order, a link to the empty editor, the GitHub link, real `<a>` links relative to the base href).
    `src/main.ts` bootstraps `App` when the last path segment is `editor`, otherwise `Landing`.
  - Verify: new `landing.spec.ts` (4 cards, in order, hrefs end in `editor/?example=<name>`). With
    `npm start`, `/` shows the landing page, `/editor` the editor, and each card opens its example.
    Check the layout at phone width.
  - Files: src/app/landing.ts, src/app/landing.spec.ts, src/main.ts

- [x] T4: Serve /editor/ on GitHub Pages
  - Acceptance: after the build step, the deploy workflow copies `dist/relay-sim/browser/index.html` to
    `dist/relay-sim/browser/editor/index.html`.
  - Verify: run the same build and copy locally, serve `dist/relay-sim/browser` under `/relay-sim/`
    (for example `npx http-server`, which needs a matching folder layout), and open `/relay-sim/` and
    `/relay-sim/editor/?example=counter`.
  - Files: .github/workflows/deploy-pages.yml

- [ ] T5: Regression and release
  - Acceptance: `npm test` and `npm run build` pass. After pushing to master, the deployed root shows the
    landing page, `editor/` shows the editor with the previous saved project, and all 4 cards load their
    example.
  - Verify: check on the live GitHub Pages site, including the link from the README if it points to the
    root.
  - Files: none expected (README only if its link should go straight to the editor)

# Split App by responsibility (spec/SPEC-app-split.md)

- [x] S1 Fix the two failing tests (examples menu now has CPU Fibonacci, not Program ASM)
- [x] S2 Move model types and constants to `circuit.ts`, artwork to `artwork.ts`
- [x] S3 Move project file reading and validation to `project-file.ts`
- [x] S4 Move wire routing geometry to `wire-routing.ts`
- [x] S5 Move Arrange to `arrange.ts`
- [x] S6 Move the simulation network to `simulation.ts`
- [x] S7 Move relay timing to `relay-clock.ts`
- [x] S8 Move custom pins, port groups and arrays to `custom-pins.ts`
- [x] S9 Measure `app.ts` and move the next blocks: `geometry.ts`, `markers.ts`, `arrays.ts`, `custom-edit.ts`,
      the library format (into `project-file.ts`), palette symbols (into `artwork.ts`)
- [x] S10 Classes that own part of App's state: `WireRouter` (route cache and scheduling), `ClockTimers`;
      pure `checkConnection` (`connections.ts`), `projectFile`, `definitionFromSelection`
  - Result: `app.ts` 4008 → 1529 lines; 18 modules with their own specs; 104 → 138 tests.
  - Not reached: under ~1000 lines. What is left are ~150 short event handlers that read and set
    App's own fields (selection, tool, tabs, dialogs, files, keyboard). Moving them further would
    only add wrappers that call back into App; the next real cut is child components with their
    own templates (palette, workbench, dialogs), which the spec leaves out of scope.
  - Noted, not fixed: `createComponent()` in App is never called (dead code, there before the split).
  - The truth-table test in app.spec.ts timed out now and then at 5 s (its exact search takes a few
    seconds, more with other spec files in parallel); it now has a 20 s timeout.

Each task: `ng test` and `ng build` green, one commit, a small spec for the new module.

## Child components

- [x] C1 Truth table dialog → `truth-table-dialog.ts`
- [x] C2 Custom component dialog → `custom-component-dialog.ts`
- [x] C3 Array dialog → `array-dialog.ts`
- [x] C4 Measure: after C1–C3 `app.ts` is 1461 lines (from 1529) and `app.html` 466 (from 508); the dialogs were mostly template.
  The rest is ~110 handlers bound to App state. The largest block left is the custom library
  (edit, save edits, import, export, load: ~250 lines). Palette, inspector and top bar as components
  would move template, not much TypeScript. Next step to be chosen with the user.
