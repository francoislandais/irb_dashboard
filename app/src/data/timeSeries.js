import { getIndexedAxisCodes, getIndexedAxisCodesAnyJst, getIndexedRowsByAxisPoint, getIndexedRowsByCoordinates, getIndexedRowsByTableJst } from "./dataIndex.js?v=20260925-institution-id";
import { normalizeAxisCode } from "./core/axisCode.js?v=20260921-z-axis-padding";
import { getCompleteAxisColumnIndexes } from "./core/axisColumns.js?v=20260925-institution-id";
import { createCoordinateHierarchyResolver } from "./core/coordinateHierarchy.js?v=20260928-local-description";
import { formatReferenceDate, getReferenceColumns, parseNumericValue } from "./core/referenceColumns.js";
import { getExplorerTemplateReferenceDates } from "./explorerReferenceDates.js";
import {
  EXPLORER_ALL_CURRENCIES_CODE,
  EXPLORER_ALL_CURRENCIES_LABEL,
  explorerTableHasCurrencyZAxis,
  explorerTableOffersAllCurrencies,
  getAvailableExplorerAxisCodes,
  isExplorerDataOnlyRowTemplate
} from "./explorer.js?v=20260922-native-all-currency";

export const EXPLORER_TARGET = {
  tableId: "C_02.00",
  xAxisRcCode: "0010"
};
const geographyLatestValuesByRows = new WeakMap();

export function getUniqueValues(columns, rows, columnName) {
  const columnIndex = columns.indexOf(columnName);
  if (columnIndex === -1) return [];

  return [...new Set(rows.map((row) => row[columnIndex]).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, "fr"));
}

export function buildExplorerSeries(state) {
  return buildExplorerAxisSeries(state, {
    axis: "y",
    selectedXCode: EXPLORER_TARGET.xAxisRcCode,
    selectedYCode: ""
  });
}

// Just the ordered code/description config for an axis - cheap (no
// per-date value computation) - so a caller can work out things like
// "which page is this code on" (explorerView.js's KRI pagination) without
// paying for buildExplorerAxisSeries's full, expensive build.
export function getExplorerAxisPointsConfig(state, tableId, axis, yConfigTableId = tableId) {
  // Older C_08.02 dictionaries contain only a generic "Obligor Grade"
  // placeholder. The real Y members always come from each bank's OGR data.
  if (tableId === "C_08.02" && axis === "y") return [];
  const rawPointsConfig = getAxisPoints(state.explorerPoints ?? [], axis === "y" ? yConfigTableId : tableId, axis);
  // Unlike every other template (whose configured row/column/tab codes stay
  // selectable even without data for the current JST - see
  // getPreferredExplorerAxisCodes), KRI's dictionary lists every known
  // indicator across every institution: one dataset only ever covers a
  // small subset. Restricting to what's actually present keeps the row
  // list from being buried under thousands of empty entries.
  return axis === "y" && isExplorerDataOnlyRowTemplate(yConfigTableId)
    ? (() => {
      const availableCodes = new Set(getAvailableExplorerAxisCodes(state, tableId, "y"));
      const configuredPoints = rawPointsConfig.filter((point) => availableCodes.has(point.code));
      const configuredCodes = new Set(configuredPoints.map((point) => point.code));
      // Unknown or still-loading KRI codes must also belong to a page; the
      // raw dataset identifies them even without a dictionary entry.
      const extraPoints = [...availableCodes].filter((code) => !configuredCodes.has(code)).map((code) => {
        const description = state.explorerKriFormulas?.get(code)?.name || code;
        return {
          code,
          coordinate: "y_axis_rc_code",
          description,
          displayDescription: description,
          format: "",
          hierarchyPath: description,
          indentLevel: 0,
          parentPath: "",
          tableId
        };
      });
      return [...configuredPoints, ...extraPoints];
    })()
    : rawPointsConfig;
}

