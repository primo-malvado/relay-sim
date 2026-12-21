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
npm run test:optimizer   # node --test for src/app/optimizer
```

The editor lets you assemble circuits, connect terminals, and test basic
continuity. The component library includes switches and momentary normally-open
(NO) and normally-closed (NC) push buttons. The SPDT relay includes an A1/A2
coil and 11 (COM), 12 (NC), and 14 (NO) contacts.
The workbench is 5600 by 3400 units; scroll in either direction to reach the
rest of the canvas. The fit button moves the view to the circuit's components.
The **Clock** is a periodic two-terminal pulse generator. Select it to adjust
its interval with the slider from 100 ms to 5000 ms.

## Circuits from a truth table

**File > From truth table…** takes a truth table as CSV and replaces the circuit with the
smallest relay circuit that computes it: switches for the inputs, SPDT relays, and lamps
for the outputs. A `|` column separates inputs from outputs:

```csv
a,b,c,|,cout,sum
0,0,0,|,0,0
0,0,1,|,0,1
...
```

The same search runs from the command line, prints the circuit, and prints a link that
opens it in the editor (the circuit travels after `#` in the link, so nothing is uploaded):

```bash
npm run optimize -- tools/examples/full-adder.csv
```

The search ([src/app/optimizer/](src/app/optimizer/)) is exact: it proves the result is the
minimum for its relay model (SPLIT: COM in, NC and NO out; MUX: NC and NO in, COM out). That
only scales to small tables, about 3 inputs and 2 outputs; larger ones stop at a memory or
state limit without a circuit.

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
**Latch memory**, **Counter**, and **Program ASM**.

## Program ASM: a stored-program relay computer

The **Program ASM** example (`public/program-asm.json`) is a small 8-bit
computer: the program is stored in switches, a program counter (PC) steps
through it and an instruction register (IR) holds the instruction being run.

**Memory.** 16 bytes (by default) of 8 switches, labelled `[n] b7` … `[n] b0` for address
`n`. Each bit is read through a relay multiplexer (**mux 16:1**) selected by the
4-bit PC: a tree of 15 relays in which only the branches that lead to a switch
are built. A tree is used instead of a plain switch matrix because, without
diodes, a matrix lets current sneak between rows. With a smaller memory
(`--memory`), the addresses past it reach no switch and read `00000000`, which
is `halt`. 16 bytes fill the 4-bit PC: after address 15 the PC goes back to 0,
so the program must end with a stored `halt`.

**Registers.** A, B and C as before (the ALU reads A and B and writes C), and
**D**, an 8-bit register on the bus that does not feed the ALU: it holds a
value (a loop counter, for example) while the ALU uses A, B and C. Lamps show
A, C and D.

**Instructions** take one or two bytes; registers are encoded as `00` a,
`01` b, `10` c, `11` d.

| Bytes | Assembly | Effect |
| --- | --- | --- |
| `00000000` | `halt` | Stops the clock. An all-off byte is `halt`, so unused memory, and the addresses past the memory, stop the machine. |
| `0001000c` | `clc`, `sec` | Clears (`c` = 0) or sets (`c` = 1) the **carry** register. |
| `001 n c z 00`, `t` | `jmp t`, `jc t`, `jnc t`, `jz t`, `jnz t` | Jumps to address `t` (two bytes: condition, then the target address, a number or a label). `n c z` = `000`: always (`jmp`); `010`: if the carry is 1 (`jc`); `110`: if the carry is 0 (`jnc`); `001`: if the zero flag is 1 (`jz`); `101`: if the zero flag is 0 (`jnz`). With `c` = `z` = 0, `n` is ignored. |
| `010 m s3 s2 s1 s0` | `add`, `sub`, `inc`, `dec`, `and`, `or`, `xor`, `not`, `alu s, m` | `C = ALU(A, B)` with the 74181 function S and mode M. The carry in is the **carry** register, which then takes the ALU's carry out; the **zero** flag becomes 1 if the result is 0. |
| `10 dd 0000`, `n` | `load r, n` | `r = n` (two bytes: register, then value). |
| `11 dd ss 00` | `load r, s` | `r = s` (copies a register). |

| Mnemonic | S, M | Result | Without a carry in |
| --- | --- | --- | --- |
| `add` | `1001`, 0 | A + B + carry | `clc`, then `add`: A + B |
| `sub` | `0110`, 0 | A − B − 1 + carry | `sec`, then `sub`: A − B |
| `inc` | `0000`, 0 | A + carry | `sec`, then `inc`: A + 1 |
| `dec` | `1111`, 0 | A − 1 + carry | `clc`, then `dec`: A − 1 |
| `and` | `1011`, 1 | A and B | |
| `or` | `1110`, 1 | A or B | |
| `xor` | `0110`, 1 | A xor B | |
| `not` | `0000`, 1 | not A | |

