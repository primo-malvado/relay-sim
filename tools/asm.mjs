#!/usr/bin/env node
// Assembler for the "program-asm" relay computer.
//
// The program lives in the circuit's memory: n bytes (32 by default) of 8 switches, labelled "[n] b7" ...
// "[n] b0" for address n. This tool sets those switches from a source file; they can also be
// flipped by hand in the editor. Instructions take one or two bytes:
//
//   00000000            halt                  (an all-off byte is halt, and so is every address
//                                             past the memory: a final halt that does not fit is dropped.
//                                             A 32 byte memory has no such address: the 5 bit PC
//                                             goes from 31 back to 0)
//   0001000c            clc, sec              carry = c
//   001 n c z 00, t     jmp t, jc t, jnc t,   jump to t (an address or a label, in its own byte):
//                       jz t, jnz t           jmp always (n c z = 000), jc if carry (010), jnc if not
//                                             carry (110), jz if zero (001), jnz if not zero (101)
//   01 dd 0 ooo         add, sub, inc, dec,   C = ALU(A, B, carry), and also dd = C when dd is a, b
//                       and, or, xor, not     or d ("add" or "add c": only C; "add a": A and C);
//                       (each with an         carry = the ALU's carry out; zero = 1 when the result
//                       optional register)    is 0. ooo: the operation (m s3 s2 s1 s0 in the table)
//   10 dd 0000, n       load r, n             r = n           (dd: 00 a, 01 b, 10 c, 11 d)
//   11 dd ss 00         load r, s             r = s (copy a register)
//
// Usage: node tools/asm.mjs <program.asm> <circuit.json> [output.json]

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MEMORY_BYTES = 32; // default; assemble() uses the circuit's own memory size
const ADDRESSES = 32; // the PC has 5 bits
const REGISTERS = { a: 0b00, b: 0b01, c: 0b10, d: 0b11 };
// The operation code ooo selects a 74181 function (m s3 s2 s1 s0), decoded by relays in the circuit
// (tools/build-cpu.mjs): m = o2, s3 = o1, s2 = o0, s1 = o0 or (o1 and o2), s0 = o1 and not (o0 and o2).
// The carry in is the carry register.
const ALU_OPERATIONS = {
  inc: 0b000, // A + carry                 (sec first for A + 1)       s 0000, m 0
  sub: 0b001, // A - B - 1 + carry         (sec first for A - B; carry 0 = borrow)   0110, 0
  add: 0b010, // A + B + carry             (clc first for A + B)       1001, 0
  dec: 0b011, // A - 1 + carry             (clc first for A - 1)       1111, 0
  not: 0b100, // not A                                                 0000, 1
  xor: 0b101, // A xor B                                               0110, 1
  and: 0b110, // A and B                                               1011, 1
  or: 0b111,  // A or B                                                1110, 1
};
const CARRY_OPERATIONS = { clc: 0b00010000, sec: 0b00010001 };
const JUMPS = { jmp: 0b00100000, jc: 0b00101000, jnc: 0b00111000, jz: 0b00100100, jnz: 0b00110100 };

function parseNumber(text, line, max = 255) {
  const value = /^0x[0-9a-f]+$/i.test(text) ? parseInt(text, 16)
    : /^0b[01]+$/i.test(text) ? parseInt(text.slice(2), 2)
    : /^\d+$/.test(text) ? parseInt(text, 10) : NaN;
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new Error(`line ${line}: "${text}" is not a value between 0 and ${max}`);
  }
  return value;
}

const alu = (operation, destination) => 0b01000000 | (destination << 4) | operation;

