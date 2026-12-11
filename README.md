# Relay Lab

Relay circuit editor built with Angular standalone.

[Open the app on GitHub Pages](https://primo-malvado.github.io/relay-sim/) ·
[View the code on GitHub](https://github.com/primo-malvado/relay-sim)

## Development

```bash
npm install
npm start
```

Open `http://localhost:4200/`. The app stores circuits in the browser's local storage.

## GitHub Pages deployment

The workflow [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)
automatically deploys the app to GitHub Pages whenever a push is made to
`master`.

In the repository settings, open **Pages** and select **GitHub Actions** as the
deployment source. The published app is available at:
[`https://primo-malvado.github.io/relay-sim/`](https://primo-malvado.github.io/relay-sim/).

## Build and tests

```bash
npm run build
npm test
```

The editor lets you assemble circuits, connect terminals, and test basic
continuity. The component library includes switches and momentary normally-open
(NO) and normally-closed (NC) push buttons. The SPDT relay includes an A1/A2
coil and 11 (COM), 12 (NC), and 14 (NO) contacts.
The workbench is 5600 by 3400 units; scroll in either direction to reach the
rest of the canvas. The fit button moves the view to the circuit's components.
The **Clock** is a periodic two-terminal pulse generator. Select it to adjust
its interval with the slider from 100 ms to 5000 ms.

## Reusable components

Place **Input** and **Output** components in the circuit and give them names
in Properties. Both conduct electricity without changing the simulation. For
an Input, connect the external signal to its left terminal and the circuit to
its right terminal; for an Output, connect the circuit on the left and the
external load on the right. When inserting one into an existing connection,
delete that connection and reconnect it through the marker.

With simulation stopped, choose **Create from circuit** in the component
sidebar. Select the components to include, including the Input and Output
markers that should become the box's named terminals. Connections between
selected components are retained; connections to unselected components are
not. A warning identifies markers whose circuit side is not connected to a
selected component. Inputs and outputs are electrical terminals, so expose or
include the necessary power and return paths for the circuit.

The saved component appears in the sidebar. Click it or drag it onto the
workbench as many times as needed; each copy has independent relay and clock
state. Selected batteries and other components remain inside the box. Internal
switches retain their saved state and cannot be operated from the box, so leave
test switches and lamps out if you want to connect them externally. Components
can also contain other custom components.

To edit a saved definition, stop the simulation, select one of its boxes on
the workbench and choose **Edit definition** in Properties. The definition
opens in a tab; select a nested custom component and repeat to open it in
another tab. Switch between tabs without losing unfinished changes. Edit its
contents on the workbench, then choose **Save definition** or **Cancel
editing** to close that tab. Save or cancel nested tabs before closing their
parent. Stop the simulation before switching tabs.
Saving updates every matching instance in the current circuit, including
instances inside other custom components, and updates the browser library.
Updates are also reflected in other open drafts without saving their own
unfinished changes.
The current circuit is also saved in the browser; use **Save** afterwards to
export the updated circuit file. Existing terminal connections are preserved.
A terminal cannot be removed while it is connected in the circuit or exposed
or connected by another saved component; disconnect it first.

To reduce wiring, select Input or Output markers and set the same **Terminal
group** name and a distinct non-negative **Group index** for each member.
For example, set group `s` and indexes 0 through 3 on `s0` through `s3`
(the index is suggested from a numeric label suffix). Save or update the
component definition. The box displays one `s [4]` terminal; connect it to
another group with exactly the same indexes. The single thicker connection
connects corresponding indexes independently, not all signals together.
Use **Input array** from the component sidebar to connect individual signals,
such as switches, to a grouped input. Enter 2 to 32 distinct indexes, connect
each switch to its numbered terminal on the left, and connect the array's
`bus` terminal on the right to the grouped input. **Output array** does the
reverse: connect the grouped output to its left-hand `bus` terminal and
individual loads to the numbered terminals on the right. Array indexes can
be non-contiguous, but must exactly match the connected group. Arrays are
saved with the circuit as reusable components.
**Lamp array** displays 2 to 32 lamps with independent indexed inputs and a
shared `V-` return. Connect its `bus` to a matching group (or select individual
members), and connect `V-` to the battery return. Each lamp lights only when
its input and the shared return complete a circuit through the same battery.
When using **Create from circuit**, selected input and output arrays are also
exposed as grouped terminals on the new component. Their labels become the
group names; give arrays distinct labels for each direction before creating
or editing the component. The component retains each array's indexes.
To connect an individual terminal, such as a switch, to a group, connect it
to the group terminal and choose the desired member (for example `s[0]`)
in the dialog. Repeat for the other switches; each wire affects only its
chosen member. Select a wire to see its member in Properties.
Inputs and outputs form separate groups even when their names match. Each
group needs at least two members. To change a connected group or group an
already connected terminal, first disconnect it everywhere it is used.
The group and its connections are saved in circuit and component files.

Use the download button beside a saved component to export only that grouped
circuit as JSON. Choose **Load grouped circuit** in the sidebar to import the
file; the grouped circuit is added to the workbench and the local library.

The component library is saved in this browser. Circuit and grouped-circuit
JSON files, as well as the browser's component library, use format version 2:
each custom definition is stored once in `definitions`, and instances refer
to it by `customId`. Nested definitions use the same references.
Grouped-circuit files identify their top-level definition using `root`, while
the library lists its entries in `roots`. Files and libraries in the previous
format remain supported.
Loading a circuit adds its definitions, including nested components, to the
local library without duplicating existing definitions. If a definition ID
conflicts with different content already in the library, both versions are
retained.

The **Examples** menu includes **Full adder**, **Logic gates**, **ALU 74181**,
**Latch memory**, **Counter**, and **Soma completa**.

## Soma completa program

The **Soma completa** example (`public/soma-completo.json`) runs a program
written in a small assembly language. The program is compiled into the
circuit's control wiring: each step line `t0`..`t17` of the steps lib drives
buffered relays ("rw control 1 bit") that switch the datapath's control
signals, and constants are put on the bus by "rw control 8 bit" blocks.

```asm
; programs/soma-completo.asm
load a, 7   ; A = 7
load b, 4   ; B = 4
add         ; C = A + B
```

| Instruction | Effect |
| --- | --- |
| `load a, n` / `load b, n` | Clears the register and loads `n` (0–255; decimal, `0x..` or `0b..`). |
| `add` | `C = A + B` (8 bits; the carry goes to the `c_out` lamp). |
| `halt` | Stops the clock. Added automatically at the end of the program. |

Comments start with `;` or `#`. Assemble a program into the circuit with:

```bash
npm run asm -- programs/soma-completo.asm public/soma-completo.json
```

The assembler replaces only what it generated earlier (ids starting with `p-`
or `pw-`) and prints the step table. `t0` clears A, B and C. Each instruction
then takes two steps: an odd step that clears its destination and prepares
the ALU without using the bus (which also lets the bus empty, since the
registers latch every 1 they see), and an even step for the bus transfer.
`halt` latches the **HALT** relay, which disconnects the clock; it is placed on
an even step, because cutting the clock on an odd step would advance the steps
lib once more. Up to 7 instructions fit in the 18 steps. To run the program
again, stop and restart the simulation.

During simulation, relays take 20 ms to actuate and 10 ms to release. The
**Delay** selector directly multiplies both times by 1, 10, 100, or 1000, which
is useful for observing transitions. If the coil power changes before the delay
finishes, the pending transition is cancelled. Changing the multiplier during
a transition preserves the proportion of elapsed time.

With the simulation stopped, use **Arrange** to distribute switches on the
left, lamps on the right, and the remaining components between them. For SPDT
relays, the orientation follows the inferred flow from switches and positive
power toward the lamps, regardless of wire creation order. This is an
approximation and can be adjusted manually.

Connections use continuous Bézier curves whenever possible and route around
components when needed. Crossing wires do not create an electrical connection;
connections are defined by their terminals. If there is not enough room for a
route, the connection is shown as a dashed orange line; move the components to
fix it.

Direct battery connections are represented by `+` or `-` next to the terminal
instead of a wire. Click the sign to select or delete that connection. Battery
terminals also show their polarity; connections between batteries remain visible.
When an Input is directly connected to a battery, its other connections are
shown by the Input's name at their destination instead of a wire. Click the
name to select or delete that connection; removing the battery connection
restores the visible wires.
