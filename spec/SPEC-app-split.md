# Spec: split the App component by responsibility

## Goal

`src/app/app.ts` is one 4008-line class (197 links in the graphify graph). Changing one feature
means reading and risking all of them. Move each responsibility into its own file so that `App`
only wires the page's events to modules that do the work.

## Success

- `src/app/app.ts` is under ~1000 lines.
- Each new module has its own small spec file (`*.spec.ts`) that tests it without creating `App`.
- `ng test` passes at every commit (104 tests at the start), and `ng build` passes.
- Nothing visible changes: same template, same behaviour, same saved file format, same
  `localStorage` keys.

## Constraints

- One responsibility per commit, so any step can be reverted alone.
- No new dependencies. No new Angular services or DI unless a module needs Angular itself:
  plain functions and classes are enough.
- Moved code keeps its validation and error handling as it is. No behaviour fixes on the way:
  a bug found while moving is noted, not fixed, in the same commit.
- `app.spec.ts` keeps testing through `App`; it changes only where it reaches into a moved
  private member.

## Out of scope

New features, visual changes, the landing page, `src/app/optimizer/`, `tools/`, the bundle
budget, moving the truth-table search to a Web Worker.

Splitting `app.html` into child components was out of scope at first and was added on 2026-12-21,
after the plain modules stopped at 1529 lines (see below).

## Modules (target)

| File | Responsibility | Comes from `App` |
|---|---|---|
| `circuit.ts` | Circuit model types and constants (components, wires, definitions, relay timing) | top of `app.ts` |
| `artwork.ts` | SVG drawings of the components and the relay top view | `COMPONENT_ARTWORK`, `relayTopView` |
| `project-file.ts` | Reading and validating saved projects and definitions, writing them back | `isRecord`, `readStoredDefinitions`, `isCustomDefinition`, `storeComponents`, … |
| `wire-routing.ts` | Wire paths: Bézier curves, detours, routing around components, the spatial index | `directCurve`, `curvedDetour`, `routeAroundComponents`, … |
| `arrange.ts` | The Arrange layout | `arrangeComponents`, `relayFlowRotations`, `chooseCoilSwaps` |
| `simulation.ts` | Building the network and computing which parts are energized | `simulationNetworkFor`, `calculateSimulation`, … |
| `relay-clock.ts` | Relay pull-in/release timing and its timer | `scheduleRelayTransition`, `runRelaySteps`, … |
| `custom-pins.ts` | Pins of custom components, port groups and arrays | `customPins`, `portGroup`, `arrayMembers`, … |

The table is the plan, not a contract: a module that turns out to need too much of `App`'s state
stays in `App`, and the task says so.

## Testing

- Before each move: `ng test` green. After: `ng test` and `ng build` green.
- Each module's spec tests one or two behaviours that matter for it (e.g. a rejected project
  file, a wire that detours around a component), not every function.

## Child components (added 2026-12-21)

A child component takes its part of the template **and** the state and logic only it uses, so that
`app.ts` gets shorter, not only `app.html`. Styles stay in `src/styles.css` (global), so the markup
and classes move unchanged.

- Dialogs first: each owns its fields and handlers, and talks to `App` through inputs and outputs
  (or a callback input when `App` must answer, e.g. whether a generated project was applied).
- `app.spec.ts` tests that drove a dialog through `App` fields go through the dialog component
  instead (found with `By.directive`); what they check stays the same.