// Ranking a geographic Z axis needs one value per country, not a complete
// time series for every country. Scan the selected institution's rows once
// at the latest reference date; full series are built only for the page that
// the caller subsequently requests.
export function getExplorerGeographyLatestValues(state, { tableId, selectedXCode = "", selectedYCode = "", referenceLabel = "" } = {}) {
  const values = new Map();
  const indexes = getCompleteAxisColumnIndexes(state?.columns ?? []);
  const references = getExplorerTemplateReferenceDates(state, tableId);
  const latestReference = references.find((reference) => reference.label === referenceLabel) ?? references.at(-1);
  if (!indexes || !latestReference || !state?.selectedJst || !tableId) return values;

  const xCode = normalizeAxisCode(selectedXCode, "x");
  const yCode = normalizeAxisCode(selectedYCode, "y");
  let cache = geographyLatestValuesByRows.get(state.rows);
  if (!cache) geographyLatestValuesByRows.set(state.rows, cache = new Map());
  const cacheKey = [state.selectedJst, tableId, xCode, yCode, latestReference.index].join("\u001f");
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const indexedRows = getIndexedRowsByTableJst(state, tableId);
  const tableRows = state.dataIndexes
    ? indexedRows
    : (state.rows ?? []).filter((row) => row[indexes.tableId] === tableId
      && row[indexes.institutionId] === state.selectedJst);
  for (const row of tableRows) {
    if (xCode && normalizeAxisCode(row[indexes.xAxisRcCode], "x") !== xCode) continue;
    if (yCode && normalizeAxisCode(row[indexes.yAxisRcCode], "y") !== yCode) continue;
    const zCode = normalizeAxisCode(row[indexes.zAxisRcCode], "z");
    if (!zCode) continue;
    const rawValue = String(row[latestReference.index] ?? "").trim();
    const value = rawValue ? parseNumericValue(rawValue, NaN) : NaN;
    if (!Number.isFinite(value)) continue;
    values.set(zCode, (values.get(zCode) ?? 0) + value);
  }
  cache.set(cacheKey, values);
  if (cache.size > 64) cache.delete(cache.keys().next().value);
  return values;
}

