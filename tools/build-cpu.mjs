#!/usr/bin/env node
// Builds the stored-program control unit of the "program asm" circuit.
//
// The datapath (registers A, B, C, the ALU, the bus), the clock and the displays are kept; register D
// and its bus gate are generated next to it; everything this script generates has an id starting with
// "cpu-" and is rebuilt on every run, so the script can be re-run after editing it.
//
//   memory     a composite component, "memory 32 bytes": 32 bytes (by default) of switches "[n] b7".."[n] b0"
//              (set by tools/asm.mjs, or by hand with "Edit definition"), read through one mux 32:1 per bit
//              (a relay tree on the address bits a0..a4, the PC: unselected switches stay isolated, so no
//              current sneaks between bytes); outputs d0..d7.
//              Addresses past the memory reach no switch and read 0: halt (a 32 byte memory fills
//              the 5 bit PC: after address 31 comes 0).
//   program    a composite component: the 5 bit PC register and its incrementer; in: PC [5] and reset PC
//   counter    (from the control unit); out: a [5] (the address, to the memory), inc [5] (PC + 1)
//   control    a composite component, "control unit": the steps lib (clocked through a gate the HALT relay opens),
//   unit       the IR (loaded from memory, through "memory -> IR", at the start of every instruction), the
//              PC+1 register, the instruction decoder (IR i[8] -> op[8], dest[4], src[4]), the ALU function
//              (IR i2..i0 -> the ALU's s[4], m and carry in), the flags (carry, carry out, zero) and the
//              microcode. Its terminals: the clock, memory, inc, "C = 0" and the ALU's carry out in; the
//              PC and every control line of the datapath out; t[n] (the steps used) to the Lamp array.
//              It replaces the steps lib, the HALT relay and the Input array of the ALU's s.
//   display C  the hand-drawn display of C (double dabble, 7-segment decoders and digits), put once into
//              a composite component that later runs keep (its ids do not start with "cpu-")
//
//   carry      1 bit register: the ALU's carry in, and its carry out after every ALU instruction
//   zero       1 bit register: 1 when the result of the last ALU instruction (in C) was 0
//   C = 0      zero detector on register C (8 relays), in the datapath: its one output feeds the control unit
//   D          8 bit register on the bus, like A, B and C (it does not feed the ALU)
//
// Instruction set (one or two bytes):
//   00000000            halt
//   0001000c            clc (c = 0) / sec (c = 1): set the carry register
//   001 n c z 00, t     jump to t, tested on a flag: c = 1 carry, else z = 1 zero, else always (jmp);
//                       n = 1 jumps when the flag is 0 (jc / jnc, jz / jnz)
//   01 dd 0 ooo         C = ALU(A, B, carry) with the operation ooo (decoded into m s3 s2 s1 s0 by
//                       relays: see tools/asm.mjs), and dd = C when dd is a, b or d; carry = the ALU's
//                       carry out, zero = (result == 0)
//   10 dd 0000, n       load dd, n      (dd: 00 a, 01 b, 10 c, 11 d)
//   11 dd ss 00         load dd, ss     (copy a register)
//
// Timing: the steps lib advances one step per clock half period (odd steps on the rising edge, even
// steps on the falling one); an instruction lasts until the even step that resets the steps lib.
// Fetch takes t1..t4 (the PC+1 register is computed while the IR loads); instructions that do not
// read the memory run during the PC update, from t3: move and clc/sec 6 steps, ALU 8, halt stops at
// t4; load imm and jumps read the byte after the PC update, from t5: 10 steps.
//
// Usage: node tools/build-cpu.mjs <circuit.json> [output.json] [--memory <bytes, 2..32; default 32>]

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MEMORY_BYTES = 32; // default memory size
const PC_BITS = 5;
const REGISTERS = ['a', 'b', 'c', 'd'];
const OPS = ['halt', 'set carry', 'jump', 'jump taken', 'jump not taken', 'alu', 'load imm', 'move']; // the decoder's op[8]

const RW1 = '46c4c93f-1246-4e9a-9747-650ac1dbb754'; // rw control 1 bit: port-0 v-, port-1 load, port-2 side 2, port-3 side 1
const RW8 = '24bff86c-b48f-4f26-812e-a269079639c4'; // rw control 8 bit: port-0 v-, port-1 load, a0..a7 = port-3..10, group b
const REG8 = '494673cc-94ea-4b1f-9c75-1a6af1f37496'; // 8 bit ram lib: port-0 reset, port-2 v-, port-3 v+, group data
const BIT = '8acd686c-759a-4d4c-a8c3-b6a9a818f8c1'; // 1 bit ram: port-0 ~reset, port-1 data, port-2 v-
const REG8_BITS = ['port-1', 'port-4', 'port-5', 'port-6', 'port-7', 'port-8', 'port-9', 'port-10'];

// datapath components (ids in public/program-asm.json)
const BATTERY = 'c-939';
const CLOCK = 'c-2113'; // left: its supply (through the HALT relay), right: the clock signal
const LAMPS = 'c-2147'; // Lamp array showing the steps (optional)
const STEPS_LIB = 'c05960e0-b731-47af-a8a8-0985cf9a864c'; // steps lib: port-0 v-, port-1 v+, port-2 reset, port-3 clock, port-(k+4) = t[k], group t
// replaced by the ones inside the control unit: the steps lib, the HALT relay and the Input array
// that used to take the ALU function s0..s3
const REPLACED = new Set(['c-2110', 'c-4004', 'c-1119']);
const BUS = 'c-1152';
const REG = { a: 'c-1099', b: 'c-1101', c: 'c-1139' };
const BUS_CONTROL = { a: 'c-1168', b: 'c-1169', c: 'c-1142' };
const ALU = 'c-1103'; // port-2 c, port-3 m
const ALU_IN = { a: 'c-1097', b: 'c-1102' };
const ALU_OUT = 'c-1161';
const LEGACY = new Set(['c-1133', 'c-1134']); // the manual "m" and "c" switches: now set by the instruction

// ------------------------------------------------------------------ definitions
class Definition {
  constructor(id, name) {
    this.data = { id, name, components: [], wires: [], ports: [] };
    this.next = 0;
  }
  component(type, label, x, y, extra = {}) {
    const id = `c-${++this.next}`;
    this.data.components.push({ id, type, x, y, label, on: false, energized: false, rotation: 0, ...extra });
    return id;
  }
  wire(a, b) {
    this.data.wires.push({ id: `w-${++this.next}`, from: { id: a[0], side: a[1] }, to: { id: b[0], side: b[1] }, energized: false });
  }
  port(name, direction, x, y, group = {}) {
    const id = this.component(direction, name, x, y, group);
    const side = direction === 'input' ? 'right' : 'left';
    this.data.ports.push({ id: `port-${this.data.ports.length}`, name, direction, endpoint: { id, side } });
    return [id, side];
  }
  relay(label, x, y, coil, vMinus) {
    const id = this.component('relay_spdt', label, x, y);
    this.wire(coil, [id, 'A1']);
    this.wire([id, 'A2'], vMinus);
    return id;
  }
  portId(name) {
    return this.data.ports.find((port) => port.name === name).id;
  }
}

