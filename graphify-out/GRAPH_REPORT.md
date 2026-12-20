# Graph Report - relay-sim  (2026-12-20)

## Corpus Check
- 75 files · ~401,692 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 29 file(s) not represented in the graph (top: .zip 7, (none) 5, .asm 4)
- WARNING: 29 of 104 files seen (28%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 564 nodes · 1067 edges · 25 communities (17 shown, 8 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 41 edges (avg confidence: 0.86)
- Token cost: 81,608 input · 0 output

## Community Hubs (Navigation)
- Auto-Arrange Layout
- Project Load & Custom Pins
- App Component UI State
- KiCad Python Tooling
- Angular Build Config
- Circuit Model & Examples
- Assembler (asm.mjs)
- Editor Features (Docs)
- GitHub Pages Deploy
- CPU Hardware Generator
- Simulation Engine
- Dev Dependencies
- Program ASM CPU (Docs)
- Power & Input Connections
- Wire Routing
- Angular Bootstrap
- Runtime Dependencies
- npm Scripts
- Save & Export
- Simulation Netlist
- Relay Top-View Footprint

## God Nodes (most connected - your core abstractions)
1. `App` - 194 edges
2. `Definition` - 15 edges
3. `build()` - 14 edges
4. `main()` - 11 edges
5. `scripts` - 9 edges
6. `schematic()` - 9 edges
7. `main()` - 9 edges
8. `relay-sim` - 7 edges
9. `memoryDefinition()` - 7 edges
10. `registerDefinition()` - 7 edges

## Surprising Connections (you probably didn't know these)
- `Component sidebar (library, arrays, custom components, tools)` --implements--> `Reusable custom components (Create from circuit)`  [INFERRED]
  src/app/app.html → README.md
- `Create custom component dialog` --implements--> `Reusable custom components (Create from circuit)`  [INFERRED]
  src/app/app.html → README.md
- `Relay multiplexer tree (mux 16:1) for memory` --conceptually_related_to--> `Buffer relays`  [INFERRED]
  README.md → spec/SPEC-fan-out-buffers.md
- `Topbar (File/Examples menus, Save, Simulate)` --implements--> `Relay Lab (relay circuit editor)`  [INFERRED]
  src/app/app.html → README.md
- `Properties inspector` --implements--> `Clock pulse generator`  [INFERRED]
  src/app/app.html → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Program ASM CPU datapath and control** — readme_program_asm_cpu, readme_mux_16_1, readme_registers_abcd, readme_alu_74181, readme_carry_register, readme_zero_flag, readme_instruction_decoder, readme_steps_lib_microcode [EXTRACTED 1.00]
- **Relay top-view feature: spec → plan → todo** — spec_spec_relay_top_view_spec, tasks_plan_relay_top_view_plan, tasks_todo_relay_top_view_todo, tasks_plan_pin_exit_point, tasks_plan_srd_pads_mm [EXTRACTED 1.00]
- **Terminal grouping feature across docs and UI** — readme_terminal_groups, readme_input_output_lamp_arrays, src_app_app_group_member_dialog, src_app_app_array_editor_dialog, src_app_app_inspector [INFERRED 0.85]

## Communities (25 total, 8 thin omitted)

### Community 0 - "Auto-Arrange Layout"
Cohesion: 0.05
Nodes (11): fits(), groupFits(), height(), positions(), score(), endpoint(), cost(), isCoil() (+3 more)

### Community 1 - "Project Load & Custom Pins"
Cohesion: 0.09
Nodes (12): validEndpoint(), groupFor(), validEndpoint(), resolve(), register(), groupsMatch(), key(), containsTarget() (+4 more)

### Community 3 - "KiCad Python Tooling"
Cohesion: 0.12
Nodes (17): forbid_front_copper(), main(), mm(), net_classes(), placement(), read_netlist(), apply(), arrangement() (+9 more)

### Community 4 - "Angular Build Config"
Cohesion: 0.06
Nodes (37): build, serve, test, builder, configurations, defaultConfiguration, options, cli (+29 more)

### Community 5 - "Circuit Model & Examples"
Cohesion: 0.05
Nodes (31): Bounds, CircuitComponent, CircuitEdge, CircuitTab, CircuitTabState, CircuitWire, COMPONENT_ARTWORK, ComponentType (+23 more)

### Community 6 - "Assembler (asm.mjs)"
Cohesion: 0.08
Nodes (26): alu(), ALU_OPERATIONS, assemble(), CARRY_OPERATIONS, JUMPS, MEMORY_BYTES, parse(), parseNumber() (+18 more)

### Community 7 - "Editor Features (Docs)"
Cohesion: 0.08
Nodes (31): Arrange (automatic layout), Clock pulse generator, Edit definition in tabs, Circuit file format version 2 (definitions, customId, root/roots), GitHub Pages deployment workflow, Input / Output / Lamp arrays, Input and Output markers, Battery power markers (+/-) and input name markers (+23 more)

### Community 8 - "GitHub Pages Deploy"
Cohesion: 0.07
Nodes (31): runs-on, steps, concurrency, cancel-in-progress, group, environment, needs, runs-on (+23 more)

### Community 9 - "CPU Hardware Generator"
Cohesion: 0.21
Nodes (20): ALU_IN, aluFunctionDefinition(), arrayUpTo(), build(), BUS_CONTROL, decoderDefinition(), Definition, incrementerDefinition() (+12 more)

### Community 11 - "Simulation Engine"
Cohesion: 0.13
Nodes (5): isLoadEnergized(), join(), root(), expand(), scheduleToggle()

### Community 12 - "Dev Dependencies"
Cohesion: 0.14
Nodes (19): devDependencies, @angular/build@^22.3.0, @angular/cli@^22.3.0, @angular/compiler-cli@^22.3.0, jsdom@^31.0.0, prettier@^3.8.1, typescript@~6.0.2, vitest@^5.0.0 (+11 more)

### Community 13 - "Program ASM CPU (Docs)"
Cohesion: 0.15
Nodes (14): 74181 ALU, Assembler (npm run asm), Carry register, Hardware generator (tools/build-cpu.mjs), Instruction decoder, Program ASM instruction set (halt, clc/sec, jumps, alu, load), Program ASM stored-program 8-bit relay computer, Registers A, B, C, D (+6 more)

### Community 16 - "Wire Routing"
Cohesion: 0.22
Nodes (4): blocks(), closeToSegment(), intersects(), nearOtherNet()

### Community 18 - "Angular Bootstrap"
Cohesion: 0.22
Nodes (5): @angular/core@^22.3.0, @angular/platform-browser@^22.3.0, @angular/core, @angular/platform-browser, appConfig

### Community 19 - "Runtime Dependencies"
Cohesion: 0.22
Nodes (9): dependencies, @angular/common@^22.3.0, @angular/compiler@^22.3.0, rxjs@~7.8.0, tslib@^2.3.0, @angular/common, @angular/compiler, rxjs (+1 more)

### Community 20 - "npm Scripts"
Cohesion: 0.22
Nodes (9): scripts, asm, build, build:cpu, layout:asm, ng, start, test (+1 more)

### Community 23 - "Simulation Netlist"
Cohesion: 0.60
Nodes (3): join(), net(), root()

## Knowledge Gaps
- **15 isolated node(s):** `GitHub Pages deployment workflow`, `Circuit file format version 2 (definitions, customId, root/roots)`, `Zero flag (C = 0 relay chain)`, `Assembler (npm run asm)`, `Relay timing and Delay multiplier` (+10 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 203 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `App` connect `App Component UI State` to `Auto-Arrange Layout`, `Project Load & Custom Pins`, `Circuit Model & Examples`, `Component Creation & Arrays`, `Simulation Engine`, `Power & Input Connections`, `Circuit Tabs & Definitions`, `Wire Routing`, `Pointer & Keyboard Input`, `Angular Bootstrap`, `Relay Timing & Sound`, `Save & Export`, `Simulation Netlist`?**
  _High betweenness centrality (0.323) - this node is a cross-community bridge._
- **What connects `GitHub Pages deployment workflow`, `Circuit file format version 2 (definitions, customId, root/roots)`, `Zero flag (C = 0 relay chain)` to the rest of the system?**
  _15 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Auto-Arrange Layout` be split into smaller, more focused modules?**
  _Cohesion score 0.05387205387205387 - nodes in this community are weakly interconnected._
- **Why does `@angular/core` connect `Angular Bootstrap` to `Circuit Model & Examples`, `Dev Dependencies`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Should `Project Load & Custom Pins` be split into smaller, more focused modules?**
  _Cohesion score 0.09178743961352658 - nodes in this community are weakly interconnected._
- **Why does `@angular/platform-browser` connect `Angular Bootstrap` to `Circuit Model & Examples`, `Dev Dependencies`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Should `App Component UI State` be split into smaller, more focused modules?**
  _Cohesion score 0.057692307692307696 - nodes in this community are weakly interconnected._