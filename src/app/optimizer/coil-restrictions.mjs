export function normalizeCoilRestrictions(data, forbiddenCoilInputs = [], restrictedOutputs) {
  const forbiddenByOutput = data[0].o.map(() => new Set());
  const validInputs = indices => Array.isArray(indices) &&
    indices.every(index => Number.isInteger(index) && index >= 0 && index < data[0].i.length);
  if (!Array.isArray(forbiddenCoilInputs)) {
    throw new Error("forbiddenCoilInputs must be an array of valid input indices or output mappings.");
  }
  if (forbiddenCoilInputs.every(index => typeof index === "number")) {
    if (!validInputs(forbiddenCoilInputs)) throw new Error("forbiddenCoilInputs must contain valid input indices.");
    if (restrictedOutputs === undefined) restrictedOutputs = data[0].o.map((_, index) => index);
    if (!Array.isArray(restrictedOutputs) ||
        restrictedOutputs.some(index => !Number.isInteger(index) || index < 0 || index >= data[0].o.length)) {
      throw new Error("restrictedOutputs must contain valid output indices.");
    }
    for (const output of restrictedOutputs) {
      for (const input of forbiddenCoilInputs) forbiddenByOutput[output].add(input);
    }
  } else {
    if (restrictedOutputs !== undefined) {
      throw new Error("restrictedOutputs cannot be combined with output mappings.");
    }
    for (const entry of forbiddenCoilInputs) {
      if (!entry || typeof entry !== "object" ||
          (Object.getPrototypeOf(entry) !== Object.prototype && Object.getPrototypeOf(entry) !== null) ||
          Object.keys(entry).length === 0) {
        throw new Error("Each forbiddenCoilInputs entry must map output indices to input index arrays.");
      }
      for (const [key, inputs] of Object.entries(entry)) {
        const output = Number(key);
        if (!Number.isInteger(output) || String(output) !== key || output < 0 || output >= data[0].o.length) {
          throw new Error(`Invalid output index in forbiddenCoilInputs: ${key}.`);
        }
        if (!validInputs(inputs)) throw new Error(`Invalid input indices for output ${output}.`);
        for (const input of inputs) forbiddenByOutput[output].add(input);
      }
    }
  }
  return forbiddenByOutput;
}
