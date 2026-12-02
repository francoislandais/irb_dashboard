import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../app/src/ui/explorerView.js", import.meta.url), "utf8");
const start = source.indexOf("function ensureExplorerTemplateSelections(");
const end = source.indexOf("function ensureExplorerSelectionUsesExistingRow(", start);
assert.ok(start >= 0 && end > start);

for (const [tableId, legacyZ, currentZ] of [
  ["C_08.01", "0005", "qx2023"],
  ["C_08.05", "x765", "qx2023"]
]) {
  const context = {
    selectedXCode: "0010", selectedYCode: "0010", selectedZCode: legacyZ,
    selectedAxis: "y", activeAxis: "y"
  };
  const state = {
    rows: [{}], selectedTaxonomiesByTemplate: { [tableId]: "4.2" },
    taxonomyHistory: {}, taxonomySource: {}
  };
  const sandbox = vm.createContext({
    state, context,
    explorerGlobalDisplayMode: "xy",
    explorerHasDetectedEvolutionFrequency: true,
    explorerTemporalHistoricalAxisCodesByRows: new WeakMap(),
    EXPLORER_TARGET: { tableId },
    EXPLORER_GEOGRAPHIC_TEMPLATES: new Set(),
    normalizeGeographicCountryCode: (_tableId, code) => code,
    getExplorerContextForTemplate: () => context,
    getExplorerAxisOptions: () => ({
      x: { codes: ["0010"], isVisible: true },
      y: { codes: ["0010"], isVisible: true },
      z: { codes: [currentZ], isVisible: true }
    }),
    getVisibleExplorerAxes: () => ["y", "x", "z"],
    getExplorerTemplateReferenceDates: () => [{ date: new Date(2024, 11, 31) }, { date: new Date(2026, 5, 30) }],
    getTaxonomyFrameworkForDate: (_state, _tableId, date) => date.getFullYear() === 2024 ? "3.2" : "4.2",
    getTaxonomyDataForTemplateFramework: () => ({
      explorerPoints: [{ tableId, coordinate: "z_axis_rc_code", code: legacyZ }]
    }),
    ensureExplorerSelectionUsesExistingRow: () => { throw new Error("a valid historical selection was reset"); }
  });
  vm.runInContext(source.slice(start, end), sandbox);

  vm.runInContext(`ensureExplorerTemplateSelections(state, { id: ${JSON.stringify(tableId)}, tableId: ${JSON.stringify(tableId)} })`, sandbox);
  assert.equal(context.selectedZCode, legacyZ, `${tableId}: XY must keep the historical tab`);

  context.selectedZCode = "nonexistent";
  sandbox.ensureExplorerSelectionUsesExistingRow = () => {};
  vm.runInContext(`ensureExplorerTemplateSelections(state, { id: ${JSON.stringify(tableId)}, tableId: ${JSON.stringify(tableId)} })`, sandbox);
  assert.equal(context.selectedZCode, currentZ, `${tableId}: an unknown tab still falls back safely`);
}

console.log("PASS: XY preserves historical Z selections in C_08.01 and C_08.05.");
