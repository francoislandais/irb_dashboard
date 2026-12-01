import { getIndexedRowsByCoordinates, getIndexedRowsByTableJst } from "./dataIndex.js?v=20260925-institution-id";
import { normalizeAxisCode } from "./core/axisCode.js?v=20260921-z-axis-padding";
import { parseNumericValue } from "./core/referenceColumns.js";
import { EXPLORER_ALL_CURRENCIES_CODE, EXPLORER_ALL_CURRENCIES_LABEL, explorerTableHasCurrencyZAxis } from "./explorer.js?v=20260922-native-all-currency";

export function getExplorerSelectionsForAxisCode(context, activeAxis, axisCode, tableId = "") {
  const zCode = normalizeAxisCode(activeAxis === "z" ? axisCode : context.selectedZCode, "z");
  return {
    selectedXCode: normalizeAxisCode(activeAxis === "x" ? axisCode : context.selectedXCode, "x"),
    selectedYCode: normalizeAxisCode(activeAxis === "y" ? axisCode : context.selectedYCode, "y", tableId),
    // "All Currency" (see explorer.js) resolves to an empty selectedZCode -
    // getBenchmarkRows then requires the row's own z_axis_rc_code to be
    // blank rather than treating it as "match any currency".
    selectedZCode: zCode === EXPLORER_ALL_CURRENCIES_CODE ? "" : zCode
  };
}

export function getPeerBenchmarkJstCodes(state) {
  const jstOptions = state?.jstOptions ?? [];
  const peers = state?.peerJstCodes ?? jstOptions;
  const requested = [state?.selectedJst, ...peers].filter(Boolean);

  return requested.filter((jstCode, index) => (
    jstOptions.includes(jstCode) && requested.indexOf(jstCode) === index
  ));
}

export function getBenchmarkPointValue(rows, baseRows, dateColumnIndex, isContribution) {
  const value = rows.reduce((total, row) => total + parseNumericValue(row[dateColumnIndex]), 0);
  if (!isContribution) return value;

  const baseValue = baseRows.reduce((total, row) => total + parseNumericValue(row[dateColumnIndex]), 0);
  if (baseRows.length === 0 || baseValue === 0) return null;

  return value / baseValue;
}

export function getBenchmarkRows(state, indexes, tableId, selections, jstCode) {
  if (hasCompleteBenchmarkSelection(selections)
      && !(tableId === "C_08.05" && selections.selectedZCode === "qx01")) {
    const indexedRows = getIndexedRowsByCoordinates(state, tableId, selections, jstCode);
    if (indexedRows.length > 0 || state.dataIndexes) return indexedRows;
  }

  // An "All Currency" selection resolves to an empty selectedZCode (see
  // getExplorerSelectionsForAxisCode) meaning "match the row whose own
  // z_axis_rc_code is blank", not "ignore z" - which would sum that
  // pre-aggregated total together with every individual currency row too.
  const requireBlankZ = explorerTableHasCurrencyZAxis(state, tableId);
  // Partial selections (notably the blank Z code of an "All currencies"
  // total) used to scan the entire dataset once for *each* peer. Start from
  // the existing table/institution index instead.
  const candidates = state.dataIndexes
    ? getIndexedRowsByTableJst(state, tableId, jstCode)
    : state.rows;
  return candidates.filter((row) => (
    row[indexes.jstCode] === jstCode
    && row[indexes.tableId] === tableId
    && matchesBenchmarkSelection(row, indexes, "x", selections.selectedXCode, tableId)
    && matchesBenchmarkSelection(row, indexes, "y", selections.selectedYCode, tableId)
    && matchesBenchmarkSelection(row, indexes, "z", selections.selectedZCode, tableId, requireBlankZ)
  ));
}

function hasCompleteBenchmarkSelection(selections) {
  return Boolean(selections.selectedXCode && selections.selectedYCode && selections.selectedZCode);
}

function matchesBenchmarkSelection(row, indexes, axis, selectedCode, tableId, requireBlankZ = false) {
  if (tableId === "C_08.05" && axis === "z" && selectedCode === "qx01") {
    return ["", "qx01"].includes(normalizeAxisCode(row[indexes.zAxisRcCode], "z"));
  }
  if (!selectedCode) {
    return axis === "z" && requireBlankZ
      ? normalizeAxisCode(row[indexes[`${axis}AxisRcCode`]], axis) === ""
      : true;
  }
  return normalizeAxisCode(row[indexes[`${axis}AxisRcCode`]], axis, tableId) === selectedCode;
}

export function getBenchmarkLabel(state, tableId, context, activeAxis, activeTemplateLabel) {
  if (activeAxis === "template") return activeTemplateLabel || tableId;
  if (activeAxis === "x") {
    const mapping = state?.dimensionMapping?.find(tableId, "x_axis_rc_code", context.selectedXCode);
    return mapping?.fullDescription || mapping?.description
      || `Column ${context.selectedXCode}`;
  }
  if (activeAxis === "z") {
    if (context.selectedZCode === EXPLORER_ALL_CURRENCIES_CODE) return EXPLORER_ALL_CURRENCIES_LABEL;
    const point = state?.explorerPoints?.find((point) => (
      point.tableId === tableId
      && point.coordinate === "z_axis_rc_code"
      && point.code === context.selectedZCode
    ));
    return point?.fullDescription || point?.description || `Tab ${context.selectedZCode}`;
  }
  const point = state?.explorerPoints?.find((point) => (
    point.tableId === tableId
    && point.coordinate === "y_axis_rc_code"
    && point.code === context.selectedYCode
  ));
  return point?.fullDescription || point?.description || `Row ${context.selectedYCode}`;
}

export function getBenchmarkValueFormat(state, tableId, context) {
  const candidates = [
    { axis: "y", code: context.selectedYCode, coordinate: "y_axis_rc_code" },
    { axis: "z", code: context.selectedZCode, coordinate: "z_axis_rc_code" },
    { axis: "x", code: context.selectedXCode, coordinate: "x_axis_rc_code" }
  ];

  for (const candidate of candidates) {
    if (!candidate.code) continue;

    const configuredFormat = state?.explorerPoints?.find((point) => (
      point.tableId === tableId
      && point.coordinate === candidate.coordinate
      && point.code === candidate.code
    ))?.format;
    if (configuredFormat) return configuredFormat;

    const mappingFormat = state?.dimensionMapping?.find(tableId, candidate.coordinate, candidate.code)?.format;
    if (mappingFormat) return mappingFormat;
  }

  return "";
}
