// Reads a truth table CSV: a header row where one "|" column separates inputs from outputs.
export function parseTruthTable(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#"));
  if (lines.length < 2) throw new Error("the CSV needs a header row and at least one data row.");
  const cells = line => line.split(",").map(cell => cell.trim());
  const header = cells(lines[0]);
  const bar = header.indexOf("|");
  if (bar < 1 || bar === header.length - 1 || header.lastIndexOf("|") !== bar) {
    throw new Error('the header needs one "|" column with inputs before it and outputs after it.');
  }
  const data = lines.slice(1).map((line, index) => {
    const row = cells(line);
    if (row.length !== header.length || row[bar] !== "|" || row.some((v, i) => i !== bar && v !== "0" && v !== "1")) {
      throw new Error(`row ${index + 2}: expected ${header.length} columns of 0/1 with "|" in column ${bar + 1}.`);
    }
    const bits = row.filter((_, i) => i !== bar).map(Number);
    return { i: bits.slice(0, bar), o: bits.slice(bar) };
  });
  return { data, labels: header.slice(0, bar), outputLabels: header.slice(bar + 1) };
}
