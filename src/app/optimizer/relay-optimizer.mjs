/**
 * Exact relay-network search for truth tables.
 *
 * Relay types represented:
 *  - SPLIT: coil=c, COM=input=f, NC produces f & !c, NO produces f & c.
 *  - MUX:   coil=c, NC=input=nc, NO=input=no, COM produces c ? no : nc.
 *
 * Functions are encoded as truth-table masks: uint32 for up to 32 rows and
 * BigInt for larger tables. The search canonicalizes
 * states by the set of distinct functions available, which removes many
 * equivalent branches from the original recursive JSON-cloning search.
 */

// node:v8 is not available in browsers. Node reports its heap through process.memoryUsage() and
// Chrome through performance.memory; other browsers report nothing, so there maxStates is the limit.
function usedHeapBytes() {
  return globalThis.process?.memoryUsage?.().heapUsed ?? globalThis.performance?.memory?.usedJSHeapSize ?? 0;
}
import { normalizeCoilRestrictions } from "./coil-restrictions.mjs";

export function maskFromColumn(data, column) {
  if (data.length > 32) {
    let mask = 0n;
    for (let row = 0; row < data.length; row++) {
      if (data[row].i[column] === 1) mask |= 1n << BigInt(row);
    }
    return mask;
  }
  let mask = 0;
  for (let row = 0; row < data.length; row++) {
    if (data[row].i[column] === 1) {
      mask = (mask | ((1 << row) >>> 0)) >>> 0;
    }
  }
  return mask >>> 0;
}

export function maskFromOutput(data, outputIndex) {
  if (data.length > 32) {
    let mask = 0n;
    for (let row = 0; row < data.length; row++) {
      if (data[row].o[outputIndex] === 1) mask |= 1n << BigInt(row);
    }
    return mask;
  }
  let mask = 0;
  for (let row = 0; row < data.length; row++) {
    if (data[row].o[outputIndex] === 1) {
      mask = (mask | ((1 << row) >>> 0)) >>> 0;
    }
  }
  return mask >>> 0;
}

function uniqueSorted(values) {
  return [...new Set(values)].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}

function fullMaskForLength(length) {
  return length > 32
    ? (1n << BigInt(length)) - 1n
    : length === 32 ? 0xffffffff : ((2 ** length) - 1) >>> 0;
}

function stateKey(signals, signalIds) {
  let key = "";
  for (const signal of signals) {
    let id = signalIds.get(signal);
    if (id === undefined) {
      id = signalIds.size;
      signalIds.set(signal, id);
    }
    key += String.fromCharCode(Math.floor(id / 65536), id % 65536);
  }
  return key;
}

function hasAll(signals, targets) {
  const set = new Set(signals);
  return targets.every(target => set.has(target));
}

