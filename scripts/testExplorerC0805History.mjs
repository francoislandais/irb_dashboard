import assert from "node:assert/strict";
import { buildDataIndexes } from "../app/src/data/dataIndex.js";
import { buildExplorerAxisSeries } from "../app/src/data/timeSeries.js";
import { getCompleteAxisColumnIndexes } from "../app/src/data/core/axisColumns.js";
import { getBenchmarkRows } from "../app/src/data/explorerBenchmark.js";
import { buildExplorerXYSeries } from "../app/src/data/explorerXY.js";

const columns = ["reporting_unit_id", "table_id", "x_axis_rc_code", "y_axis_rc_code", "z_axis_rc_code", "ref_2024_12_31", "ref_2026_06_30"];
const rows = [
  ["A", "C_08.05", "0010", "0010", "", "0.01", ""],
  ["A", "C_08.05", "0010", "0010", "qx01", "", "0.02"],
  ["A", "C_08.05", "0010", "0010", "qx2023", "", "0.03"],
  ["B", "C_08.05", "0010", "0010", "", "0.99", ""]
];
const state = {
  columns, rows, dataIndexes: buildDataIndexes(columns, rows), selectedJst: "A",
  explorerPoints: [
    ...["x", "y"].map((axis) => ({ tableId: "C_08.05", coordinate: `${axis}_axis_rc_code`, code: "0010", description: axis })),
    ...["qx01", "qx2023"].map((code) => ({ tableId: "C_08.05", coordinate: "z_axis_rc_code", code, description: code }))
  ]
};

const series = (zCode) => buildExplorerAxisSeries(state, {
  tableId: "C_08.05", axis: "y", selectedXCode: "0010", selectedZCode: zCode
}).rows[0].values.map((point) => point.value);

assert.deepEqual(series("qx01"), [0.01, 0.02]);
assert.deepEqual(series("qx2023"), [0, 0.03]);
const benchmarkRows = getBenchmarkRows(state, getCompleteAxisColumnIndexes(columns), "C_08.05", {
  selectedXCode: "0010", selectedYCode: "0010", selectedZCode: "qx01"
}, "A");
assert.deepEqual(benchmarkRows.map((row) => row[4]), ["", "qx01"]);
assert.equal(buildExplorerXYSeries(state, {
  tableId: "C_08.05", selectedZCode: "qx01", referenceLabel: "31/12/2024"
}).rows[0].values[0].value, 0.01);
console.log("PASS: C_08.05 total includes its historical blank-Z values without leaking another institution or portfolio.");