// out = in[select]: a binary tree of relays on the select bits (s0 at the inputs); inputs that are
// not selected stay isolated. Only the branches that lead to an input are built, so an address
// past the last input connects the output to nothing and reads 0.
function muxDefinition(bits, size) {
  const mux = new Definition(`cpu-mux-${size}`, `mux ${size}:1`);
  const vMinus = mux.port('v-', 'input', 0, 0);
  const select = Array.from({ length: bits }, (_, k) => mux.port(`s${k}`, 'input', 0, 60 + 60 * k));
  // the inputs form one group terminal, "in", so the box stays short
  let level = Array.from({ length: size }, (_, k) =>
    mux.port(`in${k}`, 'input', 0, 60 * (bits + 1) + 120 * k, { groupName: 'in', groupIndex: k }));
  for (let k = 0; k < bits; k++) {
    const next = [];
    for (let j = 0; 2 * j < level.length; j++) {
      const relay = mux.relay(`s${k} (${j << (k + 1)}..${Math.min((j + 1) << (k + 1), size) - 1})`, 250 + 250 * k, 60 * (bits + 1) + (120 << (k + 1)) * j, select[k], vMinus);
      mux.wire(level[2 * j], [relay, 'NC']);
      if (level[2 * j + 1]) mux.wire(level[2 * j + 1], [relay, 'NO']);
      next.push([relay, 'COM']);
    }
    level = next;
  }
  mux.wire(level[0], mux.port('out', 'output', 250 * (bits + 1), 60 * (bits + 1)));
  return mux;
}

// memory: the byte switches, one byte per address in two banks of 16, and one mux per bit
function memoryDefinition(mux, bits, size) {
  const memory = new Definition(`cpu-memory-${size}`, `memory ${size} bytes`);
  const vMinus = memory.port('v-', 'input', 0, 0);
  const vPlus = memory.port('v+', 'input', 0, 60);
  const address = Array.from({ length: bits }, (_, k) => memory.port(`a${k}`, 'input', 0, 120 + 60 * k, { groupName: 'a', groupIndex: k }));
  const bank = 8 * 95 + 40;
  for (let bit = 7; bit >= 0; bit--) {
    const m = memory.component('custom', `mux b${bit}`, 300 + 240 * (7 - bit), 40 + 2 * bank + 20, { customId: mux.data.id });
    memory.wire(vMinus, [m, mux.portId('v-')]);
    address.forEach((line, k) => memory.wire(line, [m, mux.portId(`s${k}`)]));
    for (let byte = 0; byte < size; byte++) {
      const s = memory.component('switch', `[${byte}] b${bit}`, 300 + 150 * (byte % 16), 40 + 95 * (7 - bit) + bank * Math.floor(byte / 16));
      memory.wire(vPlus, [s, 'left']);
      memory.wire([s, 'right'], [m, mux.portId(`in${byte}`)]);
    }
    memory.wire([m, mux.portId('out')], memory.port(`d${bit}`, 'output', 2400, 40 + 2 * bank + 60 + 60 * (7 - bit),
      { groupName: 'd', groupIndex: bit }));
  }
  return memory;
}

// n bit register with the same structure as "8 bit ram lib": v+ on reset clears it
function registerDefinition(bits) {
  const reg = new Definition(`cpu-register-${bits}`, `${bits} bit register`);
  const reset = reg.port('reset', 'input', 0, 0);
  const vMinus = reg.port('v-', 'input', 0, 60);
  const vPlus = reg.port('v+', 'input', 0, 120);
  const relay = reg.relay('reset', 200, 0, reset, vMinus);
  reg.wire(vPlus, [relay, 'COM']);
  for (let k = 0; k < bits; k++) {
    const bit = reg.component('custom', `bit ${k}`, 450, 100 + 150 * k, { customId: BIT });
    reg.wire([relay, 'NC'], [bit, 'port-0']);
    reg.wire([bit, 'port-2'], vMinus);
    reg.wire([bit, 'port-1'], reg.port(`q${k}`, 'output', 750, 100 + 150 * k, bits > 1 ? { groupName: 'q', groupIndex: k } : {}));
  }
  return reg;
}

// n = p + 1 (mod 2^bits): n0 = not p0, nk = pk xor (p0 and ... and pk-1)
function incrementerDefinition(bits) {
  const inc = new Definition(`cpu-inc-${bits}`, `inc ${bits} bit`);
  const vMinus = inc.port('v-', 'input', 0, 0);
  const vPlus = inc.port('v+', 'input', 0, 60);
  const p = Array.from({ length: bits }, (_, k) => inc.port(`p${k}`, 'input', 0, 120 + 60 * k, { groupName: 'p', groupIndex: k }));
  const n = Array.from({ length: bits }, (_, k) => inc.port(`n${k}`, 'output', 1200, 200 * k, { groupName: 'n', groupIndex: k }));
  const not0 = inc.relay('n0 = not p0', 250, 0, p[0], vMinus);
  inc.wire(vPlus, [not0, 'COM']);
  inc.wire([not0, 'NC'], n[0]);
  let carry = vPlus; // carry into bit k = p0 and ... and pk-1, as a powered node
  for (let k = 1; k < bits; k++) {
    const and = inc.relay(`carry ${k}`, 250, 200 * k, p[k - 1], vMinus);
    inc.wire(carry, [and, 'COM']);
    carry = [and, 'NO'];
    const x = inc.relay(`carry ${k} (n${k})`, 550, 200 * k, carry, vMinus);
    const y = inc.relay(`p${k} (n${k})`, 850, 200 * k, p[k], vMinus);
    inc.wire(vPlus, [x, 'COM']);
    inc.wire([y, 'COM'], n[k]);
    inc.wire([x, 'NC'], [y, 'NO']); // pk = 1: nk = not carry
    inc.wire([x, 'NO'], [y, 'NC']); // pk = 0: nk = carry
  }
  return inc;
}

// zero = 1 when every input is 0: v+ through the NC contacts of one relay per bit
function zeroDefinition(bits) {
  const zero = new Definition(`cpu-zero-${bits}`, `zero detect ${bits} bit`);
  const vMinus = zero.port('v-', 'input', 0, 0);
  const vPlus = zero.port('v+', 'input', 0, 60);
  let node = vPlus;
  for (let k = 0; k < bits; k++) {
    const relay = zero.relay(`bit ${k} = 0`, 250 + 250 * k, 200, zero.port(`d${k}`, 'input', 0, 120 + 60 * k, { groupName: 'd', groupIndex: k }), vMinus);
    zero.wire(node, [relay, 'COM']);
    node = [relay, 'NC'];
  }
  zero.wire(node, zero.port('zero', 'output', 250 * (bits + 1), 200));
  return zero;
}