export function buildExplorerAxisSeries(state, options = {}) {
  const axis = ["x", "y", "z"].includes(options.axis) ? options.axis : "y";
  const tableId = options.tableId || EXPLORER_TARGET.tableId;
  // A template can split its y-axis reference points across several
  // selectable sections sharing the same real tableId (see
  // EXPLORER_TEMPLATE_ROW_SECTIONS) - the row config is then looked up
  // under this section-specific id while every actual data row still
  // matches on the real tableId.
  const yConfigTableId = options.yConfigTableId || tableId;
  // Not defaulted to EXPLORER_TARGET.xAxisRcCode like the very first render
  // used to need: ensureExplorerTemplateSelections (the only real caller,
  // via renderExplorer) always resolves this first, to either a real code
  // or a genuinely empty string for a template with no x axis at all (e.g.
  // KRI) - substituting another template's code here would silently filter
  // out every row for one that has none.
  const selectedXCode = normalizeAxisCode(options.selectedXCode || "", "x");
  const selectedYCode = normalizeAxisCode(options.selectedYCode || "", "y", tableId);
  const rawSelectedZCode = normalizeAxisCode(options.selectedZCode || "", "z");
  // "All Currency" (see explorerTableHasCurrencyZAxis) resolves to an empty
  // selectedZCode, which matchesSelectedAxis then requires to be an
  // explicit blank z_axis_rc_code on the row (the pre-aggregated total the
  // source data already provides) rather than a wildcard across every
  // currency - see the requireBlankZ option threaded through below.
  const selectedZCode = rawSelectedZCode === EXPLORER_ALL_CURRENCIES_CODE ? "" : rawSelectedZCode;
  const indexes = getCompleteAxisColumnIndexes(state.columns);
  const pointsConfig = getExplorerAxisPointsConfig(state, tableId, axis, yConfigTableId);

  // KRI and geographic Z axes can list many points; computing every full
  // date-by-date series is the expensive part. Restrict configured points
  // before matching data so pagination only calculates the visible page.
  const limitedPointsConfig = (axis === "y" || axis === "z") && options.onlyCodes
    ? pointsConfig.filter((point) => options.onlyCodes.has(point.code))
    : pointsConfig;

  if (state.explorerPointsError) {
    return {
      dateColumns: [],
      matchCount: 0,
      rows: [],
      status: state.explorerPointsError
    };
  }

  if (!indexes || !state.selectedJst) {
    return {
      dateColumns: [],
      matchCount: 0,
      rows: [],
      status: "Chargez un CSV puis choisissez une JST."
    };
  }

  // The reference-date columns are a single global list shared by every
  // table in the CSV. In a dataset that mixes reporting frequencies (some
  // tables monthly, others quarterly), a quarterly table would otherwise
  // inherit every other table's monthly columns too - showing several
  // empty columns per quarter, each mislabeled with the same quarter tag.
  // Keep only the columns this table actually reports on (any JST).
  const dateColumns = axis === "template"
    ? getReferenceColumns(state.columns)
    : getExplorerTemplateReferenceDates(state, tableId);
  const selections = {
    selectedXCode,
    selectedYCode,
    selectedZCode
  };
  const inheritedFormat = getSelectedFilterFormat(state, tableId, axis, selections);
  const zPointsConfig = axis === "z" && limitedPointsConfig.length > 0 && explorerTableOffersAllCurrencies(state, tableId)
    ? [createAllCurrenciesPoint(), ...limitedPointsConfig]
    : limitedPointsConfig;
  const rowSeries = axis === "template"
    ? buildTemplateSeriesRows(state, indexes, dateColumns, options.templates ?? [], options.templateSelections ?? {})
    : pointsConfig.length === 0
      ? buildDataDerivedAxisSeriesRows(state, indexes, dateColumns, tableId, axis, selections, inheritedFormat)
      : buildConfiguredAxisSeriesRows(state, indexes, dateColumns, tableId, axis, zPointsConfig, selections, inheritedFormat);

  const matchCount = rowSeries.reduce((total, row) => total + row.matchCount, 0);

  return {
    dateColumns: dateColumns.map((column) => ({
      date: column.date,
      label: formatReferenceDate(column.date)
    })),
    matchCount,
    rows: rowSeries,
    // A row-with-no-data-for-this-JST just shows as dashes (see the
    // stability fix in getPreferredExplorerAxisCodes) rather than being
    // flagged with a banner - see the "Empty" badge on the template list
    // instead (isExplorerTemplateEmptyForJst in explorerView.js).
    status: ""
  };
}

function getAxisPoints(points, tableId, axis) {
  return points.filter((point) => (
    point.tableId === tableId
    && point.coordinate === `${axis}_axis_rc_code`
  ));
}

function createAllCurrenciesPoint() {
  return {
    code: EXPLORER_ALL_CURRENCIES_CODE,
    description: EXPLORER_ALL_CURRENCIES_LABEL,
    displayDescription: EXPLORER_ALL_CURRENCIES_LABEL,
    format: "",
    hierarchyPath: EXPLORER_ALL_CURRENCIES_LABEL,
    indentLevel: 0,
    parentPath: ""
  };
}

function buildConfiguredAxisSeriesRows(state, indexes, dateColumns, tableId, axis, pointsConfig, selections, inheritedFormat) {
  return pointsConfig.map((point) => {
    const matchedRows = getRowsForAxisPoint(state, indexes, tableId, axis, point.code, selections);
    return {
      code: point.code,
      description: point.description,
      displayDescription: point.displayDescription,
      format: point.format || inheritedFormat,
      hierarchyPath: point.hierarchyPath,
      indentLevel: point.indentLevel,
      matchCount: matchedRows.length,
      parentPath: point.parentPath,
      values: buildValues(dateColumns, matchedRows, tableId)
    };
  });
}