// Returns [{ text, bytes }] in program order. A line may start with a label ("loop:"), which names
// the address of the next instruction.
export function parse(source, memoryBytes = MEMORY_BYTES) {
  const program = [];
  const labels = new Map();
  const jumps = [];
  let address = 0;
  source.split('\n').forEach((raw, index) => {
    const line = index + 1;
    let text = raw.replace(/[;#].*$/, '').trim().toLowerCase();
    const label = /^([a-z_][a-z0-9_]*)\s*:\s*/.exec(text);
    if (label) {
      if (labels.has(label[1])) throw new Error(`line ${line}: the label "${label[1]}" is already defined`);
      labels.set(label[1], address);
      text = text.slice(label[0].length);
    }
    if (!text) return;
    const before = program.length;
    const [op, ...rest] = text.split(/\s+/);
    const args = rest.join(' ').split(',').map((arg) => arg.trim()).filter(Boolean);
    const expect = (count, usage) => {
      if (args.length !== count && !(Array.isArray(count) && count.includes(args.length))) {
        throw new Error(`line ${line}: expected "${usage}"`);
      }
    };
    if (op === 'halt') {
      expect(0, 'halt');
      program.push({ text, bytes: [0] });
    } else if (op in JUMPS) {
      expect(1, `${op} <address or label>`);
      const instruction = { text, bytes: [JUMPS[op], 0] };
      jumps.push({ instruction, target: args[0], line });
      program.push(instruction);
    } else if (op in CARRY_OPERATIONS) {
      expect(0, op);
      program.push({ text, bytes: [CARRY_OPERATIONS[op]] });
    } else if (op in ALU_OPERATIONS) {
      expect([0, 1], `${op} [a|b|c|d]`);
      const destination = args[0] ?? 'c';
      if (!(destination in REGISTERS)) throw new Error(`line ${line}: "${destination}" is not a register (a, b, c or d)`);
      program.push({ text, bytes: [alu(ALU_OPERATIONS[op], REGISTERS[destination])] });
    } else if (op === 'load') {
      expect(2, 'load <a|b|c|d>, <value or register>');
      const [destination, source] = args;
      if (!(destination in REGISTERS)) throw new Error(`line ${line}: "${destination}" is not a register (a, b, c or d)`);
      if (source in REGISTERS) {
        if (source === destination) throw new Error(`line ${line}: "load ${destination}, ${source}" would clear ${destination}`);
        program.push({ text, bytes: [0b11000000 | (REGISTERS[destination] << 4) | (REGISTERS[source] << 2)] });
      } else {
        program.push({ text, bytes: [0b10000000 | (REGISTERS[destination] << 4), parseNumber(source, line)] });
      }
    } else {
      throw new Error(`line ${line}: unknown instruction "${op}"`);
    }
    for (const instruction of program.slice(before)) address += instruction.bytes.length;
  });
  for (const { instruction, target, line } of jumps) {
    const value = labels.has(target) ? labels.get(target) : /^[a-z_]/.test(target) ? null : parseNumber(target, line);
    if (value === null) throw new Error(`line ${line}: unknown label "${target}"`);
    if (value >= memoryBytes) throw new Error(`line ${line}: the memory has addresses 0..${memoryBytes - 1}, not ${value}`);
    instruction.bytes[1] = value;
  }
  const size = (list) => list.reduce((total, instruction) => total + instruction.bytes.length, 0);
  // reading past the end of the memory gives 0, which is halt: a final halt need not be stored
  if (memoryBytes < ADDRESSES && size(program) - 1 === memoryBytes && program.at(-1)?.bytes[0] === 0) program.pop();
  if (size(program) > memoryBytes) throw new Error(`the program takes ${size(program)} bytes; the memory holds ${memoryBytes}`);
  return program;
}

// Sets the memory switches; unused bytes become 0 (halt). The memory size is read from the circuit.
// The switches are in the circuit itself or, with tools/build-cpu.mjs, in the definition of its
// "memory" component (a project saved with its definitions apart, as public/program-asm.json is).
export function assemble(circuit, source) {
  const cellsOf = (list) => list.flatMap((item) => {
    const match = item.type === 'switch' && /^\[(\d+)\] b([0-7])$/.exec(item.label);
    return match ? [{ item, address: Number(match[1]), bit: Number(match[2]) }] : [];
  });
  const cells = [circuit.components, ...(circuit.definitions ?? []).map((definition) => definition.components)].flatMap(cellsOf);
  const memoryBytes = cells.length ? Math.max(...cells.map((cell) => cell.address)) + 1 : 0;
  const labels = new Set(cells.map((cell) => cell.item.label));
  if (!memoryBytes || labels.size !== cells.length || cells.length !== memoryBytes * 8) {
    throw new Error(`the circuit's memory switches "[n] b7".."[n] b0" are incomplete or repeated`);
  }
  const program = parse(source, memoryBytes);
  const bytes = program.flatMap((instruction) => instruction.bytes);
  while (bytes.length < memoryBytes) bytes.push(0);
  const byItem = new Map(cells.map((cell) => [cell.item, cell]));
  const set = (list) => list.map((item) => {
    const cell = byItem.get(item);
    return cell ? { ...item, on: Boolean(bytes[cell.address] & (1 << cell.bit)) } : item;
  });
  const definitions = circuit.definitions?.map((definition) => ({ ...definition, components: set(definition.components) }));
  return { circuit: { ...circuit, components: set(circuit.components), ...(definitions ? { definitions } : {}) }, program, bytes };
}

export function listing(program, bytes) {
  const lines = [];
  let address = 0;
  for (const instruction of program) {
    instruction.bytes.forEach((byte, k) => {
      lines.push(`[${String(address).padStart(2)}] ${byte.toString(2).padStart(8, '0')}  ${k === 0 ? instruction.text : ''}`.trimEnd());
      address++;
    });
  }
  for (; address < bytes.length; address++) lines.push(`[${String(address).padStart(2)}] 00000000  (halt)`);
  if (address < ADDRESSES) lines.push(`[${String(address).padStart(2)}] 00000000  (past the memory: halt)`);
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [programPath, circuitPath, outputPath = circuitPath] = process.argv.slice(2);
  if (!programPath || !circuitPath) {
    console.error('usage: node tools/asm.mjs <program.asm> <circuit.json> [output.json]');
    process.exit(2);
  }
  try {
    const { circuit, program, bytes } = assemble(JSON.parse(readFileSync(circuitPath, 'utf8')), readFileSync(programPath, 'utf8'));
    writeFileSync(outputPath, JSON.stringify(circuit, null, 2) + '\n');
    console.log(listing(program, bytes));
    console.log(`wrote ${outputPath}`);
  } catch (error) {
    console.error(`asm: ${error.message}`);
    process.exit(1);
  }
}
