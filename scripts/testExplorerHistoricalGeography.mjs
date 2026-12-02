import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../app/src/ui/explorerView.js", import.meta.url), "utf8");
const start = source.indexOf("function buildExplorerTemporalTaxonomySeries(");
const end = source.indexOf("function addExplorerTaxonomySection(", start);
assert.ok(start >= 0 && end > start);

const pointsByTemplate = {
  "F_20.04": {
    "4.2": [
      ["x_axis_rc_code", "0010"],
      ["y_axis_rc_code", "0010"],
      ["z_axis_rc_code", "FR"]
    ],
    "3.2": [
      ["x_axis_rc_code", "0010"],
      ["y_axis_rc_code", "0010"],
      ["z_axis_rc_code", "FR"]
    ]
  },
  ...Object.fromEntries(["C_09.01", "C_09.02", "C_09.04", "C_33.00"].map((tableId) => [tableId, {
    "4.2": [["x_axis_rc_code", "0010"], ["y_axis_rc_code", "0010"], ["z_axis_rc_code", "FR"]],
    "3.2": [["x_axis_rc_code", "0010"], ["y_axis_rc_code", "0010"], ["z_axis_rc_code", "FR"]]
  }])),
  "C_03.00": {
    "4.2": [["x_axis_rc_code", "0010"], ["y_axis_rc_code", "0070"]],
    "3.2": [["x_axis_rc_code", "0010"]]
  },
  "C_08.05": {
    "4.2": [["x_axis_rc_code", "0010"], ["y_axis_rc_code", "0010"], ["z_axis_rc_code", "qx01"], ["z_axis_rc_code", "qx2023"]],
    "3.2": [["x_axis_rc_code", "0010"], ["y_axis_rc_code", "0010"], ["z_axis_rc_code", "x755"], ["z_axis_rc_code", "x765"]]
  }
};

const context = vm.createContext({
  explorerGlobalDisplayMode: "temporal",
  EXPLORER_ALL_CURRENCIES_CODE: "__all_currencies__",
  getTaxonomyFrameworkForDate: (_state, _tableId, date) => date.getFullYear() === 2026 ? "4.2" : "3.2",
  getTaxonomyDataForTemplateFramework: (_state, tableId, framework) => ({
    explorerPoints: pointsByTemplate[tableId][framework].map(([coordinate, code]) => ({ tableId, coordinate, code }))
  }),
  getExplorerDateKey: (date) => date.toISOString().slice(0, 10),
  filterExplorerSeriesByAdvancedSearch: (series) => series,
  addExplorerTaxonomySection: (framework, rows) => ({ framework, rows }),
  buildExplorerAxisSeries: () => ({
    dateColumns: context.series.dateColumns,
    rows: [{ code: "x755", values: context.series.dateColumns.map((dateColumn, index) => ({ date: dateColumn.date, value: index + 10 })) }]
  })
});
vm.runInContext(source.slice(start, end), context);

function check(tableId, axis, code, selectedZCode = "") {
  const dates = [new Date(2026, 5, 30), new Date(2024, 11, 31)];
  context.state = {
    selectedTaxonomiesByTemplate: { [tableId]: "4.2" },
    taxonomyHistory: {},
    taxonomySource: {}
  };
  context.series = {
    dateColumns: dates.map((date) => ({ date, label: date.toISOString() })),
    rows: [{ code, values: dates.map((date, index) => ({ date, value: index + 1 })) }]
  };
  context.options = { tableId, templateId: tableId, axis, selectedXCode: "0010", selectedYCode: "0010", selectedZCode };
  return vm.runInContext("buildExplorerTemporalTaxonomySeries(series, state, options)", context).rows[0].values;
}

assert.equal(check("F_20.04", "z", "FR")[1].value, 2,
  "the fixed country axis must preserve 2025 values in the Z view");
assert.equal(check("F_20.04", "y", "0010", "FR")[1].value, 2,
  "a selected country must also preserve 2025 values in the Y view");
for (const tableId of ["C_09.01", "C_09.02", "C_09.04", "C_33.00"]) {
  assert.equal(check(tableId, "z", "FR")[1].value, 2,
    `${tableId} must retain reported countries in 2024`);
  assert.equal(check(tableId, "y", "0010", "FR")[1].value, 2,
    `${tableId} must retain a selected country's 2024 data`);
}
assert.equal(check("C_03.00", "y", "0070")[1].isTaxonomyUnavailable, true,
  "a genuinely new code must remain unavailable in an older taxonomy");
assert.equal(check("C_08.05", "y", "0010", "x755")[1].value, 2,
  "an old PL87 tab must retain its historical backtest");
assert.equal(check("C_08.05", "y", "0010", "qx01")[1].isTaxonomyUnavailable, true,
  "the CRR3 all-exposures tab must not be presented as an old PL87 total");
assert.equal(check("C_08.05", "y", "0010", "qx2023")[1].isTaxonomyUnavailable, true,
  "a new portfolio-specific backtest must not acquire the old total");
context.state = { selectedTaxonomiesByTemplate: { "C_08.05": "4.2" }, taxonomyHistory: {}, taxonomySource: {} };
context.series = {
  dateColumns: [new Date(2026, 5, 30), new Date(2024, 11, 31)].map((date) => ({ date })),
  rows: [{ code: "qx01", values: [{ value: 1 }, { value: 2 }] }]
};
context.options = { tableId: "C_08.05", templateId: "C_08.05", axis: "z", selectedXCode: "0010", selectedYCode: "0010" };
const historicalTabs = vm.runInContext("buildExplorerTemporalTaxonomySeries(series, state, options)", context);
assert.equal(historicalTabs.rows.find((row) => row.code === "x755")?.values[1].value, 11,
  "the historical PL87 tabs must appear in the temporal Z view");

console.log("PASS: fixed geographic country values survive historical taxonomy masking; new codes remain masked.");