// Fallback for a table with no static row/column/tab reference at all for
// this axis in ITS_all_dimension_mapping.csv (e.g. C_77.00, which only has
// x-axis points defined): discover whatever codes actually appear in the
// data instead, with a plain "<AXIS> <code>" label and no hierarchy. Used
// for any of x/y/z, not just x - a table missing y-axis config previously
// bailed out entirely ("Configuration en attente") even though the y
// codes were selectable (and looked configured) via the axis dropdown,
// which came from this exact same data-derived fallback.
function buildDataDerivedAxisSeriesRows(state, indexes, dateColumns, tableId, axis, selections, inheritedFormat) {
  const axisIndexKey = `${axis}AxisRcCode`;
  const coordinate = `${axis}_axis_rc_code`;
  const matchedRowsByCode = new Map();
  const indexedCodes = tableId === "C_08.02" && axis === "y"
    ? getIndexedAxisCodes(state, tableId, axis)
    : getIndexedAxisCodesAnyJst(state, tableId, axis);
  const codes = indexedCodes.length > 0 || state.dataIndexes
    ? indexedCodes
    : [...new Set(state.rows
        .filter((row) => row[indexes.tableId] === tableId
          && (tableId !== "C_08.02" || axis !== "y" || row[indexes.institutionId] === state.selectedJst))
        .map((row) => normalizeAxisCode(row[indexes[axisIndexKey]], axis, tableId))
        .filter(Boolean))]
      .sort((left, right) => left.localeCompare(right, "fr"));
  const rowsToGroup = axis === "z" && explorerTableOffersAllCurrencies(state, tableId)
    ? getRowsForTableJst(state, indexes, tableId).filter((row) => (
      matchesSelectedAxis(row, indexes, "x", selections.selectedXCode, "z", tableId)
      && matchesSelectedAxis(row, indexes, "y", selections.selectedYCode, "z", tableId)
    ))
    : getRowsForPartialSelection(state, indexes, tableId, {
      ...selections,
      [`selected${axis.toUpperCase()}Code`]: ""
    });

  rowsToGroup.forEach((row) => {
    const code = normalizeAxisCode(row[indexes[axisIndexKey]], axis, tableId);
    if (!code) return;

    if (!matchedRowsByCode.has(code)) matchedRowsByCode.set(code, []);
    matchedRowsByCode.get(code).push(row);
  });

  const configuredMappings = state.dimensionMapping?.list?.(tableId, coordinate, { includeInternalParents: true }) ?? [];
  const hierarchyResolver = createCoordinateHierarchyResolver(configuredMappings, {
    legacySlashPaths: !state.dimensionMapping?.hasParentCoordinateCode
  });

  const dataDerivedRows = codes
    .map((code) => {
      const matchedRows = matchedRowsByCode.get(code) ?? [];
      const mapping = state.dimensionMapping?.find(tableId, coordinate, code);
      const description = mapping?.description || `${axis.toUpperCase()} ${code}`;
      const hierarchy = hierarchyResolver.resolve(mapping ?? {
        tableId,
        coordinate,
        code,
        description
      });

      return {
        code,
        description,
        fullDescription: hierarchy.components.join(" / "),
        displayDescription: hierarchy.label,
        format: mapping?.format || inheritedFormat,
        hierarchyPath: hierarchy.path,
        pathComponents: hierarchy.components,
        indentLevel: hierarchy.level,
        matchCount: matchedRows.length,
        parentPath: hierarchy.parentPath,
        values: buildValues(dateColumns, matchedRows, tableId)
      };
    });
  if (axis !== "z" || !explorerTableOffersAllCurrencies(state, tableId)) return dataDerivedRows;

  // C_84.00 before framework 4.2 has no configured Z members. Its blank-Z
  // total is still a reported point and must be selectable alongside the
  // currency codes, without summing those currency rows into it.
  const totalRows = getRowsForPartialSelection(state, indexes, tableId, {
    ...selections, selectedZCode: ""
  });
  return [{
    ...createAllCurrenciesPoint(),
    matchCount: totalRows.length,
    values: buildValues(dateColumns, totalRows, tableId)
  }, ...dataDerivedRows];
}

