import assert from "node:assert/strict";
import fs from "node:fs";
import { parseCsv } from "../app/src/data/csvParser.js";
import { buildDataIndexes } from "../app/src/data/dataIndex.js";
import { createDimensionMapping } from "../app/src/data/dimensionMapping.js";
import {
  buildCostOfRiskFilteredSelectionValue,
  buildCostOfRiskSelectionFromFilters,
  getCostOfRiskDenominatorComposition,
  getCostOfRiskStageTransferYSelection
} from "../app/src/data/costOfRisk.js";

const institutionId = "ABC_CONS";
const csv = `table_id,reporting_unit_id,x_axis_rc_code,y_axis_rc_code,z_axis_rc_code,ref_2025_12_31,ref_2026_03_31
F_12.01,${institutionId},0020,0520,,-10,-20
F_12.01,${institutionId},0020,0010,,-2,-5
F_12.01,${institutionId},0020,0030,,-1,-3
F_12.01,${institutionId},0020,0570,,5,9
F_18.00,${institutionId},0010,0330,,1000,1100
F_18.00,${institutionId},0010,0005,,100,110
F_18.00,${institutionId},0056,0330,,800,900
F_18.00,${institutionId},0056,0005,,50,55
F_18.00,${institutionId},0010,0020,,100,110
F_18.00,${institutionId},0010,0550,,300,350`;
const { columns, rows } = parseCsv(csv);
const taxonomy = parseCsv(fs.readFileSync(new URL("../app/assets/ITS_all_dimension_mapping.csv", import.meta.url), "utf8"));
const state = {
  columns,
  rows,
  dataIndexes: buildDataIndexes(columns, rows),
  dimensionMapping: createDimensionMapping(taxonomy.columns, taxonomy.rows),
  selectedJst: institutionId,
  jstOptions: [institutionId],
  peerJstCodes: []
};

assert.deepEqual(getCostOfRiskDenominatorComposition(state, { balanceScope: "in-balance" }).yCodes, ["0330"]);
assert.deepEqual(getCostOfRiskDenominatorComposition(state, { balanceScope: "off-balance" }).yCodes, ["0550"]);
assert.deepEqual(buildCostOfRiskSelectionFromFilters(state, { balanceScope: "in-balance", stage: "Stage 1" }).points, ["0010"]);
assert.deepEqual(buildCostOfRiskSelectionFromFilters(state, { balanceScope: "in-balance", stage: "Stage 2" }).points, ["0180"]);
assert.deepEqual(buildCostOfRiskSelectionFromFilters(state, { balanceScope: "in-balance", stage: "Stage 3" }).points, ["0360"]);
assert.deepEqual(buildCostOfRiskSelectionFromFilters(state, { balanceScope: "in-balance", stage: "POCI" }).points, ["0600"]);
assert.deepEqual(getCostOfRiskStageTransferYSelection(state, { balanceScope: "in-balance" }).codes, ["0140"]);
for (const filters of [
  { balanceScope: "in-balance", asset: "Debt securities" },
  { balanceScope: "in-balance", counterparty: "Central banks" },
  { balanceScope: "in-balance", asset: "Loans and advances", counterparty: "Households" }
]) {
  const numerator = buildCostOfRiskSelectionFromFilters(state, filters).points;
  const denominator = getCostOfRiskDenominatorComposition(state, filters).yCodes;
  assert.ok(numerator.length > 0);
  assert.ok(denominator.length > 0);
  assert.equal(new Set(numerator).size, numerator.length, "taxonomy versions must not duplicate numerator points");
  assert.equal(new Set(denominator).size, denominator.length, "taxonomy versions must not duplicate denominator points");
}

const assets = ["", "Debt securities", "Loans and advances"];
const counterparties = ["", "Central banks", "General governments", "Credit institutions",
  "Other financial corporations", "Non-financial corporations", "Households"];
const stages = ["", "Stage 1", "Stage 2", "Stage 3", "POCI"];
for (const asset of assets) for (const counterparty of counterparties) for (const stage of stages) {
  const filters = { balanceScope: "in-balance", asset, counterparty, stage };
  const numerator = buildCostOfRiskSelectionFromFilters(state, filters).points;
  const denominator = getCostOfRiskDenominatorComposition(state, filters).yCodes;
  if (asset === "Debt securities" && counterparty === "Households") {
    assert.deepEqual([numerator, denominator], [[], []]);
    continue;
  }
  assert.ok(numerator.length > 0, `missing numerator for ${JSON.stringify(filters)}`);
  assert.ok(denominator.length > 0, `missing denominator for ${JSON.stringify(filters)}`);
  assert.equal(new Set(numerator).size, numerator.length);
  assert.equal(new Set(denominator).size, denominator.length);
}
for (const balanceScope of ["off-balance", "total"]) for (const stage of stages) {
  const filters = { balanceScope, stage };
  assert.ok(buildCostOfRiskSelectionFromFilters(state, filters).points.length > 0);
  assert.ok(getCostOfRiskDenominatorComposition(state, filters).yCodes.length > 0);
  assert.ok(getCostOfRiskStageTransferYSelection(state, filters).codes.length > 0);
}

const inBalance = buildCostOfRiskFilteredSelectionValue(state, { balanceScope: "in-balance" });
assert.equal(inBalance.value, 20);
assert.equal(inBalance.denominator, 900);
assert.ok(Math.abs(inBalance.ratioBasisPoints - 222.22222222222223) < 1e-10);
const stageOne = buildCostOfRiskFilteredSelectionValue(state, { balanceScope: "in-balance", stage: "Stage 1" });
assert.equal(stageOne.value, 5);
assert.equal(stageOne.denominator, 750);
const centralBanksDebt = buildCostOfRiskFilteredSelectionValue(state, {
  balanceScope: "in-balance", asset: "Debt securities", counterparty: "Central banks"
});
assert.equal(centralBanksDebt.value, 3);
assert.equal(centralBanksDebt.denominator, 100);

const offBalance = buildCostOfRiskFilteredSelectionValue(state, { balanceScope: "off-balance" });
assert.equal(offBalance.value, 9);
assert.equal(offBalance.denominator, 300);
assert.equal(offBalance.ratioBasisPoints, 300);

console.log("PASS: Credit Risk in-balance and off-balance totals with current CSV and taxonomy");
