#!/usr/bin/env node
// Assembler for the "soma completa" relay circuit.
//
// Compiles a small program into the circuit's control wiring: every micro-operation
// becomes a "rw control 1 bit" relay whose coil is driven by one step line (t0..t17)
// of the steps lib and whose contact powers one control signal of the datapath.
// Constants are "rw control 8 bit" blocks that put a fixed value on the bus.
//
// Usage: node tools/asm.mjs <program.asm> <circuit.json> [output.json]
//
// Everything the assembler generates has an id starting with "p-" (components)
// or "pw-" (wires) and is replaced on every run; the rest of the circuit is kept.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const RW1 = '46c4c93f-1246-4e9a-9747-650ac1dbb754'; // rw control 1 bit
const RW8 = '24bff86c-b48f-4f26-812e-a269079639c4'; // rw control 8 bit
const BATTERY = 'c-939';
const STEPS = 'c-2110';
const BUS = 'c-1152';
const STEP_COUNT = 18;
const FIRST_STEP = 2; // first bus step; t0 resets A, B and C

// Control signals of the datapath: where a buffered step line is connected.
const SIGNALS = {
  'reset a': { id: 'c-1099', side: 'port-0' },
  'reset b': { id: 'c-1101', side: 'port-0' },
  'reset c': { id: 'c-1139', side: 'port-0' },
  'a<->bus': { id: 'c-1168', side: 'port-1' },
  'b<->bus': { id: 'c-1169', side: 'port-1' },
  'c<->bus': { id: 'c-1142', side: 'port-1' },
  'a->alu': { id: 'c-1097', side: 'port-1' },
  'b->alu': { id: 'c-1102', side: 'port-1' },
  'alu->bus': { id: 'c-1161', side: 'port-1' },
  '~s0': { id: 'c-1119', side: 'input-port-0' },
  '~s1': { id: 'c-1119', side: 'input-port-1' },
  's2': { id: 'c-1119', side: 'input-port-2' },
  's3': { id: 'c-1119', side: 'input-port-3' },
  'halt': { id: 'c-4004', side: 'A1' },
};

// ALU select lines that must be on for each operation (74181 encoding, ~s0/~s1 inverted).
const ALU_OPS = {
  add: ['~s1', 's3'], // S = 1001, M = 0: A plus B
};

const REGISTERS = ['a', 'b'];

function parseNumber(text, line) {
  const value = /^0x[0-9a-f]+$/i.test(text) ? parseInt(text, 16)
    : /^0b[01]+$/i.test(text) ? parseInt(text.slice(2), 2)
    : /^\d+$/.test(text) ? parseInt(text, 10) : NaN;
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new Error(`line ${line}: "${text}" is not a value between 0 and 255`);
  }
  return value;
}