function buildTemplateSeriesRows(state, indexes, dateColumns, templates, templateSelections) {
  return templates.map((template) => {
    const templateId = template.id ?? template.tableId;
    const tableId = template.tableId;
    const selections = normalizeTemplateSelections(templateSelections[templateId], tableId);
    const matchedRows = getRowsForCompleteSelection(state, indexes, tableId, selections);
    const format = getSelectedFilterFormat(state, tableId, "template", selections);

    return {
      code: templateId,
      description: template.label || templateId,
      displayDescription: template.label || templateId,
      format,
      hierarchyPath: template.label || templateId,
      indentLevel: 0,
      matchCount: matchedRows.length,
      parentPath: "",
      values: buildValues(dateColumns, matchedRows, tableId)
    };
  });
}

function normalizeTemplateSelections(selections = {}, tableId = "") {
  return {
    selectedXCode: normalizeAxisCode(selections.selectedXCode || EXPLORER_TARGET.xAxisRcCode, "x"),
    selectedYCode: normalizeAxisCode(selections.selectedYCode || "", "y", tableId),
    selectedZCode: normalizeAxisCode(selections.selectedZCode || "", "z")
  };
}

function getRowsForAxisPoint(state, indexes, tableId, axis, pointCode, selections) {
  // Building the synthetic "All Currency" row itself (only reachable when
  // z is the browsed axis - see createAllCurrenciesPoint): match x/y, and
  // (see matchesSelectedAxis) the row whose own z_axis_rc_code is blank -
  // not a real z_axis_rc_code value, which this sentinel will never equal.
  if (axis === "z" && pointCode === EXPLORER_ALL_CURRENCIES_CODE) {
    return getRowsForPartialSelection(state, indexes, tableId, { ...selections, selectedZCode: "" });
  }

  const pointSelections = {
    selectedXCode: axis === "x" ? pointCode : selections.selectedXCode,
    selectedYCode: axis === "y" ? pointCode : selections.selectedYCode,
    selectedZCode: axis === "z" ? pointCode : selections.selectedZCode
  };

  // Before CRR3, C_08.05 had no Z axis. Its blank-Z observations are the
  // historical counterpart of the new "All exposure classes" total only.
  // Keep the portfolio-specific CRR3 tabs separate from that old total.
  if (tableId === "C_08.05" && pointSelections.selectedZCode === "qx01") {
    return getRowsForTableJst(state, indexes, tableId).filter((row) => {
      const zCode = normalizeAxisCode(row[indexes.zAxisRcCode], "z");
      return (zCode === "" || zCode === "qx01")
        && matchesSelectedAxis(row, indexes, "x", pointSelections.selectedXCode, "template", tableId)
        && matchesSelectedAxis(row, indexes, "y", pointSelections.selectedYCode, "template", tableId);
    });
  }

  if (canUseCompleteCoordinateIndex(pointSelections)) {
    return getRowsForCompleteSelection(state, indexes, tableId, pointSelections);
  }

  const indexedRows = getIndexedRowsByAxisPoint(state, tableId, axis, pointCode);
  const rowsToFilter = indexedRows.length > 0 || state.dataIndexes
    ? indexedRows
    : getRowsForTableJst(state, indexes, tableId);

  const zMatchOptions = { requireBlankZ: explorerTableHasCurrencyZAxis(state, tableId) };
  return rowsToFilter.filter((row) => (
    matchesSelectedAxis(row, indexes, "x", selections.selectedXCode, axis, tableId)
    && matchesSelectedAxis(row, indexes, "y", selections.selectedYCode, axis, tableId)
    && matchesSelectedAxis(row, indexes, "z", selections.selectedZCode, axis, tableId, zMatchOptions)
    && normalizeAxisCode(row[indexes[`${axis}AxisRcCode`]], axis, tableId) === pointCode
  ));
}

function getRowsForCompleteSelection(state, indexes, tableId, selections) {
  if (canUseCompleteCoordinateIndex(selections)) {
    return getIndexedRowsByCoordinates(state, tableId, selections);
  }

  return getRowsForPartialSelection(state, indexes, tableId, selections);
}