// IR bits -> one-hot instruction and register lines
function decoderDefinition() {
  const dec = new Definition('cpu-decoder-8', 'instruction decoder');
  const vMinus = dec.port('v-', 'input', 0, 0);
  const vPlus = dec.port('v+', 'input', 0, 60);
  // the whole IR comes in as i[8] (i1 and i0 are the ALU operation, read by the ALU function)
  const i = Array.from({ length: 8 }, (_, k) => dec.port(`i${k}`, 'input', 0, 120 + 60 * k, { groupName: 'i', groupIndex: k }));
  const carry = dec.port('carry', 'input', 0, 600);
  const zero = dec.port('zero', 'input', 0, 660);
  const out = {};
  OPS.forEach((name, k) => { out[name] = dec.port(name, 'output', 1300, 60 * k, { groupName: 'op', groupIndex: k }); });
  for (const prefix of ['dest', 'src']) {
    REGISTERS.forEach((r, k) => {
      out[`${prefix} ${r}`] = dec.port(`${prefix} ${r}`, 'output', 1300, 60 * (OPS.length + k + (prefix === 'src' ? 4 : 0)),
        { groupName: prefix, groupIndex: k });
    });
  }
  const op = dec.relay('i7', 200, 0, i[7], vMinus);
  const low = dec.relay('i6 (00/01)', 450, 0, i[6], vMinus);
  const high = dec.relay('i6 (10/11)', 450, 200, i[6], vMinus);
  dec.wire(vPlus, [op, 'COM']);
  dec.wire([op, 'NC'], [low, 'COM']);
  dec.wire([op, 'NO'], [high, 'COM']);
  // 000 0xxxx halt; 000 1xxxc set carry (the value is i0, read by the microcode); 001 n c aaa jump
  const system = dec.relay('i5 (00)', 700, 0, i[5], vMinus);
  const carryOp = dec.relay('i4 (000)', 700, 1100, i[4], vMinus);
  dec.wire([low, 'NC'], [system, 'COM']);
  dec.wire([system, 'NC'], [carryOp, 'COM']);
  dec.wire([carryOp, 'NC'], out.halt);
  dec.wire([carryOp, 'NO'], out['set carry']);
  dec.wire([system, 'NO'], out.jump);
  // jump taken: c = z = 0 always; otherwise when flag xor nega (nega = i4), where the flag is the
  // carry (c = i3) or the zero (z = i2, with c = 0); otherwise not taken
  const conditional = dec.relay('c (i3)', 450, 1300, i[3], vMinus);
  const conditionalZero = dec.relay('z (i2)', 450, 1500, i[2], vMinus);
  const which = dec.relay('flag: carry (i3) or zero', 450, 1700, i[3], vMinus);
  dec.wire(zero, [which, 'NC']);
  dec.wire(carry, [which, 'NO']);
  const flag = dec.relay('flag', 700, 1300, [which, 'COM'], vMinus);
  const taken = dec.relay('nega (i4), taken', 850, 1450, i[4], vMinus);
  const notTaken = dec.relay('nega (i4), not taken', 850, 1650, i[4], vMinus);
  dec.wire(out.jump, [conditional, 'COM']);
  dec.wire([conditional, 'NC'], [conditionalZero, 'COM']);
  dec.wire([conditionalZero, 'NC'], out['jump taken']);
  dec.wire([conditional, 'NO'], [flag, 'COM']);
  dec.wire([conditionalZero, 'NO'], [flag, 'COM']);
  dec.wire([flag, 'NO'], [taken, 'NC']); // flag and not nega
  dec.wire([flag, 'NC'], [taken, 'NO']); // not flag and nega
  dec.wire([taken, 'COM'], out['jump taken']);
  dec.wire([flag, 'NO'], [notTaken, 'NO']); // flag and nega
  dec.wire([flag, 'NC'], [notTaken, 'NC']); // not flag and not nega
  dec.wire([notTaken, 'COM'], out['jump not taken']);
  dec.wire([low, 'NO'], out.alu);
  dec.wire([high, 'NC'], out['load imm']);
  dec.wire([high, 'NO'], out.move);
  // register fields: 00 a, 01 b, 10 c, 11 d; dest (i5 i4) for any load, src (i3 i2) for a move
  const field = (label, highBit, lowBit, source, prefix, y) => {
    const h = dec.relay(`${label} ${highBit}`, 700, y, i[highBit], vMinus);
    const l = dec.relay(`${label} ${lowBit} (a/b)`, 850, y + 150, i[lowBit], vMinus);
    const l2 = dec.relay(`${label} ${lowBit} (c/d)`, 1000, y + 150, i[lowBit], vMinus);
    dec.wire(source, [h, 'COM']);
    dec.wire([h, 'NC'], [l, 'COM']);
    dec.wire([h, 'NO'], [l2, 'COM']);
    dec.wire([l, 'NC'], out[`${prefix} a`]);
    dec.wire([l, 'NO'], out[`${prefix} b`]);
    dec.wire([l2, 'NC'], out[`${prefix} c`]);
    dec.wire([l2, 'NO'], out[`${prefix} d`]);
  };
  // the destination field is read for loads (i7 = 1) and for ALU instructions (i7 i6 = 01)
  const destOp = dec.relay('i7 (dest)', 200, 1900, i[7], vMinus);
  const destAlu = dec.relay('i6 (dest)', 450, 1900, i[6], vMinus);
  dec.wire(vPlus, [destOp, 'COM']);
  dec.wire([destOp, 'NC'], [destAlu, 'COM']);
  dec.wire([destAlu, 'NO'], [destOp, 'NO']);
  field('dest i', 5, 4, [destOp, 'NO'], 'dest', 400);
  field('src i', 3, 2, [high, 'NO'], 'src', 750);
  return dec;
}

// the ALU function from the operation code o2 o1 o0 = i2 i1 i0 (see tools/asm.mjs):
//   m = o2, s3 = o1, s2 = o0, s1 = o0 or (o1 and o2), s0 = o1 and not (o0 and o2)
// The ALU takes ~s0 and ~s1, so the group s[4] is ~s0 ~s1 s2 s3. "c" is the ALU's carry in, from the
// carry register. Everything is powered by "enable", so the outputs are 0 when it is off.
function aluFunctionDefinition() {
  const fn = new Definition('cpu-alu-function', 'ALU function');
  const vMinus = fn.port('v-', 'input', 0, 0);
  const enable = fn.port('enable', 'input', 0, 100);
  const o = [0, 1, 2].map((k) => fn.port(`o${k}`, 'input', 0, 200 + 100 * k, { groupName: 'o', groupIndex: k }));
  const carry = fn.port('carry', 'input', 0, 500);
  const s = ['~s0', '~s1', 's2', 's3'].map((name, k) => fn.port(name, 'output', 1500, 100 * k, { groupName: 's', groupIndex: k }));
  const m = fn.port('m', 'output', 1500, 400);
  const c = fn.port('c', 'output', 1500, 500);
  let relays = 0;
  const relay = (label, coil) => {
    const id = fn.relay(label, 250 + 250 * (relays % 5), 200 * Math.floor(relays / 5), coil, vMinus);
    relays++;
    return id;
  };
  // ~s0 = not o1 or (o0 and o2)
  const s0a = relay('~s0: o1', o[1]);
  const s0b = relay('~s0: o0', o[0]);
  const s0c = relay('~s0: o2', o[2]);
  fn.wire(enable, [s0a, 'COM']);
  fn.wire([s0a, 'NC'], s[0]);
  fn.wire([s0a, 'NO'], [s0b, 'COM']);
  fn.wire([s0b, 'NO'], [s0c, 'COM']);
  fn.wire([s0c, 'NO'], s[0]);
  // ~s1 = not o0 and (not o1 or not o2)
  const s1a = relay('~s1: o0', o[0]);
  const s1b = relay('~s1: o1', o[1]);
  const s1c = relay('~s1: o2', o[2]);
  fn.wire(enable, [s1a, 'COM']);
  fn.wire([s1a, 'NC'], [s1b, 'COM']);
  fn.wire([s1b, 'NC'], s[1]);
  fn.wire([s1b, 'NO'], [s1c, 'COM']);
  fn.wire([s1c, 'NC'], s[1]);
  [['s2 = o0', o[0], s[2]], ['s3 = o1', o[1], s[3]], ['m = o2', o[2], m], ['c = carry', carry, c]].forEach(([label, coil, target]) => {
    const id = relay(label, coil);
    fn.wire(enable, [id, 'COM']);
    fn.wire([id, 'NO'], target);
  });
  return fn;
}

// an array definition ("relay-array:..." or "relay-lamp-array:...") with only the indexes 0..last:
// its parts are numbered by the suffix of their ids (input-3, output-3, lamp-3, input-port-3, ...)
function arrayUpTo(definition, last) {
  const index = (id) => { const match = /-(\d+)$/.exec(id); return match ? Number(match[1]) : -1; };
  const kept = (id) => index(id) <= last;
  const [prefix] = definition.id.split(/:(?=[\d,]+$)/);
  return {
    ...definition,
    id: `${prefix}:${Array.from({ length: last + 1 }, (_, k) => k).join(',')}`,
    components: definition.components.filter((item) => kept(item.id)),
    ports: definition.ports.filter((entry) => kept(entry.id) && kept(entry.endpoint.id)),
    wires: definition.wires.filter((entry) => kept(entry.id) && kept(entry.from.id) && kept(entry.to.id)),
  };
}