export function parse(source) {
  const program = [];
  source.split('\n').forEach((raw, index) => {
    const line = index + 1;
    const text = raw.replace(/[;#].*$/, '').trim().toLowerCase();
    if (!text) return;
    const [op, ...rest] = text.split(/\s+/);
    const args = rest.join(' ').split(',').map((arg) => arg.trim()).filter(Boolean);
    if (program.at(-1)?.op === 'halt') throw new Error(`line ${line}: instruction after halt`);
    if (op === 'load') {
      if (args.length !== 2 || !REGISTERS.includes(args[0])) {
        throw new Error(`line ${line}: expected "load a, <value>" or "load b, <value>"`);
      }
      program.push({ op, register: args[0], value: parseNumber(args[1], line), line });
    } else if (op in ALU_OPS || op === 'halt') {
      if (args.length) throw new Error(`line ${line}: "${op}" takes no operands`);
      program.push({ op, line });
    } else {
      throw new Error(`line ${line}: unknown instruction "${op}"`);
    }
  });
  if (program.at(-1)?.op !== 'halt') program.push({ op: 'halt', line: 0 });
  return program;
}

// Turns the program into micro-operations: [{ step, signals, constant? }].
//
// Every instruction takes two steps:
//   prep (odd step):  operations that do not touch the bus (clear the destination,
//                     connect A/B to the ALU, set S); it also gives the bus a step to
//                     empty, because the registers latch any 1 they see on it.
//   bus  (even step): the transfer over the bus.
// halt goes on an even step: those are the steps the steps lib drives while the clock
// is off, so cutting the clock there does not advance it (on an odd step it would move
// one step on, and from t17 back to t0, which clears the registers).
export function microcode(program) {
  const steps = [];
  let step = FIRST_STEP - 1;
  for (const instruction of program) {
    if (instruction.op === 'halt') {
      steps.push({ step: step % 2 ? step + 1 : step, signals: ['halt'], instruction });
      break;
    }
    if (instruction.op === 'load') {
      const r = instruction.register;
      steps.push({ step, signals: [`reset ${r}`], instruction });
      steps.push({ step: step + 1, signals: [`${r}<->bus`], constant: instruction.value, instruction });
    } else {
      const select = ALU_OPS[instruction.op];
      steps.push({ step, signals: ['reset c', 'a->alu', 'b->alu', ...select], instruction });
      steps.push({ step: step + 1, signals: ['a->alu', 'b->alu', ...select, 'alu->bus', 'c<->bus'], instruction });
    }
    step += 2;
  }
  const last = steps.at(-1).step;
  if (last >= STEP_COUNT) {
    throw new Error(`program needs t${last}, but the steps lib only has t0..t${STEP_COUNT - 1}`);
  }
  return steps;
}

export function assemble(circuit, source) {
  const program = parse(source);
  const micro = microcode(program);
  const components = circuit.components.filter((item) => !item.id.startsWith('p-'));
  const wires = circuit.wires.filter((wire) =>
    !wire.id.startsWith('pw-') && !wire.from.id.startsWith('p-') && !wire.to.id.startsWith('p-'));
  for (const id of [BATTERY, STEPS, BUS, ...Object.values(SIGNALS).map((signal) => signal.id)]) {
    if (!components.some((item) => item.id === id)) throw new Error(`circuit has no component ${id}`);
  }
  let next = 5000;
  const component = (customId, x, y, label) => {
    const id = `p-${next++}`;
    components.push({ id, type: 'custom', x, y, label, on: false, energized: false, rotation: 0, customId });
    return id;
  };
  const wire = (from, fromSide, to, toSide) => {
    wires.push({ id: `pw-${next++}`, from: { id: from, side: fromSide }, to: { id: to, side: toSide }, energized: false });
  };
  const stepPort = (step) => `port-${step + 4}`; // steps lib: port-4 is t[0]

  micro.forEach(({ step, signals, constant }, column) => {
    const x = 1560 + column * 220;
    let y = 720;
    if (constant !== undefined) {
      const id = component(RW8, x, y, `t${step}: ${constant} -> bus`);
      wire(id, 'port-0', BATTERY, 'left');
      wire(STEPS, stepPort(step), id, 'port-1');
      for (let bit = 0; bit < 8; bit++) {
        if (constant & (1 << bit)) wire(BATTERY, 'right', id, `port-${bit + 3}`); // a0..a7 = port-3..10
      }
      wire(id, 'group:output:b', BUS, 'group:input:bus');
      y += 340;
    }
    for (const name of signals) {
      const target = SIGNALS[name];
      const id = component(RW1, x, y, `t${step}: ${name}`);
      wire(id, 'port-0', BATTERY, 'left');
      wire(STEPS, stepPort(step), id, 'port-1');
      wire(BATTERY, 'right', id, 'port-3');
      wire(id, 'port-2', target.id, target.side);
      y += 140;
    }
  });
  return { circuit: { ...circuit, components, wires }, micro };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [programPath, circuitPath, outputPath = circuitPath] = process.argv.slice(2);
  if (!programPath || !circuitPath) {
    console.error('usage: node tools/asm.mjs <program.asm> <circuit.json> [output.json]');
    process.exit(2);
  }
  try {
    const { circuit, micro } = assemble(JSON.parse(readFileSync(circuitPath, 'utf8')), readFileSync(programPath, 'utf8'));
    writeFileSync(outputPath, JSON.stringify(circuit, null, 2) + '\n');
    for (const { step, signals, constant } of micro) {
      console.log(`t${step}: ${constant !== undefined ? `${constant} -> bus, ` : ''}${signals.join(', ')}`);
    }
    console.log(`wrote ${outputPath}`);
  } catch (error) {
    console.error(`asm: ${error.message}`);
    process.exit(1);
  }
}
