import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildDataIndexes } from "../app/src/data/dataIndex.js";
import { getCompleteAxisColumnIndexes } from "../app/src/data/core/axisColumns.js";
import { getBenchmarkRows } from "../app/src/data/explorerBenchmark.js";
import { buildExplorerAxisSeries } from "../app/src/data/timeSeries.js";
import { buildExplorerXYSeries } from "../app/src/data/explorerXY.js";

const mapping = await readFile(new URL("../app/assets/ITS_all_dimension_mapping.csv", import.meta.url), "utf8");
for (const framework of ["3.0", "3.2"]) {
  for (const tableId of ["C_08.05", "C_08.05.1"]) {
    const codes = new Set(mapping.split("\n")
      .filter((line) => line.startsWith(`${tableId};z_axis_rc_code;`) && line.endsWith(`;${framework}`))
      .map((line) => line.split(";")[2]));
    assert.deepEqual([...codes].sort(), Array.from({ length: 17 }, (_, index) => `x${755 + index}`).sort());
  }
}

const columns = ["reporting_unit_id", "table_id", "x_axis_rc_code", "y_axis_rc_code", "z_axis_rc_code", "ref_2024_12_31", "ref_2025_06_30"];
const rows = [
  ["A", "C_08.05", "0010", "0010", "x755", "0.01", ""],
  ["A", "C_08.05", "0010", "0010", "x765", "0.015", ""],
  ["A", "C_08.05", "0010", "0010", "qx01", "", "0.02"],
  ["B", "C_08.05", "0010", "0010", "x755", "0.99", ""]
];
const state = {
  columns, rows, dataIndexes: buildDataIndexes(columns, rows), selectedJst: "A",
  explorerPoints: [
    ...["x", "y"].map((axis) => ({ tableId: "C_08.05", coordinate: `${axis}_axis_rc_code`, code: "0010", description: axis })),
    ...["x755", "x765", "qx01"].map((code) => ({ tableId: "C_08.05", coordinate: "z_axis_rc_code", code, description: code }))
  ]
};

const series = (zCode) => buildExplorerAxisSeries(state, {
  tableId: "C_08.05", axis: "y", selectedXCode: "0010", selectedZCode: zCode
}).rows[0].values.map((point) => point.value);

assert.deepEqual(series("x755"), [0.01, 0]);
assert.deepEqual(series("x765"), [0.015, 0]);
assert.deepEqual(series("qx01"), [0, 0.02]);
assert.deepEqual(getBenchmarkRows(state, getCompleteAxisColumnIndexes(columns), "C_08.05", {
  selectedXCode: "0010", selectedYCode: "0010", selectedZCode: "x765"
}, "A").map((row) => row[4]), ["x765"]);
assert.equal(buildExplorerXYSeries(state, {
  tableId: "C_08.05", selectedZCode: "x755", referenceLabel: "31/12/2024"
}).rows[0].values[0].value, 0.01);

console.log("PASS: legacy C_08.05 PL87 tabs retain their own 2024 data and stay separate from CRR3 tabs.");
