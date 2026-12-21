#!/usr/bin/env node
// Finds the smallest relay circuit for a truth table CSV and prints a link that opens it in relay-sim.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { optimizeRelayCircuit, validateRelayCircuit, formatSolution } from "../src/app/optimizer/relay-optimizer.mjs";
import { toRelaySim, relaySimUrl } from "../src/app/optimizer/relay-sim.mjs";
import { parseTruthTable } from "../src/app/optimizer/csv.mjs";

const USAGE = `Usage: npm run optimize -- <table.csv>

The CSV has a header row; a "|" column separates inputs from outputs:
  a,b,c,|,cout,sum
  0,0,0,|,0,0
  ...
Lines starting with # are ignored. The exact search proves the minimum but only
handles small tables (about 3 inputs and 2 outputs).`;

function main(args) {
  if (args.includes("--help")) {
    console.log(USAGE);
    return 0;
  }
  if (args.length !== 1 || args[0].startsWith("--")) {
    console.error(USAGE);
    return 1;
  }
  const file = args[0];
  const { data, labels, outputLabels } = parseTruthTable(readFileSync(file, "utf8"));
  const result = optimizeRelayCircuit({ data, labels, outputLabels });
  if (!result.found) {
    console.error(result.reason ?? "No solution found.");
    return 1;
  }
  const validation = validateRelayCircuit(data, result.circuit);
  if (!validation.valid) throw new Error(`invalid circuit: ${validation.errors.join(" ")}`);
  console.log(formatSolution(result, data, labels, outputLabels));
  console.log(`Validation: PASSED (${data.length} rows)\n`);
  const project = toRelaySim(result.circuit, data, labels, outputLabels, basename(file).replace(/\.csv$/i, ""));
  console.log(`Open in relay-sim:\n${relaySimUrl(project)}`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`optimize: ${error.message}`);
  process.exitCode = 1;
}