// The steps lib with only t0..t[last]: a chain of "one step lib" stages 1..n (stage k drives t[k];
// odd stages move on the clock's rising edge, through the "ck" relay's NO, even ones on its NC) whose
// last stage also drives "wg", which resets the chain on the next edge. The stages from `last` on are
// dropped, and the last stage follows stage last - 1 as t[last]: its clock and the one of "wg" take
// the phases that fit an odd or even step.
function stepsUpTo(source, outputArray, last) {
  const stage = (item) => item.type === 'custom' && /^\d+$/.test(item.label) && item.label !== '0';
  const stages = source.components.filter(stage);
  const end = stages.reduce((a, b) => Number(b.label) > Number(a.label) ? b : a);
  if (last >= Number(end.label)) return { steps: source, array: outputArray };
  const removed = new Set(stages.filter((item) => item !== end && Number(item.label) >= last).map((item) => item.id));
  const previous = stages.find((item) => Number(item.label) === last - 1);
  const ck = source.components.find((item) => item.label === 'ck').id;
  const wg = source.components.find((item) => item.label === 'wg').id;
  const t = source.components.find((item) => item.customId === outputArray.id);
  const array = arrayUpTo(outputArray, last);
  const phase = last % 2 ? 'NO' : 'NC';
  const other = last % 2 ? 'NC' : 'NO';
  const at = (entry, id, side) => [entry.from, entry.to].find((end) => end.id === id && (side === undefined || end.side === side));
  const wires = source.wires.filter((entry) => !removed.has(entry.from.id) && !removed.has(entry.to.id)).flatMap((entry) => {
    const copy = { ...entry, from: { ...entry.from }, to: { ...entry.to } };
    const ckEnd = at(copy, ck);
    if (ckEnd && at(copy, end.id, 'port-1')) ckEnd.side = phase;
    if (ckEnd && at(copy, wg, 'COM')) ckEnd.side = other;
    const tEnd = at(copy, t.id);
    if (tEnd && at(copy, end.id)) tEnd.side = `input-port-${last}`;
    else if (tEnd && Number(tEnd.side.split('-').pop()) > last) return [];
    return [copy];
  });
  wires.push(
    { id: 'cpu-steps-t', from: { id: previous.id, side: 'port-5' }, to: { id: end.id, side: 'port-2' }, energized: false },
    { id: 'cpu-steps-s', from: { id: previous.id, side: 'port-4' }, to: { id: end.id, side: 'port-3' }, energized: false },
  );
  const components = source.components.filter((item) => !removed.has(item.id)).map((item) =>
    item === end ? { ...item, label: String(last) } : item === t ? { ...item, customId: array.id } : item);
  const ports = source.ports.filter((entry) => entry.endpoint.id !== t.id || Number(entry.endpoint.side.split('-').pop()) <= last);
  return { steps: { ...source, id: 'cpu-steps', components, wires, ports }, array };
}