function addSorted(signals, additions) {
  // Signals are already sorted and there are at most two additions per relay.
  const result = signals.slice();
  for (const value of additions) {
    if (result.includes(value)) continue;
    let lo = 0;
    let hi = result.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (result[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    result.splice(lo, 0, value);
  }
  return result;
}

function muxMask(c, no, nc) {
  const mask = (c & no) | (~c & nc);
  return typeof mask === "bigint" ? mask : mask >>> 0;
}

function splitMasks(c, f) {
  const nc = f & ~c;
  const no = f & c;
  return typeof nc === "bigint" ? [nc, no] : [nc >>> 0, no >>> 0];
}

/** Create one candidate operation at a time. */
function* operationsFor(signals, fullMask, strictDistinctPorts) {
  const present = new Set(signals);
  const controls = signals.filter(c => c !== 0 && c !== 0n && c !== fullMask);

  // Relay oriented as a signal splitter: COM=f, coil=c, NC=f & !c, NO=f & c.
  for (const c of controls) {
    for (const f of signals) {
      if (f === 0 || f === 0n || f === c) continue;
      const [nc, no] = splitMasks(c, f);
      const additions = [];
      if (!present.has(nc)) additions.push(nc);
      if (!present.has(no) && !additions.includes(no)) additions.push(no);
      if (additions.length === 0) continue;
      yield {
        op: { kind: "split", c, f, nc, no },
        signals: addSorted(signals, additions)
      };
    }

    // Relay oriented as a 2:1 selector: COM = c ? no : nc.
    for (const no of signals) {
      for (const nc of signals) {
        if (no === nc) continue; // Otherwise the output is already available.
        // The original script avoids using the exact same signal in multiple
        // input roles. Keep that behavior by default; set false to allow the
        // same logical signal to fan out to coil and contact terminals.
        if (strictDistinctPorts && (no === c || nc === c)) continue;
        const out = muxMask(c, no, nc);
        if (present.has(out)) continue;
        yield {
          op: { kind: "mux", c, no, nc, out },
          signals: addSorted(signals, [out])
        };
      }
    }
  }
}

function findOperationProducingTargets(signals, targets, fullMask, strictDistinctPorts) {
  const controls = signals.filter(c => c !== 0 && c !== 0n && c !== fullMask);

  for (const c of controls) {
    for (const f of signals) {
      if (f === 0 || f === 0n || f === c) continue;
      const [nc, no] = splitMasks(c, f);
      if (targets.every(target => nc === target || no === target)) {
        return { kind: "split", c, f, nc, no };
      }
    }
    if (targets.length > 1) continue;
    for (const no of signals) {
      for (const nc of signals) {
        if (no === nc) continue;
        if (strictDistinctPorts && (no === c || nc === c)) continue;
        if (muxMask(c, no, nc) === targets[0]) {
          return { kind: "mux", c, no, nc, out: targets[0] };
        }
      }
    }
  }
  return null;
}


function searchFinalLayer({
  level, targetMasks, fullMask, strictDistinctPorts,
  outputLabels, labelByMask, expandedStates, candidateTransitions,
  allowOneRelayLookahead, heapLimit
}) {
  const targets = [...new Set(targetMasks)];
  let savedSolution = null;
  let checked = 0;
  let transitions = 0;
  const interruptedResult = () => ({
    interrupted: true,
    checked,
    transitions,
    expandedStates: expandedStates + checked,
    candidateTransitions: candidateTransitions + transitions
  });

  for (const state of level) {
    if (checked % 256 === 0 && usedHeapBytes() >= heapLimit) {
      return interruptedResult();
    }
    const signals = state.signals;
    const present = new Set(signals);
    const controls = signals.filter(c => c !== 0 && c !== 0n && c !== fullMask);
    checked++;

    const tryTargetCompletion = (op, outA, outB = null) => {
      const missingTargets = [];
      for (const target of targets) {
        if (present.has(target) || target === outA || target === outB) continue;
        missingTargets.push(target);
      }
      if (missingTargets.length === 0) {
        const circuit = stateToCircuit(state.ops.concat(op), labelByMask, targetMasks, outputLabels);
        return { found: true, optimal: true, circuit, depth: 4 };
      }
      if (missingTargets.length > 2 || !allowOneRelayLookahead || savedSolution) return null;
      const additions = [];
      if (!present.has(outA)) additions.push(outA);
      if (outB !== null && !present.has(outB) && !additions.includes(outB)) additions.push(outB);
      const extendedSignals = addSorted(signals, additions);
      const completion = findOperationProducingTargets(
        extendedSignals, missingTargets, fullMask, strictDistinctPorts
      );
      if (!completion) return null;
      const finalOps = state.ops.concat(op, completion);
      const circuit = stateToCircuit(finalOps, labelByMask, targetMasks, outputLabels);
      savedSolution = { found: true, optimal: true, circuit, depth: 5 };
      return null;
    };

    for (const c of controls) {
      // SPLIT candidates. On this final exact layer, avoid allocating a new
      // signal array for the vast majority of candidates that cannot help.
      for (const f of signals) {
        if (f === 0 || f === 0n || f === c) continue;
        const [nc, no] = splitMasks(c, f);
        const ncNew = !present.has(nc);
        const noNew = !present.has(no);
        if (!ncNew && !noNew) continue;
        transitions++;
        if (transitions % 4096 === 0 && usedHeapBytes() >= heapLimit) {
          return interruptedResult();
        }
        const op = { kind: "split", c, f, nc, no };
        const candidateGoal = tryTargetCompletion(op, nc, no);
        if (candidateGoal) {
          return {
            solution: candidateGoal,
            checked,
            transitions,
            expandedStates: expandedStates + checked,
            candidateTransitions: candidateTransitions + transitions
          };
        }
      }

      // MUX candidates.
      for (const no of signals) {
        for (const nc of signals) {
          if (no === nc) continue;
          if (strictDistinctPorts && (no === c || nc === c)) continue;
          const out = muxMask(c, no, nc);
          if (present.has(out)) continue;
          transitions++;
          if (transitions % 4096 === 0 && usedHeapBytes() >= heapLimit) {
            return interruptedResult();
          }
          const op = { kind: "mux", c, no, nc, out };
          const candidateGoal = tryTargetCompletion(op, out);
          if (candidateGoal) {
            return {
              solution: candidateGoal,
              checked,
              transitions,
              expandedStates: expandedStates + checked,
              candidateTransitions: candidateTransitions + transitions
            };
          }
        }
      }
    }
  }

  return {
    solution: savedSolution,
    checked,
    transitions,
    expandedStates: expandedStates + checked,
    candidateTransitions: candidateTransitions + transitions
  };
}

function makeInitialSignals(data, labels) {
  const masks = [];
  const labelByMask = new Map();
  const inputCount = data[0].i.length;
  for (let col = 0; col < inputCount; col++) {
    const mask = maskFromColumn(data, col);
    if (!labelByMask.has(mask)) labelByMask.set(mask, labels[col] ?? `I${col}`);
    masks.push(mask);
  }
  const zero = data.length > 32 ? 0n : 0;
  const full = fullMaskForLength(data.length);
  if (!labelByMask.has(zero)) labelByMask.set(zero, "false");
  if (!labelByMask.has(full)) labelByMask.set(full, "true");
  masks.push(zero, full);
  return { signals: uniqueSorted(masks), labelByMask };
}

function stateToCircuit(ops, initialLabelByMask, targetMasks, outputLabels) {
  const names = new Map(initialLabelByMask);
  const relayLines = [];
  const maskDescriptions = [];

  const signalName = mask => names.get(mask) ?? `signal_${mask.toString(16)}`;
  const addNameIfNew = (mask, name) => {
    if (!names.has(mask)) names.set(mask, name);
    return names.get(mask);
  };

  for (let index = 0; index < ops.length; index++) {
    const op = ops[index];
    const id = `R${index + 1}`;
    if (op.kind === "split") {
      const cLabel = signalName(op.c);
      const fLabel = signalName(op.f);
      const ncWasKnown = names.has(op.nc);
      const noWasKnown = names.has(op.no);
      const ncLabel = ncWasKnown ? signalName(op.nc) : `${id}_NC`;
      const noLabel = noWasKnown ? signalName(op.no) : `${id}_NO`;
      addNameIfNew(op.nc, ncLabel);
      addNameIfNew(op.no, noLabel);
      relayLines.push(
        `${id} [SPLIT]: coil <- ${cLabel}; COM <- ${fLabel}; ` +
        `NC -> ${ncLabel}${ncWasKnown ? " (function already available; terminal not needed)" : ""}; ` +
        `NO -> ${noLabel}${noWasKnown ? " (function already available; terminal not needed)" : ""}`
      );
    } else {
      const cLabel = signalName(op.c);
      const noLabel = signalName(op.no);
      const ncLabel = signalName(op.nc);
      const outWasKnown = names.has(op.out);
      const outLabel = addNameIfNew(op.out, `${id}_COM`);
      relayLines.push(
        `${id} [MUX]: coil <- ${cLabel}; NO <- ${noLabel}; ` +
        `NC <- ${ncLabel}; COM -> ${outLabel}${outWasKnown ? " (function already available)" : ""}`
      );
    }
  }

  for (let index = 0; index < targetMasks.length; index++) {
    maskDescriptions.push(`${outputLabels[index] ?? `Y${index}`} = ${signalName(targetMasks[index])}`);
  }

  return {
    relayCount: ops.length,
    operations: ops,
    relayLines,
    outputLines: maskDescriptions,
    signalNames: Object.fromEntries([...names.entries()].map(([mask, name]) => [String(mask), name]))
  };
}

function referencedCircuit(data, labels, outputLabels, operations, outputSources) {
  const sourceNames = Object.fromEntries(data[0].i.map((_, index) => [`i${index}`, labels[index] ?? `I${index}`]));
  sourceNames.zero = "false";
  sourceNames.one = "true";
  const signalNames = {};
  const relayLines = [];
  for (const [index, op] of operations.entries()) {
    const id = `R${index + 1}`;
    const name = source => sourceNames[source];
    if (op.kind === "split") {
      sourceNames[`r${index}nc`] = `${id}_NC`;
      sourceNames[`r${index}no`] = `${id}_NO`;
      relayLines.push(`${id} [SPLIT]: coil <- ${name(op.sources.c)}; COM <- ${name(op.sources.f)}; ` +
        `NC -> ${id}_NC; NO -> ${id}_NO`);
      signalNames[String(op.nc)] ??= `${id}_NC`;
      signalNames[String(op.no)] ??= `${id}_NO`;
    } else {
      sourceNames[`r${index}out`] = `${id}_COM`;
      relayLines.push(`${id} [MUX]: coil <- ${name(op.sources.c)}; NC <- ${name(op.sources.nc)}; ` +
        `NO <- ${name(op.sources.no)}; COM -> ${id}_COM`);
      signalNames[String(op.out)] ??= `${id}_COM`;
    }
  }
  for (let index = 0; index < data[0].i.length; index++) {
    signalNames[String(maskFromColumn(data, index))] = sourceNames[`i${index}`];
  }
  signalNames[String(data.length > 32 ? 0n : 0)] ??= "false";
  signalNames[String(fullMaskForLength(data.length))] ??= "true";
  return {
    relayCount: operations.length, operations, relayLines, sourceNames, outputSources,
    outputLines: outputSources.map((source, index) => `${outputLabels[index] ?? `Y${index}`} = ${sourceNames[source]}`),
    signalNames
  };
}

function validateData(data) {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("data must contain at least one row.");
  }
  const inputCount = data[0].i?.length;
  const outputCount = data[0].o?.length;
  if (!inputCount || !outputCount) throw new Error("Each row must have non-empty i and o arrays.");
  for (const [index, row] of data.entries()) {
    if (!Array.isArray(row.i) || row.i.length !== inputCount ||
        !Array.isArray(row.o) || row.o.length !== outputCount) {
      throw new Error(`Inconsistent dimensions in row ${index}.`);
    }
    if (![...row.i, ...row.o].every(v => v === 0 || v === 1)) {
      throw new Error(`Row ${index} contains values other than 0 and 1.`);
    }
  }
}

function referencedInputs(data) {
  const signals = data[0].i.map((_, index) => ({
    mask: maskFromColumn(data, index), dep: 1n << BigInt(index), coils: 0n, ref: `i${index}`
  }));
  signals.push({ mask: data.length > 32 ? 0n : 0, dep: 0n, coils: 0n, ref: "zero" });
  signals.push({ mask: fullMaskForLength(data.length), dep: 0n, coils: 0n, ref: "one" });
  return signals;
}

function restrictionMasks(forbiddenByOutput) {
  return forbiddenByOutput.map(inputs => [...inputs].reduce((mask, input) => mask | (1n << BigInt(input)), 0n));
}

function searchRestricted({ data, labels, outputLabels, maxRelays, maxStates, heapLimit, strictDistinctPorts, forbiddenByOutput }) {
  const initial = referencedInputs(data);
  const initialMasks = new Set(initial.map(signal => signal.mask));
  const targets = data[0].o.map((_, index) => maskFromOutput(data, index));
  const restrictions = restrictionMasks(forbiddenByOutput);
  // Equal truth masks can have different input origins and coil ancestry.
  const signalKey = signal => `${signal.mask}:${signal.dep}:${signal.coils}`;
  const key = signals => signals.map(signalKey).sort().join("|");
  const goal = signals => targets.map((target, index) =>
    signals.find(signal => signal.mask === target && (signal.coils & restrictions[index]) === 0n));
  const circuitFor = (ops, outputs) => referencedCircuit(data, labels, outputLabels, ops, outputs.map(signal => signal.ref));
  const initialGoal = goal(initial);
  const stats = { expandedStates: 0, uniqueStates: 1, candidateTransitions: 0, statsByDepth: [] };
  if (initialGoal.every(Boolean)) {
    const circuit = circuitFor([], initialGoal);
    return { found: true, optimal: true, circuit, solutions: [circuit], stats, maxRelays };
  }
  if (maxRelays === 0) {
    return { found: false, optimal: true, reason: "The outputs are not available without relays.", stats, maxRelays };
  }
  let level = [{ signals: initial, ops: [] }];
  const visited = new Set([key(initial)]);
  const zero = data.length > 32 ? 0n : 0;
  const full = fullMaskForLength(data.length);
  for (let depth = 0; maxRelays === undefined || depth < maxRelays; depth++) {
    const next = [];
    const depthStats = { depth, expanded: 0, generated: 0, candidateTransitions: 0, uniqueStates: visited.size };
    for (const state of level) {
      if (stats.expandedStates % 256 === 0 && usedHeapBytes() >= heapLimit) {
        return { found: false, optimal: false, reason: `Heap usage reached the ${heapLimit.toLocaleString("en-US")}-byte safety limit. The search was interrupted without proving the minimum.`, stats, maxRelays };
      }
      stats.expandedStates++;
      depthStats.expanded++;
      const present = new Set(state.signals.map(signalKey));
      for (const c of state.signals) {
        if (c.mask === zero || c.mask === full) continue;
        for (const f of state.signals) {
          if (f.mask === zero || f.mask === c.mask) continue;
          const [nc, no] = splitMasks(c.mask, f.mask);
          const dep = c.dep | f.dep;
          const coils = c.coils | f.coils | c.dep;
          const op = { kind: "split", c: c.mask, f: f.mask, nc, no, sources: { c: c.ref, f: f.ref } };
          const signals = [
            { mask: nc, dep, coils, ref: `r${depth}nc` },
            { mask: no, dep, coils, ref: `r${depth}no` }
          ];
          const result = addCandidate(op, signals);
          if (result) return result;
        }
        for (const no of state.signals) {
          for (const nc of state.signals) {
            if (no.mask === nc.mask || (strictDistinctPorts && (no.mask === c.mask || nc.mask === c.mask))) continue;
            const out = muxMask(c.mask, no.mask, nc.mask);
            const dep = c.dep | no.dep | nc.dep;
            const coils = c.coils | no.coils | nc.coils | c.dep;
            const op = { kind: "mux", c: c.mask, no: no.mask, nc: nc.mask, out, sources: { c: c.ref, no: no.ref, nc: nc.ref } };
            const result = addCandidate(op, [{ mask: out, dep, coils, ref: `r${depth}out` }]);
            if (result) return result;
          }
        }
      }
      function addCandidate(op, produced) {
        stats.candidateTransitions++;
        depthStats.candidateTransitions++;
        if (stats.candidateTransitions % 4096 === 0 && usedHeapBytes() >= heapLimit) {
          return { found: false, optimal: false, reason: `Heap usage reached the ${heapLimit.toLocaleString("en-US")}-byte safety limit. The search was interrupted without proving the minimum.`, stats, maxRelays };
        }
        const additions = produced.filter((signal, index) =>
          !initialMasks.has(signal.mask) &&
          !present.has(signalKey(signal)) &&
          produced.findIndex(other => signalKey(other) === signalKey(signal)) === index);
        if (!additions.length) return null;
        const signals = state.signals.concat(additions);
        const ops = state.ops.concat(op);
        const outputs = goal(signals);
        if (outputs.every(Boolean)) {
          const circuit = circuitFor(ops, outputs);
          const validation = validateRelayCircuit(data, circuit, { forbiddenCoilInputs: forbiddenByOutput.map((inputs, index) => ({ [index]: [...inputs] })) });
          if (!validation.valid) throw new Error(`Restricted search returned an invalid circuit: ${validation.errors.join(" ")}`);
          return { found: true, optimal: true, circuit, solutions: [circuit], stats, maxRelays };
        }
        if (maxRelays !== undefined && depth + 1 >= maxRelays) return null;
        const stateKey = key(signals);
        if (visited.has(stateKey)) return null;
        if (visited.size >= maxStates) {
          return { found: false, optimal: false, reason: `Limit of ${maxStates.toLocaleString("en-US")} states reached. The search was interrupted without proving the minimum.`, stats, maxRelays };
        }
        visited.add(stateKey);
        stats.uniqueStates = visited.size;
        depthStats.generated++;
        next.push({ signals, ops });
        return null;
      }
    }
    depthStats.uniqueStates = visited.size;
    stats.statsByDepth.push(depthStats);
    if (!next.length) break;
    level = next;
  }
  return {
    found: false, optimal: true,
    reason: maxRelays === undefined ? "No solution exists in this synthesis model." : `No solution was found with up to ${maxRelays} relays.`,
    stats, maxRelays
  };
}

/**
 * Finds the minimum relay count, optionally within a specified budget.
 *
 * At depth 3, the specialized search checks all 4-relay successors and
 * looks ahead for a final relay that produces the remaining targets.
 * If an unrestricted search needs more relays, breadth-first search continues.
 */
export function optimizeRelayCircuit({
  data,
  labels = [],
  outputLabels = [],
  maxRelays,
  maxStates = 2_000_000,
  maxHeapBytes = 512 * 1024 * 1024,
  strictDistinctPorts = true,
  forbiddenCoilInputs = [],
  restrictedOutputs
}) {
  validateData(data);
  const forbiddenByOutput = normalizeCoilRestrictions(data, forbiddenCoilInputs, restrictedOutputs);
  const outputCount = data[0].o.length;
  if (maxRelays !== undefined && (!Number.isInteger(maxRelays) || maxRelays < 0)) {
    throw new Error("maxRelays must be an integer >= 0.");
  }
  if (!Number.isSafeInteger(maxHeapBytes) || maxHeapBytes < 1) {
    throw new Error("maxHeapBytes must be a positive safe integer.");
  }

  const heapSizeLimit = globalThis.performance?.memory?.jsHeapSizeLimit ?? Infinity;
  const heapLimit = Math.min(maxHeapBytes, Math.floor(heapSizeLimit * 0.7));
  if (forbiddenByOutput.some(inputs => inputs.size > 0)) {
    return searchRestricted({ data, labels, outputLabels, maxRelays, maxStates, heapLimit, strictDistinctPorts, forbiddenByOutput });
  }
  const fullMask = fullMaskForLength(data.length);
  const { signals: initialSignals, labelByMask } = makeInitialSignals(data, labels);
  const targetMasks = Array.from({ length: outputCount }, (_, i) => maskFromOutput(data, i));
  const finalLabels = Array.from({ length: outputCount }, (_, i) => outputLabels[i] ?? `Y${i}`);
  const initialNode = { signals: initialSignals, ops: [] };
  if (hasAll(initialSignals, targetMasks)) {
    const circuit = stateToCircuit([], labelByMask, targetMasks, finalLabels);
    return { found: true, optimal: true, circuit, solutions: [circuit], stats: { expandedStates: 0, uniqueStates: 1, candidateTransitions: 0 }, maxRelays };
  }
  if (maxRelays === 0) {
    return { found: false, optimal: true, reason: "The outputs are not available without relays.", stats: { expandedStates: 0, uniqueStates: 1, candidateTransitions: 0 }, maxRelays };
  }

  let level = [initialNode];
  const signalIds = new Map();
  const visited = new Set([stateKey(initialSignals, signalIds)]);
  let expandedStates = 0;
  let candidateTransitions = 0;
  const statsByDepth = [];

  for (let depth = 0; maxRelays === undefined || depth < maxRelays; depth++) {
    let preliminaryExpanded = 0;
    let preliminaryTransitions = 0;
    if (depth === 3 && (maxRelays === 4 || maxRelays === 5 || maxRelays === undefined)) {
      const finalLayer = searchFinalLayer({
        level, targetMasks, fullMask, strictDistinctPorts,
        outputLabels: finalLabels, labelByMask, expandedStates, candidateTransitions,
        allowOneRelayLookahead: maxRelays !== 4,
        heapLimit
      });
      expandedStates = finalLayer.expandedStates;
      candidateTransitions = finalLayer.candidateTransitions;
      if (finalLayer.interrupted) {
        return {
          found: false,
          optimal: false,
          reason: `Heap usage reached the ${heapLimit.toLocaleString("en-US")}-byte safety limit. The search was interrupted without proving the minimum.`,
          stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
          maxRelays
        };
      }
      if (finalLayer.solution || maxRelays !== undefined) {
        statsByDepth.push({
          depth,
          expanded: finalLayer.checked,
          generated: 0,
          candidateTransitions: finalLayer.transitions,
          uniqueStates: visited.size
        });
        if (finalLayer.solution) {
          return {
            found: true,
            optimal: true,
            circuit: finalLayer.solution.circuit,
            solutions: [finalLayer.solution.circuit],
            stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
            maxRelays
          };
        }
        return {
          found: false,
          optimal: true,
          reason: `No solution exists with up to ${maxRelays} relays in this synthesis model.`,
          stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
          maxRelays
        };
      }
      preliminaryExpanded = finalLayer.checked;
      preliminaryTransitions = finalLayer.transitions;
    }

    const next = [];
    let expandedThisDepth = preliminaryExpanded;
    let generatedThisDepth = 0;
    const transitionsAtDepthStart = candidateTransitions - preliminaryTransitions;

    for (const state of level) {
      if (expandedStates % 256 === 0 && usedHeapBytes() >= heapLimit) {
        return {
          found: false,
          optimal: false,
          reason: `Heap usage reached the ${heapLimit.toLocaleString("en-US")}-byte safety limit. The search was interrupted without proving the minimum.`,
          stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
          maxRelays
        };
      }
      expandedStates++;
      expandedThisDepth++;
      for (const candidate of operationsFor(state.signals, fullMask, strictDistinctPorts)) {
        candidateTransitions++;
        const nextDepth = depth + 1;
        const nextOps = state.ops.concat(candidate.op);

        // A normal BFS goal is guaranteed minimum because all shorter layers
        // have already been fully exhausted.
        if (hasAll(candidate.signals, targetMasks)) {
          const circuit = stateToCircuit(nextOps, labelByMask, targetMasks, finalLabels);
          return {
            found: true,
            optimal: true,
            circuit,
            solutions: [circuit],
            stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
            maxRelays
          };
        }

        if (maxRelays !== undefined && nextDepth >= maxRelays) continue;
        const key = stateKey(candidate.signals, signalIds);
        if (visited.has(key)) continue;
        if (visited.size >= maxStates) {
          return {
            found: false,
            optimal: false,
            reason: `Limit of ${maxStates.toLocaleString("en-US")} states reached. The search was interrupted without proving the minimum.`,
            stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
            maxRelays
          };
        }
        if (visited.size % 256 === 0 && usedHeapBytes() >= heapLimit) {
          return {
            found: false,
            optimal: false,
            reason: `Heap usage reached the ${heapLimit.toLocaleString("en-US")}-byte safety limit. The search was interrupted without proving the minimum.`,
            stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
            maxRelays
          };
        }
        visited.add(key);
        generatedThisDepth++;
        next.push({ signals: candidate.signals, ops: nextOps });
      }
    }

    statsByDepth.push({ depth, expanded: expandedThisDepth, generated: generatedThisDepth, candidateTransitions: candidateTransitions - transitionsAtDepthStart, uniqueStates: visited.size });

    if (next.length === 0) break;
    level = next;
  }

  return {
    found: false,
    optimal: true,
    reason: maxRelays === undefined
      ? "No solution exists in this synthesis model."
      : `No solution was found with up to ${maxRelays} relays.`,
    stats: { expandedStates, uniqueStates: visited.size, candidateTransitions, statsByDepth },
    maxRelays
  };
}

export function validateRelayCircuit(data, circuit, { forbiddenCoilInputs = [], restrictedOutputs } = {}) {
  if (!circuit?.operations) return { valid: false, errors: ["Circuit has no operations."] };
  const forbiddenByOutput = normalizeCoilRestrictions(data, forbiddenCoilInputs, restrictedOutputs);
  const { signals: initialSignals } = makeInitialSignals(data, []);
  const available = new Set(initialSignals);
  const availableOrder = initialSignals.slice();
  const errors = [];
  for (const [index, op] of circuit.operations.entries()) {
    const expectedType = data.length > 32 ? "bigint" : "number";
    const operationMasks = op.kind === "split"
      ? [op.c, op.f, op.nc, op.no]
      : op.kind === "mux" ? [op.c, op.no, op.nc, op.out] : [op.c];
    if (operationMasks.some(mask => typeof mask !== expectedType)) {
      errors.push(`R${index + 1}: signal mask type does not match the truth table.`);
      continue;
    }
    if (![op.c].every(v => available.has(v))) errors.push(`R${index + 1}: coil signal unavailable.`);
    if (op.kind === "split") {
      if (!available.has(op.f)) errors.push(`R${index + 1}: COM signal unavailable.`);
      const [nc, no] = splitMasks(op.c, op.f);
      if (nc !== op.nc || no !== op.no) errors.push(`R${index + 1}: inconsistent NC/NO contacts.`);
      available.add(nc); available.add(no);
      availableOrder.push(nc, no);
    } else if (op.kind === "mux") {
      if (!available.has(op.no) || !available.has(op.nc)) errors.push(`R${index + 1}: NO/NC input unavailable.`);
      const out = muxMask(op.c, op.no, op.nc);
      if (out !== op.out) errors.push(`R${index + 1}: incorrect COM output.`);
      available.add(out); availableOrder.push(out);
    } else {
      errors.push(`R${index + 1}: unknown relay type.`);
    }
  }
  for (let i = 0; i < data[0].o.length; i++) {
    const wanted = maskFromOutput(data, i);
    if (!available.has(wanted)) errors.push(`Output ${i} is unavailable.`);
    for (let row = 0; row < data.length; row++) {
      const actual = typeof wanted === "bigint"
        ? Number((wanted >> BigInt(row)) & 1n)
        : (wanted >>> row) & 1;
      if (actual !== data[row].o[i]) errors.push(`Output ${i} is incorrect in row ${row}.`);
    }
  }
  const hasReferences = circuit.outputSources !== undefined || circuit.operations.some(op => op.sources !== undefined);
  if (!hasReferences && forbiddenByOutput.some(inputs => inputs.size)) {
    errors.push("Circuit has no source references for validating coil restrictions.");
  }
  if (hasReferences) {
    const sources = new Map(referencedInputs(data).map(signal => [signal.ref, signal]));
    for (const [index, op] of circuit.operations.entries()) {
      const fields = op.kind === "split" ? ["c", "f"] : op.kind === "mux" ? ["c", "nc", "no"] : [];
      const selected = fields.map(field => sources.get(op.sources?.[field]));
      if (!fields.length || selected.some((signal, i) => !signal || signal.mask !== op[fields[i]])) {
        errors.push(`R${index + 1}: invalid source reference.`);
        continue;
      }
      const dep = selected.reduce((value, signal) => value | signal.dep, 0n);
      const coils = selected.reduce((value, signal) => value | signal.coils, selected[0].dep);
      if (op.kind === "split") {
        sources.set(`r${index}nc`, { mask: op.nc, dep, coils });
        sources.set(`r${index}no`, { mask: op.no, dep, coils });
      } else {
        sources.set(`r${index}out`, { mask: op.out, dep, coils });
      }
    }
    if (!Array.isArray(circuit.outputSources) || circuit.outputSources.length !== data[0].o.length) {
      errors.push("Circuit has invalid output source references.");
    } else {
      const restrictions = restrictionMasks(forbiddenByOutput);
      circuit.outputSources.forEach((ref, index) => {
        const signal = sources.get(ref);
        if (!signal || signal.mask !== maskFromOutput(data, index)) {
          errors.push(`Output ${index}: invalid source reference.`);
        } else if ((signal.coils & restrictions[index]) !== 0n) {
          errors.push(`Output ${index}: coil restriction violated.`);
        }
      });
    }
  }
  return { valid: errors.length === 0, errors };
}

export function formatSolution(result, data, labels = [], outputLabels = []) {
  if (!result.found) {
    return `${result.reason ?? "No solution."}\n` +
      `Exhaustive search: ${result.optimal ? "yes" : "no"}\n` +
      `Unique states: ${result.stats?.uniqueStates ?? "n/a"}\n`;
  }
  const lines = [];
  lines.push(`Solution: ${result.circuit.relayCount} relays`);
  lines.push(`Minimum proven within the search space: ${result.optimal ? "YES" : "NO"}`);
  lines.push("");
  lines.push("Relays (contacts at rest; : indicates the mechanical link to the coil):");
  lines.push("Signals with the same name represent the same logical function.");
  const signalName = mask => result.circuit.signalNames[String(mask)] ??
    `signal_${mask.toString(16)}`;
  for (const [index, op] of result.circuit.operations.entries()) {
    lines.push("");
    lines.push(`  R${index + 1} [${op.kind.toUpperCase()}]`);
    let indent;
    if (op.kind === "split") {
      const name = (field, mask) => op.sources ? result.circuit.sourceNames[op.sources[field]] : signalName(mask);
      const common = `${name("f", op.f)} -> COM`;
      indent = `  ${" ".repeat(common.length)}`;
      lines.push(`${indent}                o---- NO -> ${op.sources ? result.circuit.sourceNames[`r${index}no`] : signalName(op.no)}`);
      lines.push(`  ${common} ----o`);
      lines.push(`${indent}      \\---------o---- NC -> ${op.sources ? result.circuit.sourceNames[`r${index}nc`] : signalName(op.nc)}`);
    } else {
      const no = `NO <- ${op.sources ? result.circuit.sourceNames[op.sources.no] : signalName(op.no)}`;
      const nc = `NC <- ${op.sources ? result.circuit.sourceNames[op.sources.nc] : signalName(op.nc)}`;
      const width = Math.max(no.length, nc.length);
      indent = `  ${" ".repeat(width)}`;
      lines.push(`  ${no.padStart(width)} ----o`);
      lines.push(`${indent}                o---- COM -> ${op.sources ? result.circuit.sourceNames[`r${index}out`] : signalName(op.out)}`);
      lines.push(`  ${nc.padStart(width)} ----o---------/`);
    }
    lines.push(`${indent}           :`);
    lines.push(`${indent}           coil <- ${op.sources ? result.circuit.sourceNames[op.sources.c] : signalName(op.c)}`);
  }
  lines.push("");
  lines.push("Connections (ideal logical model):");
  for (const line of result.circuit.relayLines) lines.push(`  ${line}`);
  lines.push("");
  lines.push("Outputs:");
  for (const line of result.circuit.outputLines) lines.push(`  ${line}`);
  lines.push("");
  // lines.push("Truth table (desired outputs):");
  // const inputNames = data[0].i.map((_, i) => labels[i] ?? `I${i}`);
  // const outputNames = data[0].o.map((_, i) => outputLabels[i] ?? `Y${i}`);
  // const widths = [...inputNames, ...outputNames].map(name => Math.max(name.length, 1));
  // const formatRow = (inputs, outputs) => {
  //   const cells = [...inputs, ...outputs].map((value, i) => String(value).padStart(widths[i]));
  //   return `  ${cells.slice(0, inputNames.length).join("  ")} | ${cells.slice(inputNames.length).join("  ")}`;
  // };
  // lines.push(formatRow(inputNames, outputNames));
  // for (const row of data) lines.push(formatRow(row.i, row.o));
  // lines.push("");
  // lines.push("Reference masks (bit 0 = first table row):");
  // for (let i = 0; i < outputLabels.length; i++) {
  //   const mask = maskFromOutput(data, i);
  //   const bits = data.map((_, row) => String(typeof mask === "bigint"
  //     ? Number((mask >> BigInt(row)) & 1n)
  //     : (mask >>> row) & 1)).join("");
  //   const hexWidth = Math.max(8, Math.ceil(data.length / 4));
  //   lines.push(`  ${outputLabels[i]}: 0x${mask.toString(16).padStart(hexWidth, "0")} | rows: ${bits}`);
  // }
  lines.push("");
  lines.push(`Unique states visited: ${result.stats.uniqueStates}`);
  lines.push(`Candidate transitions evaluated: ${result.stats.candidateTransitions}`);
  lines.push(`States expanded: ${result.stats.expandedStates}`);
  return lines.join("\n") + "\n";
}