function getRowsForPartialSelection(state, indexes, tableId, selections) {
  const anchor = getBestPartialSelectionAnchor(state, tableId, selections);
  const rowsToFilter = anchor
    ? getIndexedRowsByAxisPoint(state, tableId, anchor.axis, anchor.code)
    : getRowsForTableJst(state, indexes, tableId);

  if ((anchor && rowsToFilter.length === 0 && state.dataIndexes) || rowsToFilter.length === 0) return [];

  const zMatchOptions = { requireBlankZ: explorerTableHasCurrencyZAxis(state, tableId) };
  return rowsToFilter.filter((row) => (
    matchesSelectedAxis(row, indexes, "x", selections.selectedXCode, "template", tableId)
    && matchesSelectedAxis(row, indexes, "y", selections.selectedYCode, "template", tableId)
    && matchesSelectedAxis(row, indexes, "z", selections.selectedZCode, "template", tableId, zMatchOptions)
  ));
}

function getBestPartialSelectionAnchor(state, tableId, selections) {
  return [
    { axis: "z", code: selections.selectedZCode },
    { axis: "y", code: selections.selectedYCode },
    { axis: "x", code: selections.selectedXCode }
  ].find((selection) => (
    selection.code
    && getIndexedRowsByAxisPoint(state, tableId, selection.axis, selection.code).length > 0
  ));
}

function getRowsForTableJst(state, indexes, tableId) {
  const indexedRows = getIndexedRowsByTableJst(state, tableId);
  if (indexedRows.length > 0 || state.dataIndexes) return indexedRows;

  return state.rows.filter((row) => (
    row[indexes.jstCode] === state.selectedJst
    && row[indexes.tableId] === tableId
  ));
}

function canUseCompleteCoordinateIndex(selections) {
  return Boolean(
    selections.selectedXCode
    && selections.selectedYCode
    && selections.selectedZCode
  );
}

function getSelectedFilterFormat(state, tableId, activeAxis, selections) {
  const axisSelections = [
    { axis: "y", code: selections.selectedYCode, coordinate: "y_axis_rc_code" },
    { axis: "z", code: selections.selectedZCode, coordinate: "z_axis_rc_code" },
    { axis: "x", code: selections.selectedXCode, coordinate: "x_axis_rc_code" }
  ];

  for (const selection of axisSelections) {
    if (selection.axis === activeAxis || !selection.code) continue;

    const format = getAxisCodeFormat(state, tableId, selection.coordinate, selection.code);
    if (format) return format;
  }

  return "";
}

function getAxisCodeFormat(state, tableId, coordinate, code) {
  const configuredPoint = (state.explorerPoints ?? []).find((point) => (
    point.tableId === tableId
    && point.coordinate === coordinate
    && point.code === code
  ));

  if (configuredPoint?.format) return configuredPoint.format;

  return state.dimensionMapping?.find(tableId, coordinate, code)?.format || "";
}

function matchesSelectedAxis(row, indexes, axis, selectedCode, activeAxis, tableId, { requireBlankZ = false } = {}) {
  if (axis === activeAxis) return true;
  if (!selectedCode) {
    // A currency Z-axis table's "All Currency" selection resolves to an
    // empty selectedZCode (see buildExplorerAxisSeries), meaning "match
    // only the row whose own z_axis_rc_code is blank" - the pre-aggregated
    // total the source data already provides. Treating it as "ignore Z"
    // instead would sum that total together with every individual
    // currency row on top of it.
    return axis === "z" && requireBlankZ ? isBlankAxisCode(row, indexes, axis) : true;
  }
  return normalizeAxisCode(row[indexes[`${axis}AxisRcCode`]], axis, tableId) === selectedCode;
}

function isBlankAxisCode(row, indexes, axis) {
  return normalizeAxisCode(row[indexes[`${axis}AxisRcCode`]], axis) === "";
}

function buildValues(dateColumns, matchedRows, tableId) {
  return dateColumns.map((column) => ({
    date: column.date,
    label: formatReferenceDate(column.date),
    value: matchedRows.length === 0 || (tableId === "C_08.02"
      && !matchedRows.some((row) => String(row[column.index] ?? "").trim()))
      ? null
      : matchedRows.reduce((total, row) => total + parseNumericValue(row[column.index]), 0)
  }));
}
