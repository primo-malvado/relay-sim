# Graph Report - relay-sim  (2026-12-21)

## Corpus Check
- 20 files · ~405,584 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 586 nodes · 1128 edges · 34 communities (20 shown, 14 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 46 edges (avg confidence: 0.89)
- Token cost: 73,510 input · 0 output

## Community Hubs (Navigation)
- Relay Optimizer Search
- Truth Table Optimizer CLI
- Custom & Array Components
- NPM Dependencies
- App Component State
- Angular Build Config
- Bundled Circuit Examples
- Pages Deploy Workflow
- CPU Hardware Generator
- Wire Routing Geometry
- Assembler & ALU
- Arrange Layout
- Editor Features (README)
- Landing Example Cards
- Simulation Core
- Optimizer Types
- Landing Page Spec
- Simulation Run & Clocks
- Program ASM CPU
- Landing Component
- Relay Model & Workbench UI
- Truth Table Feature
- Wire Rendering
- Relay Top View
- Editor Constant
- Index Host Page

## God Nodes (most connected - your core abstractions)
1. `App` - 197 edges
2. `optimizeRelayCircuit()` - 19 edges
3. `Definition` - 15 edges
4. `build()` - 14 edges
5. `validateRelayCircuit()` - 12 edges
6. `scripts` - 11 edges
7. `searchRestricted()` - 11 edges
8. `toRelaySim()` - 9 edges
9. `searchFinalLayer()` - 8 edges
10. `Landing component (src/app/landing.ts)` - 8 edges

## Surprising Connections (you probably didn't know these)
- `Start with an example cards (relay-lamp, logic-gates, latch-memory, counter)` --semantically_similar_to--> `Examples menu (fetchExample calls)`  [INFERRED] [semantically similar]
  spec/SPEC-landing-page.md → src/app/app.html
- `Examples menu (fetchExample calls)` --conceptually_related_to--> `No CPU / computer mention on landing page`  [AMBIGUOUS]
  src/app/app.html → spec/SPEC-landing-page.md
- `Create custom component dialog (saveCustomComponent)` --implements--> `Create from circuit (custom components)`  [INFERRED]
  src/app/app.html → README.md
- `Examples menu (fetchExample calls)` --implements--> `Examples menu`  [INFERRED]
  src/app/app.html → README.md
- `Landing component (src/app/landing.ts)` --references--> `Relay timing (20 ms actuate / 10 ms release) and Delay multiplier`  [EXTRACTED]
  spec/SPEC-landing-page.md → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Landing page ordered task sequence T1-T5** — tasks_todo_t1_open_example_from_url, tasks_todo_t2_relay_lamp_example, tasks_todo_t3_landing_component_main_ts, tasks_todo_t4_serve_editor_github_pages, tasks_todo_t5_regression_and_release [EXTRACTED 1.00]
- **Program ASM CPU architecture** — readme_program_asm, readme_mux_16_1_memory, readme_instruction_set, readme_alu_74181, readme_carry_zero_flags, readme_instruction_decoder_steps [EXTRACTED 1.00]
- **Program ASM toolchain (assembler + hardware generator)** — readme_assembler, readme_hardware_generator, readme_program_asm [EXTRACTED 1.00]
- **Landing card to editor example load flow** — spec_spec_landing_page_example_cards, spec_spec_landing_page_example_query_param, src_app_app_fetchexample, src_app_app_toast [INFERRED 0.85]

## Communities (34 total, 14 thin omitted)

### Community 0 - "Relay Optimizer Search"
Cohesion: 0.06
Nodes (11): validEndpoint(), endpoint(), cost(), isCoil(), pinFor(), connectedToBattery(), groupFor(), groupsMatch() (+3 more)

### Community 1 - "Truth Table Optimizer CLI"
Cohesion: 0.10
Nodes (36): normalizeCoilRestrictions(), parseTruthTable(), addSorted(), findOperationProducingTargets(), formatSolution(), fullMaskForLength(), hasAll(), makeInitialSignals() (+28 more)

### Community 2 - "Custom & Array Components"
Cohesion: 0.08
Nodes (11): validEndpoint(), resolve(), register(), key(), containsTarget(), hasConnectedRemovedPort(), matches(), updateComponents() (+3 more)

### Community 3 - "NPM Dependencies"
Cohesion: 0.06
Nodes (42): dependencies, @angular/common@^22.3.0, @angular/compiler@^22.3.0, @angular/core@^22.3.0, @angular/platform-browser@^22.3.0, rxjs@~7.8.0, tslib@^2.3.0, devDependencies (+34 more)

### Community 5 - "Angular Build Config"
Cohesion: 0.06
Nodes (37): build, serve, test, builder, configurations, defaultConfiguration, options, cli (+29 more)

### Community 6 - "Bundled Circuit Examples"
Cohesion: 0.05
Nodes (31): Bounds, CircuitComponent, CircuitEdge, CircuitTab, CircuitTabState, CircuitWire, COMPONENT_ARTWORK, ComponentType (+23 more)

### Community 7 - "Pages Deploy Workflow"
Cohesion: 0.07
Nodes (31): runs-on, steps, concurrency, cancel-in-progress, group, environment, needs, runs-on (+23 more)

### Community 8 - "CPU Hardware Generator"
Cohesion: 0.21
Nodes (20): ALU_IN, aluFunctionDefinition(), arrayUpTo(), build(), BUS_CONTROL, decoderDefinition(), Definition, incrementerDefinition() (+12 more)

### Community 9 - "Wire Routing Geometry"
Cohesion: 0.10
Nodes (6): blocks(), closeToSegment(), intersects(), nearOtherNet(), congestion(), firstLine()

### Community 10 - "Assembler & ALU"
Cohesion: 0.14
Nodes (12): alu(), ALU_OPERATIONS, assemble(), CARRY_OPERATIONS, JUMPS, MEMORY_BYTES, parse(), parseNumber() (+4 more)

### Community 11 - "Arrange Layout"
Cohesion: 0.17
Nodes (5): fits(), groupFits(), height(), positions(), score()

### Community 12 - "Editor Features (README)"
Cohesion: 0.18
Nodes (13): Clock pulse generator, Create from circuit (custom components), Edit definition tabs, Circuit file format version 2 (definitions, customId, root, roots), Input / Output / Lamp arrays, Input / Output markers, Terminal group / Group index, Array editor dialog (+5 more)

### Community 13 - "Landing Example Cards"
Cohesion: 0.22
Nodes (11): Start with an example cards (relay-lamp, logic-gates, latch-memory, counter), editor/?example=<name> URL, relay-lamp.json example (new), Examples menu (fetchExample calls), fetchExample(), Toast message, Todo: Landing page, T1: Open an example from the URL (done) (+3 more)

### Community 15 - "Simulation Core"
Cohesion: 0.27
Nodes (3): isLoadEnergized(), join(), root()

### Community 16 - "Optimizer Types"
Cohesion: 0.20
Nodes (9): Bit, CoilRestrictions, OptimizeOptions, RelayCircuit, RelayOperation, SearchResult, SearchStats, SignalMask (+1 more)

### Community 17 - "Landing Page Spec"
Cohesion: 0.25
Nodes (8): GitHub Pages deployment (deploy-pages.yml), Relay Lab, Landing accessibility requirements (real <a>, h1/h2/h3, stacked cards on phone), Landing component (src/app/landing.ts), Spec: Landing page, Landing page testing plan, App editor template (app.html), T3: Landing component and page choice in main.ts (done)

### Community 20 - "Program ASM CPU"
Cohesion: 0.32
Nodes (7): ALU 74181, Assembler (npm run asm), Carry and Zero flag registers, Examples menu, Hardware generator (tools/build-cpu.mjs), Program ASM instruction set (halt, clc/sec, jumps, alu, load), Program ASM stored-program relay computer

### Community 21 - "Landing Component"
Cohesion: 0.43
Nodes (3): @angular/core, appConfig, Landing

### Community 24 - "Relay Model & Workbench UI"
Cohesion: 0.33
Nodes (6): Arrange layout, Battery +/- and Input name connection markers, Relay timing (20 ms actuate / 10 ms release) and Delay multiplier, SPDT relay (A1/A2 coil, 11 COM, 12 NC, 14 NO), Component rendering (terminals, power/input markers, seven-segment, lamp array), Workbench toolbar (undo, clear, Arrange, Delay, zoom, fit)

### Community 25 - "Truth Table Feature"
Cohesion: 0.33
Nodes (4): npm run optimize (tools/optimize.mjs), SPLIT / MUX relay model, File menu (New, Import, From truth table…), Truth table dialog (generateFromTruthTable)

## Ambiguous Edges - Review These
- `No CPU / computer mention on landing page` → `Examples menu (fetchExample calls)`  [AMBIGUOUS]
  src/app/app.html · relation: conceptually_related_to

## Knowledge Gaps
- **18 isolated node(s):** `T4: Serve /editor/ on GitHub Pages (done)`, `T5: Regression and release (open)`, `index.html app-root host page`, `RELAY_SIM_EDITOR`, `GitHub Pages deployment (deploy-pages.yml)` (+13 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 206 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `App` connect `App Component State` to `Relay Optimizer Search`, `Truth Table Optimizer CLI`, `Custom & Array Components`, `Bundled Circuit Examples`, `Wire Routing Geometry`, `Arrange Layout`, `Circuit Tabs & Reset`, `Simulation Core`, `Relay Timing Engine`, `Simulation Run & Clocks`, `Landing Component`, `Pointer & Terminal Drag`, `Keyboard & Save Actions`, `App Spec Examples`, `Component Creation`, `Layout Change Detection`, `Trusted HTML`?**
  _High betweenness centrality (0.445) - this node is a cross-community bridge._
- **What connects `T4: Serve /editor/ on GitHub Pages (done)`, `T5: Regression and release (open)`, `index.html app-root host page` to the rest of the system?**
  _18 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Relay Optimizer Search` be split into smaller, more focused modules?**
  _Cohesion score 0.05792349726775956 - nodes in this community are weakly interconnected._
- **Why does `optimizeRelayCircuit()` connect `Truth Table Optimizer CLI` to `Bundled Circuit Examples`?**
  _High betweenness centrality (0.046) - this node is a cross-community bridge._
- **Should `Truth Table Optimizer CLI` be split into smaller, more focused modules?**
  _Cohesion score 0.10014513788098693 - nodes in this community are weakly interconnected._
- **Why does `@angular/core` connect `Landing Component` to `NPM Dependencies`, `Bundled Circuit Examples`, `App Spec Examples`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `No CPU / computer mention on landing page` and `Examples menu (fetchExample calls)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._