// ------------------------------------------------------------------ circuit
export function build(circuit, { memory: MEMORY = MEMORY_BYTES } = {}) {
  if (!Number.isInteger(MEMORY) || MEMORY < 2 || MEMORY > 1 << PC_BITS) throw new Error(`the memory must have 2 to ${1 << PC_BITS} bytes`);
  const generated = (id) => id.startsWith('cpu-') || LEGACY.has(id) || REPLACED.has(id) || Number(id.split('-').pop()) >= 7000;
  const components = circuit.components.filter((item) => !generated(item.id));
  const wires = circuit.wires.filter((wire) => !generated(wire.id) && !generated(wire.from.id) && !generated(wire.to.id));
  const definitions = circuit.definitions.filter((definition) => !definition.id.startsWith('cpu-') && !definition.id.startsWith('d7c1a0f2-'));
  for (const id of [BATTERY, CLOCK, BUS, ALU, ALU_OUT, ...Object.values(REG), ...Object.values(BUS_CONTROL), ...Object.values(ALU_IN)]) {
    if (!components.some((item) => item.id === id)) throw new Error(`the circuit has no component ${id}`);
  }

  const mux = muxDefinition(PC_BITS, MEMORY);
  const reg = registerDefinition(PC_BITS);
  const regBit = registerDefinition(1);
  const inc = incrementerDefinition(PC_BITS);
  const dec = decoderDefinition();
  const zeroDetect = zeroDefinition(8);
  const memoryBytes = memoryDefinition(mux, PC_BITS, MEMORY);
  const aluFunction = aluFunctionDefinition();
  if (!definitions.some((definition) => definition.id === STEPS_LIB)) throw new Error('the circuit has no "steps lib" definition');
  definitions.push(mux.data, memoryBytes.data, reg.data, regBit.data, inc.data, dec.data, zeroDetect.data, aluFunction.data);

  let next = 0;
  const VP = [BATTERY, 'right'];
  const VM = [BATTERY, 'left'];
  const component = (type, label, x, y, extra = {}) => {
    const id = `cpu-${++next}`;
    components.push({ id, type, x, y, label, on: false, energized: false, rotation: 0, ...extra });
    return id;
  };
  const wire = (a, b) => {
    wires.push({ id: `cpu-${++next}`, from: { id: a[0], side: a[1] }, to: { id: b[0], side: b[1] }, energized: false });
  };
  const custom = (definition, label, x, y) => component('custom', label, x, y, { customId: definition.data.id });
  const port = (id, definition, name) => [id, definition.portId(name)];
  const keyOf = (endpoint) => `${endpoint[0]}\u0000${endpoint[1]}`;
  const definitionOf = (item) => definitions.find((definition) => definition.id === item.customId);
  const markerOf = (definition, entry) => definition.components.find((item) => item.id === entry.endpoint.id);
  // a port's group, as the app reads it (portGroup in src/app/app.ts): on the port, or on its marker
  const groupOf = (definition, entry) => {
    if (entry.groupName !== undefined) return { name: entry.groupName.trim(), index: entry.groupIndex };
    const marker = markerOf(definition, entry);
    return marker?.groupName?.trim() ? { name: marker.groupName.trim(), index: marker.groupIndex } : undefined;
  };
  // the members of a group terminal, "group:<direction>:<name>", in group order
  const membersOf = ([id, side]) => {
    if (!side.startsWith('group:')) throw new Error(`${id} ${side} is not a group terminal`);
    const [, direction, groupName] = side.split(':');
    const definition = definitionOf(components.find((item) => item.id === id));
    const members = definition.ports
      .filter((entry) => entry.direction === direction && groupOf(definition, entry)?.name === groupName)
      .sort((a, b) => groupOf(definition, a).index - groupOf(definition, b).index);
    if (!members.length) throw new Error(`${id} has no group ${side}`);
    return members.map((entry) => [id, entry.id]);
  };
  // the height the app draws a component with (see componentSize in src/app/app.ts)
  const heightOf = (item) => {
    if (item.type === 'relay_spdt') return 142;
    if (item.type !== 'custom') return 94;
    const definition = definitionOf(item);
    const pins = (direction) => new Set(definition.ports.filter((entry) => entry.direction === direction)
      .map((entry) => groupOf(definition, entry)?.name ?? entry.id)).size;
    return Math.max(94, 58 + 30 * Math.max(pins('input'), pins('output')));
  };
  // Moves the components `ids` into a new definition, and puts one component of it at x, y. Wires
  // between them go along; each wire between one of them and an outside endpoint goes through the
  // terminal named for that endpoint in `inputs` / `outputs` ([endpoint, name, groupName?,
  // groupIndex?]): a group endpoint gives a group terminal, and a group wire stays one wire.
  const encapsulate = (id, name, ids, inputs, outputs, x, y) => {
    const inner = new Set(ids);
    const unit = new Definition(id, name);
    const specs = new Map(); // outside endpoint -> its terminal
    const groups = new Map(); // outside group endpoint -> its group terminal
    for (const [list, direction] of [[inputs, 'input'], [outputs, 'output']]) {
      for (const [endpoint, label, groupName, groupIndex] of list) {
        if (endpoint[0] === LAMPS && !components.some((item) => item.id === LAMPS)) continue;
        if (!endpoint[1].startsWith('group:')) {
          specs.set(keyOf(endpoint), { endpoint, name: label, direction, groupName, groupIndex });
          continue;
        }
        const group = { endpoint, name: label, direction, used: false };
        groups.set(keyOf(endpoint), group);
        membersOf(endpoint).forEach((member, k) =>
          specs.set(keyOf(member), { endpoint: member, name: `${label}${k}`, direction, groupName: label, groupIndex: k, group }));
      }
    }
    const kept = [];
    const pairs = [];
    for (const entry of wires) {
      const a = [entry.from.id, entry.from.side];
      const b = [entry.to.id, entry.to.side];
      if (inner.has(a[0]) && inner.has(b[0])) unit.data.wires.push(entry);
      else if (!inner.has(a[0]) && !inner.has(b[0])) kept.push(entry);
      else {
        const [inEnd, outEnd] = inner.has(a[0]) ? [a, b] : [b, a];
        if (!inEnd[1].startsWith('group:') && !outEnd[1].startsWith('group:')) { pairs.push([inEnd, outEnd]); continue; }
        const innerMembers = membersOf(inEnd);
        const outerMembers = membersOf(outEnd);
        if (innerMembers.length !== outerMembers.length) throw new Error(`${inEnd.join(' ')} and ${outEnd.join(' ')} differ in size`);
        innerMembers.forEach((member, k) => pairs.push([member, outerMembers[k]]));
      }
    }
    for (const [, outEnd] of pairs) {
      const spec = specs.get(keyOf(outEnd));
      if (!spec) throw new Error(`${name}: no terminal named for ${outEnd.join(' ')}`);
      spec.used = true;
      if (spec.group) spec.group.used = true;
    }
    for (const spec of specs.values()) if (spec.group?.used) spec.used = true; // a group terminal is whole
    const count = { input: 0, output: 0 };
    for (const spec of specs.values()) {
      if (!spec.used) continue;
      const group = spec.groupName === undefined ? {} : { groupName: spec.groupName, groupIndex: spec.groupIndex };
      spec.at = unit.port(spec.name, spec.direction, spec.direction === 'input' ? 0 : 1100, 100 * count[spec.direction]++, group);
      spec.port = unit.data.ports.at(-1).id;
    }
    for (const [inEnd, outEnd] of pairs) unit.wire(inEnd, specs.get(keyOf(outEnd)).at);
    unit.data.components.push(...components.filter((item) => inner.has(item.id)));
    const outside = components.filter((item) => !inner.has(item.id));
    components.splice(0, components.length, ...outside);
    wires.splice(0, wires.length, ...kept);
    definitions.push(unit.data);
    const instance = component('custom', name, x, y, { customId: id });
    for (const group of groups.values()) if (group.used) wire(group.endpoint, [instance, `group:${group.direction}:${group.name}`]);
    for (const spec of specs.values()) if (spec.used && !spec.group) wire(spec.endpoint, [instance, spec.port]);
    return instance;
  };
  let unitId;
  // the terminal of the control unit named `name`
  const outputOf = (name) => definitions.find((definition) => definition.id === 'cpu-control').ports.find((entry) => entry.name === name).id;

  // Positions: the datapath (A..D, the ALU, the bus) is on the left (see tools/layout-asm.mjs); on its
  // right, the control unit, then a column with the PC and one with the memory and the IR.
  const X0 = 1400;
  const ROW = 200;
  const PC_X = X0 + 300;
  const MEMORY_X = X0 + 560;
  const MUX_Y = 40;
  const CONTROL_Y = MUX_Y + 640;

  // PC, incrementer, PC+1
  const pc = custom(reg, 'PC', PC_X, MUX_Y + 20);
  const incrementer = custom(inc, 'PC incrementer', PC_X, MUX_Y + 20 + ROW);
  const pcNext = custom(reg, 'PC+1', PC_X, MUX_Y + 20 + 2 * ROW);
  for (const id of [pc, pcNext]) { wire(VM, port(id, reg, 'v-')); wire(VP, port(id, reg, 'v+')); }
  wire(VM, port(incrementer, inc, 'v-'));
  wire(VP, port(incrementer, inc, 'v+'));
  const PC = Array.from({ length: PC_BITS }, (_, k) => port(pc, reg, `q${k}`));
  const NEXT = Array.from({ length: PC_BITS }, (_, k) => port(pcNext, reg, `q${k}`));
  const INC = Array.from({ length: PC_BITS }, (_, k) => port(incrementer, inc, `n${k}`));
  wire([pc, 'group:output:q'], [incrementer, 'group:input:p']); // the 5 bit addresses go as groups

  // memory, addressed by the PC
  const mem = custom(memoryBytes, `memory ${MEMORY} bytes`, MEMORY_X, MUX_Y + 20);
  wire(VM, port(mem, memoryBytes, 'v-'));
  wire(VP, port(mem, memoryBytes, 'v+'));
  wire([pc, 'group:output:q'], [mem, 'group:input:a']);
  const memory = Array.from({ length: 8 }, (_, bit) => port(mem, memoryBytes, `d${bit}`));
  const toIr = component('custom', 'memory -> IR', MEMORY_X, MUX_Y + 20 + ROW, { customId: RW8 });
  const toBus = component('custom', 'memory -> bus', MEMORY_X, MUX_Y + 20 + ROW, { customId: RW8 });
  for (const gate of [toIr, toBus]) {
    wire(VM, [gate, 'port-0']);
    wire([mem, 'group:output:d'], [gate, 'group:input:a']); // the byte d[8], bit k to a_k
  }
  wire([toBus, 'group:output:b'], [BUS, 'group:input:bus']);

  // IR
  const ir = component('custom', 'IR', MEMORY_X, MUX_Y + 20 + 3 * ROW, { customId: REG8 });
  wire(VM, [ir, 'port-2']);
  wire(VP, [ir, 'port-3']);
  wire([toIr, 'group:output:b'], [ir, 'group:output:data']);
  const IR = REG8_BITS.map((side) => [ir, side]);

  // decoder
  const decoder = custom(dec, 'instruction decoder', X0 + 750, CONTROL_Y);
  wire(VM, port(decoder, dec, 'v-'));
  wire(VP, port(decoder, dec, 'v+'));
  wire([ir, 'group:output:data'], [decoder, 'group:input:i']);
  const decoderCarry = port(decoder, dec, 'carry');
  const decoderZero = port(decoder, dec, 'zero');
  const line = (name) => port(decoder, dec, name);

  // carry register, and "carry out", where the ALU's carry out waits while the carry register is
  // still the ALU's carry in
  const FLAGS_X = X0 + 2300;
  const carryReg = custom(regBit, 'carry', FLAGS_X, CONTROL_Y);
  const carryOut = custom(regBit, 'carry out', FLAGS_X, CONTROL_Y + 200);
  for (const id of [carryReg, carryOut]) { wire(VM, port(id, regBit, 'v-')); wire(VP, port(id, regBit, 'v+')); }
  const CARRY = port(carryReg, regBit, 'q0');
  const CARRY_OUT = port(carryOut, regBit, 'q0');
  wire(CARRY, decoderCarry);

  // zero register: set from "C = 0" (C is where the ALU result always goes) after every ALU instruction.
  // The detector "C = 0" stays in the datapath, next to C: the control unit gets only its one bit.
  const zeroReg = custom(regBit, 'zero', FLAGS_X, CONTROL_Y + 400);
  wire(VM, port(zeroReg, regBit, 'v-'));
  wire(VP, port(zeroReg, regBit, 'v+'));
  const ZERO = port(zeroReg, regBit, 'q0');
  wire(ZERO, decoderZero);
  const zeroDetector = custom(zeroDetect, 'C = 0', X0 + 1300, CONTROL_Y + 400);
  wire(VM, port(zeroDetector, zeroDetect, 'v-'));
  wire(VP, port(zeroDetector, zeroDetect, 'v+'));
  wire([REG.c, 'group:output:data'], [zeroDetector, 'group:input:d']); // C, bit k to d_k
  const C_IS_ZERO = port(zeroDetector, zeroDetect, 'zero');

  // register D, on the bus next to C (in the datapath column of tools/layout-asm.mjs)
  const regD = component('custom', 'D', 100, 660, { customId: REG8 });
  const busD = component('custom', 'D bus control', 360, 660, { customId: RW8 });
  wire(VM, [regD, 'port-2']);
  wire(VP, [regD, 'port-3']);
  wire(VM, [busD, 'port-0']);
  wire([regD, 'group:output:data'], [busD, 'group:input:a']);
  wire([busD, 'group:output:b'], [BUS, 'group:input:bus']);

  // the ALU function, decoded from IR i2 i1 i0 while the microcode turns on "alu enable"
  const fn = custom(aluFunction, 'ALU function', X0 + 1050, CONTROL_Y);
  wire(VM, port(fn, aluFunction, 'v-'));
  [0, 1, 2].forEach((k) => wire(IR[k], port(fn, aluFunction, `o${k}`)));
  wire(CARRY, port(fn, aluFunction, 'carry'));
  wire([fn, 'group:output:s'], [ALU, 'group:input:s']);
  wire(port(fn, aluFunction, 'm'), [ALU, 'port-3']);
  wire(port(fn, aluFunction, 'c'), [ALU, 'port-2']);

  // the steps lib, clocked through the "clock gate" relay: once HALT is on, it holds itself on and
  // the gate cuts the clock signal (the clock itself keeps running)
  const steps = component('custom', 'steps lib', X0, CONTROL_Y, { customId: STEPS_LIB });
  wire(VM, [steps, 'port-0']);
  wire(VP, [steps, 'port-1']);
  wire(VP, [CLOCK, 'left']);
  if (components.some((item) => item.id === LAMPS)) wire([steps, 'group:output:t'], [LAMPS, 'group:input:bus']);
  const step = (k) => [steps, `port-${k + 4}`];
  const halt = component('relay_spdt', 'HALT', X0, CONTROL_Y + 700);
  wire([halt, 'A2'], VM);
  wire(VP, [halt, 'COM']);
  wire([halt, 'NO'], [halt, 'A1']);
  const clockGate = component('relay_spdt', 'clock gate', X0, CONTROL_Y + 900);
  wire([halt, 'A1'], [clockGate, 'A1']);
  wire([clockGate, 'A2'], VM);
  wire([CLOCK, 'right'], [clockGate, 'COM']);
  wire([clockGate, 'NC'], [steps, 'port-3']);

  // ---------------------------------------------------------------- microcode
  const T = {
    'reset IR': [ir, 'port-0'], 'reset PC': port(pc, reg, 'reset'), 'reset PC+1': port(pcNext, reg, 'reset'),
    'reset steps': [steps, 'port-2'], halt: [halt, 'A1'], 'memory -> bus': [toBus, 'port-1'],
    'reset carry': port(carryReg, regBit, 'reset'), 'reset carry out': port(carryOut, regBit, 'reset'),
    carry: CARRY, 'carry out': CARRY_OUT, 'reset zero': port(zeroReg, regBit, 'reset'), zero: ZERO,
    'a -> alu': [ALU_IN.a, 'port-1'], 'b -> alu': [ALU_IN.b, 'port-1'], 'alu -> bus': [ALU_OUT, 'port-1'], 'alu enable': port(fn, aluFunction, 'enable'),
  };
  for (const r of ['a', 'b', 'c']) {
    T[`reset ${r}`] = [REG[r], 'port-0'];
    T[`${r} <-> bus`] = [BUS_CONTROL[r], 'port-1'];
  }
  T['reset d'] = [regD, 'port-0'];
  T['d <-> bus'] = [busD, 'port-1'];
  for (let k = 0; k < PC_BITS; k++) {
    T[`PC+1.${k} <- inc`] = NEXT[k];
    T[`PC.${k} <- PC+1`] = PC[k];
    T[`PC+1.${k} <- memory`] = NEXT[k];
  }
  // PC = PC + 1, through PC+1 (the incrementer reads the PC, so the PC cannot be cleared while it is read)
  const incrementPc = (first, when) => [
    [first, when, [['v+', 'reset PC+1']]],
    [first + 1, when, INC.map((bit, k) => [bit, `PC+1.${k} <- inc`])],
    [first + 2, when, [['v+', 'reset PC']]],
    [first + 3, when, NEXT.map((bit, k) => [bit, `PC.${k} <- PC+1`])],
  ];
  // [step, condition (decoder line, list of lines that must all be on, or null), [[source ('v+' or a
  // data endpoint), target]]]. Registers keep their bits until reset: a load is a reset step, then a
  // transfer step. "reset steps" ends the instruction; it must be on an even step.
  const MICROCODE = [
    // fetch: IR = memory[PC] at t2 (the "memory -> IR" gate is driven directly, below) while PC+1 =
    // PC + 1; then PC = PC+1 at t3, t4
    [1, null, [['v+', 'reset IR'], ['v+', 'reset PC+1']]],
    [2, null, INC.map((bit, k) => [bit, `PC+1.${k} <- inc`])],
    [3, null, [['v+', 'reset PC']]],
    [4, null, NEXT.map((bit, k) => [bit, `PC.${k} <- PC+1`])],
    [4, 'halt', [['v+', 'halt']]], // an even step: cutting the clock there does not advance the steps lib

    // clc / sec, during the PC update
    [3, 'set carry', [['v+', 'reset carry']]],
    [4, 'set carry', [[IR[0], 'carry']]],
    [6, 'set carry', [['v+', 'reset steps']]],

    // move, during the PC update
    ...['a', 'b', 'c', 'd'].flatMap((r) => [
      [3, ['move', `dest ${r}`], [['v+', `reset ${r}`]]],
      [4, ['move', `dest ${r}`], [['v+', `${r} <-> bus`]]],
      [4, `src ${r}`, [['v+', `${r} <-> bus`]]],
    ]),
    [6, 'move', [['v+', 'reset steps']]],

    // ALU, during the PC update: C = the result at t3, t4; then the flags, and the copy to dd
    [3, 'alu', [['v+', 'reset c'], ['v+', 'reset carry out'], ['v+', 'a -> alu'], ['v+', 'b -> alu'], ['v+', 'alu enable']]],
    [4, 'alu', [['v+', 'a -> alu'], ['v+', 'b -> alu'], ['v+', 'alu enable'], ['v+', 'alu -> bus'], ['v+', 'c <-> bus'],
      [[ALU, 'port-4'], 'carry out']]],
    [5, 'alu', [['v+', 'reset carry'], ['v+', 'reset zero']]], // the ALU is off now: its carry in can change
    [6, 'alu', [[CARRY_OUT, 'carry'], [C_IS_ZERO, 'zero']]],
    ...['a', 'b', 'd'].flatMap((r) => [
      [5, ['alu', `dest ${r}`], [['v+', `reset ${r}`]]],
      [6, ['alu', `dest ${r}`], [['v+', 'c <-> bus'], ['v+', `${r} <-> bus`]]],
    ]),
    [8, 'alu', [['v+', 'reset steps']]],

    // load imm: the PC points at the value byte; it is read at t6, and the PC skips it
    ...['a', 'b', 'c', 'd'].flatMap((r) => [
      [5, ['load imm', `dest ${r}`], [['v+', `reset ${r}`]]],
      [6, ['load imm', `dest ${r}`], [['v+', `${r} <-> bus`]]],
    ]),
    [6, 'load imm', [['v+', 'memory -> bus']]],
    ...incrementPc(5, 'load imm'),
    [10, 'load imm', [['v+', 'reset steps']]],

    // jump: the PC points at the target byte. PC+1 = the target (taken) or PC + 1 (not taken, which
    // skips the target byte); then PC = PC+1. The PC selects the memory byte, so it cannot be cleared
    // while the target is read: the target waits in PC+1.
    [5, 'jump', [['v+', 'reset PC+1']]],
    [6, 'jump taken', NEXT.map((_, k) => [memory[k], `PC+1.${k} <- memory`])],
    [6, 'jump not taken', INC.map((bit, k) => [bit, `PC+1.${k} <- inc`])],
    [7, 'jump', [['v+', 'reset PC']]],
    [8, 'jump', NEXT.map((bit, k) => [bit, `PC.${k} <- PC+1`])],
    [10, 'jump', [['v+', 'reset steps']]],
  ];
  wire(step(2), [toIr, 'port-1']);

  // the steps lib, and the Lamp array that shows the steps, only go up to the last step used
  const LAST_STEP = Math.max(...MICROCODE.map(([k]) => k));
  const addDefinition = (definition) => {
    if (!definitions.some((entry) => entry.id === definition.id)) definitions.push(definition);
    return definition.id;
  };
  const stepsSource = definitions.find((definition) => definition.id === STEPS_LIB);
  const outputArray = definitions.find((definition) => stepsSource.components.some((item) => item.label === 't' && item.customId === definition.id));
  const trimmed = stepsUpTo(stepsSource, outputArray, LAST_STEP);
  addDefinition(trimmed.array);
  components.find((item) => item.id === steps).customId = addDefinition(trimmed.steps);
  const lamps = components.find((item) => item.id === LAMPS);
  if (lamps) lamps.customId = addDefinition(arrayUpTo(definitions.find((definition) => definition.id === lamps.customId), LAST_STEP));

  // The microcode is a composite component, "microcode". Inside, one relay per (step, condition)
  // computes "tN and condition" (a chain of them for a list of conditions); it only drives coils. Each
  // control line then gets v+ (or its data bit) through its own relay, so control lines never share a
  // net with a decoder line or with each other. Its terminals are the steps, the decoder lines, the data
  // it copies and the control lines it drives; related ones form groups, so the box stays short.
  const micro = new Definition('cpu-microcode', 'microcode');
  const names = new Map(); // outside endpoint -> its terminal: the first name given, in terminal order
  const nameAs = (endpoint, name, groupName, groupIndex) => {
    if (!names.has(keyOf(endpoint))) names.set(keyOf(endpoint), { endpoint, name, groupName, groupIndex });
  };
  nameAs(VM, 'v-');
  nameAs(VP, 'v+');
  for (let k = 0; k <= LAST_STEP; k++) nameAs(step(k), `t${k}`, 't', k);
  OPS.forEach((name, k) => nameAs(line(name), name, 'op', k));
  REGISTERS.forEach((r, k) => nameAs(line(`dest ${r}`), `dest ${r}`, 'dest', k));
  REGISTERS.forEach((r, k) => nameAs(line(`src ${r}`), `src ${r}`, 'src', k));
  INC.forEach((bit, k) => nameAs(bit, `inc ${k}`, 'inc', k));
  memory.forEach((bit, k) => nameAs(bit, `memory ${k}`, 'memory', k));
  nameAs(IR[0], 'IR0');
  nameAs([ALU, 'port-4'], 'alu carry out');
  nameAs(C_IS_ZERO, 'C = 0');
  NEXT.forEach((bit, k) => nameAs(bit, `PC+1.${k}`, 'PC+1', k));
  PC.forEach((bit, k) => nameAs(bit, `PC.${k}`, 'PC', k));
  REGISTERS.forEach((r, k) => nameAs(T[`reset ${r}`], `reset ${r}`, 'reset', k));
  REGISTERS.forEach((r, k) => nameAs(T[`${r} <-> bus`], `${r} <-> bus`, 'bus', k));
  for (const [name, endpoint] of Object.entries(T)) nameAs(endpoint, name === 'halt' ? 'HALT' : name);

  // which terminals are used, and whether as a control line (an output) or not
  const uses = new Map();
  const use = (endpoint, output) => {
    const name = names.get(keyOf(endpoint));
    if (!name) throw new Error(`the microcode uses an endpoint with no name: ${endpoint.join(' ')}`);
    uses.set(name, (uses.get(name) ?? false) || output);
  };
  const conditionsOf = (condition) => condition === null ? [] : [condition].flat();
  use(VM, false);
  for (const [k, condition, operations] of MICROCODE) {
    use(step(k), false);
    conditionsOf(condition).forEach((name) => use(line(name), false));
    for (const [source, target] of operations) {
      use(source === 'v+' ? VP : source, false);
      use(T[target], true);
    }
  }
  // these groups come whole, as one group wire, even where the microcode does not read every member
  const WHOLE = new Map([['t', [steps, 'group:output:t']], ['op', [decoder, 'group:output:op']],
    ['dest', [decoder, 'group:output:dest']], ['src', [decoder, 'group:output:src']], ['inc', [incrementer, 'group:output:n']],
    ['memory', [mem, 'group:output:d']], ['PC+1', [pcNext, 'group:output:q']], ['PC', [pc, 'group:output:q']]]);
  for (const name of names.values()) if (WHOLE.has(name.groupName) && !uses.has(name)) uses.set(name, false);
  const inside = new Map();
  let inputs = 0;
  let outputs = 0;
  for (const name of names.values()) {
    if (!uses.has(name)) continue;
    const output = uses.get(name);
    const group = name.groupName === undefined ? {} : { groupName: name.groupName, groupIndex: name.groupIndex };
    inside.set(keyOf(name.endpoint), micro.port(name.name, output ? 'output' : 'input',
      output ? 220 * 27 : 0, 60 * (output ? outputs++ : inputs++), group));
    name.port = micro.data.ports.at(-1).id; // by id: a decoder line and a control line may share a name
  }
  const at = (endpoint) => inside.get(keyOf(endpoint));

  const gate = (label, x, y, load, source, target) => {
    const id = micro.component('custom', label, x, y, { customId: RW1 });
    micro.wire(at(VM), [id, 'port-0']);
    micro.wire(load, [id, 'port-1']);
    micro.wire(source, [id, 'port-3']);
    if (target) micro.wire([id, 'port-2'], target);
    return id;
  };
  // inside: one column per row of the microcode, in two bands
  const height = Math.max(...MICROCODE.map(([, condition, operations]) => conditionsOf(condition).length + operations.length));
  const PER_BAND = Math.ceil(MICROCODE.length / 2);
  MICROCODE.forEach(([k, condition, operations], column) => {
    const x = 300 + 220 * (column % PER_BAND);
    let y = Math.floor(column / PER_BAND) * (160 * height + 140);
    let load = at(step(k));
    let label = `t${k}`;
    for (const name of conditionsOf(condition)) {
      label += ` and ${name}`;
      const enable = gate(label, x, y, load, at(line(name)), null);
      load = [enable, 'port-2'];
      y += 160;
    }
    const targets = new Set();
    for (const [source, target] of operations) {
      if (targets.has(target)) throw new Error(`t${k}: ${target} is driven twice`);
      targets.add(target);
      gate(`t${k}: ${target}`, x, y, load, at(source === 'v+' ? VP : source), at(T[target]));
      y += 160;
    }
  });
  definitions.push(micro.data);
  const microcode = component('custom', 'microcode', X0, CONTROL_Y, { customId: micro.data.id });
  for (const [groupName, outside] of WHOLE) {
    const members = [...names.values()].filter((name) => name.groupName === groupName);
    const direction = uses.get(members[0]) ? 'output' : 'input';
    if (membersOf(outside).length !== members.length) throw new Error(`the microcode group ${groupName} does not match ${outside.join(' ')}`);
    wire(outside, [microcode, `group:${direction}:${groupName}`]);
  }
  for (const name of names.values()) {
    if (uses.has(name) && !WHOLE.has(name.groupName)) wire(name.endpoint, [microcode, name.port]);
  }

  // ------------------------------------------------------------ control unit
  // The steps lib, the HALT relay, the decoder, the ALU function, the flags and the microcode go into
  // one composite component, "control unit". Every wire between one of them and the rest of the
  // circuit goes through a terminal of the unit, named below (in terminal order); a group wire stays
  // one wire, to a group terminal.
  const INPUTS = [
    [VM, 'v-'], [VP, 'v+'], [[CLOCK, 'right'], 'clock'], [[mem, 'group:output:d'], 'memory'],
    [[incrementer, 'group:output:n'], 'inc'], [C_IS_ZERO, 'C = 0'], [[ALU, 'port-4'], 'alu carry out'],
  ];
  const OUTPUTS = [
    [[pc, 'group:output:q'], 'PC'], [T['reset PC'], 'reset PC'], [T['memory -> bus'], 'memory -> bus'],
    ...REGISTERS.map((r, k) => [T[`reset ${r}`], `reset ${r}`, 'reset', k]),
    ...REGISTERS.map((r, k) => [T[`${r} <-> bus`], `${r} <-> bus`, 'bus', k]),
    [T['a -> alu'], 'a -> alu'], [T['b -> alu'], 'b -> alu'], [T['alu -> bus'], 'alu -> bus'],
    [[ALU, 'group:input:s'], 's'], [[ALU, 'port-3'], 'm'], [[ALU, 'port-2'], 'carry in'],
    [[LAMPS, 'group:input:bus'], 't'],
  ];
  const UNIT = [steps, halt, clockGate, toIr, ir, pcNext, decoder, fn, carryReg, carryOut, zeroReg, microcode];
  unitId = encapsulate('cpu-control', 'control unit', UNIT, INPUTS, OUTPUTS, X0, MUX_Y + 20);
  // inside: the steps and the HALT relay, then the decoder, the ALU function and the flags, then the microcode
  const unit = definitions.find((definition) => definition.id === 'cpu-control');
  const stack = (ids, x) => ids.reduce((y, id) => {
    const item = unit.components.find((entry) => entry.id === id);
    Object.assign(item, { x, y });
    return y + heightOf(item) + 60;
  }, 0);
  stack([steps, halt, clockGate, toIr, ir, pcNext], 300);
  stack([decoder, fn, carryReg, carryOut, zeroReg], 560);
  stack([microcode], 820);

  // ---------------------------------------------------------- program counter
  // The PC and its incrementer: the control unit writes the PC (PC [5], reset PC) and reads PC + 1
  // (inc [5]); the memory reads the address (a [5]).
  const programCounter = encapsulate('cpu-program-counter', 'program counter', [pc, incrementer],
    [[VM, 'v-'], [VP, 'v+'], [[unitId, 'group:output:PC'], 'PC'], [[unitId, outputOf('reset PC')], 'reset PC']],
    [[[mem, 'group:input:a'], 'a'], [[unitId, 'group:input:inc'], 'inc']], PC_X, MUX_Y + 20);
  const counter = definitions.find((definition) => definition.id === 'cpu-program-counter');
  for (const [id, y] of [[pc, 0], [incrementer, 220]]) Object.assign(counter.components.find((item) => item.id === id), { x: 300, y });

  // ------------------------------------------------------------------ display
  // The display of C (the double dabble and the 7-segment decoders) is drawn by hand: it goes into the
  // component "display C" once, with ids that do not start with "cpu-", so it stays when this script
  // runs again. The 7-segment digits stay outside, on its outputs hundreds, tens and units.
  const dabble = components.find((item) => definitionOf(item)?.name === 'dobledabble-255');
  const isDigit = (id) => components.find((item) => item.id === id)?.customId === 'relay-seven-segment';
  if (dabble) {
    const parts = new Set([dabble.id]);
    for (let grown = true; grown;) {
      grown = false;
      for (const entry of wires) {
        for (const [a, b] of [[entry.from.id, entry.to.id], [entry.to.id, entry.from.id]]) {
          if (parts.has(a) && !parts.has(b) && b !== BATTERY && b !== REG.c && !isDigit(b)) { parts.add(b); grown = true; }
        }
      }
    }
    const before = new Set(wires.map((entry) => entry.id));
    // the digits, left to right: hundreds, tens, units
    const digits = wires.flatMap((entry) => [[entry.from, entry.to], [entry.to, entry.from]])
      .filter(([a, b]) => parts.has(a.id) && isDigit(b.id) && b.side === 'group:input:seg')
      .map(([, b]) => components.find((item) => item.id === b.id))
      .sort((a, b) => a.x - b.x);
    if (digits.length !== 3) throw new Error(`the display of C has ${digits.length} digits, not 3`);
    const display = encapsulate('display-c', 'display C', [...parts],
      [[VM, 'v-'], [VP, 'v+'], [[REG.c, 'group:output:data'], 'C']],
      ['hundreds', 'tens', 'units'].map((name, k) => [[digits[k].id, 'group:input:seg'], name]), 100, 940);
    components.find((item) => item.id === display).id = 'c-display';
    let n = 0;
    for (const entry of wires) {
      if (before.has(entry.id)) continue;
      entry.id = `w-display-${++n}`;
      for (const end of [entry.from, entry.to]) if (end.id === display) end.id = 'c-display';
    }
    const inner = definitions.find((definition) => definition.id === 'display-c').components.filter((item) => parts.has(item.id));
    const left = Math.min(...inner.map((item) => item.x));
    const top = Math.min(...inner.map((item) => item.y));
    for (const item of inner) Object.assign(item, { x: item.x - left + 300, y: item.y - top });
    // the output markers right of the parts
    const right = Math.max(...inner.map((item) => item.x)) + 176 + 150;
    const grouped = definitions.find((definition) => definition.id === 'display-c');
    for (const entry of grouped.ports.filter((item) => item.direction === 'output')) markerOf(grouped, entry).x = right;
    // in the order a later run keeps them: before everything generated
    const ahead = (list, kept) => {
      const moved = list.filter(kept);
      const rest = list.filter((item) => !kept(item));
      const at = rest.findIndex((item) => item.id.startsWith('cpu-'));
      list.splice(0, list.length, ...rest.slice(0, at < 0 ? rest.length : at), ...moved, ...(at < 0 ? [] : rest.slice(at)));
    };
    ahead(components, (item) => item.id === 'c-display');
    ahead(wires, (entry) => entry.id.startsWith('w-display-'));
    ahead(definitions, (definition) => definition.id === 'display-c');
  }

  return { ...circuit, components, wires, definitions };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = args.indexOf('--memory');
  const memory = option >= 0 ? Number(args.splice(option, 2)[1]) : MEMORY_BYTES;
  const [input, output = input] = args;
  if (!input) {
    console.error('usage: node tools/build-cpu.mjs <circuit.json> [output.json]');
    process.exit(2);
  }
  const circuit = build(JSON.parse(readFileSync(input, 'utf8')), { memory });
  writeFileSync(output, JSON.stringify(circuit, null, 2) + '\n');
  console.log(`wrote ${output}: ${circuit.components.length} components, ${circuit.wires.length} wires`);
}
