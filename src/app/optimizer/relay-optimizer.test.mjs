import test from "node:test";
import assert from "node:assert/strict";
import {
  optimizeRelayCircuit,
  validateRelayCircuit,
  maskFromColumn,
  maskFromOutput,
  formatSolution
} from "./relay-optimizer.mjs";

// The full adder table: inputs a, b, c; outputs cout, sum.
const labels = ["a", "b", "c"];
const outLabels = ["cout", "sum"];
const data = Array.from({ length: 8 }, (_, row) => {
  const [a, b, c] = [(row >> 2) & 1, (row >> 1) & 1, row & 1];
  return { i: [a, b, c], o: [(a & b) | (c & (a ^ b)), a ^ b ^ c] };
});

test("full-adder truth table masks match expected values", () => {
  assert.equal(maskFromOutput(data, 0), 232);
  assert.equal(maskFromOutput(data, 1), 150);
});

test("preserves masks and circuit results across the 32-row boundary", () => {
  for (const length of [32, 33, 256]) {
    const table = Array.from({ length }, (_, row) => {
      const a = (row >> 1) & 1;
      const b = row & 1;
      return { i: [a, b], o: [a & b, a & (1 - b)] };
    });
    const expectedInput = table.reduce((mask, row, index) =>
      mask | (BigInt(row.i[0]) << BigInt(index)), 0n);
    const expectedOutput = table.reduce((mask, row, index) =>
      mask | (BigInt(row.o[0]) << BigInt(index)), 0n);
    assert.equal(BigInt(maskFromColumn(table, 0)), expectedInput);
    assert.equal(BigInt(maskFromOutput(table, 0)), expectedOutput);
    assert.equal(typeof maskFromOutput(table, 0), length <= 32 ? "number" : "bigint");

    const result = optimizeRelayCircuit({ data: table, labels: ["a", "b"], outputLabels: ["and", "andNot"] });
    assert.equal(result.found, true);
    assert.equal(result.optimal, true);
    assert.equal(result.circuit.relayCount, 1);
    assert.equal(validateRelayCircuit(table, result.circuit).valid, true);
    const formatted = formatSolution(result, table, ["a", "b"], ["and", "andNot"]);
    assert.ok(formatted.includes(`and = ${result.circuit.signalNames[String(expectedOutput)]}`));
    if (length === 33) {
      const operations = result.circuit.operations.map(op => ({ ...op, c: Number(op.c) }));
      const validation = validateRelayCircuit(table, { ...result.circuit, operations });
      assert.equal(validation.valid, false);
      assert.match(validation.errors[0], /mask type does not match/);
    }
  }
});

test("performs exact five-relay lookahead with wide masks", () => {
  const table = Array.from({ length: 40 }, (_, row) => data[row % data.length]);
  const result = optimizeRelayCircuit({ data: table, labels, outputLabels: outLabels });
  assert.equal(result.found, true);
  assert.equal(result.optimal, true);
  assert.equal(result.circuit.relayCount, 5);
  assert.equal(validateRelayCircuit(table, result.circuit).valid, true);
});

test("finds a validated five-relay circuit and proves no solution through four", () => {
  // maxRelays=5 uses a complete search through all states of depth 3,
  // verifies every possible four-relay successor, then completes at depth 5.
  const result = optimizeRelayCircuit({
    data, labels, outputLabels: outLabels,
    strictDistinctPorts: true
  });
  assert.equal(result.found, true);
  assert.equal(result.optimal, true);
  assert.equal(result.circuit.relayCount, 5);
  const validation = validateRelayCircuit(data, result.circuit);
  assert.equal(validation.valid, true, validation.errors.join("\n"));
  const formatted = formatSolution(result, data, labels, outLabels);
  assert.match(formatted, /R1 \[SPLIT\]\n\s+o---- NO -> R1_NO\n\s+b -> COM ----o\n\s+\\---------o---- NC -> R1_NC\n\s+:\n\s+coil <- c/);
  assert.match(formatted, /R2 \[MUX\]\n\s+NO <- R1_NC ----o\n\s+o---- COM -> R2_COM\n\s+NC <- c ----o---------\/\n\s+:\n\s+coil <- b/);
});

test("reports a bounded failure for the expanded multi-output table", () => {
  const inputs = [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 1]];
  const table = inputs.map((i, row) => ({
    i,
    o: Array.from({ length: 15 }, (_, index) => (((index + 1) * 2) >>> row) & 1)
  }));
  const result = optimizeRelayCircuit({ data: table, maxRelays: 5 });
  assert.equal(result.found, false);
  assert.equal(result.optimal, true);
});