**Carry.** A 1-bit **carry** register (with a `CARRY` lamp) is the ALU's carry
in. After an arithmetic instruction it holds the carry out: 1 when an `add`
overflows 8 bits, and 0 when a `sub` borrows. This chains bytes: for a 16-bit
sum, `clc`, add the low bytes, then add the high bytes with the carry. The
carry is 0 when the simulation starts. Logic instructions also update it, with
the ALU's carry out for that function.

**Zero.** A 1-bit **zero** register (with a `ZERO` lamp) is 1 when the result
of the last ALU instruction was 0. It is set from C by **C = 0**, a chain of 8
relays whose NC contacts are all closed only when every bit of C is 0. `load`
instructions do not change it. `jz` and `jnz` test it, for example to count a
loop down with `dec`:

```asm
; programs/multiplicacao.asm: A = 5 x 4, with D as the loop counter
        load a, 0
        load b, 5
        load d, 4
loop:   clc
        add         ; C = A + 5
        load a, d   ; A = counter
        load d, c   ; D = result
        dec         ; C = counter - 1 (zero = 1 when it reaches 0)
        load a, d   ; A = result
        load d, c   ; D = counter
        jnz loop
        halt        ; A = 20
```

**Control.** The **instruction decoder** turns the IR into the lines `halt`,
`set carry`, `jump`, `jump taken`, `jump not taken`, `alu`, `load imm`, `move`, `dest a/b/c/d` and `src a/b/c/d` (lamps show the current
instruction, the PC, the IR, A, C and D). For `alu`, relays copy IR bits 0–4 to the
ALU's S and M inputs, and the carry register to its carry input. Each instruction runs on the steps lib:

| Step | Operation |
| --- | --- |
| t1–t2 | Fetch: clear the IR, then IR = memory[PC]. |
| t3–t6 | PC = PC + 1: clear **PC+1**, copy the **PC incrementer** output into it, clear **PC**, copy **PC+1** into PC. |
| t7 | Clear the destination register; for `alu`, connect A and B to the ALU, set its function and clear **carry out**; for `clc`/`sec`, clear the carry; for a jump, clear **PC+1**. |
| t8 | Bus transfer: memory[PC] (the value byte), the source register or the ALU → bus → destination; for `alu`, also the ALU's carry out → **carry out**; for `clc`/`sec`, IR bit 0 → carry; for a jump, PC+1 = memory[PC] (the target byte) if it is taken, or PC + 1 (skipping the target byte) if not; `halt` latches the **HALT** relay, which disconnects the clock. |
| t9–t10 | `alu`: clear the carry and the zero flag, then copy **carry out** into the carry and **C = 0** into the zero flag. The carry is the ALU's input while it computes, so its new value waits in **carry out** until the ALU is off. Jump: clear the PC, then copy **PC+1** into it (the PC selects the memory byte, so the target waits in PC+1 while it is read). |
| t9–t12 | `load r, n` only: PC = PC + 1 again, to skip the value byte. |
| t10 / t12 / t14 | Reset the steps lib (`move`, `clc`/`sec`: t10; `alu`, jumps: t12; `load r, n`: t14), which returns to t0 for the next instruction. |

The registers only latch 1s, so a register is always cleared before it is
written, and the bus is never driven by two sources in the same step. For each
step and condition, one relay computes `tN and condition`; it only drives coils,
and each control line gets v+ through its own relay. This keeps control lines
isolated, so the manual `load … to bus` switches can still be used after
`halt`. The `halt` step is even, because cutting the clock on an odd step would
advance the steps lib once more. To run the program again, stop and restart
the simulation.

**Assembler.** Write the program in a text file:

```asm
; programs/soma-completo.asm
load a, 12  ; A = 12 (decimal, 0x.. or 0b..)
load b, 4
add         ; C = A + B
halt
```

Comments start with `;` or `#`. A line can start with a label, which names the
address of its instruction, for use as a jump target:

```asm
        load a, 253
        load b, 1
loop:   add         ; C = A + 1
        load a, c
        jnc loop    ; until A overflows: 253, 254, 255, 0
        halt
```
 Then set the memory switches with:

```bash
npm run asm -- programs/soma-completo.asm public/program-asm.json
```

The assembler prints the memory contents and fills unused bytes with `halt`.
With a memory smaller than 16 bytes, a final `halt` that does not fit is
dropped, since the address after the memory already reads `halt`; any other
program longer than the memory is rejected.
`load a, a` (and the same for b, c and d) is rejected, because the destination is
cleared before it is written. The switches can also be changed by hand in the
editor.

**Hardware generator.** `node tools/build-cpu.mjs public/program-asm.json`
rebuilds the memory, PC, IR, decoder, carry, zero, register D and microcode around the datapath.
Add `--memory <n>` (2 to 16) for a memory of `n` bytes; the assembler reads
the memory size from the circuit. Every
component it creates has an id starting with `cpu-` and is replaced on each
run; run the assembler again afterwards.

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
