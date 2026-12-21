import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseTruthTable } from "./csv.mjs";

test("parses inputs and outputs around the | column, skipping comments", () => {
  const table = parseTruthTable("# xor\na, b ,|,y\r\n0,0,|,0\n\n0,1,|,1\n");
  assert.deepEqual(table, {
    labels: ["a", "b"], outputLabels: ["y"],
    data: [{ i: [0, 0], o: [0] }, { i: [0, 1], o: [1] }]
  });
});

test("rejects tables without a usable | column or with bad cells", () => {
  assert.throws(() => parseTruthTable("a,b\n0,1"), /"\|" column/);
  assert.throws(() => parseTruthTable("|,y\n0"), /"\|" column/);
  assert.throws(() => parseTruthTable("a,|,y\n0,|,2"), /row 2/);
  assert.throws(() => parseTruthTable("a,|,y\n0,|"), /row 2/);
  assert.throws(() => parseTruthTable("a,|,y"), /at least one data row/);
});

test("npm run optimize prints the solution and a relay-sim link", () => {
  const bin = fileURLToPath(new URL("../../../tools/optimize.mjs", import.meta.url));
  const csv = fileURLToPath(new URL("../../../tools/examples/full-adder.csv", import.meta.url));
  const run = spawnSync(process.execPath, [bin, csv], { encoding: "utf8", timeout: 60000 });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Solution: 5 relays/);
  assert.match(run.stdout, /Validation: PASSED \(8 rows\)/);
  assert.match(run.stdout, /relay-sim\/editor\/#circuit=[A-Za-z0-9_-]+\n/);
  assert.equal(spawnSync(process.execPath, [bin, "--help"]).status, 0);
  assert.equal(spawnSync(process.execPath, [bin]).status, 1);
});