test("finds a four-relay solution when the last relay produces two outputs", () => {
  const inputs = [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 1]];
  const table = inputs.map((i, row) => ({
    i, o: [2, 12, 14, 26].map(mask => (mask >>> row) & 1)
  }));
  const result = optimizeRelayCircuit({ data: table, maxRelays: 5 });
  assert.equal(result.found, true);
  assert.equal(result.optimal, true);
  assert.equal(result.circuit.relayCount, 4);
  const priorSignals = new Set([0, 31, 18, 20, 24]);
  for (const op of result.circuit.operations.slice(0, -1)) {
    if (op.kind === "split") {
      priorSignals.add(op.nc);
      priorSignals.add(op.no);
    } else {
      priorSignals.add(op.out);
    }
  }
  const missing = [2, 12, 14, 26].filter(mask => !priorSignals.has(mask));
  assert.deepEqual(missing, [2, 12]);
  const last = result.circuit.operations.at(-1);
  assert.equal(last.kind, "split");
  assert.deepEqual([last.nc, last.no].sort((a, b) => a - b), missing);
  assert.equal(validateRelayCircuit(table, result.circuit).valid, true);
});

test("continues after the five-relay lookahead when no limit is supplied", () => {
  const inputs = [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 1]];
  const table = inputs.map((i, row) => ({ i, o: [row === 0 ? 1 : 0] }));
  const result = optimizeRelayCircuit({ data: table, maxStates: 400 });
  assert.equal(result.found, false);
  assert.equal(result.optimal, false);
  assert.match(result.reason, /Limit of 400 states reached/);
});

test("does not claim a solution under a four-relay budget", () => {
  const result = optimizeRelayCircuit({
    data, labels, outputLabels: outLabels,
    maxRelays: 4,
    strictDistinctPorts: true
  });
  assert.equal(result.found, false);
  assert.equal(result.optimal, true);
  assert.match(formatSolution(result, data), /Exhaustive search: yes/);
});

test("reports invalid inputs and interrupted searches in English", () => {
  assert.throws(() => optimizeRelayCircuit({ data: [] }), /data must contain at least one row/);
  assert.throws(() => optimizeRelayCircuit({ data, maxHeapBytes: 0 }), /maxHeapBytes must be a positive safe integer/);
  assert.deepEqual(validateRelayCircuit(data, null).errors, ["Circuit has no operations."]);
  const result = optimizeRelayCircuit({ data, labels, maxRelays: 6, maxStates: 1000 });
  assert.equal(result.found, false);
  assert.equal(result.optimal, false);
  assert.match(formatSolution(result, data), /Limit of 1,000 states reached/);
  assert.match(formatSolution(result, data), /Exhaustive search: no/);
});

test("reports heap-limited searches without claiming optimality", () => {
  const result = optimizeRelayCircuit({ data, labels, maxHeapBytes: 1 });
  assert.equal(result.found, false);
  assert.equal(result.optimal, false);
  assert.match(result.reason, /Heap usage reached the 1-byte safety limit/);
});

test("uses true as a relay input when synthesizing a non-constant function", () => {
  const data = [
    { i: [0, 0], o: [1] },
    { i: [0, 1], o: [0] },
    { i: [1, 0], o: [1] },
    { i: [1, 1], o: [1] }
  ];
  for (const result of [
    optimizeRelayCircuit({ data, maxRelays: 1 })
  ]) {
    assert.equal(result.found, true);
    assert.equal(result.circuit.relayCount, 1);
    assert.equal(validateRelayCircuit(data, result.circuit).valid, true);
  }
});

test("constant false and true outputs are available without relays", () => {
  const constants = [
    { i: [0], o: [1, 0] },
    { i: [1], o: [1, 0] }
  ];
  for (const result of [
    optimizeRelayCircuit({ data: constants, maxRelays: 0 })
  ]) {
    assert.equal(result.found, true);
    assert.equal(result.circuit.relayCount, 0);
    assert.equal(result.circuit.outputLines[0], "Y0 = true");
    assert.equal(result.circuit.outputLines[1], "Y1 = false");
    assert.equal(validateRelayCircuit(constants, result.circuit).valid, true);
  }
});

test("also finds five relays when signal fan-out across selector/contact roles is allowed", () => {
  const result = optimizeRelayCircuit({
    data, labels, outputLabels: outLabels,
    maxRelays: 5,
    strictDistinctPorts: false
  });
  assert.equal(result.found, true);
  assert.equal(result.optimal, true);
  assert.equal(result.circuit.relayCount, 5);
  assert.equal(validateRelayCircuit(data, result.circuit).valid, true);
});

test("exact searches apply per-output coil restrictions to shared circuits", () => {
  const table = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, c0]) => ({
    i: [a, c0], o: [a ^ c0, a & c0]
  }));
  const forbiddenCoilInputs = [{ 1: [1] }];
  const options = { data: table, forbiddenCoilInputs, maxRelays: 2, timeoutMs: 15000 };
  for (const result of [optimizeRelayCircuit(options)]) {
    assert.equal(result.found, true, result.reason);
    assert.equal(result.optimal, true);
    assert.equal(result.circuit.relayCount, 2);
    const validation = validateRelayCircuit(table, result.circuit, { forbiddenCoilInputs });
    assert.equal(validation.valid, true, validation.errors.join("\n"));
    assert.ok(result.circuit.operations.some(op => op.sources.c === "i1"));
    assert.match(formatSolution(result, table), /Minimum proven within the search space: YES/);
  }

  const impossible = [{ 0: [1] }];
  for (const result of [
    optimizeRelayCircuit({ data: table, forbiddenCoilInputs: impossible, maxRelays: 2 })
  ]) {
    assert.equal(result.found, false);
    assert.equal(result.optimal, true);
  }
});

test("constrained searches distinguish equal masks with different input origins", () => {
  const table = [
    { i: [0, 0], o: [1] },
    { i: [1, 1], o: [0] }
  ];
  const forbiddenCoilInputs = [{ 0: [0] }];
  const options = { data: table, forbiddenCoilInputs, maxRelays: 1 };
  for (const result of [optimizeRelayCircuit(options)]) {
    assert.equal(result.found, true, result.reason);
    assert.equal(result.circuit.operations[0].sources.c, "i1");
    assert.equal(validateRelayCircuit(table, result.circuit, { forbiddenCoilInputs }).valid, true);
    const op = result.circuit.operations[0];
    const invalid = {
      ...result.circuit,
      operations: [{ ...op, sources: { ...op.sources, c: "i0" } }]
    };
    const validation = validateRelayCircuit(table, invalid, { forbiddenCoilInputs });
    assert.equal(validation.valid, false);
    assert.match(validation.errors.join(" "), /coil restriction violated/);
  }
});

test("restriction validation tracks derived coil signals and requires wiring references", () => {
  const table = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, c0]) => ({
    i: [a, c0], o: [c0 & (1 - a)]
  }));
  const circuit = {
    operations: [
      { kind: "split", c: 12, f: 10, nc: 2, no: 8, sources: { c: "i0", f: "i1" } },
      { kind: "mux", c: 2, nc: 0, no: 15, out: 2, sources: { c: "r0nc", nc: "zero", no: "one" } }
    ],
    outputSources: ["r1out"]
  };
  const forbiddenCoilInputs = [{ 0: [1] }];
  const validation = validateRelayCircuit(table, circuit, { forbiddenCoilInputs });
  assert.equal(validation.valid, false);
  assert.match(validation.errors.join(" "), /coil restriction violated/);
  const noRefs = { operations: circuit.operations.map(({ sources, ...op }) => op) };
  assert.match(validateRelayCircuit(table, noRefs, { forbiddenCoilInputs }).errors.join(" "), /no source references/);
});

test("exact searches support distinct restrictions on different outputs and wide masks", () => {
  const table = Array.from({ length: 40 }, (_, row) => {
    const [a, b, c] = [(row >> 2) & 1, (row >> 1) & 1, row & 1];
    return { i: [a, b, c], o: [a & b, b & c] };
  });
  const forbiddenCoilInputs = [{ 0: [0] }, { 1: [2] }];
  const options = { data: table, forbiddenCoilInputs, maxRelays: 2, timeoutMs: 15000 };
  for (const result of [optimizeRelayCircuit(options)]) {
    assert.equal(result.found, true, result.reason);
    assert.equal(result.optimal, true);
    assert.equal(result.circuit.relayCount, 2);
    assert.equal(typeof result.circuit.operations[0].c, "bigint");
    const validation = validateRelayCircuit(table, result.circuit, { forbiddenCoilInputs });
    assert.equal(validation.valid, true, validation.errors.join("\n"));
  }
});

test("restricted searches preserve zero-relay results and interruption reporting", () => {
  const direct = [{ i: [0], o: [0] }, { i: [1], o: [1] }];
  const forbiddenCoilInputs = [{ 0: [0] }];
  const options = { data: direct, forbiddenCoilInputs, maxRelays: 0 };
  for (const result of [optimizeRelayCircuit(options)]) {
    assert.equal(result.found, true);
    assert.equal(result.circuit.relayCount, 0);
    assert.equal(validateRelayCircuit(direct, result.circuit, { forbiddenCoilInputs }).valid, true);
  }
  const table = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => ({ i: [a, b], o: [a ^ b] }));
  const stopped = optimizeRelayCircuit({ data: table, forbiddenCoilInputs: [{ 0: [0] }], maxStates: 1 });
  assert.equal(stopped.found, false);
  assert.equal(stopped.optimal, false);
  assert.match(stopped.reason, /states reached/);
});
