import { getExplorerTemplateReferenceDates, getExplorerTaxonomyUnavailableReferenceLabels } from "../data/explorerReferenceDates.js";
import { buildGeographyPagePlan } from "../data/geographyPagination.js";
import { analyzeExplorerQuarterlyContributors, analyzeExplorerSelectionHistory, buildExplorerSelectionHistory } from "../data/explorerSelectionInsights.js?v=20261108-quarterly-contributors";
import { buildExplorerXYSeries, buildExplorerXYHeaders } from "../data/explorerXY.js?v=20260922-xy-header-dedupe";
import { createExplorerSelectionHistory, sameExplorerSelection } from "../data/explorerSelectionHistory.js";
import { buildExplorerAxisSeries, EXPLORER_TARGET, getExplorerAxisPointsConfig, getExplorerGeographyLatestValues } from "../data/timeSeries.js?v=20261005-geography-contributors";
import { normalizeAxisCode } from "../data/core/axisCode.js?v=20260921-z-axis-padding";
import { GEOGRAPHIC_COUNTRY_TEMPLATES, normalizeGeographicCountryCode } from "../data/geographicCountryAxis.js";
import { createUrlState, readUrlStateParams, replaceUrlState } from "./urlState.js";
import { getCompleteAxisColumnIndexes } from "../data/core/axisColumns.js?v=20260925-institution-id";
import { getIndexedRowsByTableJst } from "../data/dataIndex.js?v=20260925-institution-id";
import { formatContributionPercentValue, formatMetricValue, formatSignedMetricValue, getUnitDefinition, isPercentFormat, isUnitFormat, isTwoDecimalUnitFormat } from "../data/core/formatting.js?v=20260925-percent-scale";
import { getReferenceColumns, parseNumericValue } from "../data/core/referenceColumns.js";
import { clampCostOfRiskSmoothingWindow, formatReferenceQuarterLabel } from "../data/costOfRisk.js?v=20260928-local-description";
import {
  getBenchmarkLabel,
  getBenchmarkPointValue,
  getBenchmarkRows,
  getBenchmarkValueFormat,
  getExplorerSelectionsForAxisCode,
  getPeerBenchmarkJstCodes
} from "../data/explorerBenchmark.js?v=20260917-kri-data-only-rows";
import { destroyExplorerBenchmarkChart, renderExplorerBenchmarkView } from "./explorerBenchmarkView.js?v=20261021-cons-conso";
import {
  buildExplorerDisplayRows,
  createVirtualExplorerRow,
  EXPLORER_ALL_CURRENCIES_CODE,
  EXPLORER_ALL_CURRENCIES_LABEL,
  getAvailableExplorerAxisCodes,
  getConfiguredExplorerAxisCodes,
  getExplicitPaths,
  getExplorerAxisOptions,
  getExplorerContributionRatio,
  getExplorerRowsForTemplate,
  getExplorerTemplates,
  explorerTableHasCurrencyZAxis,
  explorerTableOffersAllCurrencies,
  getHierarchyAncestorPaths,
  getParentPaths,
  getSelectedExplorerCodeForAxis,
  getVisibleExplorerAxes,
  hasExplorerSelectedCombination,
  isExplorerContributionChild,
  normalizeExplorerSeriesRow,
  normalizeHierarchyPath,
  splitHierarchyPath
} from "../data/explorer.js?v=20260928-template-taxonomy";
import { getExplorerDefaultExpandDepth } from "../data/explorerDefaultExpandDepth.js";
import { groupExplorerTemplatesByFamily } from "../data/explorerTemplateGroups.js?v=20260917-funding-plan-last";
import {
  describeExplorerKriOffset,
  EXPLORER_KRI_FORMULA_FUNCTION_LABELS,
  normalizeKriFormulaTemplateId,
  parseKriFormula
} from "../data/explorerKriFormula.js?v=20261005-formula-navigation";
import { getLatestState } from "./appState.js";
import { getTaxonomyDataForTemplateFramework, getTaxonomyFrameworkForDate } from "../data/taxonomyDimensionData.js?v=20260929-reference-taxonomy";
import { getInstitutionDisplayInfo, matchesInstitutionSearch } from "../data/institutionDictionary.js?v=20261113-compact-shell-v2";
import { createUnitFilterChip, createUnitSelectionPanel, getUnitFilterLabel, UNIT_FILTER_OPTIONS } from "./unitFilterView.js?v=20260910-context-title-only";
import { downloadExcelWorkbook } from "./excelWorkbook.js?v=20260916-raw-unit";
import { buildExplorerQueryFromPoints } from "../data/explorerHiveQuery.js?v=20260925-institution-id";
import { showExplorerQueryDialog } from "./explorerQueryDialog.js?v=20260917-query-light-en";
import { showContextMenu } from "./contextMenu.js?v=20260911-explorer-denominator";

let rerenderApp = () => {};
let setActiveModule = () => {};
let updateSelectedJst = () => {};
let updateSelectedUnit = () => {};
let updatePeerDisplayMode = () => {};
let updateExplorerTaxonomy = () => {};
let lastExplorerTaxonomyRequestKey = "";
let activeExplorerTemplateId = EXPLORER_TARGET.tableId;
let hasAppliedUrlTemplate = false;
let hasInteractedWithExplorerSelection = false;
const explorerTemplateContexts = new Map();
const explorerSelectionHistories = new Map();
const explorerTemporalHistoricalAxisCodesByRows = new WeakMap();
let explorerXYHeaderObserver = null;
let explorerHistoryReplay = false;
let explorerHistoryRestoredSelection = null;

const explorerTemplateAxisState = {
  scroll: { left: 0, top: 0 },
  search: ""
};
const EXPLORER_STICKY_PARENT_ROW_HEIGHT = 28;
const TEMPLATE_URL_PARAM = "template";
const AXIS_URL_PARAM = "axis";
const ROW_URL_PARAM = "row";
const COLUMN_URL_PARAM = "column";
const TAB_URL_PARAM = "tab";
const EXPLORER_DISPLAY_URL_PARAM = "explorer_display";
const EXPLORER_SEARCH_URL_PARAM = "explorer_search";
const EXPLORER_HISTORY_PERIODS_URL_PARAM = "explorer_history_periods";
const EXPLORER_GEOGRAPHY_LAYOUT_URL_PARAM = "explorer_geography_layout";
const EXPLORER_GEOGRAPHY_SEARCH_URL_PARAM = "explorer_geography_search";
const EXPLORER_GEOGRAPHY_PAGE_URL_PARAM = "explorer_geography_page";
const EXPLORER_REFERENCE_URL_PARAM = "explorer_reference_date";
const EXPLORER_ANCHOR_REFERENCE_URL_PARAM = "explorer_anchor_date";
const EXPLORER_CONTEXT_URL_PARAM = "explorer_context";
const EXPLORER_INSTITUTION_VIEW_URL_PARAM = "explorer_institutions";
const EXPLORER_CONTEXT_TOPICS = new Set([
  "jst-code", "reference-date", "unit", "display-mode", "benchmark-mode",
  "kri-formula", "geography", "peer-selection", "description"
]);
const EXPLORER_INLINE_FILTER_TOPICS = new Set([
  "jst-code", "reference-date", "unit", "display-mode"
]);
const EXPLORER_SELECTION_DESCRIPTION_ENABLED = true;
// 8 prior periods at quarterly cadence is roughly the old default (current
// year + 2 prior years); other frequencies now get the same period count,
// just in their own unit (see getExplorerHistoryUnitLabel).
const DEFAULT_EXPLORER_HISTORY_PERIODS = 8;
const EXPLORER_GEOGRAPHIC_TEMPLATES = new Map(
  [...GEOGRAPHIC_COUNTRY_TEMPLATES].map((tableId) => [tableId, "z"])
);
const EXPLORER_GEOGRAPHY_LAYOUTS = [
  { value: "alphabetical", label: "Alphabetical", description: "A flat A–Z list of all available countries" },
  { value: "euro-first", label: "Euro area focus", description: "Euro area, other EU countries, then the rest of the world" },
  { value: "world-regions", label: "World Region", description: "Countries grouped into broad geographical areas" },
  { value: "relevance", label: "Top Contributors", description: "All countries ranked by the selected value at the latest reference date" }
];
const EURO_AREA_CODES = new Set("AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES".split(" "));
const EU_CODES = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" "));
const EUROPE_CODES = new Set("AD AL AM AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GE GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM TR UA VA XK".split(" "));
const AFRICA_CODES = new Set("AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW".split(" "));
const AMERICAS_CODES = new Set("AG AI AR AW BB BL BM BO BQ BR BS BZ CA CL CO CR CU CW DM DO EC FK GD GF GL GP GS GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PM PR PY SR SV SX TC TT US UY VC VE VG VI".split(" "));
const MIDDLE_EAST_CODES = new Set("AE BH EG IL IQ IR JO KW LB OM PS QA SA SY YE".split(" "));
const EXPLORER_COUNTRY_SEARCH_ALIASES = new Map([
  ["GB", "uk united kingdom great britain britain england"],
  ["US", "usa united states america"],
  ["KR", "south korea korea republic"],
  ["KP", "north korea democratic peoples republic korea"],
  ["CZ", "czech republic czechia"],
  ["NL", "holland netherlands"],
  ["AE", "uae united arab emirates"],
  ["RU", "russia russian federation"]
]);
const REGION_DISPLAY_NAMES = typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["en"], { type: "region" })
  : null;
const EXPLORER_MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en", { month: "short" });
// "months" is the calendar spacing this frequency represents; the actual
// column step is derived at render time from the table's own underlying
// granularity (see getExplorerDateColumnGapMonths), since a mixed dataset
// has some templates reporting monthly and others quarterly.
const EXPLORER_EVOLUTION_OPTIONS = [
  { value: "monthly", label: "Monthly", months: 1, description: "Every reporting month" },
  { value: "quarterly", label: "Quarterly", months: 3, description: "Every reporting quarter" },
  { value: "semiannual", label: "Semiannual", months: 6, description: "Every six months" },
  { value: "annual", label: "Annual", months: 12, description: "Every twelve months" }
];
const EXPLORER_DISPLAY_OPTIONS = [
  { value: "xy", label: "XY view", description: "Y rows × X columns at the selected date, for every template" },
  { value: "temporal", label: "Temporal", description: "All reference dates at the selected frequency" }
];
const EXPLORER_BENCHMARK_MODE_OPTIONS = [
  { value: "explicit", label: "Benchmark", detail: "Named institutions and peer curves" },
  { value: "anonymised", label: "Anonymous benchmark", detail: "Anonymized peer percentile distribution" }
];
// "template" used to be a fourth browsable axis (clicking the template tab
// turned the main table into a list of templates); that mode is retired in
// favor of the always-visible template list in the context panel, so it's
// no longer a value the active axis can resolve to — including from a
// bookmarked/refreshed URL that still has an old ?axis=template.
const EXPLORER_AXIS_VALUES = new Set(["x", "y", "z"]);
// Captured synchronously at module load, before any render can mutate the URL,
// so the originally bookmarked/refreshed selection is never lost to a premature render.
let explorerGlobalDisplayMode = getUrlDisplayModeParam();
const pendingUrlAxis = getUrlAxisParam();
const pendingUrlRow = getUrlRowParam();
const pendingUrlColumn = getUrlColumnParam();
const pendingUrlTab = getUrlTabParam();
const pendingUrlHistoryPeriods = getUrlHistoryPeriodsParam();
const pendingUrlAnchorReference = readUrlStateParams().get(EXPLORER_ANCHOR_REFERENCE_URL_PARAM) ?? "";
let explorerAnchorReferenceLabel = pendingUrlAnchorReference;
let explorerDateColumnSort = null;
let explorerGlobalReferenceLabel = readUrlStateParams().get(EXPLORER_REFERENCE_URL_PARAM) || pendingUrlAnchorReference;
// Evolution frequency and history depth are shared across every template
// (not stored per-template context like the axis selections) - switching
// templates keeps whatever the user picked instead of resetting it.
let explorerGlobalEvolutionFrequency = "quarterly";
let explorerHasDetectedEvolutionFrequency = false;
let explorerGlobalHistoryPeriods = pendingUrlHistoryPeriods;
let explorerStickyFrame = 0;
// Defaults to expanded - a first-time visitor needs the context panel
// visible to understand what they're looking at, so only an explicit
// "collapsed" in the URL (see setExplorerContextDetailCollapsed) starts it
// closed.
const initialExplorerContext = readUrlStateParams().get(EXPLORER_CONTEXT_URL_PARAM) ?? "";
let explorerContextDetailCollapsed = initialExplorerContext === "collapsed";
const EXPLORER_CONTEXT_WIDTH_KEY = "agora-explorer-context-width";
const SHARED_CONTEXT_WIDTH_EVENT = "agora:context-panel-width";
function readExplorerContextWidth() {
  try { return Number(window.localStorage.getItem(EXPLORER_CONTEXT_WIDTH_KEY)); }
  catch { return NaN; }
}
function rememberExplorerContextWidth(width) {
  try { window.localStorage.setItem(EXPLORER_CONTEXT_WIDTH_KEY, String(Math.round(width))); }
  catch { /* Local files can have storage disabled. The current layout still works. */ }
}
const storedExplorerContextWidth = readExplorerContextWidth();
let explorerContextWidth = Number.isFinite(storedExplorerContextWidth) && storedExplorerContextWidth >= 160
  ? Math.min(storedExplorerContextWidth, 640) : 300;
let explorerContextRestoreWidth = explorerContextWidth;
let explorerBenchmarkExpanded = false;
let explorerBenchmarkSmoothingWindow = 1;
let explorerBenchmarkLastSmoothingWindow = 4;
let explorerBenchmarkFocusYAxis = false;
let explorerReturnTarget = null;
let shouldFocusOpenedExplorerPoint = false;
let shouldRevealExplorerAxisSelection = false;
let lastRenderedExplorerTableSeries = null;
let lastRenderedExplorerSelectedUnit = null;
let explorerInstitutionTableVisible = readUrlStateParams().get(EXPLORER_INSTITUTION_VIEW_URL_PARAM) === "1";
let explorerInstitutionPageIndex = 0;
let explorerInstitutionLastSelectedJst = "";
let explorerInstitutionPageInitialized = false;
const EXPLORER_INSTITUTION_PAGE_SIZE = 30;
const explorerBenchmarkCacheByRows = new WeakMap();
let lastRenderedExplorerParentPaths = new Set();
// The exact state object last passed to renderExplorer - used only to tell
// the store producing a new state with nothing but peerDisplayMode different
// (see isExplorerTableUnaffectedByStateChange) apart from a local UI action
// wanting a full re-render (rerenderApp reuses the same state object, so it
// is never mistaken for the former).
let lastExplorerRenderedState = null;
let explorerCellDrag = null;
let explorerCellRanges = [];
let explorerCellRangePreview = null;
let explorerQueryPoints = [];
let suppressNextExplorerRowClick = false;
let explorerContextTopic = EXPLORER_CONTEXT_TOPICS.has(initialExplorerContext)
  && initialExplorerContext !== "description"
  && !EXPLORER_INLINE_FILTER_TOPICS.has(initialExplorerContext) ? initialExplorerContext : "";
let explorerSelectionDescriptionExpanded = initialExplorerContext === "description";
let explorerDescriptionTableFocusRequested = false;
let explorerContributorHighlight = null;
let explorerContributorPopover = null;
let explorerContributorPopoverAnchor = null;
let explorerContributorPopoverFrame = 0;
const explorerSharedGeography = {
  selectedZCode: "",
  expandedPaths: new Set(),
  treeViewMode: null,
  defaultExpandedPathsInitialized: false
};
const explorerSharedIrrbbCurrency = { selectedZCode: "" };
let explorerRatioPopover = null;
let explorerRatioPopoverHideTimer = 0;
let explorerRatioPopoverBadge = null;
let explorerRatioPopoverOutsideClickHandler = null;
// Which KRI's formula the "KRI formula" panel shows - tracked separately
// from the current axis selection so that jumping to a referenced cell's
// own template (see openExplorerKriFormulaCellRef) can change the active
// template/selection without the formula panel itself changing.
let pinnedKriFormulaCode = null;
// Which kriref codes the user has expanded with the "+" toggle (see
// createExplorerKriFormulaReferenceNode) - a cellref click re-renders the
// whole panel (openExplorerKriFormulaCellRef), which used to rebuild every
// toggle from scratch as collapsed. Keyed by code and reset only when the
// panel's own root KRI changes (see renderExplorerKriFormulaPanel), so
// expansions survive a cellref-triggered rerender but don't leak into an
// unrelated KRI's tree.
let explorerKriFormulaExpandedCodes = new Set();
let explorerKriFormulaExpandedRootCode = null;
// A cellref range (e.g. Row 0030-0070) resolves to more than one real row -
// only the first becomes the real selection (see
// openExplorerKriFormulaCellRef), the rest are queued here to get the
// peek-only highlight once the freshly switched template's table exists.
let pendingExplorerCellRefPeekCodes = null;
// KRI can list thousands of indicators, and rendering them all up front is
// exactly the heavy-table cost this app otherwise avoids via lazy tree
// rendering - so, for KRI's row axis only, the table shows one strict page
// of EXPLORER_KRI_PAGE_SIZE rows at a time (see renderExplorer's
// isKriRowAxis branch and createExplorerKriPaginationFoot) instead of
// building - or even computing - every row at once. No infinite scroll here
// on purpose: a page always caps at exactly this many rows, never more.
const EXPLORER_KRI_PAGE_SIZE = 20;
const EXPLORER_GEOGRAPHY_PAGE_SIZE = 20;
let explorerKriPageIndex = 0;
// Identifies the current row set (template/dataset/JST/search) so a
// genuinely new list resets back to the first page, while re-rendering the
// same list (a plain selection click) keeps whatever page the user is on.
let explorerKriPageResetKey = "";
// How many KRIs actually match the current view (post-search) - set right
// before building the series (see renderExplorer), read by
// createExplorerKriPaginationFoot to show "Page X of Y".
let explorerKriTotalMatchCount = 0;
let explorerGeographyPageIndex = getUrlGeographyPageIndex();
let hasAppliedInitialGeographyPage = false;
let explorerGeographyPageResetKey = "";
let explorerGeographyTotalMatchCount = 0;
let explorerPeerSelectionActions = null;
let explorerAdvancedSearchQuery = readUrlStateParams().get(EXPLORER_SEARCH_URL_PARAM) ?? "";
let explorerInlineFilterTopic = "";
let explorerGeographyLayout = getUrlGeographyLayoutParam();
let explorerGeographySearch = readUrlStateParams().get(EXPLORER_GEOGRAPHY_SEARCH_URL_PARAM) ?? "";
let explorerGeographySearchDraft = explorerGeographySearch;
let explorerAdvancedSearchTimer = 0;
let explorerAdvancedSearchCache = null;
let explorerAdvancedSearchAutoFocusKey = "";
let explorerSearchSelectionCache = null;
let explorerConceptIndexCache = null;
let explorerSearchablePointsCache = null;
let explorerSearchSuggestionIndex = -1;
let shouldCenterExplorerReferenceColumn = false;

const elements = {
  explorerAxisButtons: [...document.querySelectorAll("[data-explorer-axis]")],
  explorerXYAxisSummary: document.querySelector(".explorer-xy-axis-summary"),
  explorerXYAxisCaptions: {
    x: document.querySelector('[data-explorer-xy-caption="x"]'),
    y: document.querySelector('[data-explorer-xy-caption="y"]')
  },
  explorerAxisCaptions: {
    template: document.querySelector('[data-axis-caption="template"]'),
    x: document.querySelector('[data-axis-caption="x"]'),
    y: document.querySelector('[data-axis-caption="y"]'),
    z: document.querySelector('[data-axis-caption="z"]')
  },
  explorerActiveFilters: document.querySelector("#explorer-active-filters"),
  explorerAdvancedSearch: document.querySelector("#explorer-advanced-search"),
  explorerSearchControl: document.querySelector(".explorer-search-control"),
  explorerSearchSuggestions: document.querySelector("#explorer-search-suggestions"),
  explorerBenchmarkChart: document.querySelector("#explorer-benchmark-chart"),
  explorerBenchmarkCollapse: document.querySelector("#explorer-benchmark-collapse"),
  explorerBenchmarkExpand: document.querySelector("#explorer-benchmark-expand"),
  explorerBenchmarkExpandedChart: document.querySelector("#explorer-benchmark-expanded-chart"),
  explorerBenchmarkExpandedSlot: document.querySelector("#explorer-benchmark-expanded-slot"),
  explorerBenchmarkPreviewSlot: document.querySelector("#explorer-benchmark-preview-slot"),
  explorerBenchmarkPreview: document.querySelector(".explorer-benchmark-preview"),
  explorerBenchmarkView: document.querySelector("#explorer-benchmark-view"),
  explorerContextDetail: document.querySelector("#explorer-context-detail"),
  explorerContextResizer: document.querySelector("#explorer-context-resizer"),
  explorerContextPanel: document.querySelector("#explorer-context-panel"),
  explorerSelectionHistory: document.querySelector("#explorer-selection-history"),
  globalReferenceSelect: document.querySelector("#global-reference-select"),
  explorerContextSelection: document.querySelector("#explorer-context-selection"),
  explorerCellRangeBanner: document.querySelector("#explorer-cell-range-banner"),
  explorerQueryButton: document.querySelector("#explorer-query-button"),
  explorerEmpty: document.querySelector("#explorer-empty"),
  explorerExcelExport: document.querySelector("#explorer-excel-export"),
  explorerMainPane: document.querySelector(".explorer-main-pane"),
  explorerWorkspace: document.querySelector(".explorer-workspace"),
  explorerTable: document.querySelector("#explorer-table"),
  explorerTableWrap: document.querySelector(".metric-table-wrap"),
  explorerKriPagination: document.querySelector("#explorer-kri-pagination"),
  explorerGeographyPagination: document.querySelector("#explorer-geography-pagination"),
  explorerTemplateControl: document.querySelector("[data-explorer-template-control]"),
  unitSelect: document.querySelector("#unit-select")
};

export function wireExplorerUi(actions, rerender) {
  rerenderApp = rerender;
  updateExplorerTaxonomy = actions.updateExplorerTaxonomy ?? (() => {});
  setActiveModule = actions.setActiveModule;
  updateSelectedJst = actions.updateSelectedJst;
  updateSelectedUnit = actions.updateSelectedUnit;
  updatePeerDisplayMode = actions.updatePeerDisplayMode;
  elements.explorerActiveFilters?.addEventListener("click", (event) => {
    if (event.target.closest("button") && !event.target.closest(".explorer-filter-chip-description")) {
      setExplorerSelectionDescriptionExpanded(false);
    }
    const filterToggle = event.target.closest(".cost-of-risk-filter-chip-toggle");
    const hasInlineDropdown = filterToggle?.parentElement?.querySelector(".explorer-filter-dropdown-toggle");
    if (!event.target.closest(".explorer-filter-dropdown-toggle, .explorer-filter-dropdown") && !hasInlineDropdown) {
      explorerInlineFilterTopic = "";
    }
  }, { capture: true });
  document.addEventListener("pointerdown", (event) => {
    if (!explorerInlineFilterTopic || elements.explorerActiveFilters?.contains(event.target)) return;
    explorerInlineFilterTopic = "";
    renderExplorerActiveFilters(getLatestState());
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest(".explorer-filter-chip-description .cost-of-risk-filter-chip-toggle")) return;
    if (!explorerDescriptionTableFocusRequested && !explorerContributorHighlight) return;
    explorerDescriptionTableFocusRequested = false;
    explorerContributorHighlight = null;
    syncExplorerContributorHighlights();
  }, { capture: true });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !explorerInlineFilterTopic) return;
    const topic = explorerInlineFilterTopic;
    explorerInlineFilterTopic = "";
    renderExplorerActiveFilters(getLatestState());
    elements.explorerActiveFilters?.querySelector(`[data-explorer-filter-dropdown="${topic}"]`)?.focus();
  });
  elements.globalReferenceSelect?.addEventListener("change", (event) => {
    setExplorerHeaderReference(event.target.value);
  });
  elements.explorerAxisButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (button.disabled) return;

      hasInteractedWithExplorerSelection = true;
      saveExplorerScrollPosition();
      const requestedAxis = button.getAttribute("data-explorer-axis") || "y";
      explorerInstitutionTableVisible = false;
      getActiveExplorerContext().activeAxis = requestedAxis;
      shouldRevealExplorerAxisSelection = true;
      if (requestedAxis === "x" && isExplorerXYView()) shouldCenterExplorerReferenceColumn = true;
      rerenderApp(actions.getState());
    });
  });
  elements.explorerXYAxisSummary?.addEventListener("click", () => {
    const context = getActiveExplorerContext();
    if (!explorerInstitutionTableVisible && context.selectedAxis !== "z") return;
    hasInteractedWithExplorerSelection = true;
    saveExplorerScrollPosition();
    if (context.selectedAxis === "z") context.activeAxis = "y";
    explorerInstitutionTableVisible = false;
    shouldRevealExplorerAxisSelection = true;
    rerenderApp(actions.getState());
  });
  elements.explorerTemplateControl?.addEventListener("click", () => {
    setExplorerSelectionDescriptionExpanded(false);
    const openingTemplatePanel = explorerContextDetailCollapsed || explorerContextTopic !== "";
    revealExplorerContextDetail();
    explorerContextTopic = "";
    renderExplorerAxisTabs();
    renderExplorerActiveFilters(actions.getState());
    renderExplorerContextPanel(actions.getState());
    if (openingTemplatePanel) scheduleExplorerContextOptionReveal(".explorer-template-option.is-active");
  });
  wireExplorerContextResizer();
  elements.explorerTableWrap?.addEventListener("scroll", () => {
    scheduleExplorerStickyParentsUpdate();
    scheduleExplorerContributorPopoverPosition();
  }, { passive: true });
  window.addEventListener("resize", scheduleExplorerContributorPopoverPosition);
  elements.explorerTable.addEventListener("pointerdown", startExplorerCellRangeSelection);
  elements.explorerTable.addEventListener("pointerover", updateExplorerCellRangeSelection);
  elements.explorerTable.addEventListener("click", (event) => {
    if (suppressNextExplorerRowClick) {
      suppressNextExplorerRowClick = false;
      event.preventDefault();
      return;
    }

    if (event.target.closest("td.is-xy-impossible, td.is-taxonomy-unavailable")) return;

    const toggle = event.target.closest("[data-toggle-path]");
    if (toggle) {
      toggleExplorerPath(toggle.dataset.togglePath);
      return;
    }

    const xyHeaderCell = event.target.closest("th.explorer-xy-leaf[data-explorer-xy-column-code]");
    if (xyHeaderCell) {
      selectExplorerXYColumn(xyHeaderCell.dataset.explorerXyColumnCode);
      return;
    }

    const row = event.target.closest("tbody tr[data-point-code]");
    if (row) {
      const cell = event.target.closest("td[data-explorer-cell-column]");
      const cellColumnIndex = cell ? Number(cell.dataset.explorerCellColumn) : 0;
      const cellDate = cell?.dataset.explorerCellDate ?? "";
      selectExplorerRow(row.dataset.pointCode, { shouldToggle: true, shouldFocus: true, cellColumnIndex, cellDate, xyColumnCode: cell?.dataset.explorerXyColumnCode });
    }
  });
  elements.explorerTable.addEventListener("contextmenu", (event) => {
    if (event.target.closest("td.is-xy-impossible, td.is-taxonomy-unavailable")) { event.preventDefault(); return; }
    const row = event.target.closest("tbody tr");
    if (!row) return;
    const cell = event.target.closest("td[data-explorer-cell-column]");
    showContextMenu([
      { label: "Copy value", action: () => copyExplorerSelection(cell, false) },
      { label: "Copy value with headers", action: () => copyExplorerSelection(cell, true) },
      { label: "Copy entire view", action: copyExplorerEntireView },
      ...(row.dataset.pointCode ? [
      {
        label: "Use as denominator for all subcomponents",
        action: () => setExplorerContributionBase(row, { scope: "subcomponents" })
      },
      {
        label: "Use as denominator for current selection",
        action: () => setExplorerContributionBase(row, { scope: "selection" })
      },
      {
        label: "Generate query",
        action: () => setExplorerQueryPoints(getExplorerQuerySelectionPoints(row, cell))
      },
      {
        label: "Add to query",
        action: () => setExplorerQueryPoints([...explorerQueryPoints, ...getExplorerQuerySelectionPoints(row, cell)])
      }
      ] : [])
    ], event);
  });
  elements.explorerTable.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveExplorerSelection(event.key === "ArrowDown" ? 1 : -1);
      return;
    }

    if (event.key !== "Enter" && event.key !== " ") return;

    const xyHeaderCell = event.target.closest("th.explorer-xy-leaf[data-explorer-xy-column-code]");
    if (xyHeaderCell) {
      event.preventDefault();
      selectExplorerXYColumn(xyHeaderCell.dataset.explorerXyColumnCode);
      return;
    }

    const row = event.target.closest("tbody tr[data-point-code]");
    if (!row) return;

    event.preventDefault();
    selectExplorerRow(row.dataset.pointCode, { shouldToggle: true, shouldFocus: true });
  });
  document.addEventListener("pointerup", finishExplorerCellRangeSelection, true);
  document.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "c" || !(event.ctrlKey || event.metaKey) || event.altKey || !elements.explorerTable?.isConnected || !elements.explorerTable.getClientRects().length) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable='true']") || window.getSelection()?.toString()) return;
    if (document.querySelector(".context-menu:not([hidden])")) return;
    if (!getExplorerCopyCells(null).length) return;
    event.preventDefault();
    copyExplorerSelection(null, false);
  });
  document.addEventListener("pointerdown", (event) => {
    if ((!explorerGeographySearch && !explorerGeographySearchDraft)
      || event.target.closest(".explorer-geography-search-control, .explorer-geography-country-badge")) return;
    clearExplorerCountrySearch();
  }, true);
  elements.explorerExcelExport?.addEventListener("click", exportVisibleExplorerTable);
  elements.explorerQueryButton?.addEventListener("click", openExplorerQuery);
  if (elements.explorerAdvancedSearch) {
    elements.explorerAdvancedSearch.value = explorerAdvancedSearchQuery;
    elements.explorerAdvancedSearch.addEventListener("input", updateExplorerAdvancedSearch);
    elements.explorerAdvancedSearch.addEventListener("search", updateExplorerAdvancedSearch);
    elements.explorerAdvancedSearch.addEventListener("focus", renderExplorerSearchSuggestions);
    elements.explorerAdvancedSearch.addEventListener("keydown", handleExplorerSearchKeydown);
  }
  document.addEventListener("pointerdown", (event) => {
    if (!elements.explorerSearchControl?.contains(event.target)) hideExplorerSearchSuggestions();
  });
  elements.explorerBenchmarkExpand?.addEventListener("click", () => {
    saveExplorerScrollPosition();
    explorerBenchmarkExpanded = true;
    if (getLatestState()) rerenderApp(getLatestState());
  });
  elements.explorerBenchmarkCollapse?.addEventListener("click", () => {
    saveExplorerScrollPosition();
    explorerBenchmarkExpanded = false;
    if (getLatestState()) rerenderApp(getLatestState());
  });
}

export function showExplorerPeerSelection(actions) {
  explorerPeerSelectionActions = actions;
  explorerContextTopic = "peer-selection";
  renderExplorerContextPanel(actions.getState());
}

function createExplorerTemplateContext() {
  let activeAxis = "y";
  return {
    // Retain the chosen axis while XY renders Y rows; Z always stays temporal.
    get selectedAxis() { return activeAxis; },
    get activeAxis() { return explorerGlobalDisplayMode === "xy" && activeAxis !== "z" ? "y" : activeAxis; },
    set activeAxis(value) { activeAxis = value; },
    defaultExpandedPathsInitializedByAxis: {
      template: false,
      x: false,
      y: false,
      z: false
    },
    expandedPathsByAxis: {
      template: new Set(),
      x: new Set(),
      y: new Set(),
      z: new Set()
    },
    treeViewModeByAxis: {
      template: null,
      x: null,
      y: null,
      z: null
    },
    scrollByAxis: {
      template: { left: 0, top: 0 },
      x: { left: 0, top: 0 },
      y: { left: 0, top: 0 },
      z: { left: 0, top: 0 }
    },
    searchByAxis: {
      template: "",
      x: "",
      y: "",
      z: ""
    },
    contributionBaseByAxis: {
      template: null,
      x: null,
      y: null,
      z: null
    },
    selectedXCode: "",
    selectedYCode: "",
    selectedZCode: "",
    // Which date column (0 = most recent) carries the strong highlight
    // within the selected row — see applyExplorerSelection. Defaults to the
    // first visible column until the user clicks a specific cell.
    selectedCellColumnIndex: 0,
    get selectedReferenceLabel() { return explorerGlobalReferenceLabel; },
    set selectedReferenceLabel(value) { explorerGlobalReferenceLabel = value; }
  };
}

function getActiveExplorerTemplate() {
  const templates = getExplorerTemplates(getLatestState());
  return templates.find((template) => template.id === activeExplorerTemplateId) ?? templates[0] ?? {
    id: activeExplorerTemplateId || EXPLORER_TARGET.tableId,
    label: activeExplorerTemplateId || EXPLORER_TARGET.tableId,
    tableId: activeExplorerTemplateId || EXPLORER_TARGET.tableId
  };
}

function getActiveExplorerContext() {
  return getExplorerContextForTemplate(activeExplorerTemplateId);
}

function ensureActiveExplorerTemplate(state) {
  // The first render precedes dataset restoration. Do not consume the deep
  // link while there is no table to match its template and country against.
  if (!state?.rows?.length) return;
  const templates = getExplorerTemplates(state);
  if (templates.length === 0) return;

  const isInitialTemplate = !hasAppliedUrlTemplate;
  if (isInitialTemplate) {
    hasAppliedUrlTemplate = true;
    const urlTemplateId = findMatchingExplorerTemplateId(templates, getUrlTemplateParam());
    if (urlTemplateId) activeExplorerTemplateId = urlTemplateId;
    // The app can load positioned directly on a template (a shared URL, or
    // just the default one) - make sure the very first render still reveals
    // whatever cell ends up selected, instead of sitting at the table's
    // top-left corner until the user scrolls or interacts.
    shouldRevealExplorerAxisSelection = true;
    updateUrlTemplateParam(activeExplorerTemplateId);
  }

  if (!templates.some((template) => template.id === activeExplorerTemplateId)) {
    activeExplorerTemplateId = templates[0].id;
    updateUrlTemplateParam(activeExplorerTemplateId);
  }

  applyPendingUrlExplorerSelection(getActiveExplorerContext());
  if (isInitialTemplate && explorerGeographySearch && getActiveExplorerGeographyAxis()) {
    const context = getActiveExplorerContext();
    context.activeAxis = "z";
    context.selectedZCode = normalizeAxisCode(explorerGeographySearch, "z");
    shouldRevealExplorerAxisSelection = true;
  }
}

function applyPendingUrlExplorerSelection(context) {
  if (hasInteractedWithExplorerSelection) return;

  if (EXPLORER_AXIS_VALUES.has(pendingUrlAxis)) context.activeAxis = pendingUrlAxis;
  if (pendingUrlRow) context.selectedYCode = normalizeAxisCode(pendingUrlRow, "y", getActiveExplorerTemplate()?.tableId);
  if (pendingUrlColumn) context.selectedXCode = normalizeAxisCode(pendingUrlColumn, "x");
  if (pendingUrlTab) context.selectedZCode = normalizeAxisCode(pendingUrlTab, "z");
}

function updateUrlExplorerSelectionParams() {
  const state = getLatestState();
  if (!state?.columns?.length && !state?.rows?.length) return;
  const context = getActiveExplorerContext();
  const url = createUrlState();
  getSelectedExplorerReference();
  setOrDeleteUrlParam(url, EXPLORER_REFERENCE_URL_PARAM, explorerGlobalReferenceLabel);
  url.searchParams.set(EXPLORER_DISPLAY_URL_PARAM, explorerGlobalDisplayMode);
  setOrDeleteUrlParam(url, AXIS_URL_PARAM, context.selectedAxis ?? context.activeAxis);
  setOrDeleteUrlParam(url, ROW_URL_PARAM, context.selectedYCode);
  setOrDeleteUrlParam(url, COLUMN_URL_PARAM, context.selectedXCode);
  setOrDeleteUrlParam(url, TAB_URL_PARAM, context.selectedZCode);
  setOrDeleteUrlParam(url, EXPLORER_INSTITUTION_VIEW_URL_PARAM, explorerInstitutionTableVisible ? "1" : "");
  setOrDeleteUrlParam(url, EXPLORER_ANCHOR_REFERENCE_URL_PARAM, explorerAnchorReferenceLabel);
  if (explorerGlobalHistoryPeriods === DEFAULT_EXPLORER_HISTORY_PERIODS) {
    url.searchParams.delete(EXPLORER_HISTORY_PERIODS_URL_PARAM);
  } else {
    url.searchParams.set(EXPLORER_HISTORY_PERIODS_URL_PARAM, String(explorerGlobalHistoryPeriods));
  }
  if (explorerGeographyLayout === "euro-first") {
    url.searchParams.delete(EXPLORER_GEOGRAPHY_LAYOUT_URL_PARAM);
  } else {
    url.searchParams.set(EXPLORER_GEOGRAPHY_LAYOUT_URL_PARAM, explorerGeographyLayout);
  }
  setOrDeleteUrlParam(url, EXPLORER_GEOGRAPHY_SEARCH_URL_PARAM, explorerGeographySearch.trim());
  setUrlExplorerGeographyPage(url);
  replaceExplorerUrlState(url);
}

function setUrlExplorerGeographyPage(url) {
  if (explorerGeographyPageIndex > 0) {
    url.searchParams.set(EXPLORER_GEOGRAPHY_PAGE_URL_PARAM, String(explorerGeographyPageIndex + 1));
  } else {
    url.searchParams.delete(EXPLORER_GEOGRAPHY_PAGE_URL_PARAM);
  }
}

function updateUrlExplorerGeographyPage() {
  const url = createUrlState();
  const previous = url.searchParams.get(EXPLORER_GEOGRAPHY_PAGE_URL_PARAM);
  setUrlExplorerGeographyPage(url);
  if (previous !== url.searchParams.get(EXPLORER_GEOGRAPHY_PAGE_URL_PARAM)) replaceExplorerUrlState(url);
}

function setOrDeleteUrlParam(url, key, value) {
  if (value) {
    url.searchParams.set(key, value);
  } else {
    url.searchParams.delete(key);
  }
}

function getUrlDisplayModeParam() {
  return readUrlStateParams().get(EXPLORER_DISPLAY_URL_PARAM) === "temporal" ? "temporal" : "xy";
}

function getUrlAxisParam() {
  return readUrlStateParams().get(AXIS_URL_PARAM) ?? "";
}

function getUrlRowParam() {
  return readUrlStateParams().get(ROW_URL_PARAM) ?? "";
}

function getUrlColumnParam() {
  return readUrlStateParams().get(COLUMN_URL_PARAM) ?? "";
}

function getUrlTabParam() {
  return readUrlStateParams().get(TAB_URL_PARAM) ?? "";
}

function getUrlTemplateParam() {
  return readUrlStateParams().get(TEMPLATE_URL_PARAM) ?? "";
}

function getUrlHistoryPeriodsParam() {
  const rawParam = readUrlStateParams().get(EXPLORER_HISTORY_PERIODS_URL_PARAM);
  if (rawParam === null || rawParam === "") return DEFAULT_EXPLORER_HISTORY_PERIODS;
  const rawValue = Number(rawParam);
  return Number.isInteger(rawValue) && rawValue >= 0
    ? rawValue
    : DEFAULT_EXPLORER_HISTORY_PERIODS;
}

function getUrlGeographyLayoutParam() {
  const value = readUrlStateParams().get(EXPLORER_GEOGRAPHY_LAYOUT_URL_PARAM) ?? "";
  return EXPLORER_GEOGRAPHY_LAYOUTS.some((option) => option.value === value)
    ? value
    : "euro-first";
}

function getUrlGeographyPageIndex() {
  const value = readUrlStateParams().get(EXPLORER_GEOGRAPHY_PAGE_URL_PARAM);
  const page = Number(value);
  return value && Number.isSafeInteger(page) && page > 0 ? page - 1 : 0;
}

function updateUrlTemplateParam(templateId) {
  const url = createUrlState();
  if (templateId) {
    url.searchParams.set(TEMPLATE_URL_PARAM, templateId);
  } else {
    url.searchParams.delete(TEMPLATE_URL_PARAM);
  }
  replaceExplorerUrlState(url);
}

function replaceExplorerUrlState(url) {
  replaceUrlState(url);
}

function updateExplorerAdvancedSearch(event) {
  explorerAdvancedSearchQuery = event.target.value;
  explorerSearchSuggestionIndex = -1;
  renderExplorerSearchSuggestions();
  const url = createUrlState();
  setOrDeleteUrlParam(url, EXPLORER_SEARCH_URL_PARAM, explorerAdvancedSearchQuery.trim());
  replaceExplorerUrlState(url);
  window.clearTimeout(explorerAdvancedSearchTimer);
  explorerAdvancedSearchTimer = window.setTimeout(() => {
    explorerAdvancedSearchCache = null;
    saveExplorerScrollPosition();
    if (getLatestState()) rerenderApp(getLatestState());
  }, 110);
}

// Search the active dataset across all institutions and dates, rather than
// the complete regulatory dictionary or just the current JST selection.
function getExplorerSearchablePoints(state, templates) {
  const templateKey = templates.map((template) => template.id).join("|");
  const cached = explorerSearchablePointsCache;
  if (cached && cached.points === state?.explorerPoints
      && cached.rows === state?.rows && cached.columns === state?.columns
      && cached.dataIndexes === state?.dataIndexes && cached.templateKey === templateKey) {
    return cached.items;
  }

  const availableByTable = new Map();
  templates.forEach((template) => {
    let axes = availableByTable.get(template.tableId);
    if (!axes) {
      axes = Object.fromEntries(["x", "y", "z"].map((axis) => [
        axis, new Set(getAvailableExplorerAxisCodes(state, template.tableId, axis))
      ]));
      availableByTable.set(template.tableId, axes);
    }
    // Section metadata uses a separate id, but its values use the base table.
    if (template.id !== template.tableId) availableByTable.set(template.id, axes);
  });
  const items = (state?.explorerPoints ?? []).filter((point) => {
    const axis = String(point.coordinate ?? "").charAt(0).toLowerCase();
    return availableByTable.get(point.tableId)?.[axis]?.has(normalizeAxisCode(point.code, axis));
  });
  explorerSearchablePointsCache = {
    items, points: state?.explorerPoints, rows: state?.rows,
    columns: state?.columns, dataIndexes: state?.dataIndexes, templateKey
  };
  return items;
}

function getExplorerConceptIndex(state = getLatestState()) {
  const templates = getExplorerTemplates(state);
  const searchablePoints = getExplorerSearchablePoints(state, templates);
  if (explorerConceptIndexCache
      && explorerConceptIndexCache.points === searchablePoints) {
    return explorerConceptIndexCache.items;
  }

  const concepts = new Map();
  const addConcept = (label, tableId, kind) => {
    const normalized = normalizeExplorerMetadataSearchText(label);
    if (!normalized || normalized.length < 2) return;
    const key = normalized;
    if (!concepts.has(key)) {
      concepts.set(key, { kinds: new Set(), label: String(label).trim(), normalized, tableIds: new Set() });
    }
    const concept = concepts.get(key);
    if (tableId) concept.tableIds.add(tableId);
    if (kind) concept.kinds.add(kind);
  };

  const addSegmentConcepts = (segment, tableId, kind) => {
    const cleanSegment = String(segment ?? "").trim();
    if (!cleanSegment) return;

    // Parenthetical regulatory concepts such as "stage 1" are useful on
    // their own, whereas the sentence containing them often is not.
    [...cleanSegment.matchAll(/\(([^)]+)\)/g)].forEach((match) => {
      const parenthetical = match[1].trim();
      if (parenthetical.length <= 40) addConcept(parenthetical, tableId, kind);
    });

    const withoutQualifier = cleanSegment.replace(/^of which\s*:\s*/i, "").trim();
    const wordCount = normalizeExplorerMetadataSearchText(withoutQualifier).split(/\s+/).filter(Boolean).length;
    if (withoutQualifier.length <= 64 && wordCount <= 9) addConcept(withoutQualifier, tableId, kind);
  };

  searchablePoints.forEach((point) => {
    const axis = String(point.coordinate ?? "").charAt(0).toUpperCase();
    const kind = /^[XYZ]$/.test(axis) ? `Axis ${axis}` : "Metadata";
    const description = String(point.description ?? "").trim();
    // Raw description, not the escaped hierarchyPath (see
    // core/hierarchyPath.js) - guard the same ">=" case directly here too.
    const segments = Array.isArray(point.pathComponents) && point.pathComponents.length
      ? point.pathComponents
      : description.split(/\s*(?:>(?!=)|\/)\s*/).filter(Boolean);
    (segments.length > 0 ? segments : [description]).forEach((segment) => addSegmentConcepts(segment, point.tableId, kind));
  });

  const items = [...concepts.values()].sort((left, right) => left.label.localeCompare(right.label, "en", {
    numeric: true,
    sensitivity: "base"
  }));
  explorerConceptIndexCache = { items, points: searchablePoints };
  return items;
}

function rankExplorerConcept(concept, query, tokens) {
  if (concept.normalized === query) return 0;
  if (concept.normalized.startsWith(query)) return 1;
  if (concept.normalized.split(" ").some((word) => word.startsWith(query))) return 2;
  if (tokens.every((token) => concept.normalized.includes(token))) return 3;
  const compactConcept = concept.normalized.replaceAll(" ", "");
  const compactQuery = query.replaceAll(" ", "");
  if (compactConcept.includes(compactQuery)) return 4;
  return Number.POSITIVE_INFINITY;
}

function getExplorerConceptSuggestions(state = getLatestState()) {
  const query = normalizeExplorerMetadataSearchText(elements.explorerAdvancedSearch?.value);
  if (!query) return [];
  const tokens = query.split(/\s+/).filter(Boolean);
  return getExplorerConceptIndex(state)
    .map((concept) => ({ concept, score: rankExplorerConcept(concept, query, tokens) }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((left, right) => left.score - right.score
      || left.concept.label.length - right.concept.label.length
      || left.concept.label.localeCompare(right.concept.label, "en", { sensitivity: "base" }))
    .slice(0, 8)
    .map(({ concept }) => concept);
}

function renderExplorerSearchSuggestions() {
  const list = elements.explorerSearchSuggestions;
  const input = elements.explorerAdvancedSearch;
  if (!list || !input || document.activeElement !== input) return;
  const suggestions = getExplorerConceptSuggestions();
  list.replaceChildren();
  explorerSearchSuggestionIndex = Math.min(explorerSearchSuggestionIndex, suggestions.length - 1);
  if (suggestions.length === 0) {
    hideExplorerSearchSuggestions();
    return;
  }

  suggestions.forEach((concept, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "explorer-search-suggestion";
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(index === explorerSearchSuggestionIndex));
    button.classList.toggle("is-active", index === explorerSearchSuggestionIndex);
    const label = document.createElement("span");
    label.className = "explorer-search-suggestion-label";
    label.textContent = concept.label;
    button.append(label);
    button.addEventListener("pointerdown", (event) => event.preventDefault());
    button.addEventListener("click", () => selectExplorerSearchSuggestion(concept.label));
    list.append(button);
  });
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

function selectExplorerSearchSuggestion(label) {
  if (!elements.explorerAdvancedSearch) return;
  elements.explorerAdvancedSearch.value = label;
  explorerAdvancedSearchQuery = label;
  explorerAdvancedSearchCache = null;
  explorerAdvancedSearchAutoFocusKey = "";
  explorerSearchSuggestionIndex = -1;
  const url = createUrlState();
  setOrDeleteUrlParam(url, EXPLORER_SEARCH_URL_PARAM, label);
  replaceExplorerUrlState(url);
  hideExplorerSearchSuggestions();
  saveExplorerScrollPosition();
  if (getLatestState()) rerenderApp(getLatestState());
  elements.explorerAdvancedSearch.focus();
}

function handleExplorerSearchKeydown(event) {
  const suggestions = getExplorerConceptSuggestions();
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (suggestions.length === 0) return;
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    explorerSearchSuggestionIndex = (explorerSearchSuggestionIndex + direction + suggestions.length) % suggestions.length;
    renderExplorerSearchSuggestions();
    return;
  }
  if (event.key === "Enter" && explorerSearchSuggestionIndex >= 0) {
    event.preventDefault();
    selectExplorerSearchSuggestion(suggestions[explorerSearchSuggestionIndex]?.label ?? "");
    return;
  }
  if (event.key === "Escape") hideExplorerSearchSuggestions();
}

function hideExplorerSearchSuggestions() {
  if (elements.explorerSearchSuggestions) elements.explorerSearchSuggestions.hidden = true;
  elements.explorerAdvancedSearch?.setAttribute("aria-expanded", "false");
  explorerSearchSuggestionIndex = -1;
}

function normalizeExplorerMetadataSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function explorerMetadataMatches(values, tokens) {
  const text = normalizeExplorerMetadataSearchText(values.join(" "));
  const compactText = text.replaceAll(" ", "");
  return tokens.every((token) => text.includes(token) || compactText.includes(token.replaceAll(" ", "")));
}

function getExplorerAdvancedSearchResults(state) {
  const query = normalizeExplorerMetadataSearchText(explorerAdvancedSearchQuery);
  const templates = getExplorerTemplates(state);
  if (!query) return { byTemplate: new Map(), hasQuery: false, templates };

  const searchablePoints = getExplorerSearchablePoints(state, templates);
  const templateKey = templates.map((template) => template.id).join("|");
  if (explorerAdvancedSearchCache
      && explorerAdvancedSearchCache.query === query
      && explorerAdvancedSearchCache.points === searchablePoints
      && explorerAdvancedSearchCache.selectedJst === state?.selectedJst
      && explorerAdvancedSearchCache.templateKey === templateKey) {
    return explorerAdvancedSearchCache.results;
  }

  const tokens = query.split(/\s+/).filter(Boolean);
  const pointsByTemplate = new Map();
  searchablePoints.forEach((point) => {
    if (!pointsByTemplate.has(point.tableId)) pointsByTemplate.set(point.tableId, []);
    pointsByTemplate.get(point.tableId).push(point);
  });

  const byTemplate = new Map();
  const matchingTemplates = [];
  templates.forEach((template) => {
    const axisOptions = getExplorerAxisOptions(state, template.tableId, template.id);
    const availableByAxis = Object.fromEntries(["x", "y", "z"].map((axis) => [axis, new Set(axisOptions[axis]?.codes ?? [])]));
    const matchesByAxis = { x: new Set(), y: new Set(), z: new Set() };
    const templateMatch = explorerMetadataMatches([template.tableId, template.label, template.description], tokens);

    // A sectioned template's y-axis points live under its own section id
    // in the CSV (see EXPLORER_TEMPLATE_ROW_SECTIONS) while its x/z points
    // stay under the real table_id, so both need checking here.
    const templatePoints = template.id === template.tableId
      ? (pointsByTemplate.get(template.tableId) ?? [])
      : [...(pointsByTemplate.get(template.tableId) ?? []), ...(pointsByTemplate.get(template.id) ?? [])];

    templatePoints.forEach((point) => {
      const axis = String(point.coordinate ?? "").charAt(0).toLowerCase();
      if (!matchesByAxis[axis]) return;
      const code = normalizeAxisCode(point.code, axis);
      if (!availableByAxis[axis].has(code)) return;
      if (explorerMetadataMatches([point.code, code, point.description, point.coordinate], tokens)) {
        matchesByAxis[axis].add(code);
      }
    });

    const matchedAxes = ["x", "y", "z"].filter((axis) => matchesByAxis[axis].size > 0);
    if (!templateMatch && matchedAxes.length === 0) return;

    // Union semantics: a dimension is restricted only when it is the sole
    // source of matches. A match in another dimension makes every value of
    // this one potentially relevant to that result.
    const restrictedAxis = !templateMatch && matchedAxes.length === 1 ? matchedAxes[0] : "";
    const result = { matchesByAxis, restrictedAxis, templateMatch };
    byTemplate.set(template.id, result);
    matchingTemplates.push(template);
  });

  const results = { byTemplate, hasQuery: true, templates: matchingTemplates };
  explorerAdvancedSearchCache = {
    points: searchablePoints,
    query,
    results,
    selectedJst: state?.selectedJst,
    templateKey
  };
  return results;
}

function ensureActiveExplorerTemplateMatchesSearch(state) {
  if (isExplorerHistorySelectionActive()) return;
  const results = getExplorerAdvancedSearchResults(state);
  if (!results.hasQuery || results.templates.length === 0) {
    explorerAdvancedSearchAutoFocusKey = "";
    return;
  }
  if (!results.byTemplate.has(activeExplorerTemplateId)) {
    activeExplorerTemplateId = results.templates[0].id;
    updateUrlTemplateParam(activeExplorerTemplateId);
  }
  const templateResult = results.byTemplate.get(activeExplorerTemplateId);
  const autoFocusKey = `${normalizeExplorerMetadataSearchText(explorerAdvancedSearchQuery)}|${activeExplorerTemplateId}`;
  if (templateResult?.restrictedAxis && explorerAdvancedSearchAutoFocusKey !== autoFocusKey) {
    getActiveExplorerContext().activeAxis = templateResult.restrictedAxis;
  }
  explorerAdvancedSearchAutoFocusKey = autoFocusKey;
}

function filterExplorerSeriesByAdvancedSearch(series, state, tableId, activeAxis) {
  const results = getExplorerAdvancedSearchResults(state);
  const templateResult = results.byTemplate.get(tableId);
  if (!results.hasQuery) return series;
  if (!templateResult) return { ...series, rows: [], status: "No metadata matches this search." };
  if (series.xy && templateResult.restrictedAxis === series.columnAxis) {
    const indices = series.dateColumns.flatMap((column, index) => templateResult.matchesByAxis[series.columnAxis].has(column.code) ? [index] : []);
    return { ...series, dateColumns: indices.map((index) => series.dateColumns[index]),
      rows: series.rows.map((row) => ({ ...row, values: indices.map((index) => row.values[index]) })) };
  }
  if (templateResult.restrictedAxis !== activeAxis) return series;
  const matchingCodes = templateResult.matchesByAxis[activeAxis];
  const rows = series.rows.filter((row) => matchingCodes.has(normalizeExplorerSeriesRow(row).code));
  return {
    ...series,
    rows,
    status: rows.length > 0 ? series.status : "No metadata matches this search."
  };
}

// Same matching rules as filterExplorerSeriesByAdvancedSearch, but over the
// cheap code/description config (see getExplorerAxisPointsConfig) instead
// of an already-built series - used to decide which codes belong on the
// current KRI page (renderExplorer) and to find which page a given code is
// on (jumpToExplorerKriPage), both before paying for any value computation.
function getExplorerKriMatchingCodesInOrder(state, template) {
  const allCodes = getExplorerAxisPointsConfig(state, template.tableId, "y", template.id).map((point) => point.code);
  const results = getExplorerAdvancedSearchResults(state);
  if (!results.hasQuery) return allCodes;

  const templateResult = results.byTemplate.get(template.id);
  if (!templateResult) return [];
  if (templateResult.restrictedAxis !== "y") return allCodes;

  const matchingCodes = templateResult.matchesByAxis.y;
  return allCodes.filter((code) => matchingCodes.has(code));
}

// Switches the active template from the context panel's template list.
// Deliberately does not touch context.activeAxis: each template keeps its
// own remembered row/column/tab selection (see getExplorerContextForTemplate),
// so switching templates here just swaps which template's data the main
// table shows, without forcing it into any particular browsing mode.
function setActiveExplorerTemplate(tableId) {
  if (!tableId || tableId === activeExplorerTemplateId) return;

  hasInteractedWithExplorerSelection = true;
  activeExplorerTemplateId = tableId;
  updateUrlTemplateParam(activeExplorerTemplateId);
  // A freshly-selected template's saved scroll position (if any) is from a
  // previous, unrelated visit to it - always bring the actually-selected
  // cell into view instead, the same way switching axis tabs already does.
  shouldRevealExplorerAxisSelection = true;
  if (getLatestState()) {
    saveExplorerScrollPosition();
    rerenderApp(getLatestState());
  }
}

function findMatchingExplorerTemplateId(templates, requestedTemplateId) {
  if (!requestedTemplateId) return "";

  const exactMatch = templates.find((template) => template.id === requestedTemplateId);
  if (exactMatch) return exactMatch.id;

  const normalizedRequestedTemplateId = normalizeUrlTemplateValue(requestedTemplateId);
  return templates.find((template) => (
    normalizeUrlTemplateValue(template.id) === normalizedRequestedTemplateId
  ))?.id ?? "";
}

function normalizeUrlTemplateValue(value) {
  return String(value ?? "").replace(/[\s_.-]+/g, "").toUpperCase();
}

function getExplorerContextForTemplate(tableId) {
  const contextKey = tableId || EXPLORER_TARGET.tableId;

  if (!explorerTemplateContexts.has(contextKey)) {
    const context = createExplorerTemplateContext();
    if (EXPLORER_GEOGRAPHIC_TEMPLATES.has(contextKey)) {
      // These templates use the same fixed country axis. Share both the
      // selected country and its grouping state, while keeping X/Y local.
      Object.defineProperty(context, "selectedZCode", {
        get: () => explorerSharedGeography.selectedZCode,
        set: (code) => { explorerSharedGeography.selectedZCode = code; },
        enumerable: true
      });
      context.expandedPathsByAxis.z = explorerSharedGeography.expandedPaths;
      Object.defineProperty(context.treeViewModeByAxis, "z", {
        get: () => explorerSharedGeography.treeViewMode,
        set: (mode) => { explorerSharedGeography.treeViewMode = mode; },
        enumerable: true
      });
      Object.defineProperty(context.defaultExpandedPathsInitializedByAxis, "z", {
        get: () => explorerSharedGeography.defaultExpandedPathsInitialized,
        set: (initialized) => { explorerSharedGeography.defaultExpandedPathsInitialized = initialized; },
        enumerable: true
      });
    } else if (contextKey.startsWith("J_") && contextKey !== "J_01.00") {
      // J_01 has its own reported all-currency point; the other J templates
      // share the selected reporting currency while keeping X/Y local.
      Object.defineProperty(context, "selectedZCode", {
        get: () => explorerSharedIrrbbCurrency.selectedZCode,
        set: (code) => { explorerSharedIrrbbCurrency.selectedZCode = code; },
        enumerable: true
      });
    }
    explorerTemplateContexts.set(contextKey, context);
  }

  return explorerTemplateContexts.get(contextKey);
}

function getActiveExplorerAxis() {
  return getActiveExplorerContext().activeAxis;
}

function getActiveExplorerExpandedPaths() {
  const context = getActiveExplorerContext();
  return context.expandedPathsByAxis[context.activeAxis];
}

// Looks at which reference-date columns actually carry a reported value
// for this table (any JST, so one bank reporting late doesn't skew it) and
// infers the reporting cadence from the smallest gap between populated
// columns, so each template opens on a sensible default instead of always
// "quarterly".
const EVOLUTION_FREQUENCY_BY_MONTH_GAP = { 1: "monthly", 3: "quarterly", 6: "semiannual", 12: "annual" };

function detectExplorerTemplateEvolutionFrequency(state, tableId) {
  const indexes = getCompleteAxisColumnIndexes(state?.columns ?? []);
  const references = getReferenceColumns(state?.columns ?? []);
  if (!indexes || references.length < 2) return "quarterly";

  const tableRows = (state.rows ?? []).filter((row) => row[indexes.tableId] === tableId);
  if (tableRows.length === 0) return "quarterly";

  const populatedDates = references
    .filter((reference) => tableRows.some((row) => String(row[reference.index] ?? "").trim() !== ""))
    .map((reference) => reference.date)
    .sort((left, right) => left - right);
  if (populatedDates.length < 2) return "quarterly";

  const monthGaps = populatedDates.slice(1).map((date, index) => {
    const previous = populatedDates[index];
    return (date.getFullYear() - previous.getFullYear()) * 12 + (date.getMonth() - previous.getMonth());
  });
  const smallestGap = Math.min(...monthGaps.filter((gap) => gap > 0));

  return EVOLUTION_FREQUENCY_BY_MONTH_GAP[smallestGap] ?? "quarterly";
}

function ensureExplorerSelections(state) {
  if (isExplorerHistorySelectionActive()) return;
  ensureExplorerTemplateSelections(state, getActiveExplorerTemplate());
}

function ensureExplorerTemplateSelections(state, template) {
  const templateId = template?.id ?? EXPLORER_TARGET.tableId;
  const tableId = template?.tableId ?? EXPLORER_TARGET.tableId;
  const isGeographicTemplate = EXPLORER_GEOGRAPHIC_TEMPLATES.has(tableId);
  const context = getExplorerContextForTemplate(templateId);
  const normalizedZCode = normalizeGeographicCountryCode(tableId, context.selectedZCode);
  const normalizedLegacySelection = normalizedZCode !== context.selectedZCode;
  if (normalizedLegacySelection) context.selectedZCode = normalizedZCode;
  // Detected once, ever, from whichever template happens to load first -
  // not per template, since the frequency is now a single shared choice.
  if (!explorerHasDetectedEvolutionFrequency) {
    explorerGlobalEvolutionFrequency = detectExplorerTemplateEvolutionFrequency(state, tableId);
    explorerHasDetectedEvolutionFrequency = true;
  }
  const axisOptions = getExplorerAxisOptions(state, tableId, templateId);
  const yCodes = axisOptions.y.codes;
  const zCodes = axisOptions.z.codes;
  const xCodes = axisOptions.x.codes;
  const hasHistoricalSelection = Boolean(
    (context.selectedYCode && !yCodes.includes(context.selectedYCode))
    || (context.selectedXCode && !xCodes.includes(context.selectedXCode))
    || (context.selectedZCode && !zCodes.includes(context.selectedZCode))
  );
  const historicalAxisCodes = hasHistoricalSelection
    ? getExplorerTemporalHistoricalAxisCodes(state, tableId)
    : null;
  let selectionChanged = normalizedLegacySelection;

  if (!context.selectedYCode || (!yCodes.includes(context.selectedYCode) && !historicalAxisCodes?.y.has(context.selectedYCode))) {
    context.selectedYCode = yCodes[0] ?? "";
    selectionChanged = true;
  }

  if (!context.selectedXCode || (!xCodes.includes(context.selectedXCode) && !historicalAxisCodes?.x.has(context.selectedXCode))) {
    context.selectedXCode = xCodes[0] ?? "";
    selectionChanged = true;
  }

  if (zCodes.length > 0 && (!context.selectedZCode || (
    !zCodes.includes(context.selectedZCode)
    && !historicalAxisCodes?.z.has(context.selectedZCode)
  ))) {
    context.selectedZCode = zCodes[0] ?? "";
    selectionChanged = true;
  }

  if (!isGeographicTemplate && zCodes.length === 0 && context.selectedZCode && !historicalAxisCodes?.z.has(context.selectedZCode)) {
    context.selectedZCode = "";
    selectionChanged = true;
  }

  if (selectionChanged) {
    ensureExplorerSelectionUsesExistingRow(state, tableId, context, axisOptions);
  }

  const visibleAxes = getVisibleExplorerAxes(axisOptions);
  if (visibleAxes.length > 0 && !visibleAxes.includes(context.activeAxis)) {
    context.activeAxis = visibleAxes[0];
  }
}

function getExplorerTemporalHistoricalAxisCodes(state, tableId) {
  const emptyCodes = { x: new Set(), y: new Set(), z: new Set() };
  const mainFramework = state?.selectedTaxonomiesByTemplate?.[tableId] ?? "";
  // An older X/Y/Z selection remains valid in every display mode. The
  // taxonomy timeline is only a way to browse it; switching to XY must not
  // silently replace the selected historical tab with the current default.
  if (!state?.rows || !mainFramework
      || !state.taxonomyHistory || !state.taxonomySource) return emptyCodes;

  let cache = explorerTemporalHistoricalAxisCodesByRows.get(state.rows);
  if (!cache) explorerTemporalHistoricalAxisCodesByRows.set(state.rows, cache = new Map());
  const cacheKey = `${tableId}\u001f${mainFramework}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const historicalFrameworks = new Set(getExplorerTemplateReferenceDates(state, tableId)
    .map((reference) => getTaxonomyFrameworkForDate(state, tableId, reference.date))
    .filter((framework) => framework && framework !== mainFramework));
  const codesByAxis = { x: new Set(), y: new Set(), z: new Set() };
  historicalFrameworks.forEach((framework) => {
    const data = getTaxonomyDataForTemplateFramework(state, tableId, framework);
    data?.explorerPoints.forEach((point) => {
      if (point.tableId !== tableId) return;
      const axis = point.coordinate[0];
      if (codesByAxis[axis]) codesByAxis[axis].add(point.code);
    });
  });
  cache.set(cacheKey, codesByAxis);
  return codesByAxis;
}

function ensureExplorerSelectionUsesExistingRow(state, tableId, context, axisOptions) {
  const rows = getExplorerRowsForTemplate(state, tableId);
  if (rows.length === 0 || hasExplorerSelectedCombination(rows, state.columns, context)) return;

  const indexes = getCompleteAxisColumnIndexes(state.columns);
  if (!indexes) return;

  // A template split into sections (see EXPLORER_TEMPLATE_ROW_SECTIONS)
  // shares its real table_id across every section, so the unscoped rows
  // above can include another section's data - only pick a row whose
  // y-code actually belongs to this section's own list when possible.
  const yCodeSet = new Set(axisOptions.y.codes);
  const firstRow = (yCodeSet.size > 0
    ? rows.find((row) => yCodeSet.has(normalizeAxisCode(row[indexes.yAxisRcCode], "y", tableId)))
    : null) ?? rows[0];

  if (axisOptions.x.codes.length > 0) {
    context.selectedXCode = normalizeAxisCode(firstRow[indexes.xAxisRcCode], "x");
  }
  if (axisOptions.y.codes.length > 0) {
    context.selectedYCode = normalizeAxisCode(firstRow[indexes.yAxisRcCode], "y", tableId);
  }
  if (axisOptions.z.codes.length > 0 && !EXPLORER_GEOGRAPHIC_TEMPLATES.has(tableId)) {
    const rowZCode = normalizeAxisCode(firstRow[indexes.zAxisRcCode], "z");
    context.selectedZCode = !rowZCode && explorerTableOffersAllCurrencies(state, tableId)
      ? EXPLORER_ALL_CURRENCIES_CODE : rowZCode;
  }
}

function syncExplorerBenchmarkPlacement() {
  const benchmarkVisible = explorerContextTopic === "benchmark-mode" && !explorerContextDetailCollapsed;
  // Expanded mode swaps the table for the chart within the exact same
  // spot (see #explorer-benchmark-expanded-slot's grid-row in styles.css) -
  // the context panel, axis tabs and filter bar all stay exactly where
  // they are. No point also keeping the small preview rendering behind it.
  if (elements.explorerBenchmarkPreview) elements.explorerBenchmarkPreview.hidden = !benchmarkVisible || explorerBenchmarkExpanded;
  elements.explorerContextPanel?.classList.toggle("has-benchmark-preview", benchmarkVisible && !explorerBenchmarkExpanded);
  elements.explorerMainPane?.classList.toggle("is-benchmark-expanded", explorerBenchmarkExpanded);
  if (elements.explorerTableWrap) elements.explorerTableWrap.hidden = explorerBenchmarkExpanded;
  if (elements.explorerBenchmarkExpandedSlot) elements.explorerBenchmarkExpandedSlot.hidden = !explorerBenchmarkExpanded;
  if (elements.explorerBenchmarkExpand) {
    elements.explorerBenchmarkExpand.setAttribute("aria-expanded", String(explorerBenchmarkExpanded));
    elements.explorerBenchmarkExpand.setAttribute("aria-label", explorerBenchmarkExpanded ? "Collapse benchmark" : "Expand benchmark");
    elements.explorerBenchmarkExpand.setAttribute("title", explorerBenchmarkExpanded ? "Return to table" : "Expand benchmark");
    elements.explorerBenchmarkExpand.classList.toggle("is-expanded", explorerBenchmarkExpanded);
  }
}

function revealExplorerContextDetail() {
  setExplorerContextDetailCollapsed(false);
}

function setExplorerContextDetailCollapsed(collapsed) {
  if (explorerContextDetailCollapsed === collapsed) {
    syncExplorerContextDetailVisibility();
    return;
  }

  explorerContextDetailCollapsed = collapsed;
  updateUrlExplorerContextPanel();
  syncExplorerContextDetailVisibility();
}

function updateUrlExplorerContextPanel() {
  const value = explorerContextDetailCollapsed ? "collapsed"
    : explorerSelectionDescriptionExpanded ? "description" : explorerContextTopic;
  const url = createUrlState();
  if ((url.searchParams.get(EXPLORER_CONTEXT_URL_PARAM) ?? "") === value) return;
  if (value) url.searchParams.set(EXPLORER_CONTEXT_URL_PARAM, value);
  else url.searchParams.delete(EXPLORER_CONTEXT_URL_PARAM);
  replaceUrlState(url);
}

function maxExplorerContextWidth() {
  return Math.max(0, Math.min(640, (elements.explorerWorkspace?.clientWidth || 940) - 280));
}

function applyExplorerContextWidth(width) {
  const boundedWidth = Math.max(0, Math.min(width, maxExplorerContextWidth()));
  const collapsed = boundedWidth <= 12;
  const effectiveWidth = collapsed ? 0 : boundedWidth;
  elements.explorerWorkspace?.style.setProperty("--explorer-context-width", `${effectiveWidth}px`);
  elements.explorerWorkspace?.classList.toggle("is-context-detail-collapsed", collapsed);
  elements.explorerContextPanel?.classList.toggle("is-detail-collapsed", collapsed);
  elements.explorerContextResizer?.setAttribute("aria-valuenow", String(Math.round(effectiveWidth)));
  elements.explorerContextResizer?.setAttribute("aria-valuemax", String(maxExplorerContextWidth()));
  window.dispatchEvent(new CustomEvent(SHARED_CONTEXT_WIDTH_EVENT, {
    detail: { source: "explorer", width: effectiveWidth }
  }));
  return collapsed;
}

function commitExplorerContextWidth(collapsed) {
  explorerContextDetailCollapsed = collapsed;
  if (collapsed) {
    explorerContextTopic = "";
    explorerContextWidth = explorerContextRestoreWidth;
  } else {
    explorerContextWidth = Number(elements.explorerContextResizer?.getAttribute("aria-valuenow"));
    if (explorerContextWidth >= 160) {
      explorerContextRestoreWidth = explorerContextWidth;
      rememberExplorerContextWidth(explorerContextWidth);
    }
  }
  updateUrlExplorerContextPanel();
  syncExplorerContextDetailVisibility();
  renderExplorerAxisTabs();
  renderExplorerActiveFilters(getLatestState());
}

function wireExplorerContextResizer() {
  const handle = elements.explorerContextResizer;
  if (!handle) return;
  window.addEventListener(SHARED_CONTEXT_WIDTH_EVENT, (event) => {
    if (event.detail?.source !== "credit-risk") return;
    const collapsed = applyExplorerContextWidth(Number(event.detail.width));
    if (event.detail.complete) commitExplorerContextWidth(collapsed);
    else if (!collapsed) explorerContextWidth = Number(handle.getAttribute("aria-valuenow"));
  });
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("is-dragging");
    elements.explorerWorkspace?.classList.add("is-context-dragging");
  });
  handle.addEventListener("pointermove", (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    const left = elements.explorerWorkspace?.getBoundingClientRect().left || 0;
    const width = event.clientX - left;
    const collapsed = applyExplorerContextWidth(width);
    if (!collapsed) explorerContextWidth = Number(handle.getAttribute("aria-valuenow"));
  });
  const finish = (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    const collapsed = Number(handle.getAttribute("aria-valuenow")) === 0;
    handle.releasePointerCapture(event.pointerId);
    handle.classList.remove("is-dragging");
    elements.explorerWorkspace?.classList.remove("is-context-dragging");
    commitExplorerContextWidth(collapsed);
  };
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
  handle.addEventListener("keydown", (event) => {
    const current = explorerContextDetailCollapsed ? 0 : explorerContextWidth;
    let next;
    if (event.key === "ArrowLeft") next = Math.max(0, current - 24);
    else if (event.key === "ArrowRight") next = current + 24;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = maxExplorerContextWidth();
    else return;
    event.preventDefault();
    commitExplorerContextWidth(applyExplorerContextWidth(next));
  });
}

function syncExplorerContextDetailVisibility() {
  const collapsed = explorerContextDetailCollapsed;
  applyExplorerContextWidth(collapsed ? 0 : explorerContextWidth);
  elements.explorerTemplateControl?.setAttribute("aria-expanded", String(!collapsed));
  window.setTimeout(scheduleExplorerStickyParentsUpdate, 0);
}

// Everything around the big table that a pure selection change (clicking a
// different row/cell) also needs refreshed: URL, axis caption chips,
// filters bar, context panel and the benchmark chart. Shared by the full
// render and by refreshExplorerSelectionOnly, which skips the expensive
// table rebuild below since selecting a row never changes which rows or
// columns are shown - only which one is highlighted.
function refreshExplorerSelectionChrome(state, { selectionOnly = false } = {}) {
  const context = getActiveExplorerContext();
  updateUrlExplorerSelectionParams();
  elements.unitSelect.value = state.selectedUnit;
  renderExplorerAxisTabs();
  renderExplorerActiveFilters(state);
  renderExplorerHeaderReferenceControl(state);
  // A plain row/cell selection never changes the template list, JST list,
  // geography panel, etc. - only whichever piece actually reflects the
  // selection itself (see refreshExplorerSelectionDependentContextPanel).
  // Skipping the full renderExplorerContextPanel here is what avoids
  // rebuilding a ~190-entry template list on every single click.
  if (selectionOnly) {
    refreshExplorerSelectionDependentContextPanel(state);
  } else {
    renderExplorerContextPanel(state);
  }

  syncExplorerBenchmarkPlacement();
  const previewVisible = explorerContextTopic === "benchmark-mode" && !explorerBenchmarkExpanded;
  const benchmark = previewVisible || explorerBenchmarkExpanded ? buildExplorerBenchmark() : null;
  if (previewVisible) {
    renderExplorerBenchmarkView({
      benchmark,
      compact: true,
      container: elements.explorerBenchmarkChart,
      focusYAxis: explorerBenchmarkFocusYAxis,
      formatValue: (value) => formatBenchmarkValue(value, benchmark),
      institutionDictionary: state.institutionDictionary,
      onClearSmoothing: clearExplorerBenchmarkSmoothing,
      onChangeSmoothing: updateExplorerBenchmarkSmoothingWindow,
      onSelectJst: selectExplorerBenchmarkJst,
      onSelectReference: selectExplorerBenchmarkReferenceDate,
      onToggleYAxisFocus: toggleExplorerBenchmarkFocusYAxis,
      peerDisplayMode: state.peerDisplayMode,
      selectedReferenceLabel: context.selectedReferenceLabel,
      selectedJst: state.selectedJst,
      smoothingWindow: explorerBenchmarkSmoothingWindow
    });
  } else {
    destroyExplorerBenchmarkChart(elements.explorerBenchmarkChart);
  }
  if (explorerBenchmarkExpanded) {
    renderExplorerBenchmarkView({
      benchmark,
      compact: false,
      container: elements.explorerBenchmarkExpandedChart,
      focusYAxis: explorerBenchmarkFocusYAxis,
      formatValue: (value) => formatBenchmarkValue(value, benchmark),
      institutionDictionary: state.institutionDictionary,
      onClearSmoothing: clearExplorerBenchmarkSmoothing,
      onChangeSmoothing: updateExplorerBenchmarkSmoothingWindow,
      onSelectJst: selectExplorerBenchmarkJst,
      onSelectReference: selectExplorerBenchmarkReferenceDate,
      onToggleYAxisFocus: toggleExplorerBenchmarkFocusYAxis,
      peerDisplayMode: state.peerDisplayMode,
      selectedReferenceLabel: context.selectedReferenceLabel,
      selectedJst: state.selectedJst,
      smoothingWindow: explorerBenchmarkSmoothingWindow
    });
  } else {
    destroyExplorerBenchmarkChart(elements.explorerBenchmarkExpandedChart);
  }
}

// Fast path for selecting a row/cell: the set of rows and columns shown
// never changes just because a different one got selected, so this avoids
// tearing down and rebuilding the whole (potentially 100+ row) table -
// see renderExplorer for the full rebuild this intentionally skips.
function refreshExplorerSelectionOnly(state) {
  clearExplorerCellRangeSelection();
  ensureActiveExplorerTemplate(state);
  ensureActiveExplorerTemplateMatchesSearch(state);
  ensureExplorerSelections(state);
  // The full render's buildExplorerEvolutionSeries would normally translate
  // the clicked reference date into a visible column position (see
  // recomputeExplorerSelectedCellColumnIndex) - redo just that here since
  // this path skips rebuilding the series entirely.
  recomputeExplorerSelectedCellColumnIndex(getExplorerActiveDateColumns(), state);
  recordExplorerSelectionHistory(state);
  refreshExplorerSelectionChrome(state, { selectionOnly: true });
  applyExplorerSelection();
}

// peerDisplayMode is store-level state shared with Credit Risk, so toggling
// it goes through the generic store subscription (renderAppState -> this
// function) rather than a local Explorer click handler that could opt into
// the fast chrome-only path directly (see the "Benchmark display" toggle).
// It never affects the table itself - only the benchmark chart - so when
// it's the only field that changed on a genuinely new state object, skip
// straight to the same chrome refresh instead of rebuilding the table.
// Guarded on `previousState !== state`: a local action that calls
// rerenderApp(getLatestState()) reuses the same object, so it always falls
// through to the full render below, exactly as before.
function isExplorerTableUnaffectedByStateChange(previousState, nextState) {
  const keys = new Set([...Object.keys(previousState), ...Object.keys(nextState)]);
  for (const key of keys) {
    if (key === "peerDisplayMode") continue;
    if (previousState[key] !== nextState[key]) return false;
  }
  return true;
}

export function renderExplorer(state, { deferChromeUntilTable = false } = {}) {
  // A loading render must not replace the URL's template, axis, country or
  // context topic with the empty store's defaults.
  if (!state?.columns?.length && !state?.rows?.length) {
    renderExplorerContextPanel(state);
    return;
  }
  const previousState = lastExplorerRenderedState;
  lastExplorerRenderedState = state;
  if (
    previousState
    && previousState !== state
    && lastRenderedExplorerTableSeries
    && isExplorerTableUnaffectedByStateChange(previousState, state)
  ) {
    clearExplorerCellRangeSelection();
    refreshExplorerSelectionChrome(state);
    return;
  }

  clearExplorerCellRangeSelection();
  ensureActiveExplorerTemplate(state);
  ensureActiveExplorerTemplateMatchesSearch(state);
  syncExplorerTaxonomyForView(state);
  const context = getActiveExplorerContext();
  const template = getActiveExplorerTemplate();
  const templates = getExplorerTemplates(state);
  ensureExplorerSelections(state);
  // The chrome refresh below (axis tabs, selection summary...) runs before
  // this render's series is computed - clear the previous template's cached
  // series first so getExplorerSelectedPointMetrics doesn't briefly show
  // stale numbers from whatever was rendered before this call.
  lastRenderedExplorerTableSeries = null;
  lastRenderedExplorerParentPaths = new Set();
  if (!deferChromeUntilTable) refreshExplorerSelectionChrome(state);

  if (explorerInstitutionTableVisible) {
    renderExplorerInstitutionTable(state, template);
    if (deferChromeUntilTable) refreshExplorerSelectionChrome(state, { selectionOnly: true });
    return;
  }
  elements.explorerTable.parentElement?.parentElement?.querySelector(".explorer-institution-pagination")?.remove();

  // Rendering only a page's worth of rows (see renderExplorerTable) doesn't
  // help if the expensive part - computing every KRI's full date-by-date
  // series - still runs for the whole list on every render. Work out
  // exactly which codes belong on the current page (matching the active
  // search, if any - search itself only needs metadata, computed
  // separately below) and skip that computation for everything else.
  const isKriRowAxis = context.activeAxis === "y" && template?.tableId === "KRI";
  let kriOnlyCodes;
  if (isKriRowAxis) {
    const kriResetKey = `${activeExplorerTemplateId}:${state.activeDatasetId}:${state.selectedJst}:${explorerAdvancedSearchQuery}`;
    if (kriResetKey !== explorerKriPageResetKey) {
      explorerKriPageResetKey = kriResetKey;
      explorerKriPageIndex = 0;
    }
    const matchingCodes = getExplorerKriMatchingCodesInOrder(state, template);
    explorerKriTotalMatchCount = matchingCodes.length;
    // A point opened elsewhere (e.g. openExplorerPoint, used by
    // peekExplorerRowByCode's cross-template fallback) sets selectedYCode
    // and asks to be focused - make sure that code's own page is what
    // actually gets fetched below, instead of whatever page was showing.
    if ((shouldFocusOpenedExplorerPoint || shouldRevealExplorerAxisSelection) && context.selectedYCode) {
      const selectedIndex = matchingCodes.indexOf(context.selectedYCode);
      if (selectedIndex !== -1) explorerKriPageIndex = Math.floor(selectedIndex / EXPLORER_KRI_PAGE_SIZE);
    }
    const pageStart = explorerKriPageIndex * EXPLORER_KRI_PAGE_SIZE;
    kriOnlyCodes = new Set(matchingCodes.slice(pageStart, pageStart + EXPLORER_KRI_PAGE_SIZE));
  }

  // Country order is determined from metadata or one latest-date value per
  // country. Either way, calculate full time series only for the visible page.
  const isGeographyPaginated = context.activeAxis === getActiveExplorerGeographyAxis();
  let geographyOnlyCodes;
  let geographyOrderedCodes;
  let geographyPageGroupLabels;
  if (isGeographyPaginated) {
    const matchingCodes = getExplorerGeographyMatchingCodesInOrder(state, template, context);
    const geographyResetKey = [
      activeExplorerTemplateId, state.activeDatasetId, state.selectedJst,
      explorerGeographyLayout, explorerAdvancedSearchQuery,
      explorerGeographyLayout === "relevance" ? context.selectedXCode : "",
      explorerGeographyLayout === "relevance" ? context.selectedYCode : "",
      matchingCodes.join(",")
    ].join(":");
    if (matchingCodes.length && geographyResetKey !== explorerGeographyPageResetKey) {
      explorerGeographyPageResetKey = geographyResetKey;
      // Preserve an explicitly linked page on the first loaded render.
      explorerGeographyPageIndex = hasAppliedInitialGeographyPage ? 0 : getUrlGeographyPageIndex();
      hasAppliedInitialGeographyPage = true;
      // A late taxonomy/mapping load can change the order after the first
      // render. Keep the URL's country visible in the new page ordering.
      if (context.selectedZCode) shouldRevealExplorerAxisSelection = true;
    }
    geographyOrderedCodes = matchingCodes;
    if (isExplorerGeographyGroupedLayout()) {
      const allCountries = getExplorerGeographyCountries(state);
      const countryByCode = new Map(allCountries.map((country) => [country.code, country]));
      const groups = groupExplorerCountries(matchingCodes.map((code) => countryByCode.get(code)).filter(Boolean));
      const expandedLabels = getExplorerGeographyExpandedGroupLabels(context, groups, groupExplorerCountries(allCountries));
      if ((shouldFocusOpenedExplorerPoint || shouldRevealExplorerAxisSelection) && context.selectedZCode) {
        const selectedGroup = groups.find((group) => group.countries.some((country) => country.code === context.selectedZCode));
        if (selectedGroup && !expandedLabels.has(selectedGroup.label)) {
          context.treeViewModeByAxis.z = null;
          context.defaultExpandedPathsInitializedByAxis.z = true;
          context.expandedPathsByAxis.z.add(normalizeHierarchyPath(selectedGroup.label));
          expandedLabels.add(selectedGroup.label);
        }
      }
      const expandedCodes = groups.flatMap((group) => expandedLabels.has(group.label)
        ? group.countries.map((country) => country.code) : []);
      explorerGeographyPageIndex = getGeographyPageForSelection(
        expandedCodes, context.selectedZCode, explorerGeographyPageIndex,
        shouldFocusOpenedExplorerPoint || shouldRevealExplorerAxisSelection
      );
      const plan = buildGeographyPagePlan(groups, expandedLabels, explorerGeographyPageIndex, EXPLORER_GEOGRAPHY_PAGE_SIZE);
      explorerGeographyPageIndex = plan.pageIndex;
      explorerGeographyTotalMatchCount = plan.expandedCodes.length;
      geographyOnlyCodes = new Set(plan.pageCodes);
      geographyPageGroupLabels = plan.pageGroupLabels;
    } else {
      explorerGeographyTotalMatchCount = matchingCodes.length;
      explorerGeographyPageIndex = getGeographyPageForSelection(
        matchingCodes, context.selectedZCode, explorerGeographyPageIndex,
        shouldFocusOpenedExplorerPoint || shouldRevealExplorerAxisSelection
      );
      const pageCount = Math.max(1, Math.ceil(matchingCodes.length / EXPLORER_GEOGRAPHY_PAGE_SIZE));
      explorerGeographyPageIndex = Math.min(explorerGeographyPageIndex, pageCount - 1);
      const pageStart = explorerGeographyPageIndex * EXPLORER_GEOGRAPHY_PAGE_SIZE;
      geographyOnlyCodes = new Set(matchingCodes.slice(pageStart, pageStart + EXPLORER_GEOGRAPHY_PAGE_SIZE));
    }
    if (matchingCodes.length) updateUrlExplorerGeographyPage();
  }

  const tableSeries = isExplorerXYView()
    ? buildExplorerXYSeries(state, {
      axis: context.activeAxis, tableId: template?.tableId, yConfigTableId: template?.id,
      selectedZCode: context.selectedZCode, referenceLabel: getSelectedExplorerReference(state)?.label,
      onlyCodes: kriOnlyCodes
    })
    : buildExplorerAxisSeries(state, {
    axis: context.activeAxis,
    onlyCodes: kriOnlyCodes ?? geographyOnlyCodes,
    selectedXCode: context.selectedXCode,
    selectedYCode: context.selectedYCode,
    selectedZCode: context.selectedZCode,
    tableId: template?.tableId,
    templateSelections: getExplorerTemplateSelections(),
    templates,
    yConfigTableId: template?.id
  });
  const searchedTableSeries = filterExplorerSeriesByAdvancedSearch(tableSeries, state, template?.id, context.activeAxis);
  const geographicTableSeries = searchedTableSeries.xy ? searchedTableSeries : applyExplorerGeographyPresentation(searchedTableSeries, state, geographyOrderedCodes, geographyPageGroupLabels);
  let displayedTableSeries = buildExplorerEvolutionSeries(geographicTableSeries, state);
  displayedTableSeries = buildExplorerTemporalTaxonomySeries(displayedTableSeries, state, {
    axis: context.activeAxis,
    selectedXCode: context.selectedXCode,
    selectedYCode: context.selectedYCode,
    selectedZCode: context.selectedZCode,
    tableId: template?.tableId,
    templateId: template?.id,
    templates,
    templateSelections: getExplorerTemplateSelections(),
    yConfigTableId: template?.id
  });
  displayedTableSeries = addExplorerGeographyGroupRows(displayedTableSeries, state, template);
  explorerXYHeaderObserver?.disconnect();
  elements.explorerTable.replaceChildren();
  if (elements.explorerExcelExport) {
    elements.explorerExcelExport.disabled = displayedTableSeries.rows.length === 0 || displayedTableSeries.dateColumns.length === 0;
  }

  elements.explorerEmpty.hidden = !searchedTableSeries.status;
  elements.explorerEmpty.textContent = searchedTableSeries.status;
  const hasTaxonomyRows = Boolean(displayedTableSeries.taxonomyBlocks?.length)
    && displayedTableSeries.rows.some((row) => !row.isTaxonomySectionHeader && !row.isVirtual);
  if (hasTaxonomyRows) {
    elements.explorerEmpty.hidden = true;
    elements.explorerEmpty.textContent = "";
  }

  if (displayedTableSeries.rows.length === 0 || displayedTableSeries.dateColumns.length === 0) {
    // Deliberately NOT clearing shouldRevealExplorerAxisSelection here - an
    // empty render (data still loading, a filter not yet applied) isn't a
    // real chance to reveal anything, so the flag must survive to the next,
    // hopefully non-empty render instead of being silently discarded.
    explorerSearchSelectionCache = null;
    recordExplorerSelectionHistory(state);
    if (deferChromeUntilTable) {
      refreshExplorerSelectionChrome(state, { selectionOnly: true });
    } else {
      renderExplorerSelectionPane();
    }
    if (elements.explorerKriPagination) elements.explorerKriPagination.hidden = true;
    if (elements.explorerGeographyPagination) elements.explorerGeographyPagination.hidden = true;
    return;
  }

  renderExplorerTable(displayedTableSeries, state.selectedUnit);
  selectFirstExplorerSearchResult(state);
  const refreshedChromeAfterTable = Boolean(displayedTableSeries.xy);
  if (refreshedChromeAfterTable) refreshExplorerSelectionChrome(state, { selectionOnly: true });
  recordExplorerSelectionHistory(state);
  // Now that the fresh series is cached, redo the selection-dependent parts
  // of the context panel the early chrome refresh rendered with the
  // (just-cleared) previous series.
  if (!refreshedChromeAfterTable) refreshExplorerSelectionDependentContextPanel(state);
  applyExplorerSelection();
  if (shouldFocusOpenedExplorerPoint) {
    if (focusSelectedExplorerRow()) shouldFocusOpenedExplorerPoint = false;
  } else if (shouldRevealExplorerAxisSelection) {
    if (focusSelectedExplorerRow()) shouldRevealExplorerAxisSelection = false;
  } else {
    restoreExplorerScrollPosition();
  }
  // Runs after applyExplorerSelection (which clears is-peek-highlighted from
  // every row) so a cellref range's extra rows - beyond the one real
  // selection above - stay visibly highlighted too (see
  // openExplorerKriFormulaCellRef).
  if (pendingExplorerCellRefPeekCodes) {
    applyExplorerCellRefRangePeek(pendingExplorerCellRefPeekCodes);
    pendingExplorerCellRefPeekCodes = null;
  }
  scheduleExplorerReferenceColumnCentering();
}

// Select from the rendered rows so sorting, collapsed groups and KRI
// pagination agree with what the user actually sees. Keep input focus.
function selectFirstExplorerSearchResult(state) {
  if (isExplorerHistorySelectionActive()) return;
  const query = normalizeExplorerMetadataSearchText(explorerAdvancedSearchQuery);
  if (!query) {
    explorerSearchSelectionCache = null;
    return;
  }
  const context = getActiveExplorerContext();
  const key = `${query}|${activeExplorerTemplateId}|${context.activeAxis}|${state.activeDatasetId}`;
  const rows = getVisibleSelectableExplorerRows();
  const previous = explorerSearchSelectionCache;
  const searchChanged = !previous || previous.key !== key || previous.rows !== state.rows;
  const selectedVisible = rows.some((row) => row.dataset.pointCode === getSelectedExplorerCodeForActiveAxis());
  explorerSearchSelectionCache = { key, rows: state.rows };
  if ((!searchChanged && selectedVisible) || rows.length === 0) return;

  selectExplorerRow(rows[0].dataset.pointCode);
  context.scrollByAxis[context.activeAxis] = { left: 0, top: 0 };
}

function exportVisibleExplorerTable() {
  const state = getLatestState();
  const table = elements.explorerTable;
  if (!state || !table?.tHead || !table.tBodies[0]) return;

  const payload = buildVisibleExplorerExcelPayload(state, table);
  if (payload.rows.length === 0 || payload.columns.length === 0) return;

  const button = elements.explorerExcelExport;
  if (button) button.disabled = true;
  try {
    downloadExcelWorkbook(payload);
  } finally {
    window.setTimeout(() => {
      if (button) button.disabled = false;
    }, 350);
  }
}

function buildVisibleExplorerExcelPayload(state, table) {
  if (table.classList.contains("is-institution-view")) {
    const template = getActiveExplorerTemplate();
    return {
      columns: [...table.tHead.querySelectorAll("th[data-explorer-export-column]")].map((cell, index) => ({
        label: cell.dataset.explorerExportLabel || cell.textContent.trim(), width: index === 0 ? 54 : 20
      })),
      fileName: sanitizeExcelFileName(`Agora Explorer_${template?.id || "Template"}_Institution.xlsx`),
      metadata: [
        { label: "Template", value: template?.tableId || "-" },
        { label: "Displayed dimension", value: "Institution" },
        { label: "Display unit", value: getUnitFilterLabel(state.selectedUnit) }
      ],
      rows: [...table.tBodies[0].rows].map((row) => ({
        cells: [...row.cells].map((cell, index) => buildExplorerExcelCell(cell, index === 0 ? 0 : index + 1, row, state))
      })),
      subtitle: `Visible institutions · ${getUnitFilterLabel(state.selectedUnit)}`,
      title: `${template?.id || "Template"} — Institution dimension`
    };
  }
  const activeAxis = getActiveExplorerAxis();
  const axisLabels = { x: "Column", y: "Row", z: "Tab" };
  const displayedDimension = axisLabels[activeAxis] ?? activeAxis.toUpperCase();
  const captions = getExplorerAxisCaptions();
  const template = getActiveExplorerTemplate();
  const selectedReference = getSelectedExplorerReference(state);
  const headerCells = [...table.tHead.querySelectorAll("th[data-explorer-export-column]")];
  if (lastRenderedExplorerTableSeries?.xy) headerCells.sort((a, b) => Number(a.dataset.explorerColumnOrder) - Number(b.dataset.explorerColumnOrder));
  const columns = headerCells.map((cell, index) => ({
    label: index === 0 ? displayedDimension : cell.dataset.explorerExportLabel || cell.textContent.trim(),
    width: index === 0 ? 54 : index === 1 ? 13 : 20
  }));
  const rows = [...table.tBodies[0].rows]
    .filter((row) => !row.hidden && window.getComputedStyle(row).display !== "none")
    .map((row) => ({
      cells: [...row.cells].map((cell, index) => buildExplorerExcelCell(cell, index, row, state))
    }));
  const templateTitle = template?.description || String(template?.label || "").replace(`${template?.tableId || ""} - `, "") || "Regulatory template";
  const unitLabel = getUnitFilterLabel(state.selectedUnit);
  const metadata = [
    { label: "Template", value: template?.tableId || activeExplorerTemplateId || "-" },
    { label: "Template title", value: templateTitle },
    { label: "Displayed dimension", value: displayedDimension },
    { label: "Row selection", value: captions.y || "Not used" },
    { label: "Column selection", value: captions.x || "Not used" },
    { label: "Tab selection", value: captions.z || "Not used" },
    { label: "Institution", value: state.selectedInstitutionId || state.selectedJst || "-" },
    { label: "Display unit", value: unitLabel },
    { label: "Table display", value: getActiveExplorerDisplayOption().label },
    { label: "Evolution frequency", value: getActiveExplorerEvolutionOption().label }
  ];
  if ((explorerGlobalDisplayMode === "focus" || isExplorerXYView()) && selectedReference) {
    metadata.push({ label: "Reference date", value: getExplorerFullDateColumnLabel(selectedReference) });
  }

  const templateId = template?.id || activeExplorerTemplateId || "Template";
  return {
    columns,
    fileName: sanitizeExcelFileName(`Agora Explorer_${templateId}_${displayedDimension}.xlsx`),
    metadata,
    rows,
    subtitle: `Visible table · ${state.selectedInstitutionId || state.selectedJst || "Institution not selected"} · ${unitLabel}`,
    title: `${templateId} — ${templateTitle} — ${displayedDimension} dimension`
  };
}

function buildExplorerExcelCell(cell, index, row, state) {
  if (index === 0) {
    return {
      type: "text",
      value: cell.querySelector(".tree-label")?.textContent.trim() || cell.textContent.trim(),
      indent: Number(row.dataset.indentLevel) || 0
    };
  }
  if (index === 1) {
    return { type: "text", value: cell.querySelector(".code-column-badge")?.textContent.trim() || cell.textContent.trim() };
  }

  const rawValue = Number(cell.dataset.explorerCellValue);
  if (!Number.isFinite(rawValue)) return { type: "text", value: cell.textContent.trim() };

  const columnKind = cell.dataset.explorerExportKind || "current";
  const valueFormat = cell.dataset.explorerExportFormat || "";
  const isRatio = cell.dataset.explorerCellKind === "ratio" || columnKind === "relative-change" || isPercentFormat(valueFormat);
  const value = isRatio
    ? (cell.dataset.explorerCellKind === "ratio" || columnKind === "relative-change" || Math.abs(rawValue) <= 1 ? rawValue : rawValue / 100)
    : isUnitFormat(valueFormat) ? rawValue : rawValue / getUnitDefinition(state.selectedUnit).divisor;
  const opacity = Number(cell.style.getPropertyValue("--date-focus-value-opacity")) || 0;
  const emphasis = opacity >= 0.115 ? 3 : opacity >= 0.075 ? 2 : opacity > 0 ? 1 : 0;
  return { type: "number", value, numberFormat: isRatio ? "percent" : isTwoDecimalUnitFormat(valueFormat) ? "unit2" : isUnitFormat(valueFormat) ? "unit" : "amount", emphasis };
}

function sanitizeExcelFileName(fileName) {
  return fileName.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
}

// External callers only know the real table_id (e.g. IRB/Credit Risk deep
// links). When that table is split into sections, resolve to the section
// whose y-axis config actually has this code, defaulting to the first
// section so the link still lands somewhere sensible.
function resolveExplorerTemplateSelectionId(tableId, yCode) {
  const candidates = getExplorerTemplates(getLatestState()).filter((template) => template.tableId === tableId);
  if (candidates.length <= 1) return tableId;

  if (yCode) {
    const normalizedYCode = normalizeAxisCode(yCode, "y");
    const match = candidates.find((candidate) => (getLatestState()?.explorerPoints ?? []).some((point) => (
      point.tableId === candidate.id
      && point.coordinate === "y_axis_rc_code"
      && point.code === normalizedYCode
    )));
    if (match) return match.id;
  }

  return candidates[0].id;
}

export function openExplorerPoint({
  returnTarget = null,
  tableId,
  xCode = "",
  yCode = "",
  zCode = ""
} = {}) {
  if (!tableId) return false;

  hasInteractedWithExplorerSelection = true;
  explorerReturnTarget = returnTarget?.module ? returnTarget : null;
  activeExplorerTemplateId = resolveExplorerTemplateSelectionId(tableId, yCode);
  updateUrlTemplateParam(activeExplorerTemplateId);

  const context = getExplorerContextForTemplate(activeExplorerTemplateId);
  context.activeAxis = yCode ? "y" : xCode ? "x" : zCode ? "z" : "y";
  if (xCode) context.selectedXCode = normalizeAxisCode(xCode, "x");
  if (yCode) context.selectedYCode = normalizeAxisCode(yCode, "y", tableId);
  if (zCode) context.selectedZCode = normalizeAxisCode(zCode, "z");

  shouldFocusOpenedExplorerPoint = true;
  updateUrlExplorerSelectionParams();
  return true;
}

// Same smoothing/focus controls as every Cost of Risk benchmark chart (see
// costOfRiskChartUtils.js's badges) so this reads as the exact same chart.
function updateExplorerBenchmarkSmoothingWindow(value) {
  const nextWindow = value === "toggle"
    ? (explorerBenchmarkSmoothingWindow > 1 ? 1 : explorerBenchmarkLastSmoothingWindow)
    : clampCostOfRiskSmoothingWindow(value);
  if (explorerBenchmarkSmoothingWindow === nextWindow) return;
  explorerBenchmarkSmoothingWindow = nextWindow;
  if (nextWindow > 1) explorerBenchmarkLastSmoothingWindow = nextWindow;
  if (getLatestState()) rerenderApp(getLatestState());
}

function clearExplorerBenchmarkSmoothing() {
  if (explorerBenchmarkSmoothingWindow <= 1) return;
  updateExplorerBenchmarkSmoothingWindow(1);
}

function toggleExplorerBenchmarkFocusYAxis() {
  explorerBenchmarkFocusYAxis = !explorerBenchmarkFocusYAxis;
  if (getLatestState()) rerenderApp(getLatestState());
}

// Reuses the same global JST_CODE update entry point as the header dropdown
// and every other benchmark-style chart in the app.
function selectExplorerBenchmarkJst(jstCode) {
  if (!jstCode || jstCode === getLatestState()?.selectedJst) return;

  updateSelectedJst(jstCode);
}

function ensureAllExplorerTemplateSelections(state) {
  getExplorerTemplates(state).forEach((template) => {
    ensureExplorerTemplateSelections(state, template);
  });
}

function getExplorerTemplateSelections(state = getLatestState()) {
  return Object.fromEntries(getExplorerTemplates(state).map((template) => {
    const context = getExplorerContextForTemplate(template.id);
    return [template.id, {
      selectedXCode: context.selectedXCode,
      selectedYCode: context.selectedYCode,
      selectedZCode: context.selectedZCode
    }];
  }));
}


// Flags rows that can never have data given the OTHER axis's current
// selection (see assets/ITS_impossible_x_y.csv) — e.g. browsing rows (y)
// while a column (x) is selected, and this row's y-code is incompatible
// with that x-code. Purely visual: the row stays fully selectable, and
// selecting it is what drives the symmetric check on the other axis next
// time that axis is browsed.
function isExplorerRowAxisImpossible(seriesRow, activeAxis) {
  if (seriesRow.isVirtual || !seriesRow.code) return false;
  if (activeAxis !== "x" && activeAxis !== "y") return false;

  const combinations = getLatestState()?.impossibleXYCombinations;
  if (!combinations) return false;

  const tableId = getActiveExplorerTemplate()?.tableId ?? EXPLORER_TARGET.tableId;
  const context = getActiveExplorerContext();

  if (activeAxis === "y") {
    if (!context.selectedXCode) return false;
    return combinations.isImpossible(tableId, context.selectedXCode, seriesRow.code);
  }

  if (!context.selectedYCode) return false;
  return combinations.isImpossible(tableId, seriesRow.code, context.selectedYCode);
}

// A coded parent is a data point in its own right: its compatibility must
// come from its own X/Y pair, not from its children. Only uncoded headings
// inherit availability from the compatible points in their branch.
function getExplorerAxisImpossiblePaths(rows, activeAxis, parentPaths) {
  const compatibleAncestorPaths = new Set();
  const codedImpossibleByPath = new Map();

  rows.forEach((row) => {
    const path = normalizeHierarchyPath(row.hierarchyPath);
    if (!path || row.isVirtual || !row.code) return;

    const isImpossible = isExplorerRowAxisImpossible(row, activeAxis);
    codedImpossibleByPath.set(path, isImpossible);
    if (isImpossible) return;

    compatibleAncestorPaths.add(path);
    getHierarchyAncestorPaths(row.hierarchyPath).forEach((ancestorPath) => {
      compatibleAncestorPaths.add(ancestorPath);
    });
  });

  return new Map(rows.map((row) => {
    const path = normalizeHierarchyPath(row.hierarchyPath);
    const isImpossible = row.code && !row.isVirtual
      ? Boolean(codedImpossibleByPath.get(path))
      : parentPaths.has(path) && !compatibleAncestorPaths.has(path);
    return [path, isImpossible];
  }));
}

function isExplorerXYView() {
  // KRI has no X/Y matrix; preserve the global choice for other templates.
  if (getActiveExplorerTemplate()?.tableId === "KRI") return false;
  const context = getActiveExplorerContext();
  return explorerGlobalDisplayMode === "xy" && (context.selectedAxis ?? context.activeAxis) !== "z";
}

function syncExplorerXYColumnSelection(series = lastRenderedExplorerTableSeries) {
  if (!series?.xy) return;
  const context = getActiveExplorerContext();
  const code = series.columnAxis === "x" ? context.selectedXCode : context.selectedYCode;
  let index = series.dateColumns.findIndex((column) => column.code === code);
  if (index < 0 && series.dateColumns.length && !isExplorerHistorySelectionActive()) {
    index = 0;
    context[series.columnAxis === "x" ? "selectedXCode" : "selectedYCode"] = series.dateColumns[0].code;
  }
  context.selectedCellColumnIndex = index;
  if (!context.selectedReferenceLabel && series.reference) context.selectedReferenceLabel = series.reference.label;
}

function getExplorerInstitutionXYColumns(state, template) {
  const tableId = template?.tableId ?? EXPLORER_TARGET.tableId;
  const configured = getExplorerAxisPointsConfig(state, tableId, "x", template?.id ?? tableId);
  const points = configured.length ? configured : getAvailableExplorerAxisCodes(state, tableId, "x")
    .map((code) => ({ code, description: code, hierarchyPath: code }));
  const seen = new Set();
  return points.filter((point) => {
    if (!point.code || seen.has(point.code)) return false;
    seen.add(point.code);
    return true;
  }).map((point) => ({ ...point, label: point.description || point.code }));
}

function getExplorerInstitutionXYValues(state, template, institutions, columns, reference) {
  const result = new Map();
  const indexes = getCompleteAxisColumnIndexes(state.columns);
  if (!indexes || !reference) return result;
  const tableId = template?.tableId ?? EXPLORER_TARGET.tableId;
  const context = getActiveExplorerContext();
  const selectedY = normalizeAxisCode(context.selectedYCode, "y", tableId);
  const selectedZ = context.selectedZCode === EXPLORER_ALL_CURRENCIES_CODE
    ? "" : normalizeAxisCode(context.selectedZCode, "z");
  const requireBlankZ = explorerTableHasCurrencyZAxis(state, tableId);
  const contribution = getExplorerBenchmarkContributionContext(context, context.activeAxis);
  const allowedX = new Set(columns.map((column) => column.code));
  institutions.forEach((institutionId) => {
    const sums = new Map();
    const counts = new Set();
    const sourceRows = state.dataIndexes
      ? getIndexedRowsByTableJst(state, tableId, institutionId)
      : state.rows.filter((row) => row[indexes.tableId] === tableId && row[indexes.jstCode] === institutionId);
    sourceRows.forEach((row) => {
      if (selectedY && normalizeAxisCode(row[indexes.yAxisRcCode], "y", tableId) !== selectedY) return;
      const zCode = normalizeAxisCode(row[indexes.zAxisRcCode], "z");
      if (selectedZ ? zCode !== selectedZ : requireBlankZ && zCode !== "") return;
      const xCode = normalizeAxisCode(row[indexes.xAxisRcCode], "x");
      if (!allowedX.has(xCode)) return;
      const raw = String(row[reference.index] ?? "").trim();
      const value = raw ? parseNumericValue(raw, NaN) : NaN;
      if (!Number.isFinite(value)) return;
      sums.set(xCode, (sums.get(xCode) ?? 0) + value);
      counts.add(xCode);
    });
    const baseRows = contribution
      ? getBenchmarkRows(state, indexes, contribution.tableId || tableId, contribution.selections, institutionId)
      : [];
    const baseValue = contribution
      ? getBenchmarkPointValue(baseRows, [], reference.index, false)
      : null;
    const values = new Map();
    columns.forEach((column) => {
      let value = counts.has(column.code) ? sums.get(column.code) : null;
      if (contribution && value !== null) {
        value = baseRows.length && baseValue !== 0 ? value / baseValue : null;
      }
      values.set(column.code, value);
    });
    result.set(institutionId, values);
  });
  return result;
}

function selectExplorerInstitutionCell(institutionId, { referenceLabel = "", xCode = "" } = {}) {
  const state = getLatestState();
  if (!state) return;
  hasInteractedWithExplorerSelection = true;
  const context = getActiveExplorerContext();
  if (referenceLabel) context.selectedReferenceLabel = referenceLabel;
  if (xCode) context.selectedXCode = xCode;
  if (institutionId !== state.selectedJst) updateSelectedJst(institutionId);
  else {
    saveExplorerScrollPosition();
    rerenderApp(state);
  }
}

function renderExplorerInstitutionTable(state, template) {
  const table = elements.explorerTable;
  let institutions = state?.institutionOptions ?? state?.jstOptions ?? [];
  const institutionSort = explorerDateColumnSort?.key.startsWith(`${getExplorerDateSortScope("institutions")}:`)
    ? explorerDateColumnSort : null;
  if (institutionSort && !isExplorerXYView()) {
    const benchmark = buildExplorerBenchmark(institutions, { onlyDateLabel: institutionSort.dateLabel });
    const values = new Map(benchmark.series.map((item) => [item.jstCode, item.values[0]?.value]));
    institutions = [...institutions].sort((left, right) => {
      const a = values.get(left);
      const b = values.get(right);
      if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : left.localeCompare(right);
      if (!Number.isFinite(b)) return -1;
      return (institutionSort.direction === "ascending" ? a - b : b - a) || left.localeCompare(right);
    });
  }
  if (!explorerInstitutionPageInitialized || explorerInstitutionLastSelectedJst !== state.selectedJst) {
    const selectedIndex = institutions.indexOf(state.selectedJst);
    explorerInstitutionPageIndex = Math.floor(Math.max(0, selectedIndex) / EXPLORER_INSTITUTION_PAGE_SIZE);
    explorerInstitutionPageInitialized = true;
  }
  explorerInstitutionLastSelectedJst = state.selectedJst;
  const pageCount = Math.max(1, Math.ceil(institutions.length / EXPLORER_INSTITUTION_PAGE_SIZE));
  explorerInstitutionPageIndex = Math.min(explorerInstitutionPageIndex, pageCount - 1);
  const pageStart = explorerInstitutionPageIndex * EXPLORER_INSTITUTION_PAGE_SIZE;
  const pageInstitutions = institutions.slice(pageStart, pageStart + EXPLORER_INSTITUTION_PAGE_SIZE);
  const references = getExplorerTemplateReferenceDates(state, template?.tableId ?? EXPLORER_TARGET.tableId);
  const selectedReference = getSelectedExplorerReference(state);
  const isXY = isExplorerXYView();
  const context = getActiveExplorerContext();
  const visibleReferences = isXY ? [] : computeExplorerVisibleDateIndexes(references)
    .map((index) => references[index]).reverse();
  const xyColumns = isXY ? getExplorerInstitutionXYColumns(state, template) : [];
  const benchmark = isXY ? null : buildExplorerBenchmark(pageInstitutions);
  const seriesByInstitution = new Map((benchmark?.series ?? []).map((serie) => [serie.jstCode, serie]));
  const xyValues = isXY ? getExplorerInstitutionXYValues(state, template, pageInstitutions, xyColumns, selectedReference) : null;
  const xyContribution = isXY && Boolean(getExplorerBenchmarkContributionContext(context, context.activeAxis));
  const xyFormats = isXY
    ? new Map(xyColumns.map((column) => [
        column.code, getBenchmarkValueFormat(state, template.tableId, { ...context, selectedXCode: column.code })
      ]))
    : null;

  explorerXYHeaderObserver?.disconnect();
  explorerXYHeaderObserver = null;
  table.replaceChildren();
  table.classList.toggle("is-xy-view", isXY);
  table.classList.remove("has-taxonomy-timeline", "is-kri-row-axis");
  table.classList.add("is-institution-view");
  table.style.width = isXY ? `${320 + xyColumns.length * 150}px` : "";
  table.setAttribute("aria-label", "Institutions for the selected data point");
  elements.explorerEmpty.hidden = institutions.length > 0;
  elements.explorerEmpty.textContent = institutions.length ? "" : "No institutions available.";
  if (elements.explorerExcelExport) elements.explorerExcelExport.disabled = !institutions.length;
  if (elements.explorerKriPagination) elements.explorerKriPagination.hidden = true;
  if (elements.explorerGeographyPagination) elements.explorerGeographyPagination.hidden = true;

  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");
  const institutionHeader = document.createElement("th");
  institutionHeader.scope = "col";
  institutionHeader.className = "description-column";
  institutionHeader.textContent = "Institution";
  institutionHeader.dataset.explorerExportColumn = "true";
  if (isXY) {
    const levels = buildExplorerXYHeaders(xyColumns);
    institutionHeader.rowSpan = levels.length;
    levels.forEach((headers, level) => {
      const row = document.createElement("tr");
      row.className = "explorer-xy-header-row";
      if (level === 0) row.append(institutionHeader);
      headers.forEach((header) => {
        const cell = document.createElement("th");
        cell.scope = header.leaf ? "col" : "colgroup";
        cell.colSpan = header.colSpan;
        cell.rowSpan = header.rowSpan;
        cell.className = header.leaf ? "explorer-xy-leaf" : "explorer-xy-group";
        cell.classList.toggle("is-horizontally-merged", header.colSpan > 1);
        cell.classList.toggle("is-duplicate-label", Boolean(header.isDuplicateLabel));
        cell.classList.toggle("opens-into-next-duplicate", Boolean(header.opensIntoNextDuplicate));
        cell.title = header.fullLabel || xyColumns[header.columnIndex]?.description || header.label;
        const label = document.createElement("span");
        label.className = "explorer-xy-header-label";
        label.textContent = header.label;
        cell.append(label);
        if (header.leaf) {
          const code = document.createElement("span");
          code.className = "explorer-xy-header-code";
          code.textContent = header.code;
          cell.append(code);
          cell.dataset.explorerDateColumn = String(header.columnIndex);
          cell.dataset.explorerExportColumn = "true";
          cell.dataset.explorerExportLabel = `${xyColumns[header.columnIndex].label} (${header.code})`;
          cell.classList.toggle("is-selected-date-header", header.code === context.selectedXCode);
          cell.addEventListener("click", () => selectExplorerInstitutionCell(state.selectedJst, { xCode: header.code }));
        }
        row.append(cell);
      });
      thead.append(row);
    });
  } else {
    const yearRow = document.createElement("tr");
    yearRow.className = "explorer-year-header-row";
    institutionHeader.rowSpan = 2;
    yearRow.append(institutionHeader);
    let columnOffset = 0;
    buildExplorerYearGroups(visibleReferences).forEach(({ count, year }) => {
      const cell = document.createElement("th");
      cell.className = "explorer-year-header";
      cell.colSpan = count;
      cell.scope = "colgroup";
      cell.textContent = year;
      if (visibleReferences.slice(columnOffset, columnOffset + count)
        .some((reference) => reference.label === selectedReference?.label)) {
        cell.classList.add("is-selected-year-header");
      }
      yearRow.append(cell);
      columnOffset += count;
    });
    const quarterRow = document.createElement("tr");
    quarterRow.className = "explorer-quarter-header-row";
    visibleReferences.forEach((reference, index) => {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.classList.toggle("latest-column", index === 0);
      cell.classList.toggle("is-selected-date-header", reference.label === selectedReference?.label);
      cell.textContent = getExplorerQuarterLabel(reference);
      cell.dataset.explorerExportColumn = "true";
      cell.dataset.explorerExportLabel = getExplorerFullDateColumnLabel(reference);
      cell.addEventListener("click", () => selectExplorerInstitutionCell(state.selectedJst, { referenceLabel: reference.label }));
      addExplorerDateSortControl(cell, {
        scope: getExplorerDateSortScope("institutions"), dateLabel: reference.label,
        onSort: () => {
          explorerInstitutionPageInitialized = false;
          saveExplorerScrollPosition();
          rerenderApp(getLatestState());
        }
      });
      quarterRow.append(cell);
    });
    thead.append(yearRow, quarterRow);
  }
  pageInstitutions.forEach((institutionId, rowIndex) => {
    const row = document.createElement("tr");
    row.classList.toggle("is-selected", institutionId === state.selectedJst);
    row.setAttribute("aria-selected", String(institutionId === state.selectedJst));
    row.setAttribute("role", "button");
    row.tabIndex = 0;
    const identity = getInstitutionDisplayInfo(state.institutionDictionary, institutionId);
    const label = document.createElement("th");
    label.scope = "row";
    label.className = "description-column";
    label.textContent = identity?.institutionName || institutionId;
    label.title = institutionId;
    row.append(label);
    const values = isXY
      ? xyValues.get(institutionId) ?? new Map()
      : new Map((seriesByInstitution.get(institutionId)?.values ?? []).map((point) => [point.label, point.value]));
    const columns = isXY ? xyColumns : visibleReferences;
    columns.forEach((column, index) => {
      const cell = document.createElement("td");
      const value = values.get(isXY ? column.code : column.label);
      const format = isXY ? xyFormats.get(column.code) : benchmark.format;
      const isContribution = isXY ? xyContribution : benchmark.isContribution;
      cell.textContent = Number.isFinite(value)
        ? isContribution ? formatContributionPercentValue(value) : formatMetricValue(value, state.selectedUnit, format)
        : "–";
      cell.dataset.explorerExportFormat = isContribution ? "percentage" : format;
      cell.dataset.explorerCellKind = isContribution ? "ratio" : isUnitFormat(format) ? "unit" : "amount";
      cell.dataset.explorerCellColumn = String(index);
      cell.dataset.explorerCellRow = String(rowIndex);
      cell.dataset.explorerCellLabel = label.textContent;
      if (Number.isFinite(value)) cell.dataset.explorerCellValue = String(value);
      const selectedColumn = isXY ? column.code === context.selectedXCode : column.label === selectedReference?.label;
      cell.classList.toggle("is-selected-date-column", selectedColumn);
      cell.classList.toggle("is-selected-cell", institutionId === state.selectedJst && selectedColumn);
      cell.addEventListener("click", (event) => {
        event.stopPropagation();
        selectExplorerInstitutionCell(institutionId, isXY ? { xCode: column.code } : { referenceLabel: column.label });
      });
      row.append(cell);
    });
    const select = () => {
      if (institutionId !== getLatestState()?.selectedJst) updateSelectedJst(institutionId);
    };
    row.addEventListener("click", select);
    row.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      select();
    });
    tbody.append(row);
  });
  if (isXY) {
    const colgroup = document.createElement("colgroup");
    [320, ...xyColumns.map(() => 150)].forEach((width) => {
      const col = document.createElement("col");
      col.style.width = `${width}px`;
      colgroup.append(col);
    });
    table.append(colgroup);
  }
  table.append(thead, tbody);
  if (isXY) {
    const updateOffsets = () => {
      let top = 0;
      [...thead.rows].forEach((row) => {
        [...row.cells].forEach((cell) => { cell.style.top = `${top}px`; });
        top += row.getBoundingClientRect().height;
      });
    };
    updateOffsets();
    if (typeof ResizeObserver !== "undefined") {
      explorerXYHeaderObserver = new ResizeObserver(updateOffsets);
      explorerXYHeaderObserver.observe(thead);
    }
  }

  let pagination = table.parentElement?.parentElement?.querySelector(".explorer-institution-pagination");
  if (!pagination) {
    pagination = document.createElement("nav");
    pagination.className = "explorer-kri-pagination-bar explorer-institution-pagination";
    pagination.setAttribute("aria-label", "Institution page navigation");
    table.parentElement?.after(pagination);
  }
  pagination.replaceChildren();
  pagination.hidden = pageCount <= 1;
  if (pageCount > 1) {
    const addButton = (label, page, disabled = false, current = false) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "explorer-kri-pagination-button";
      button.textContent = label;
      button.disabled = disabled;
      if (current) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => {
        explorerInstitutionPageIndex = page;
        table.parentElement.scrollTop = 0;
        renderExplorerInstitutionTable(getLatestState(), getActiveExplorerTemplate());
      });
      pagination.append(button);
    };
    addButton("Previous", explorerInstitutionPageIndex - 1, explorerInstitutionPageIndex === 0);
    const firstVisiblePage = Math.max(0, explorerInstitutionPageIndex - 2);
    const lastVisiblePage = Math.min(pageCount - 1, explorerInstitutionPageIndex + 2);
    if (firstVisiblePage > 0) addButton("1", 0);
    for (let page = firstVisiblePage; page <= lastVisiblePage; page += 1) {
      addButton(String(page + 1), page, false, page === explorerInstitutionPageIndex);
    }
    if (lastVisiblePage < pageCount - 1) addButton(String(pageCount), pageCount - 1);
    addButton("Next", explorerInstitutionPageIndex + 1, explorerInstitutionPageIndex === pageCount - 1);
  }
}

function getExplorerDateSortScope(kind) {
  return `${kind}:${getLatestState()?.activeDatasetId ?? ""}:${getActiveExplorerTemplate()?.tableId ?? ""}`;
}

function addExplorerDateSortControl(header, { scope, dateLabel, onSort }) {
  const key = `${scope}:${dateLabel}`;
  const active = explorerDateColumnSort?.key === key;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "explorer-date-sort-button";
  button.textContent = active && explorerDateColumnSort.direction === "ascending" ? "↑" : "↓";
  button.setAttribute("aria-label", `Sort ${dateLabel} ${active && explorerDateColumnSort.direction === "descending" ? "ascending" : "descending"}`);
  header.setAttribute("aria-sort", active ? explorerDateColumnSort.direction : "none");
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const direction = explorerDateColumnSort?.key === key && explorerDateColumnSort.direction === "descending"
      ? "ascending" : "descending";
    explorerDateColumnSort = { key, direction, dateLabel };
    onSort();
  });
  header.append(button);
}

function renderExplorerTable(series, selectedUnit) {
  lastRenderedExplorerTableSeries = series;
  lastRenderedExplorerSelectedUnit = selectedUnit;
  clearExplorerCellRangeSelection();
  const isXY = Boolean(series.xy);
  explorerXYHeaderObserver?.disconnect();
  explorerXYHeaderObserver = null;
  elements.explorerTable.classList.toggle("is-xy-view", isXY);
  elements.explorerTable.classList.remove("is-institution-view");
  elements.explorerTable.classList.toggle("has-taxonomy-timeline", !isXY && Boolean(series.mainTaxonomyFramework));
  elements.explorerTable.style.width = isXY ? `${426 + series.dateColumns.length * 150}px` : "";
  elements.explorerTable.setAttribute("aria-label", isXY ? "XY matrix at selected reference date" : "Explorer time series");
  syncExplorerXYColumnSelection(series);
  const activeAxis = getActiveExplorerAxis();
  const isDateFocus = explorerGlobalDisplayMode === "focus";
  const isSortableCountryView = !isXY && !isDateFocus && activeAxis === getActiveExplorerGeographyAxis();
  const focusSelection = isDateFocus ? getExplorerDateFocusSelection(series) : null;
  const orderedDates = isXY ? series.dateColumns : isDateFocus
    ? [
        { ...focusSelection.currentColumn, kind: "current" },
        { label: "Absolute change", kind: "absolute-change" },
        { label: "Relative change", kind: "relative-change" }
      ]
    : [...series.dateColumns].reverse();
  const tableRows = series.rows.map(normalizeExplorerSeriesRow);
  const displayRows = buildExplorerDisplayRows(tableRows);
  const contributionBase = getExplorerContributionBase(displayRows, activeAxis);
  const propagatedContribution = getExplorerPropagatedContribution(activeAxis);
  const xyPropagatedBaseValues = isXY && propagatedContribution && propagatedContribution.axis !== activeAxis
    ? createExplorerXYPropagatedBaseValues(series, propagatedContribution)
    : null;
  const parentPaths = getParentPaths(tableRows);
  series.geographyGroupLabels?.forEach((label) => parentPaths.add(normalizeHierarchyPath(label)));
  lastRenderedExplorerParentPaths = parentPaths;
  const nodePaths = getExplicitPaths(displayRows);
  const axisImpossibleByPath = isXY ? new Map() : getExplorerAxisImpossiblePaths(displayRows, activeAxis, parentPaths);
  const dateFocusPrimaryCells = [];
  const thead = document.createElement("thead");
  const yearHeaderRow = document.createElement("tr");
  const headerRow = document.createElement("tr");
  yearHeaderRow.className = "explorer-year-header-row";
  headerRow.className = isDateFocus ? "explorer-focus-header-row" : "explorer-quarter-header-row";
  const tbody = document.createElement("tbody");

  if (shouldFocusOpenedExplorerPoint || shouldRevealExplorerAxisSelection) {
    expandExplorerAncestorsForSelectedCode(tableRows);
  }
  expandDefaultExplorerPaths(displayRows, parentPaths);
  applyExplorerTreeViewMode(parentPaths);

  // Collapsed branches never get a <tr> at all (instead of being built and
  // then hidden with CSS) - heavy templates can have thousands of descendant
  // rows behind a handful of collapsed top-level nodes, and skipping their
  // DOM creation is what actually saves the render cost.
  const visibleDisplayRows = displayRows.filter((seriesRow) => (
    !hasCollapsedExplicitAncestor(normalizeHierarchyPath(seriesRow.hierarchyPath), nodePaths)
  ));

  // KRI and geographic country views already fetched only their current
  // page's values, so there is nothing to slice after tree expansion.
  const isKriRowAxis = activeAxis === "y" && getActiveExplorerTemplate()?.tableId === "KRI";
  elements.explorerTable.classList.toggle("is-kri-row-axis", isKriRowAxis);

  const descriptionHeader = document.createElement("th");
  descriptionHeader.scope = "col";
  descriptionHeader.className = "description-column";
  descriptionHeader.dataset.explorerExportColumn = "true";
  if (!isDateFocus) descriptionHeader.rowSpan = 2;
  descriptionHeader.setAttribute("aria-label", getExplorerAxisDisplayName(activeAxis));
  descriptionHeader.textContent = isXY ? getExplorerAxisDisplayName(activeAxis) : "";
  if (isXY) {
    const taxonomyStatus = createExplorerTaxonomyStatus();
    if (taxonomyStatus) descriptionHeader.append(taxonomyStatus);
  } else if (series.mainTaxonomyFramework) {
    const taxonomyStatus = document.createElement("span");
    taxonomyStatus.className = "explorer-timeline-taxonomy-status";
    taxonomyStatus.textContent = `Taxonomy framework ${series.mainTaxonomyFramework}`;
    descriptionHeader.append(taxonomyStatus);
  }
  headerRow.append(descriptionHeader);

  const codeHeader = document.createElement("th");
  codeHeader.scope = "col";
  codeHeader.className = "code-column";
  codeHeader.setAttribute("aria-label", "Code");
  codeHeader.textContent = isXY ? "Code" : "";
  codeHeader.dataset.explorerExportColumn = "true";
  codeHeader.dataset.explorerExportLabel = "Code";
  if (parentPaths.size) {
    const levelControl = createExplorerTreeLevelControl();
    updateExplorerTreeLevelControl(levelControl, parentPaths);
    codeHeader.append(levelControl);
  }
  if (!isDateFocus) codeHeader.rowSpan = 2;
  headerRow.append(codeHeader);

  if (!isDateFocus && !isXY) {
    let yearColumnOffset = 0;
    buildExplorerYearGroups(orderedDates).forEach(({ count, year }) => {
      const th = document.createElement("th");
      th.className = "explorer-year-header";
      th.colSpan = count;
      th.scope = "colgroup";
      th.dataset.explorerYearColumnStart = String(yearColumnOffset);
      th.dataset.explorerYearColumnEnd = String(yearColumnOffset + count - 1);
      th.textContent = year;
      yearHeaderRow.append(th);
      yearColumnOffset += count;
    });
    yearHeaderRow.prepend(descriptionHeader, codeHeader);
  }

  if (!isXY) orderedDates.forEach((dateColumn, index) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.className = index === 0 ? "latest-column" : "";
    if (isDateFocus) th.classList.add("date-focus-column");
    if (isDateFocus && index > 0) th.classList.add("date-focus-variation-column");
    if (isDateFocus && index === 1) th.classList.add("variation-column-start");
    th.dataset.explorerExportColumn = "true";
    th.dataset.explorerExportLabel = isDateFocus ? dateColumn.label : getExplorerFullDateColumnLabel(dateColumn);
    th.dataset.explorerDateColumn = String(index);
    th.textContent = isDateFocus ? dateColumn.label : getExplorerQuarterLabel(dateColumn);
    if (isSortableCountryView) addExplorerDateSortControl(th, {
      scope: getExplorerDateSortScope("countries"), dateLabel: dateColumn.label,
      onSort: () => {
        explorerGeographyPageIndex = 0;
        shouldRevealExplorerAxisSelection = true;
        saveExplorerScrollPosition();
        rerenderApp(getLatestState());
      }
    });
    headerRow.append(th);
  });

  visibleDisplayRows.forEach((seriesRow, rowIndex) => {
    const valueRow = document.createElement("tr");
    const normalizedPath = normalizeHierarchyPath(seriesRow.hierarchyPath);
    const isParent = parentPaths.has(normalizedPath);
    const contributionValues = getExplorerContributionBaseValues(
      seriesRow, normalizedPath, activeAxis, contributionBase, isXY ? null : propagatedContribution
    ) ?? xyPropagatedBaseValues?.(seriesRow);
    const isContributionChild = Boolean(contributionValues);
    const isAxisImpossible = Boolean(axisImpossibleByPath.get(normalizedPath));

    if (!seriesRow.isVirtual) valueRow.dataset.pointCode = seriesRow.code;
    valueRow.dataset.axis = activeAxis;
    valueRow.dataset.hierarchyPath = seriesRow.hierarchyPath;
    valueRow.dataset.normalizedPath = normalizedPath;
    valueRow.dataset.searchText = createExplorerSearchText(seriesRow);
    valueRow.dataset.isParent = String(isParent);
    valueRow.dataset.isVirtual = String(Boolean(seriesRow.isVirtual));
    valueRow.dataset.parentPath = seriesRow.parentPath;
    valueRow.dataset.indentLevel = String(seriesRow.indentLevel ?? 0);
    valueRow.classList.toggle("is-taxonomy-section", Boolean(seriesRow.isTaxonomySectionHeader));
    valueRow.classList.toggle("is-contribution-base", Boolean(contributionBase?.row) && normalizedPath === contributionBase.path);
    valueRow.classList.toggle("is-contribution-child", isContributionChild);
    valueRow.classList.toggle("is-axis-impossible", isAxisImpossible);
    if (!seriesRow.isVirtual) {
      valueRow.setAttribute("role", "button");
      valueRow.tabIndex = 0;
    }

    const description = document.createElement("th");
    description.scope = "row";
    description.className = "description-column";
    description.style.setProperty("--indent-level", seriesRow.indentLevel ?? 0);
    description.title = seriesRow.description;
    description.append(createDescriptionContent(seriesRow, normalizedPath, isParent, {
      isDenominatorBase: Boolean(contributionBase?.row) && normalizedPath === contributionBase.path,
      ratioAxis: activeAxis
    }));
    valueRow.append(description);

    const code = document.createElement("td");
    code.className = "code-column";
    if (!seriesRow.isVirtual && seriesRow.code && seriesRow.code !== EXPLORER_ALL_CURRENCIES_CODE) {
      const codeBadge = document.createElement("span");
      codeBadge.className = "code-column-badge";
      codeBadge.textContent = seriesRow.code;
      code.append(codeBadge);
    }
    valueRow.append(code);

    if (seriesRow.isTaxonomySectionHeader) {
      const filler = document.createElement("td");
      filler.className = "taxonomy-section-filler";
      filler.colSpan = orderedDates.length;
      valueRow.append(filler);
      tbody.append(valueRow);
      return;
    }

    const isContributionFocus = isDateFocus && isContributionChild;
    const reversedValues = isXY ? seriesRow.values : isContributionFocus
      ? buildExplorerDateFocusContributionValues(seriesRow.values, contributionValues, focusSelection)
      : isDateFocus
        ? buildExplorerDateFocusValues(seriesRow.values, focusSelection)
      : [...seriesRow.values].reverse();
    const reversedBaseValues = contributionValues && !isContributionFocus
      ? isXY
        ? contributionValues
        : isDateFocus
        ? buildExplorerDateFocusValues(contributionValues, focusSelection)
        : [...contributionValues].reverse()
      : [];

    reversedValues.forEach((point, index) => {
      const td = document.createElement("td");
      td.className = index === 0 ? "latest-column" : "";
      if (isDateFocus) td.classList.add("date-focus-column");
      if (isDateFocus && index > 0) td.classList.add("date-focus-variation-column");
      if (isDateFocus && index === 1) td.classList.add("variation-column-start");
      const columnKind = orderedDates[index]?.kind ?? "current";
      td.dataset.explorerExportKind = columnKind;
      const valueFormat = isXY ? point.format ?? "" : seriesRow.format ?? "";
      td.dataset.explorerExportFormat = valueFormat;
      if (point.isTaxonomyUnavailable) {
        td.classList.add("is-taxonomy-unavailable");
        td.setAttribute("aria-disabled", "true");
        td.title = "This data point is not defined in the taxonomy applicable to this reference date";
        valueRow.append(td);
        return;
      }
      if (isXY && point.isImpossible) {
        td.classList.add("is-xy-impossible");
        td.setAttribute("aria-disabled", "true");
        td.title = "This X/Y combination is not allowed";
        td.textContent = "";
        valueRow.append(td);
        return;
      }
      const isContributionCell = isContributionChild && (!isXY || reversedBaseValues[index]?.applies !== false);
      let contributionValue = isContributionFocus
        ? point.value
        : isContributionCell
        ? getExplorerContributionRatio(point.value, reversedBaseValues[index]?.value)
        : null;
      // A missing, forbidden or zero denominator must never fall back to a
      // raw amount while this cell is meant to display a ratio.
      if (isContributionCell &&
          (reversedBaseValues[index]?.isImpossible || !Number.isFinite(contributionValue))) {
        contributionValue = NaN;
      }
      const displayValue = contributionValue === null ? point.value : contributionValue;
      if (isAxisImpossible && !isParent && index === 0) {
        td.textContent = activeAxis === "y"
          ? "Not compatible with the current column selection"
          : "Not compatible with the current row selection";
        td.classList.add("is-axis-impossible-hint");
      } else {
        td.textContent = isAxisImpossible
          ? ""
          : seriesRow.isVirtual || point.value === null
            ? "-"
            : formatExplorerFocusedValue({
                columnKind,
                contributionValue,
                pointValue: point.value,
                selectedUnit,
                valueFormat
              });
      }
      if (!seriesRow.isVirtual) {
        td.dataset.explorerCellRow = String(rowIndex);
        td.dataset.explorerCellColumn = String(index);
        td.dataset.explorerCellKind = contributionValue !== null ? "ratio" : isUnitFormat(valueFormat) ? "unit" : "amount";
        if (isXY) td.dataset.explorerXyColumnCode = orderedDates[index].code;
        td.dataset.explorerCellDate = isXY ? series.reference.label : columnKind === "current" ? orderedDates[index]?.label ?? "" : "";
        td.dataset.explorerCellLabel = seriesRow.description || seriesRow.code || "";
      }
      if (!seriesRow.isVirtual && Number.isFinite(displayValue)) {
        td.dataset.explorerCellValue = String(displayValue);
        if (isDateFocus && index === 0 && !isAxisImpossible) {
          dateFocusPrimaryCells.push({
            cell: td,
            kind: contributionValue === null ? "amount" : "ratio",
            value: displayValue
          });
        }
      }
      valueRow.append(td);
    });

    tbody.append(valueRow);
  });

  applyExplorerDateFocusValueIntensity(dateFocusPrimaryCells);

  if (isXY) {
    renderExplorerXYHeader(thead, series, descriptionHeader, codeHeader);
  } else {
    thead.append(...(isDateFocus ? [headerRow] : [yearHeaderRow, headerRow]));
  }
  if (isXY) {
    const colgroup = document.createElement("colgroup");
    [350, 76, ...series.dateColumns.map(() => 150)].forEach((width) => {
      const col = document.createElement("col");
      col.style.width = `${width}px`;
      colgroup.append(col);
    });
    elements.explorerTable.append(colgroup);
  }
  elements.explorerTable.append(thead, tbody);
  if (isXY) {
    const updateOffsets = () => {
      let top = 0;
      [...thead.rows].forEach((row) => {
        [...row.cells].forEach((cell) => { cell.style.top = `${top}px`; });
        top += row.getBoundingClientRect().height;
      });
    };
    updateOffsets();
    if (typeof ResizeObserver !== "undefined") {
      explorerXYHeaderObserver = new ResizeObserver(() => {
        updateOffsets();
        scheduleExplorerStickyParentsUpdate();
      });
      explorerXYHeaderObserver.observe(thead);
    }
  }
  applyExplorerTreeState(parentPaths, nodePaths);
  syncExplorerContributorHighlights();
  renderExplorerKriPaginationBar(isKriRowAxis);
  renderExplorerGeographyPaginationBar(activeAxis === getActiveExplorerGeographyAxis());
}

function renderExplorerXYHeader(thead, series, descriptionHeader, codeHeader) {
  const levels = buildExplorerXYHeaders(series.dateColumns);
  descriptionHeader.rowSpan = codeHeader.rowSpan = levels.length;
  descriptionHeader.dataset.explorerColumnOrder = "-2";
  codeHeader.dataset.explorerColumnOrder = "-1";
  levels.forEach((cells, level) => {
    const row = document.createElement("tr");
    row.className = "explorer-xy-header-row";
    if (level === 0) row.append(descriptionHeader, codeHeader);
    cells.forEach((header) => {
      const cell = document.createElement("th");
      cell.scope = header.leaf ? "col" : "colgroup";
      cell.colSpan = header.colSpan;
      cell.rowSpan = header.rowSpan;
      cell.className = header.leaf ? "explorer-xy-leaf" : "explorer-xy-group";
      cell.classList.toggle("is-horizontally-merged", header.colSpan > 1);
      cell.classList.toggle("is-duplicate-label", Boolean(header.isDuplicateLabel));
      cell.classList.toggle("opens-into-next-duplicate", Boolean(header.opensIntoNextDuplicate));
      cell.title = header.leaf
        ? series.dateColumns[header.columnIndex].description || header.label
        : header.fullLabel || header.label;
      if (header.isDuplicateLabel) {
        cell.setAttribute("aria-label", header.fullLabel);
      }
      const label = document.createElement("span");
      label.className = "explorer-xy-header-label";
      label.textContent = header.label;
      cell.append(label);
      if (header.leaf) {
        const code = document.createElement("span");
        code.className = "explorer-xy-header-code";
        code.textContent = header.code;
        cell.append(code);
        cell.dataset.explorerDateColumn = String(header.columnIndex);
        cell.dataset.explorerColumnOrder = String(header.columnIndex);
        cell.dataset.explorerExportColumn = "true";
        cell.dataset.explorerExportLabel = `${series.dateColumns[header.columnIndex].label} (${header.code})`;
        // Lets clicking the header select that column, same as clicking a
        // body cell already does (see selectExplorerXYColumn).
        cell.dataset.explorerXyColumnCode = header.code;
        cell.tabIndex = 0;
        cell.setAttribute("role", "button");
      }
      row.append(cell);
    });
    thead.append(row);
  });
}

// A separate element outside .metric-table-wrap entirely (see index.html
// and .explorer-main-pane's grid rows) rather than a table <tfoot> - a
// short KRI page (see EXPLORER_KRI_PAGE_SIZE) never makes that wrap
// actually scroll, so a sticky-positioned tfoot had nothing to stick
// against and just sat right under the last row instead of staying pinned
// to the screen. Being its own grid row means it is always visible without
// depending on any scroll state.
function renderExplorerKriPaginationBar(isKriRowAxis) {
  if (!elements.explorerKriPagination) return;

  elements.explorerKriPagination.hidden = !isKriRowAxis;
  if (!isKriRowAxis) return;

  renderExplorerPaginationBar(
    elements.explorerKriPagination,
    explorerKriPageIndex,
    explorerKriTotalMatchCount,
    EXPLORER_KRI_PAGE_SIZE,
    changeExplorerKriPage
  );
}

function renderExplorerGeographyPaginationBar(isGeographyPaginated) {
  if (!elements.explorerGeographyPagination) return;
  const hasMultiplePages = explorerGeographyTotalMatchCount > EXPLORER_GEOGRAPHY_PAGE_SIZE;
  elements.explorerGeographyPagination.hidden = !isGeographyPaginated || !hasMultiplePages;
  if (elements.explorerGeographyPagination.hidden) return;

  renderExplorerPaginationBar(
    elements.explorerGeographyPagination,
    explorerGeographyPageIndex,
    explorerGeographyTotalMatchCount,
    EXPLORER_GEOGRAPHY_PAGE_SIZE,
    changeExplorerGeographyPage
  );
}

function renderExplorerPaginationBar(container, pageIndex, totalCount, pageSize, onChange) {
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  const previousButton = document.createElement("button");
  previousButton.type = "button";
  previousButton.className = "explorer-kri-pagination-button";
  previousButton.textContent = "‹ Previous";
  previousButton.disabled = pageIndex <= 0;
  previousButton.addEventListener("click", () => onChange(pageIndex - 1));

  const label = document.createElement("span");
  label.className = "explorer-kri-pagination-label";
  label.textContent = `Page ${pageIndex + 1} of ${pageCount}`;

  const nextButton = document.createElement("button");
  nextButton.type = "button";
  nextButton.className = "explorer-kri-pagination-button";
  nextButton.textContent = "Next ›";
  nextButton.disabled = pageIndex >= pageCount - 1;
  nextButton.addEventListener("click", () => onChange(pageIndex + 1));

  container.replaceChildren(previousButton, label, nextButton);
}

function changeExplorerKriPage(pageIndex) {
  const state = getLatestState();
  if (!state) return;

  explorerKriPageIndex = Math.max(0, pageIndex);
  // A new page reads from the top, not wherever the previous one happened
  // to be scrolled to.
  getActiveExplorerContext().scrollByAxis.y = { left: 0, top: 0 };
  rerenderApp(state);
}

function changeExplorerGeographyPage(pageIndex) {
  const state = getLatestState();
  if (!state) return;

  explorerGeographyPageIndex = Math.max(0, pageIndex);
  updateUrlExplorerGeographyPage();
  shouldFocusOpenedExplorerPoint = false;
  shouldRevealExplorerAxisSelection = false;
  getActiveExplorerContext().scrollByAxis.z = { left: 0, top: 0 };
  rerenderApp(state);
}

function getGeographyPageForSelection(codes, selectedCode, currentPage, revealSelection) {
  if (!revealSelection || !selectedCode) return currentPage;
  const index = codes.indexOf(selectedCode);
  return index < 0 ? currentPage : Math.floor(index / EXPLORER_GEOGRAPHY_PAGE_SIZE);
}

function buildExplorerYearGroups(dateColumns) {
  return dateColumns.reduce((groups, dateColumn) => {
    const year = String(dateColumn.date?.getFullYear?.() || formatReferenceQuarterLabel(dateColumn.label).match(/\d{4}/)?.[0] || "-");
    const currentGroup = groups.at(-1);
    if (currentGroup?.year === year) currentGroup.count += 1;
    else groups.push({ year, count: 1 });
    return groups;
  }, []);
}

function getExplorerQuarterLabel(dateColumn) {
  if (getActiveExplorerEvolutionOption().value === "monthly" && dateColumn.date) {
    return EXPLORER_MONTH_LABEL_FORMATTER.format(dateColumn.date);
  }
  return formatReferenceQuarterLabel(dateColumn.label).match(/^Q[1-4]/)?.[0] || dateColumn.label;
}

// Column header shown in exports (Excel), where a bare "Jun" would be
// ambiguous across years unlike the on-screen header (already grouped
// under its year row).
function getExplorerFullDateColumnLabel(dateColumn) {
  if (getActiveExplorerEvolutionOption().value === "monthly" && dateColumn.date) {
    return `${EXPLORER_MONTH_LABEL_FORMATTER.format(dateColumn.date)} ${dateColumn.date.getFullYear()}`;
  }
  return formatReferenceQuarterLabel(dateColumn.label);
}

function applyExplorerDateFocusValueIntensity(entries) {
  const maximumByKind = new Map();
  entries.forEach(({ kind, value }) => {
    const magnitude = Math.abs(value);
    if (!Number.isFinite(magnitude) || magnitude === 0) return;
    maximumByKind.set(kind, Math.max(maximumByKind.get(kind) ?? 0, magnitude));
  });

  entries.forEach(({ cell, kind, value }) => {
    const magnitude = Math.abs(value);
    const maximum = maximumByKind.get(kind) ?? 0;
    if (!Number.isFinite(magnitude) || magnitude === 0 || maximum === 0) return;
    const relativeImportance = Math.pow(Math.min(1, magnitude / maximum), 0.45);
    const opacity = 0.025 + (relativeImportance * 0.12);
    cell.classList.add("date-focus-primary-value");
    cell.style.setProperty("--date-focus-value-opacity", opacity.toFixed(3));
  });
}

function getExplorerDateFocusSelection(series) {
  const selectedReference = getSelectedExplorerReference();
  const latestIndex = Math.max(0, series.dateColumns.length - 1);
  const selectedIndex = series.dateColumns.findIndex((column) => column.label === selectedReference?.label);
  const currentIndex = selectedIndex >= 0 ? selectedIndex : latestIndex;
  const comparisonIndex = currentIndex - getExplorerEvolutionStep(series.dateColumns);
  const context = getActiveExplorerContext();
  context.selectedCellColumnIndex = 0;
  return {
    comparisonIndex: comparisonIndex >= 0 ? comparisonIndex : -1,
    currentColumn: series.dateColumns[currentIndex],
    currentIndex
  };
}

function buildExplorerDateFocusValues(values, selection) {
  const currentValue = values[selection.currentIndex]?.value ?? null;
  const comparisonValue = selection.comparisonIndex >= 0
    ? values[selection.comparisonIndex]?.value ?? null
    : null;
  const absoluteChange = Number.isFinite(currentValue) && Number.isFinite(comparisonValue)
    ? currentValue - comparisonValue
    : null;
  const relativeChange = Number.isFinite(absoluteChange) && comparisonValue !== 0
    ? absoluteChange / Math.abs(comparisonValue)
    : null;
  return [
    { value: currentValue },
    { value: absoluteChange },
    { value: relativeChange }
  ];
}

function buildExplorerDateFocusContributionValues(values, baseValues, selection) {
  const currentRatio = getExplorerContributionRatio(
    values[selection.currentIndex]?.value,
    baseValues[selection.currentIndex]?.value
  );
  const comparisonRatio = selection.comparisonIndex >= 0
    ? getExplorerContributionRatio(
        values[selection.comparisonIndex]?.value,
        baseValues[selection.comparisonIndex]?.value
      )
    : null;
  const absoluteChange = Number.isFinite(currentRatio) && Number.isFinite(comparisonRatio)
    ? currentRatio - comparisonRatio
    : null;
  const relativeChange = Number.isFinite(absoluteChange) && comparisonRatio !== 0
    ? absoluteChange / Math.abs(comparisonRatio)
    : null;
  return [{ value: currentRatio }, { value: absoluteChange }, { value: relativeChange }];
}

function formatExplorerFocusedValue({ columnKind, contributionValue, pointValue, selectedUnit, valueFormat }) {
  if (columnKind === "relative-change") {
    return Number.isFinite(pointValue) ? formatSignedPercent(pointValue) : "-";
  }
  if (contributionValue !== null) {
    return Number.isFinite(contributionValue)
      ? `${contributionValue > 0 && columnKind === "absolute-change" ? "+" : ""}${formatContributionPercentValue(contributionValue)}`
      : "-";
  }
  if (columnKind === "absolute-change") {
    if (!Number.isFinite(pointValue)) return "-";
    if (isPercentFormat(valueFormat)) {
      return `${pointValue > 0 ? "+" : ""}${formatMetricValue(pointValue, selectedUnit, valueFormat)}`;
    }
    return formatSignedMetricValue(pointValue, selectedUnit, valueFormat);
  }
  return formatMetricValue(pointValue, selectedUnit, valueFormat);
}

function formatSignedPercent(value) {
  return `${new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
    signDisplay: "exceptZero"
  }).format(value * 100)} %`;
}

function getExplorerContributionBase(rows, activeAxis) {
  const base = getActiveExplorerContext().contributionBaseByAxis[activeAxis];
  if (!base?.path) return null;

  const requestedPath = normalizeHierarchyPath(base.path);
  const row = rows.find((item) => normalizeHierarchyPath(item.hierarchyPath) === requestedPath)
    ?? rows.find((item) => base.pointCode && item.code === base.pointCode);
  if (!row && base.type !== "common") {
    getActiveExplorerContext().contributionBaseByAxis[activeAxis] = null;
    return null;
  }

  const path = normalizeHierarchyPath(row?.hierarchyPath ?? base.path);
  return { ...base, path, row };
}

function getExplorerContributionBaseValues(seriesRow, normalizedPath, activeAxis, contributionBase, propagatedContribution) {
  if (contributionBase?.enabled !== false && contributionBase && isExplorerContributionChild(normalizedPath, contributionBase, seriesRow.code)) {
    return contributionBase.row?.values ?? getExplorerDenominatorValues(contributionBase, activeAxis, seriesRow.code);
  }

  if (!propagatedContribution || propagatedContribution.enabled === false || seriesRow.isVirtual) return null;
  if (propagatedContribution.axis === activeAxis) return null;

  const state = getLatestState();
  const tableId = getActiveExplorerTemplate()?.tableId ?? EXPLORER_TARGET.tableId;
  const indexes = getCompleteAxisColumnIndexes(state?.columns ?? []);
  const dates = getReferenceColumns(state?.columns ?? []);
  if (!state || !indexes || dates.length === 0) return null;

  const denominatorTableId = propagatedContribution.tableId || tableId;
  const selections = propagatedContribution.selections
    ? { ...propagatedContribution.selections }
    : getExplorerSelectionsForAxisCode(getActiveExplorerContext(), activeAxis, seriesRow.code, tableId);
  if (!propagatedContribution.selections) {
    selections[`selected${propagatedContribution.axis.toUpperCase()}Code`] = propagatedContribution.baseCode;
  }

  const rows = getBenchmarkRows(state, indexes, denominatorTableId, selections, state.selectedJst);
  return dates.map((dateColumn) => ({
    date: dateColumn.date,
    label: dateColumn.label,
    value: rows.length === 0
      ? null
      : rows.reduce((total, row) => total + parseNumericValue(row[dateColumn.index]), 0)
  }));
}

// XY always shows Y rows by X columns. A denominator chosen on X or Z must
// therefore be aligned to those cells rather than to reference-date columns.
// Build its matrix once per render, including columns hidden by a search.
function createExplorerXYPropagatedBaseValues(series, contribution) {
  if (!series.xy || contribution.enabled === false || !["x", "z"].includes(contribution.axis)) return null;
  const state = getLatestState();
  const template = getActiveExplorerTemplate();
  if (!state || !series.reference || !template) return null;
  const context = getActiveExplorerContext();
  const baseSeries = buildExplorerXYSeries(state, {
    tableId: contribution.tableId || template.tableId,
    yConfigTableId: template.id,
    selectedZCode: contribution.axis === "z" ? contribution.baseCode : context.selectedZCode,
    referenceLabel: series.reference.label
  });
  const baseColumnByCode = new Map(baseSeries.dateColumns.map((column, index) => [column.code, index]));
  const baseRowByCode = new Map(baseSeries.rows.map((row) => [row.code, row]));
  const xBaseIndex = baseColumnByCode.get(contribution.baseCode);
  const xBase = { path: contribution.basePath, scope: contribution.scope,
    numeratorCode: contribution.numeratorCode, type: contribution.type };

  return (seriesRow) => {
    if (seriesRow.isVirtual) return null;
    const baseRow = baseRowByCode.get(seriesRow.code);
    return series.dateColumns.map((column) => {
      const applies = contribution.axis === "z" || isExplorerContributionChild(
        normalizeHierarchyPath(column.hierarchyPath), xBase, column.code
      );
      const baseIndex = contribution.axis === "x" ? xBaseIndex : baseColumnByCode.get(column.code);
      const point = baseIndex === undefined ? null : baseRow?.values?.[baseIndex];
      return { value: point?.value ?? null, isImpossible: Boolean(point?.isImpossible), applies };
    });
  };
}

function getExplorerDenominatorValues(base, activeAxis, axisCode) {
  const state = getLatestState();
  const indexes = getCompleteAxisColumnIndexes(state?.columns ?? []);
  const dates = getReferenceColumns(state?.columns ?? []);
  if (!state || !indexes || dates.length === 0 || !base?.selections) return [];

  const tableId = base.tableId || getActiveExplorerTemplate()?.tableId || EXPLORER_TARGET.tableId;
  const rows = getBenchmarkRows(state, indexes, tableId, base.selections, state.selectedJst);

  return dates.map((dateColumn) => ({
    date: dateColumn.date,
    label: dateColumn.label,
    value: rows.length === 0
      ? null
      : rows.reduce((total, row) => total + parseNumericValue(row[dateColumn.index]), 0)
  }));
}

function startExplorerCellRangeSelection(event) {
  if (event.button !== 0) return;

  const cell = getExplorerValueCell(event.target);
  if (!cell) return;

  explorerCellDrag = {
    isAdditive: event.metaKey || event.ctrlKey,
    currentCell: cell,
    hasMoved: false,
    pointerId: event.pointerId,
    startCell: cell
  };
  suppressNextExplorerRowClick = false;
}

function updateExplorerCellRangeSelection(event) {
  if (!explorerCellDrag) return;

  const cell = getExplorerValueCell(event.target);
  if (!cell || cell === explorerCellDrag.currentCell) return;

  explorerCellDrag.currentCell = cell;
  explorerCellDrag.hasMoved = true;
  applyExplorerCellRangeSelection(explorerCellDrag.startCell, cell);
  event.preventDefault();
}

function finishExplorerCellRangeSelection() {
  if (!explorerCellDrag) return;

  if (explorerCellDrag.hasMoved) {
    commitExplorerCellRangeSelection();
    suppressNextExplorerRowClick = true;
  } else if (explorerCellDrag.isAdditive) {
    applyExplorerCellRangeSelection(explorerCellDrag.startCell, explorerCellDrag.startCell);
    commitExplorerCellRangeSelection();
    suppressNextExplorerRowClick = true;
  } else {
    clearExplorerCellRangeSelection();
  }

  explorerCellDrag = null;
}

function getExplorerValueCell(target) {
  return target?.closest?.("td[data-explorer-cell-column]");
}

function applyExplorerCellRangeSelection(startCell, endCell) {
  if (!explorerCellDrag?.isAdditive) explorerCellRanges = [];

  const cells = getExplorerCellRangeCells(startCell, endCell);
  if (cells.length === 0) {
    explorerCellRangePreview = null;
    renderExplorerCellRangeHighlights();
    renderExplorerContextPanel(getLatestState());
    return;
  }

  explorerCellRangePreview = buildExplorerCellRangeSummary(cells);
  renderExplorerCellRangeHighlights();
  renderExplorerContextPanel(getLatestState());
}

function commitExplorerCellRangeSelection() {
  if (!explorerCellRangePreview) return;

  if (explorerCellDrag?.isAdditive) {
    explorerCellRanges = [...explorerCellRanges, explorerCellRangePreview];
  } else {
    explorerCellRanges = [explorerCellRangePreview];
  }
  explorerCellRangePreview = null;
  renderExplorerCellRangeHighlights();
  renderExplorerContextPanel(getLatestState());
}

function clearExplorerCellRangeSelection() {
  clearExplorerCellRangeHighlight();
  explorerCellRanges = [];
  explorerCellRangePreview = null;
  renderExplorerCellRangeBanner();
}

function clearExplorerCellRangeHighlight() {
  elements.explorerTable
    ?.querySelectorAll("td.is-cell-range-selected")
    .forEach((cell) => cell.classList.remove("is-cell-range-selected"));
}

function renderExplorerCellRangeHighlights() {
  clearExplorerCellRangeHighlight();
  getActiveExplorerCellRanges().forEach((range) => {
    range.cells.forEach((cell) => cell.classList.add("is-cell-range-selected"));
  });
  renderExplorerCellRangeBanner();
}

function renderExplorerCellRangeBanner() {
  if (!elements.explorerCellRangeBanner) return;

  const aggregate = buildExplorerCellRangeAggregate();
  if (!aggregate) {
    elements.explorerCellRangeBanner.hidden = true;
    elements.explorerCellRangeBanner.replaceChildren();
    return;
  }

  const selectedUnit = getLatestState()?.selectedUnit;

  const label = document.createElement("span");
  label.textContent = "Sum of the selected range:";

  const value = document.createElement("span");
  value.className = "explorer-cell-range-banner-value";
  value.textContent = formatExplorerCellRangeValue(aggregate, selectedUnit);

  elements.explorerCellRangeBanner.replaceChildren(label, value);
  elements.explorerCellRangeBanner.hidden = false;
}

function getExplorerCellRangeCells(startCell, endCell) {
  const start = getExplorerCellCoordinates(startCell);
  const end = getExplorerCellCoordinates(endCell);
  if (!start || !end) return [];

  const rowMin = Math.min(start.row, end.row);
  const rowMax = Math.max(start.row, end.row);
  const columnMin = Math.min(start.column, end.column);
  const columnMax = Math.max(start.column, end.column);

  return [...elements.explorerTable.querySelectorAll("td[data-explorer-cell-column]")]
    .filter((cell) => {
      const row = cell.closest("tr");
      if (!row || row.hidden) return false;

      const coordinates = getExplorerCellCoordinates(cell);
      if (!coordinates) return false;

      return coordinates.row >= rowMin && coordinates.row <= rowMax
        && coordinates.column >= columnMin && coordinates.column <= columnMax
        && !cell.matches(".is-xy-impossible, .is-taxonomy-unavailable");
    })
    .sort((left, right) => Number(left.dataset.explorerCellRow) - Number(right.dataset.explorerCellRow)
      || Number(left.dataset.explorerCellColumn) - Number(right.dataset.explorerCellColumn));
}

function getExplorerCellCoordinates(cell) {
  const row = Number(cell?.dataset?.explorerCellRow);
  const column = Number(cell?.dataset?.explorerCellColumn);
  if (!Number.isFinite(row) || !Number.isFinite(column)) return null;

  return { column, row };
}

function getExplorerCopyCells(clickedCell) {
  const ranges = getActiveExplorerCellRanges();
  if (ranges.length && (!clickedCell || ranges.some((range) => range.cells.includes(clickedCell)))) {
    return [...new Set(ranges.flatMap((range) => range.cells))]
      .filter((cell) => cell.isConnected)
      .sort((a, b) => Number(a.dataset.explorerCellRow) - Number(b.dataset.explorerCellRow)
        || Number(a.dataset.explorerCellColumn) - Number(b.dataset.explorerCellColumn));
  }
  const selected = elements.explorerTable.querySelector("td.is-selected-cell");
  return clickedCell ? [clickedCell] : selected ? [selected] : [];
}

function explorerCopyColumnLabel(columnIndex) {
  const header = elements.explorerTable.querySelector(`thead th[data-explorer-date-column="${columnIndex}"]`)
    || elements.explorerTable.querySelector(`thead th[data-explorer-column-order="${columnIndex}"]`);
  const column = lastRenderedExplorerTableSeries?.dateColumns?.[columnIndex];
  const path = column?.hierarchyPath;
  return path ? splitHierarchyPath(path).join(" / ")
    : header?.dataset.explorerExportLabel || header?.textContent?.trim() || column?.label || "";
}

function explorerCopyRowLabel(cell) {
  const row = cell.closest("tr");
  return row?.dataset.hierarchyPath
    ? splitHierarchyPath(row.dataset.hierarchyPath).join(" / ")
    : row?.querySelector("th.description-column")?.textContent?.trim() || cell.dataset.explorerCellLabel || "";
}

function escapeExplorerClipboardHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function getExplorerClipboardCell(cell) {
  if (!cell) return { type: "text", value: "" };
  if (cell.hasAttribute("data-explorer-cell-value")) {
    // Reuse the XLSX export's unit and percentage conversions. The displayed
    // text contains locale grouping spaces and is not a reliable Excel number.
    const numeric = buildExplorerExcelCell(cell, 2, cell.closest("tr"), getLatestState());
    if (numeric.type === "number") {
      // Unit conversion uses binary floating point. Limit clipboard output to
      // reliably represented digits so it does not invent decimal tails.
      return { ...numeric, value: Number(numeric.value.toPrecision(15)) };
    }
  }
  return { type: "text", value: cell.textContent?.trim() || "" };
}

function getExplorerClipboardPlainValue(cell) {
  if (cell.type !== "number") return String(cell.value ?? "");
  return String(cell.value);
}

function getExplorerClipboardHtmlCell(cell, heading = false) {
  const tag = heading ? "th" : "td";
  const numeric = !heading && cell.type === "number";
  const numberFormat = cell.numberFormat === "percent" ? "0.00%"
    : cell.numberFormat === "unit2" ? "0.00" : "General";
  const style = `border:1px solid #dce5e7;padding:4px 8px;${heading ? "background:#edf4f8;font-weight:600;" : ""}${numeric ? `mso-number-format:${numberFormat};` : ""}`;
  const numberAttribute = numeric ? ` x:num="${escapeExplorerClipboardHtml(cell.value)}"` : "";
  return `<${tag}${numberAttribute} style="${style}">${escapeExplorerClipboardHtml(numeric ? String(cell.value) : cell.value)}</${tag}>`;
}

function wrapExplorerClipboardHtml(table) {
  // Excel can read x:num as a typed numeric value independently of the
  // recipient's decimal separator. The separator rules describe the dot used
  // in the HTML text when a paste target does not honor x:num.
  return `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>table{mso-displayed-decimal-separator:"\\.";mso-displayed-thousand-separator:"\\,";}</style></head><body><!--StartFragment-->${table}<!--EndFragment--></body></html>`;
}

function buildExplorerSelectionClipboard(cells, withHeaders) {
  if (cells.length === 1 && !withHeaders) {
    const cell = getExplorerClipboardCell(cells[0]);
    return {
      plain: getExplorerClipboardPlainValue(cell),
      html: wrapExplorerClipboardHtml(`<table><tr>${getExplorerClipboardHtmlCell(cell)}</tr></table>`)
    };
  }
  const rows = [...new Set(cells.map((cell) => Number(cell.dataset.explorerCellRow)))];
  const columns = [...new Set(cells.map((cell) => Number(cell.dataset.explorerCellColumn)))];
  const byPosition = new Map(cells.map((cell) => [`${cell.dataset.explorerCellRow}:${cell.dataset.explorerCellColumn}`, cell]));
  const matrix = [];
  const asText = (value) => ({ type: "text", value });
  if (withHeaders) matrix.push([asText(""), ...columns.map((column) => asText(explorerCopyColumnLabel(column)))]);
  rows.forEach((rowIndex) => {
    const first = columns.map((columnIndex) => byPosition.get(`${rowIndex}:${columnIndex}`)).find(Boolean);
    matrix.push([
      ...(withHeaders ? [asText(first ? explorerCopyRowLabel(first) : "")] : []),
      ...columns.map((columnIndex) => getExplorerClipboardCell(byPosition.get(`${rowIndex}:${columnIndex}`)))
    ]);
  });
  return {
    plain: matrix.map((row) => row.map((cell) => getExplorerClipboardPlainValue(cell).replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n"),
    html: wrapExplorerClipboardHtml(`<table style="border-collapse:collapse">${matrix.map((row, rowIndex) => `<tr>${row.map((cell, columnIndex) => {
      const heading = withHeaders && (rowIndex === 0 || columnIndex === 0);
      return getExplorerClipboardHtmlCell(cell, heading);
    }).join("")}</tr>`).join("")}</table>`)
  };
}

async function writeExplorerClipboard({ plain, html }) {
  if (!html && navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(plain); return; }
    catch (error) { /* Use the browser copy event below. */ }
  }
  if (navigator.clipboard?.write && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([plain], { type: "text/plain" }),
        ...(html ? { "text/html": new Blob([html], { type: "text/html" }) } : {})
      })]);
      return;
    } catch (error) { /* Fall back to the synchronous browser copy command. */ }
  }
  const copy = (event) => {
    event.clipboardData.setData("text/plain", plain);
    if (html) event.clipboardData.setData("text/html", html);
    event.preventDefault();
  };
  document.addEventListener("copy", copy, { once: true });
  const copied = document.execCommand("copy");
  if (!copied) {
    document.removeEventListener("copy", copy);
    await navigator.clipboard?.writeText?.(plain);
  }
}

function copyExplorerSelection(clickedCell, withHeaders) {
  const cells = getExplorerCopyCells(clickedCell);
  if (cells.length) return writeExplorerClipboard(buildExplorerSelectionClipboard(cells, withHeaders));
}

function copyExplorerEntireView() {
  const source = elements.explorerTable;
  const clone = source.cloneNode(true);
  const sourceRows = [...source.querySelectorAll("tr")];
  const cloneRows = [...clone.querySelectorAll("tr")];
  sourceRows.forEach((row, index) => {
    if (row.hidden || getComputedStyle(row).display === "none") cloneRows[index]?.remove();
  });
  sourceRows.forEach((row, rowIndex) => {
    if (!cloneRows[rowIndex]?.parentNode) return;
    [...row.cells].forEach((cell, cellIndex) => {
      const target = cloneRows[rowIndex].cells[cellIndex];
      if (!target) return;
      const style = getComputedStyle(cell);
      target.removeAttribute("class");
      target.removeAttribute("data-explorer-cell-value");
      target.style.cssText = `background-color:${style.backgroundColor};color:${style.color};font-weight:${style.fontWeight};text-align:${style.textAlign};border:1px solid #dce5e7;padding:4px 8px;`;
      const copied = getExplorerClipboardCell(cell);
      if (copied.type === "number") {
        target.textContent = String(copied.value);
        target.setAttribute("x:num", String(copied.value));
        const numberFormat = copied.numberFormat === "percent" ? "0.00%"
          : copied.numberFormat === "unit2" ? "0.00" : "General";
        target.setAttribute("style", `${target.getAttribute("style")}mso-number-format:${numberFormat};`);
      } else {
        target.querySelectorAll("button, svg, input").forEach((control) => control.remove());
      }
    });
  });
  clone.querySelectorAll("[hidden]").forEach((element) => element.remove());
  clone.style.cssText = "border-collapse:collapse;font-family:Arial,sans-serif;";
  clone.setAttribute("xmlns:x", "urn:schemas-microsoft-com:office:excel");
  const rows = [...clone.rows].map((row) => [...row.cells].map((cell) => {
    const value = cell.hasAttribute("x:num")
      ? getExplorerClipboardPlainValue({ type: "number", value: Number(cell.getAttribute("x:num")) })
      : cell.textContent.trim();
    return value.replace(/[\t\r\n]+/g, " ");
  }).join("\t"));
  return writeExplorerClipboard({ plain: rows.join("\n"), html: wrapExplorerClipboardHtml(clone.outerHTML) });
}

function buildExplorerCellRangeSummary(cells) {
  const values = cells
    .map((cell) => Number(cell.dataset.explorerCellValue))
    .filter(Number.isFinite);
  const firstCell = cells[0];
  const lastCell = cells[cells.length - 1];
  const kinds = new Set(cells.map((cell) => cell.dataset.explorerCellKind));
  const firstCoordinates = getExplorerCellCoordinates(firstCell);
  const lastCoordinates = getExplorerCellCoordinates(lastCell);
  const orientation = firstCoordinates?.row === lastCoordinates?.row ? "row"
    : firstCoordinates?.column === lastCoordinates?.column ? "column" : "rectangle";

  return {
    cells,
    count: values.length,
    endDate: lastCell?.dataset.explorerCellDate || "",
    endLabel: lastCell?.dataset.explorerCellLabel || "",
    kind: kinds.size === 1 ? [...kinds][0] : "mixed",
    orientation,
    startDate: firstCell?.dataset.explorerCellDate || "",
    startLabel: firstCell?.dataset.explorerCellLabel || "",
    sum: values.reduce((total, value) => total + value, 0)
  };
}

function getActiveExplorerCellRanges() {
  return [...explorerCellRanges, explorerCellRangePreview].filter(Boolean);
}

function buildExplorerCellRangeAggregate() {
  const ranges = getActiveExplorerCellRanges();
  if (ranges.length === 0) return null;

  const kinds = new Set(ranges.map((range) => range.kind));
  const count = ranges.reduce((total, range) => total + range.count, 0);
  if (count === 0) return null;

  return {
    count,
    endDate: ranges.at(-1)?.endDate || "",
    endLabel: ranges.at(-1)?.endLabel || "",
    kind: kinds.size === 1 ? [...kinds][0] : "mixed",
    orientation: ranges.length === 1 ? ranges[0].orientation : "multiple",
    rangeCount: ranges.length,
    startDate: ranges[0]?.startDate || "",
    startLabel: ranges[0]?.startLabel || "",
    sum: ranges.reduce((total, range) => total + range.sum, 0)
  };
}

function getExplorerPropagatedContribution(activeAxis) {
  const context = getActiveExplorerContext();

  for (const axis of ["y", "x", "z"]) {
    const base = context.contributionBaseByAxis[axis];
    if (!base?.path || (!base.pointCode && !base.selections)) continue;

    // In XY the selected tab may be X while the matrix still renders Y rows;
    // read each axis's own code instead of assuming the rendered axis matches.
    const selectedCode = getSelectedExplorerCodeForAxis(context, axis);
    const selectedPath = getExplorerAxisCodePath(axis, selectedCode);
    const basePath = normalizeHierarchyPath(base.path);

    if (base.scope === "selection") {
      // A selection-scoped ratio follows its numerator when another axis is
      // browsed. Only changing the original axis selection ends its scope.
      if (!base.numeratorCode || String(selectedCode ?? "") !== String(base.numeratorCode)) continue;
    } else if (base.type !== "common" && !selectedPath.startsWith(`${basePath} > `)) continue;

    return {
      axis,
      baseCode: base.pointCode,
      basePath,
      enabled: base.enabled !== false,
      label: String(base.label ?? "").replaceAll(">", "/"),
      numeratorCode: base.numeratorCode,
      scope: base.scope,
      selections: base.selections,
      tableId: base.tableId,
      type: base.type
    };
  }

  return null;
}

function getExplorerAxisCodePath(axis, code) {
  const activeTemplate = getActiveExplorerTemplate();
  const tableId = activeTemplate?.tableId ?? EXPLORER_TARGET.tableId;
  if (!code) return "";

  if (axis === "x") {
    const mapping = getLatestState()?.dimensionMapping?.find(tableId, "x_axis_rc_code", code);
    return normalizeHierarchyPath(mapping?.hierarchyPath || mapping?.description || "");
  }

  const pointTableId = axis === "y" ? (activeTemplate?.id ?? tableId) : tableId;
  const point = getLatestState()?.explorerPoints?.find((item) => (
    item.tableId === pointTableId
    && item.coordinate === `${axis}_axis_rc_code`
    && item.code === code
  ));

  return normalizeHierarchyPath(point?.hierarchyPath || point?.description || "");
}

function getActiveExplorerContributionSetting() {
  const context = getActiveExplorerContext();
  return context.contributionBaseByAxis[context.activeAxis];
}

function setExplorerContributionBase(row, { scope = "subcomponents" } = {}) {
  const context = getActiveExplorerContext();
  context.contributionBaseByAxis[context.activeAxis] = {
    label: row.dataset.hierarchyPath,
    enabled: true,
    numeratorCode: scope === "selection" ? getSelectedExplorerCodeForActiveAxis() : "",
    path: row.dataset.normalizedPath,
    pointCode: row.dataset.pointCode,
    scope,
    tableId: getActiveExplorerTemplate()?.tableId ?? EXPLORER_TARGET.tableId,
    type: "axis"
  };

  saveExplorerScrollPosition();
  if (getLatestState()) rerenderApp(getLatestState());
}

function getExplorerCellQueryPoint(row, cell) {
  const state = getLatestState();
  const template = getActiveExplorerTemplate();
  const context = getActiveExplorerContext();
  const activeAxis = context.activeAxis;
  const pointCode = row?.dataset.pointCode ?? "";

  const references = getReferenceColumns(state?.columns ?? []);
  const cellDateLabel = cell?.dataset.explorerCellDate;
  const reference = cellDateLabel
    ? references.find((candidate) => candidate.label === cellDateLabel)
    : getSelectedExplorerReference(state);

  return {
    jstCode: state?.selectedJst ?? "",
    referenceDateIso: reference ? reference.name.replace(/^ref_/, "").replaceAll("_", "-") : "",
    selectedXCode: activeAxis === "x" ? pointCode : cell?.dataset.explorerXyColumnCode ?? context.selectedXCode,
    selectedYCode: activeAxis === "y" ? pointCode : cell?.dataset.explorerXyColumnCode ?? context.selectedYCode,
    selectedZCode: activeAxis === "z" ? pointCode : context.selectedZCode,
    tableId: template?.tableId ?? EXPLORER_TARGET.tableId
  };
}

function getExplorerQuerySelectionPoints(row, cell) {
  const cells = [...new Set(getActiveExplorerCellRanges().flatMap(range => range.cells))];
  return cells.length
    ? cells.filter(item => !item.classList.contains("is-xy-impossible"))
      .map(item => getExplorerCellQueryPoint(item.closest("tr"), item))
    : [getExplorerCellQueryPoint(row, cell)];
}

function openExplorerQuery() {
  showExplorerQueryDialog(options => buildExplorerQueryFromPoints(getLatestState(), explorerQueryPoints, options) || "");
}

function setExplorerQueryPoints(points) {
  explorerQueryPoints = [...new Map(points.map(point => [JSON.stringify(point), point])).values()];
  if (elements.explorerQueryButton) elements.explorerQueryButton.disabled = explorerQueryPoints.length === 0;
  openExplorerQuery();
}

function clearExplorerContributionBase(axis = getActiveExplorerContext().activeAxis) {
  const context = getActiveExplorerContext();
  context.contributionBaseByAxis[axis] = null;

  saveExplorerScrollPosition();
  if (getLatestState()) rerenderApp(getLatestState());
}

// Reuse the underlying series across institution changes and context-panel
// refreshes. The cache is scoped to the loaded rows and bounded by selection.
function buildExplorerBenchmark(jstCodes = null, { onlyDateLabel = null } = {}) {
  const state = getLatestState();
  const tableId = getActiveExplorerTemplate()?.tableId ?? EXPLORER_TARGET.tableId;
  const context = getActiveExplorerContext();
  const activeAxis = context.activeAxis;
  const selections = getCompleteExplorerSelectionsForBenchmark(context, activeAxis);
  const contribution = getExplorerBenchmarkContributionContext(context, activeAxis);
  const indexes = getCompleteAxisColumnIndexes(state?.columns ?? []);
  // Same per-table filter as buildExplorerAxisSeries: without it, a
  // quarterly-only table's benchmark line still carried every monthly
  // column from other tables in the dataset, each with no data for this
  // table - alternating real quarter-end points with null months made the
  // line saw-tooth instead of just following the populated quarters, the
  // same as the table itself already does.
  const dates = indexes ? getExplorerTemplateReferenceDates(state, tableId) : [];
  const requestedDates = onlyDateLabel === null
    ? dates
    : dates.filter((date) => date.label === onlyDateLabel);
  const format = getBenchmarkValueFormat(state, tableId, context);
  const label = getBenchmarkLabel(state, tableId, context, activeAxis, getActiveExplorerTemplate()?.label);

  if (!state || !indexes || requestedDates.length === 0) {
    return { dates: [], format, isContribution: false, label, series: [] };
  }

  const benchmarkJstCodes = jstCodes ?? getPeerBenchmarkJstCodes(state);
  let cache = explorerBenchmarkCacheByRows.get(state.rows);
  if (!cache || cache.columns !== state.columns) {
    cache = { columns: state.columns, entries: new Map() };
    explorerBenchmarkCacheByRows.set(state.rows, cache);
  }
  const cacheKey = JSON.stringify([tableId, selections, contribution?.tableId, contribution?.selections,
    dates.map((date) => date.index)]);
  let valuesByJst = cache.entries.get(cacheKey);
  if (!valuesByJst) {
    valuesByJst = new Map();
    cache.entries.set(cacheKey, valuesByJst);
    if (cache.entries.size > 8) cache.entries.delete(cache.entries.keys().next().value);
  }
  const series = benchmarkJstCodes.map((jstCode) => {
    let values = valuesByJst.get(jstCode);
    if (!values) {
    const rows = getBenchmarkRows(state, indexes, tableId, selections, jstCode);
    const baseRows = contribution
      ? getBenchmarkRows(state, indexes, contribution.tableId || tableId, contribution.selections, jstCode)
      : [];
    values = dates.map((dateColumn) => ({
        date: dateColumn.date,
        label: dateColumn.label,
        value: rows.length === 0
          ? null
          : getBenchmarkPointValue(rows, baseRows, dateColumn.index, Boolean(contribution))
      }));
    valuesByJst.set(jstCode, values);
    }
    return { jstCode, values: onlyDateLabel === null ? values : values.filter((point) => point.label === onlyDateLabel) };
  }).filter((item) => item.values.some((point) => point.value !== null));

  return {
    dates: requestedDates,
    format,
    isContribution: Boolean(contribution),
    label: contribution ? `${label} / ${contribution.label}` : label,
    series
  };
}

function toggleExplorerInlineFilter(topic) {
  explorerInlineFilterTopic = explorerInlineFilterTopic === topic ? "" : topic;
  if (EXPLORER_INLINE_FILTER_TOPICS.has(explorerContextTopic)) {
    explorerContextTopic = "";
    renderExplorerContextPanel(getLatestState());
  }
  renderExplorerActiveFilters(getLatestState());
  (elements.explorerActiveFilters?.querySelector(".explorer-filter-institution-search")
    ?? elements.explorerActiveFilters?.querySelector(`[data-explorer-filter-dropdown="${topic}"]`))?.focus();
}

function addExplorerInlineFilterDropdown(chip, topic, options, onSelect, hasOptions = options.length > 0, onArrowClick = null) {
  const choiceName = ({
    "jst-code": "institution",
    "reference-date": "reference date",
    unit: "display unit",
    "display-mode": "table display"
  })[topic] ?? topic.replaceAll("-", " ");
  const arrow = document.createElement("button");
  arrow.type = "button";
  arrow.className = "explorer-filter-dropdown-toggle";
  arrow.dataset.explorerFilterDropdown = topic;
  arrow.setAttribute("aria-label", onArrowClick ? "Show institutions in the table" : `Choose ${choiceName}`);
  arrow.title = onArrowClick ? "Show institutions in the table" : `Choose ${choiceName}`;
  if (onArrowClick) {
    arrow.setAttribute("aria-pressed", String(explorerInstitutionTableVisible));
  } else {
    arrow.setAttribute("aria-expanded", String(explorerInlineFilterTopic === topic));
    arrow.setAttribute("aria-controls", `explorer-filter-menu-${topic}`);
  }
  arrow.disabled = !hasOptions;
  arrow.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3 3.5-3"/></svg>';
  arrow.addEventListener("click", (event) => {
    event.stopPropagation();
    if (onArrowClick) onArrowClick();
    else toggleExplorerInlineFilter(topic);
  });
  chip.append(arrow);

  if (explorerInlineFilterTopic !== topic || !options.length) return;
  const menu = document.createElement("span");
  menu.id = `explorer-filter-menu-${topic}`;
  menu.className = "explorer-filter-dropdown";
  const isInstitution = topic === "jst-code";
  if (!isInstitution && topic !== "reference-date") {
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", `Choose ${choiceName}`);
  }
  const optionHost = isInstitution || topic === "reference-date" ? document.createElement("span") : menu;
  if (topic === "reference-date") {
    menu.classList.add("explorer-filter-dropdown-dates");
    optionHost.className = "explorer-filter-date-options";
    optionHost.setAttribute("role", "listbox");
    optionHost.setAttribute("aria-label", `Choose ${choiceName}`);
    menu.append(optionHost);
  }
  let renderInstitutionMatches = () => {};
  if (isInstitution) {
    const search = document.createElement("input");
    search.type = "search";
    search.className = "explorer-filter-institution-search";
    search.placeholder = "Search name, JST or LEI";
    search.setAttribute("aria-label", "Search institutions by name, JST or LEI");
    search.autocomplete = "off";
    optionHost.className = "explorer-filter-institution-options";
    optionHost.setAttribute("role", "listbox");
    optionHost.setAttribute("aria-label", "Choose institution");
    const empty = document.createElement("span");
    empty.className = "explorer-filter-institution-empty";
    empty.textContent = "No matching institution";
    empty.hidden = true;
    menu.append(search, optionHost, empty);
    search.addEventListener("input", () => renderInstitutionMatches(search.value, empty));
    search.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "Enter") return;
      event.preventDefault();
      const first = optionHost.querySelector("button");
      if (event.key === "Enter") first?.click();
      else first?.focus();
    });
  }
  let frequencyRow = null;
  const appendOption = (option) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "explorer-filter-dropdown-option";
    item.classList.toggle("is-sub-option", Boolean(option.subOption));
    item.classList.toggle("is-active", Boolean(option.selected));
    item.classList.toggle("is-taxonomy-unavailable", topic === "reference-date" && Boolean(option.disabled));
    item.disabled = Boolean(option.disabled);
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(Boolean(option.selected)));
    if (option.disabled) item.setAttribute("aria-disabled", "true");
    const main = document.createElement("span");
    main.className = "explorer-filter-dropdown-main";
    const label = document.createElement("span");
    label.textContent = option.label;
    main.append(label);
    if (option.detail) {
      const detail = document.createElement("small");
      detail.textContent = option.detail;
      main.append(detail);
    }
    item.append(main);
    if (option.metric !== undefined) {
      const metric = document.createElement("span");
      metric.className = "explorer-filter-dropdown-metric";
      metric.textContent = option.metric;
      item.append(metric);
    }
    item.addEventListener("click", (event) => {
      event.stopPropagation();
      explorerInlineFilterTopic = "";
      menu.remove();
      arrow.setAttribute("aria-expanded", "false");
      onSelect(option.value);
    });
    if (option.subOption) {
      if (!frequencyRow) {
        frequencyRow = document.createElement("span");
        frequencyRow.className = "explorer-filter-dropdown-frequency-row";
        frequencyRow.setAttribute("role", "group");
        frequencyRow.setAttribute("aria-label", "Temporal frequency");
        optionHost.append(frequencyRow);
      }
      frequencyRow.append(item);
    } else {
      optionHost.append(item);
    }
  };
  if (isInstitution) {
    // A large panel can contain thousands of institutions. Search metadata
    // stays available, while the DOM contains only a small visible window.
    renderInstitutionMatches = (query, empty) => {
      const matching = options.filter((option) => matchesInstitutionSearch(query, option.searchText));
      optionHost.replaceChildren();
      const displayed = matching.slice(0, 60);
      if (!query) {
        const selected = matching.find((option) => option.selected);
        if (selected && !displayed.includes(selected)) displayed.push(selected);
      }
      displayed.forEach(appendOption);
      empty.hidden = matching.length > 0;
    };
    renderInstitutionMatches("", menu.querySelector(".explorer-filter-institution-empty"));
  } else {
    options.forEach(appendOption);
  }
  chip.append(menu);
  return menu;
}

function renderExplorerActiveFilters(state) {
  if (!elements.explorerActiveFilters) return;

  const jstChip = document.createElement("span");
  jstChip.className = "cost-of-risk-filter-chip explorer-filter-chip-jst";
  jstChip.classList.toggle("is-open", explorerInlineFilterTopic === "jst-code");
  jstChip.classList.toggle("is-active", explorerInstitutionTableVisible);

  const jstToggle = document.createElement("button");
  jstToggle.type = "button";
  jstToggle.className = "cost-of-risk-filter-chip-toggle";
  jstToggle.setAttribute("aria-expanded", String(explorerInlineFilterTopic === "jst-code"));
  jstToggle.setAttribute("aria-controls", "explorer-filter-menu-jst-code");
  jstToggle.setAttribute("aria-label", "Choose institution");

  const jstValue = document.createElement("span");
  jstValue.className = "cost-of-risk-filter-chip-label cost-of-risk-filter-chip-value";
  const selectedInstitutionId = state?.selectedInstitutionId || state?.selectedJst;
  jstValue.textContent = getInstitutionDisplayInfo(state?.institutionDictionary, selectedInstitutionId)?.institutionName
    || selectedInstitutionId || "Institution";
  jstToggle.append(jstValue);
  jstToggle.addEventListener("click", () => toggleExplorerInlineFilter("jst-code"));

  const showInstitutionsInTable = () => {
    if (explorerInstitutionTableVisible) return;
    explorerInlineFilterTopic = "";
    explorerInstitutionTableVisible = true;
    const institutionIndex = (state?.institutionOptions ?? state?.jstOptions ?? []).indexOf(selectedInstitutionId);
    explorerInstitutionPageIndex = Math.floor(Math.max(0, institutionIndex) / EXPLORER_INSTITUTION_PAGE_SIZE);
    explorerInstitutionPageInitialized = true;
    saveExplorerScrollPosition();
    rerenderApp(getLatestState());
  };

  jstChip.append(jstToggle);

  const reference = getSelectedExplorerReference(state);
  const dateChip = document.createElement("span");
  dateChip.className = "cost-of-risk-filter-chip cost-of-risk-filter-chip--date explorer-filter-chip-date";
  dateChip.classList.toggle("is-open", explorerInlineFilterTopic === "reference-date");

  const dateToggle = document.createElement("button");
  dateToggle.type = "button";
  dateToggle.className = "cost-of-risk-filter-chip-toggle";
  dateToggle.setAttribute("aria-expanded", String(explorerInlineFilterTopic === "reference-date"));
  dateToggle.setAttribute("aria-controls", "explorer-filter-menu-reference-date");
  dateToggle.setAttribute("aria-label", "Change reference date");

  const dateValue = document.createElement("span");
  dateValue.className = "cost-of-risk-filter-chip-label cost-of-risk-filter-chip-value";
  dateValue.textContent = reference ? getExplorerFullDateColumnLabel(reference) : "Reference date";
  dateToggle.append(dateValue);
  dateToggle.addEventListener("click", () => toggleExplorerInlineFilter("reference-date"));

  dateChip.append(dateToggle);
  const unitChip = createUnitFilterChip({
    selectedUnit: state?.selectedUnit,
    isOpen: explorerInlineFilterTopic === "unit",
    onOpen: () => toggleExplorerInlineFilter("unit")
  });
  const unitToggle = unitChip.querySelector(".cost-of-risk-filter-chip-toggle");
  unitToggle?.setAttribute("aria-controls", "explorer-filter-menu-unit");
  const geographyChip = createExplorerGeographyFilterChip();
  const displayOption = getActiveExplorerDisplayOption();
  const displayChip = document.createElement("span");
  displayChip.className = "cost-of-risk-filter-chip explorer-filter-chip-display";
  displayChip.classList.toggle("is-open", explorerInlineFilterTopic === "display-mode");
  const displayToggle = document.createElement("button");
  displayToggle.type = "button";
  displayToggle.className = "cost-of-risk-filter-chip-toggle";
  displayToggle.setAttribute("aria-expanded", String(explorerInlineFilterTopic === "display-mode"));
  displayToggle.setAttribute("aria-controls", "explorer-filter-menu-display-mode");
  displayToggle.setAttribute("aria-label", "Change table display");
  const displayLabel = document.createElement("span");
  displayLabel.className = "cost-of-risk-filter-chip-label cost-of-risk-filter-chip-value";
  displayLabel.textContent = displayOption.label;
  displayToggle.append(displayLabel);
  displayToggle.addEventListener("click", () => toggleExplorerInlineFilter("display-mode"));
  displayChip.append(displayToggle);

  const benchmarkChip = document.createElement("span");
  benchmarkChip.className = "cost-of-risk-filter-chip explorer-filter-chip-benchmark";
  benchmarkChip.classList.toggle("is-open", explorerContextTopic === "benchmark-mode" && !explorerContextDetailCollapsed);
  const benchmarkToggle = document.createElement("button");
  benchmarkToggle.type = "button";
  benchmarkToggle.className = "cost-of-risk-filter-chip-toggle";
  benchmarkToggle.setAttribute("aria-expanded", String(explorerContextTopic === "benchmark-mode" && !explorerContextDetailCollapsed));
  benchmarkToggle.setAttribute("aria-controls", "explorer-context-detail");
  benchmarkToggle.setAttribute("aria-label", "Change benchmark display");
  const benchmarkLabel = document.createElement("span");
  benchmarkLabel.className = "cost-of-risk-filter-chip-label cost-of-risk-filter-chip-value";
  benchmarkLabel.textContent = "Benchmark display";
  benchmarkToggle.append(benchmarkLabel);
  benchmarkToggle.addEventListener("click", () => {
    explorerInlineFilterTopic = "";
    explorerContextTopic = "benchmark-mode";
    const latestState = getLatestState();
    if (latestState) refreshExplorerSelectionChrome(latestState);
  });
  benchmarkChip.append(benchmarkToggle);

  const kriFormulaChip = createExplorerKriFormulaFilterChip();
  const descriptionChip = document.createElement("span");
  descriptionChip.className = "cost-of-risk-filter-chip explorer-filter-chip-description";
  descriptionChip.classList.toggle("is-open", explorerSelectionDescriptionExpanded);
  const descriptionToggle = document.createElement("button");
  descriptionToggle.type = "button";
  descriptionToggle.className = "cost-of-risk-filter-chip-toggle";
  descriptionToggle.setAttribute("aria-expanded", String(explorerSelectionDescriptionExpanded));
  descriptionToggle.setAttribute("aria-controls", "explorer-selection-description");
  descriptionToggle.setAttribute("aria-label", "Show description");
  descriptionToggle.textContent = "Description";
  descriptionToggle.addEventListener("click", () => {
    if (!explorerSelectionDescriptionExpanded && explorerContextDetailCollapsed) revealExplorerContextDetail();
    setExplorerSelectionDescriptionExpanded(true);
  });
  descriptionChip.append(descriptionToggle);

  const chips = [
    jstChip,
    dateChip,
    unitChip
  ];
  chips.push(
    displayChip,
    benchmarkChip
  );
  if (kriFormulaChip) chips.push(kriFormulaChip);
  if (geographyChip) chips.push(geographyChip);
  if (EXPLORER_SELECTION_DESCRIPTION_ENABLED) chips.push(descriptionChip);

  const institutionOptions = state?.institutionOptions ?? state?.jstOptions ?? [];
  const institutionChoices = explorerInlineFilterTopic === "jst-code"
    ? institutionOptions.map((institutionId) => {
      const entry = getInstitutionDisplayInfo(state?.institutionDictionary, institutionId);
      return { value: institutionId, label: entry?.institutionName || institutionId,
        detail: entry ? [entry.consolidationLevel, entry.jstCode].filter(Boolean).join(" — ") : "",
        searchText: [institutionId, entry?.institutionId, entry?.institutionName,
          entry?.jstCode, entry?.consolidationLevel].filter(Boolean).join(" "),
        selected: institutionId === selectedInstitutionId };
    }) : [];
  addExplorerInlineFilterDropdown(jstChip, "jst-code", institutionChoices, (institutionId) => {
    if (institutionId !== selectedInstitutionId) updateSelectedJst(institutionId);
  }, institutionOptions.length > 0, showInstitutionsInTable);
  const unavailableDates = explorerInlineFilterTopic === "reference-date"
    ? getExplorerTaxonomyUnavailableReferenceLabels(
      lastRenderedExplorerTableSeries, getSelectedExplorerCodeForActiveAxis()
    ) : null;
  const dateBenchmark = explorerInlineFilterTopic === "reference-date"
    ? buildExplorerBenchmark(state?.selectedJst ? [state.selectedJst] : []) : null;
  const valuesByReference = new Map((dateBenchmark?.series[0]?.values ?? []).map((point) => [
    point.label, point.value
  ]));
  const allTemplateDates = explorerInlineFilterTopic === "reference-date"
    ? getExplorerTemplateReferenceDates(state, getActiveExplorerTemplate()?.tableId ?? EXPLORER_TARGET.tableId)
    : [];
  const dateChoices = explorerInlineFilterTopic === "reference-date"
    ? getExplorerReferencePanelDates(allTemplateDates).map((date) => ({
      value: date.label,
      label: getExplorerFullDateColumnLabel(date),
      metric: unavailableDates.has(date.label) ? "" : Number.isFinite(valuesByReference.get(date.label))
        ? formatBenchmarkValue(valuesByReference.get(date.label), dateBenchmark) : "—",
      selected: date.label === reference?.label,
      disabled: unavailableDates.has(date.label)
    })) : [];
  const dateMenu = addExplorerInlineFilterDropdown(dateChip, "reference-date", dateChoices,
    selectExplorerReferenceDate, Boolean(reference));
  if (dateMenu && dateChoices.length) {
    const footer = document.createElement("label");
    footer.className = "explorer-reference-display-start";
    footer.textContent = "First reference date to display";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "First reference date to display");
    const latestLabel = allTemplateDates.at(-1).label;
    [...allTemplateDates].reverse().forEach((date) => {
      select.add(new Option(getExplorerFullDateColumnLabel(date), date.label, false,
        date.label === (explorerAnchorReferenceLabel || latestLabel)));
    });
    select.addEventListener("click", (event) => event.stopPropagation());
    select.addEventListener("change", (event) => {
      event.stopPropagation();
      explorerAnchorReferenceLabel = select.value === latestLabel ? "" : select.value;
      updateUrlExplorerSelectionParams();
      saveExplorerScrollPosition();
      if (getLatestState()) rerenderApp(getLatestState());
    });
    footer.append(select);
    dateMenu.append(footer);
  }
  addExplorerInlineFilterDropdown(unitChip, "unit", UNIT_FILTER_OPTIONS.map((option) => ({
    ...option, selected: option.value === (state?.selectedUnit || "millions")
  })), (unit) => {
    if (unit !== state?.selectedUnit) updateSelectedUnit(unit);
  });
  const displayChoices = EXPLORER_DISPLAY_OPTIONS.flatMap((option) => {
    const choice = { ...option, detail: option.description, selected: option.value === displayOption.value };
    if (option.value !== "temporal") return [choice];
    return [choice, ...EXPLORER_EVOLUTION_OPTIONS.map((frequency) => ({
      value: `temporal:${frequency.value}`,
      label: frequency.label,
      selected: frequency.value === explorerGlobalEvolutionFrequency,
      subOption: true
    }))];
  });
  addExplorerInlineFilterDropdown(displayChip, "display-mode", displayChoices, (value) => {
    if (value.startsWith("temporal:")) {
      selectExplorerDisplayMode("temporal", value.slice("temporal:".length));
    } else {
      selectExplorerDisplayMode(value);
    }
  });
  elements.explorerActiveFilters.replaceChildren(...chips);
  const openMenu = elements.explorerActiveFilters.querySelector(".explorer-filter-dropdown");
  if (openMenu) {
    const pane = elements.explorerActiveFilters.closest(".metric-panel").getBoundingClientRect();
    const chip = openMenu.parentElement.getBoundingClientRect();
    openMenu.style.maxWidth = `${Math.max(160, Math.min(390, pane.width - 16))}px`;
    const left = Math.max(pane.left + 8, Math.min(chip.left, pane.right - openMenu.offsetWidth - 8));
    openMenu.style.right = "auto";
    openMenu.style.left = `${left - chip.left}px`;
  }
}

// Only KRI's dictionary carries a "formula" per row-axis code - every other
// template's dictionary has nothing here to explain, so the chip stays
// hidden rather than showing an item that would always say "not available".
function createExplorerKriFormulaFilterChip() {
  if (getActiveExplorerTemplate()?.tableId !== "KRI") return null;

  const chip = document.createElement("span");
  chip.className = "cost-of-risk-filter-chip explorer-filter-chip-kri-formula";
  chip.classList.toggle("is-open", explorerContextTopic === "kri-formula");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "cost-of-risk-filter-chip-toggle";
  toggle.setAttribute("aria-expanded", String(explorerContextTopic === "kri-formula"));
  toggle.setAttribute("aria-controls", "explorer-context-detail");
  toggle.setAttribute("aria-label", "Show the KRI formula");
  const label = document.createElement("span");
  label.className = "cost-of-risk-filter-chip-label cost-of-risk-filter-chip-value";
  label.textContent = "KRI formula";
  toggle.append(label);
  toggle.addEventListener("click", () => {
    explorerContextTopic = "kri-formula";
    pinnedKriFormulaCode = getSelectedExplorerCodeForActiveAxis();
    renderExplorerAxisTabs();
    renderExplorerActiveFilters(getLatestState());
    renderExplorerContextPanel(getLatestState());
  });
  chip.append(toggle);
  return chip;
}

function createExplorerGeographyFilterChip() {
  if (!getActiveExplorerGeographyAxis()) return null;
  const option = EXPLORER_GEOGRAPHY_LAYOUTS.find((candidate) => candidate.value === explorerGeographyLayout)
    ?? EXPLORER_GEOGRAPHY_LAYOUTS[0];
  const chip = document.createElement("span");
  chip.className = "cost-of-risk-filter-chip explorer-filter-chip-geography";
  chip.classList.toggle("is-open", explorerContextTopic === "geography" && !explorerContextDetailCollapsed);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "cost-of-risk-filter-chip-toggle";
  toggle.setAttribute("aria-expanded", String(explorerContextTopic === "geography" && !explorerContextDetailCollapsed));
  toggle.setAttribute("aria-controls", "explorer-context-detail");
  toggle.setAttribute("aria-label", "Change geography layout");
  const label = document.createElement("span");
  label.className = "cost-of-risk-filter-chip-label cost-of-risk-filter-chip-value";
  label.textContent = `Geography: ${option.label}`;
  toggle.append(label);
  toggle.addEventListener("click", () => {
    explorerInlineFilterTopic = "";
    explorerContextTopic = "geography";
    const context = getActiveExplorerContext();
    const geographyAxis = getActiveExplorerGeographyAxis();
    if (geographyAxis && context.activeAxis !== geographyAxis) {
      context.activeAxis = geographyAxis;
      updateUrlExplorerSelectionParams();
    }
    renderExplorerAxisTabs();
    if (getLatestState()) rerenderApp(getLatestState());
  });
  chip.append(toggle);
  return chip;
}

function getActiveExplorerGeographyAxis() {
  return EXPLORER_GEOGRAPHIC_TEMPLATES.get(getActiveExplorerTemplate()?.tableId) ?? "";
}

export function renderExplorerHeaderReferenceControl(state) {
  if (!elements.globalReferenceSelect) return;
  const references = getReferenceColumns(state?.columns ?? []);
  const latestReference = references.at(-1) ?? null;
  const anchorReference = getSelectedExplorerReference(state);
  if (explorerAnchorReferenceLabel && !references.some((reference) => reference.label === explorerAnchorReferenceLabel)) {
    explorerAnchorReferenceLabel = "";
  }
  elements.globalReferenceSelect.disabled = references.length === 0;
  elements.globalReferenceSelect.replaceChildren();
  [...references].reverse().forEach((reference) => {
    const option = new Option(getExplorerFullDateColumnLabel(reference), reference.label, false, reference.label === anchorReference?.label);
    elements.globalReferenceSelect.append(option);
  });
}

function setExplorerHeaderReference(referenceLabel) {
  const state = getLatestState();
  const references = getReferenceColumns(state?.columns ?? []);
  const latestReference = references.at(-1) ?? null;
  const reference = references.find((candidate) => candidate.label === referenceLabel);
  if (!reference) return;

  explorerAnchorReferenceLabel = reference.label === latestReference?.label ? "" : reference.label;
  const context = getActiveExplorerContext();
  context.selectedReferenceLabel = reference.label;
  context.selectedCellColumnIndex = 0;
  updateUrlExplorerSelectionParams();
  saveExplorerScrollPosition();
  if (state) rerenderApp(state);
}

function syncExplorerTaxonomyForView(state) {
  if (!state?.columns?.length || typeof updateExplorerTaxonomy !== "function") return;

  const template = getActiveExplorerTemplate();
  if (!template?.tableId) return;
  const isXY = isExplorerXYView();
  const referenceDate = isXY
    ? getSelectedExplorerReference(state)?.name ?? ""
    : getLatestExplorerReferenceDateForTemplate(state, template.tableId);
  if (!referenceDate) return;

  // Temporal anchors its main taxonomy to the table's newest available
  // reference column. XY uses the date explicitly selected by the user.
  const requestKey = `${isXY ? "xy" : "temporal"}:${template.tableId}:${referenceDate}`;
  if (requestKey === lastExplorerTaxonomyRequestKey) return;
  lastExplorerTaxonomyRequestKey = requestKey;
  updateExplorerTaxonomy(referenceDate);
}

function getLatestExplorerReferenceDateForTemplate(state, tableId) {
  return getExplorerTemplateReferenceDates(state, tableId).at(-1)?.name
    ?? getReferenceColumns(state?.columns ?? []).at(-1)?.name
    ?? "";
}

function getSelectedExplorerReference(state = getLatestState()) {
  const references = getReferenceColumns(state?.columns ?? []);
  const selectedReference = references.find(reference => reference.label === explorerGlobalReferenceLabel);
  if (selectedReference) return selectedReference;
  // Only a dataset change (or initial load) may resolve to a new default.
  const latest = references.at(-1) ?? null;
  if (latest) explorerGlobalReferenceLabel = latest.label;
  return latest;
}

function getActiveExplorerEvolutionOption() {
  return EXPLORER_EVOLUTION_OPTIONS.find((option) => option.value === explorerGlobalEvolutionFrequency) ?? EXPLORER_EVOLUTION_OPTIONS[0];
}

// Smallest positive gap (in months) between consecutive date columns, i.e.
// this table's actual reporting granularity - 1 for a monthly table, 3 for
// a quarterly one, etc. Falls back to 3 (quarterly) when it can't be
// determined from fewer than two columns.
function getExplorerDateColumnGapMonths(dateColumns) {
  const gaps = dateColumns
    .slice(1)
    .map((column, index) => {
      const previous = dateColumns[index];
      if (!column.date || !previous.date) return null;
      return (column.date.getFullYear() - previous.date.getFullYear()) * 12 + (column.date.getMonth() - previous.date.getMonth());
    })
    .filter((gap) => Number.isFinite(gap) && gap > 0);

  return gaps.length > 0 ? Math.min(...gaps) : 3;
}

function getExplorerEvolutionStep(dateColumns) {
  const gapMonths = getExplorerDateColumnGapMonths(dateColumns);
  return Math.max(1, Math.round(getActiveExplorerEvolutionOption().months / gapMonths));
}

function getActiveExplorerDisplayOption() {
  const displayMode = explorerGlobalDisplayMode;
  return EXPLORER_DISPLAY_OPTIONS.find((option) => option.value === displayMode) ?? EXPLORER_DISPLAY_OPTIONS[0];
}

// Which indexes into a full (per-table) dateColumns array are actually
// shown, given the current evolution frequency (step) and history depth -
// anchored on the latest available date, or on explorerAnchorReferenceLabel
// once the user has clicked an older cell.
function computeExplorerVisibleDateIndexes(dateColumns) {
  const latestIndex = dateColumns.length - 1;
  const step = getExplorerEvolutionStep(dateColumns);
  const requestedAnchorIndex = dateColumns.findIndex((column) => column.label === explorerAnchorReferenceLabel);
  const anchorIndex = requestedAnchorIndex >= 0 ? requestedAnchorIndex : latestIndex;
  // History depth is a plain count of periods at the current frequency
  // (see createExplorerHistoryDepthControl) - the anchor itself plus that
  // many prior periods, regardless of calendar-year boundaries.
  const maxVisiblePoints = explorerGlobalHistoryPeriods + 1;
  const selectedIndexes = [];
  for (let index = anchorIndex; index >= 0 && selectedIndexes.length < maxVisiblePoints; index -= step) {
    selectedIndexes.push(index);
  }
  return selectedIndexes.sort((left, right) => left - right);
}

// Translates context.selectedReferenceLabel (a stable identity - which
// column's data is highlighted) into context.selectedCellColumnIndex (a
// position within whatever's currently visible - what applyExplorerSelection
// actually highlights). Needs redoing whenever the visible column set could
// have changed: full renders always do; refreshExplorerSelectionOnly calls
// it directly since it skips rebuilding the series that would otherwise
// carry this out. Pass the already-computed selectedIndexes when the caller
// has one, to avoid working it out twice.
function recomputeExplorerSelectedCellColumnIndex(dateColumns, state, selectedIndexes = null) {
  const context = getActiveExplorerContext();
  if (isExplorerXYView()) { syncExplorerXYColumnSelection(); return; }
  if (!dateColumns.length) return;

  const selectedReference = getSelectedExplorerReference(state);
  const resolvedSelectedIndex = dateColumns.findIndex((column) => column.label === selectedReference?.label);

  if (explorerGlobalDisplayMode === "focus") {
    context.selectedCellColumnIndex = 0;
    return;
  }

  const resolvedIndexes = selectedIndexes ?? computeExplorerVisibleDateIndexes(dateColumns);
  const visibleSelectedIndex = [...resolvedIndexes].reverse().indexOf(resolvedSelectedIndex);
  context.selectedCellColumnIndex = visibleSelectedIndex;
}

function buildExplorerEvolutionSeries(series, state) {
  if (series.xy) return series;
  if (!series?.dateColumns?.length) return series;
  const context = getActiveExplorerContext();
  if (explorerGlobalDisplayMode === "focus") {
    recomputeExplorerSelectedCellColumnIndex(series.dateColumns, state);
    return series;
  }

  const selectedIndexes = computeExplorerVisibleDateIndexes(series.dateColumns);
  recomputeExplorerSelectedCellColumnIndex(series.dateColumns, state, selectedIndexes);

  return {
    ...series,
    dateColumns: selectedIndexes.map((index) => series.dateColumns[index]),
    rows: series.rows.map((row) => ({
      ...row,
      values: selectedIndexes.map((index) => row.values[index])
    }))
  };
}

function buildExplorerTemporalTaxonomySeries(series, state, options) {
  const { tableId, templateId, axis } = options;
  const showsTaxonomyTimeline = explorerGlobalDisplayMode === "temporal"
    || (explorerGlobalDisplayMode === "xy" && axis === "z");
  if (!showsTaxonomyTimeline || series?.xy || !series?.dateColumns?.length) return series;
  const mainFramework = state?.selectedTaxonomiesByTemplate?.[tableId] ?? "";
  if (!tableId || !mainFramework || !state?.taxonomyHistory || !state?.taxonomySource) return series;

  const frameworkByDate = series.dateColumns.map((column) => (
    getTaxonomyFrameworkForDate(state, tableId, column.date)
  ));

  const frameworkData = new Map();
  const getFrameworkData = (framework) => {
    if (!frameworkData.has(framework)) {
      frameworkData.set(framework, getTaxonomyDataForTemplateFramework(state, tableId, framework));
    }
    return frameworkData.get(framework);
  };
  const getCodesByCoordinate = (framework) => {
    const data = getFrameworkData(framework);
    if (!data) return null;
    const codes = new Map();
    data.explorerPoints
      .filter((point) => point.tableId === tableId)
      .forEach((point) => {
        if (!codes.has(point.coordinate)) codes.set(point.coordinate, new Set());
        codes.get(point.coordinate).add(point.code);
      });
    return codes;
  };
  const axisCoordinate = `${axis}_axis_rc_code`;
  const mainCodeSets = getCodesByCoordinate(mainFramework);
  const mainCodes = mainCodeSets?.get(axisCoordinate) ?? new Set();
  const mainZCodes = mainCodeSets?.get("z_axis_rc_code") ?? new Set();
  // Older DPM workbooks leave open currency axes implicit. Their missing Z
  // members do not mean that reported currencies ceased to exist.
  const hasOpenCurrencyAxis = mainZCodes.has("EUR") && mainZCodes.has("qx46");
  const hasCodeAtDate = (codeSets, coordinate, code) => {
    // C_08.02 obligor grades are OGR values reported by each institution,
    // not a closed list of taxonomy row codes. Their absence from the DPM
    // mapping must not grey out otherwise reported data.
    if (tableId === "C_08.02" && coordinate === "y_axis_rc_code") return Boolean(code);
    if (coordinate === "z_axis_rc_code") {
      if (code === EXPLORER_ALL_CURRENCIES_CODE) return true;
      // J templates have an open currency axis in both the DPM 3.x and 4.x
      // releases. A missing glossary member must not hide a reported value.
      if (tableId.startsWith("J_") && (/^[A-Z]{3}$/.test(code) || (tableId === "J_01.00" && code === "x1"))) return true;
      if (hasOpenCurrencyAxis && mainZCodes.has(code)) return true;
    }
    return codeSets.get(coordinate)?.has(code) ?? false;
  };
  const dateCodeSets = frameworkByDate.map((framework) => framework ? getCodesByCoordinate(framework) : null);
  const otherAxisSelections = [
    ["x_axis_rc_code", options.selectedXCode],
    ["y_axis_rc_code", options.selectedYCode],
    ["z_axis_rc_code", options.selectedZCode]
  ].filter(([coordinate, code]) => coordinate !== axisCoordinate
    && code
    && !(coordinate === "z_axis_rc_code" && code === EXPLORER_ALL_CURRENCIES_CODE));
  const isOtherAxisSelectionAvailable = (codeSets) => Boolean(codeSets)
    && otherAxisSelections.every(([coordinate, code]) => hasCodeAtDate(codeSets, coordinate, code));

  const maskedMainRows = series.rows.map((row) => ({
    ...row,
    taxonomyFramework: mainFramework,
    values: row.values.map((point, index) => {
      const dateFramework = frameworkByDate[index];
      const codeSets = dateCodeSets[index];
      if (!dateFramework || !codeSets) return point;
      const exists = hasCodeAtDate(codeSets, axisCoordinate, row.code)
        && isOtherAxisSelectionAvailable(codeSets);
      return exists ? point : { ...point, value: null, isTaxonomyUnavailable: true };
    })
  }));

  const latestDateIndexByFramework = new Map();
  frameworkByDate.forEach((framework, index) => {
    if (framework && framework !== mainFramework) latestDateIndexByFramework.set(framework, index);
  });
  const historicalFrameworks = [...latestDateIndexByFramework]
    .sort((left, right) => right[1] - left[1])
    .map(([framework]) => framework);
  const blocks = maskedMainRows.length
    ? [{ framework: mainFramework, rows: maskedMainRows }]
    : [];

  historicalFrameworks.forEach((framework) => {
    if (tableId === "C_08.02" && axis === "y") return;
    const metadata = getFrameworkData(framework);
    if (!metadata) return;
    const frameworkCodes = getCodesByCoordinate(framework)?.get(axisCoordinate) ?? new Set();
    const historicalOnlyCodes = new Set([...frameworkCodes].filter((code) => !mainCodes.has(code)));
    if (historicalOnlyCodes.size === 0) return;

    const historicalState = {
      ...state,
      dimensionMapping: metadata.dimensionMapping,
      explorerPoints: metadata.explorerPoints
    };
    const historicalSeries = buildExplorerAxisSeries(historicalState, {
      ...options,
      tableId,
      yConfigTableId: templateId
    });
    const searchedHistory = filterExplorerSeriesByAdvancedSearch(historicalSeries, historicalState, templateId, axis);
    const valuesByDate = new Map(searchedHistory.dateColumns.map((column, index) => [
      getExplorerDateKey(column.date),
      index
    ]));
    const rows = searchedHistory.rows
      .filter((row) => historicalOnlyCodes.has(row.code))
      .map((row) => ({
        ...row,
        taxonomyFramework: framework,
        values: series.dateColumns.map((dateColumn, dateIndex) => {
          const dateFramework = frameworkByDate[dateIndex];
          const sourceIndex = valuesByDate.get(getExplorerDateKey(dateColumn.date));
          const sourceValue = sourceIndex === undefined ? null : row.values[sourceIndex];
          const codeSets = dateCodeSets[dateIndex];
          if (!dateFramework || !codeSets) {
            return sourceValue ?? { date: dateColumn.date, label: dateColumn.label, value: null };
          }
          const exists = dateFramework === framework
            && hasCodeAtDate(codeSets, axisCoordinate, row.code)
            && isOtherAxisSelectionAvailable(codeSets);
          return exists
            ? sourceValue ?? { date: dateColumn.date, label: dateColumn.label, value: null }
            : { ...(sourceValue ?? {}), date: dateColumn.date, label: dateColumn.label, value: null, isTaxonomyUnavailable: true };
        })
      }));
    if (rows.length) blocks.push(addExplorerTaxonomySection(framework, rows, series.dateColumns));
  });

  return {
    ...series,
    mainTaxonomyFramework: maskedMainRows.length ? mainFramework : "",
    taxonomyBlocks: blocks.map((block) => block.framework),
    rows: blocks.flatMap((block) => block.rows)
  };
}

function addExplorerTaxonomySection(framework, rows, dateColumns) {
  const label = `Taxonomy framework ${framework}`;
  const section = {
    code: `taxonomy-section:${framework}`,
    description: label,
    displayDescription: label,
    format: "",
    hierarchyPath: `taxonomy-section:${framework}`,
    indentLevel: 0,
    isVirtual: true,
    isTaxonomySectionHeader: true,
    parentPath: "",
    values: dateColumns.map((dateColumn) => ({ date: dateColumn.date, label: dateColumn.label, value: null }))
  };
  return { framework, rows: [section, ...rows] };
}

function getExplorerDateKey(date) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return "";
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getCompleteExplorerSelectionsForBenchmark(context, activeAxis) {
  const selectedCode = getSelectedExplorerCodeForActiveAxis();
  return getExplorerSelectionsForAxisCode(context, activeAxis, selectedCode, getActiveExplorerTemplate()?.tableId);
}

function getExplorerBenchmarkContributionContext(context, activeAxis) {
  const contribution = getExplorerPropagatedContribution(activeAxis);
  if (contribution?.enabled === false || (!contribution?.baseCode && !contribution?.selections)) return null;

  const selections = contribution.selections
    ? { ...contribution.selections }
    : getCompleteExplorerSelectionsForBenchmark(context, activeAxis);
  if (!contribution.selections) {
    selections[`selected${contribution.axis.toUpperCase()}Code`] = contribution.baseCode;
  }
  return {
    label: contribution.label,
    selections,
    tableId: contribution.tableId
  };
}

function formatBenchmarkValue(value, benchmark) {
  return benchmark.isContribution
    ? formatContributionPercentValue(value)
    : formatMetricValue(value, getLatestState().selectedUnit, benchmark.format);
}

function createExplorerSearchInput() {
  const input = document.createElement("input");
  input.id = "explorer-search";
  input.className = "table-search-input";
  input.type = "search";
  input.placeholder = "search";
  input.setAttribute("aria-label", "Recherche");
  input.value = getActiveExplorerSearchRawValue();
  input.addEventListener("input", updateExplorerSearch);
  input.addEventListener("search", updateExplorerSearch);
  return input;
}

function updateExplorerSearch(event) {
  const context = getActiveExplorerContext();
  if (context.activeAxis === "template") {
    explorerTemplateAxisState.search = event.target.value;
  } else {
    context.searchByAxis[context.activeAxis] = event.target.value;
  }
  applyExplorerSearchFilter();
}

function renderExplorerAxisTabs() {
  const captions = getExplorerAxisCaptions();
  const context = getActiveExplorerContext();
  const activeAxis = context.selectedAxis ?? context.activeAxis;
  const axisCodes = { x: context.selectedXCode, y: context.selectedYCode, z: context.selectedZCode };
  const activeTemplate = getActiveExplorerTemplate();
  const tableId = activeTemplate?.tableId ?? EXPLORER_TARGET.tableId;
  const state = getLatestState() ?? { columns: [], rows: [], explorerPoints: [] };
  const axisOptions = getExplorerAxisOptions(state, tableId, activeTemplate?.id);
  const ratioContribution = getExplorerPropagatedContribution(context.activeAxis);
  const isXYMode = explorerGlobalDisplayMode === "xy" && tableId !== "KRI";
  const isXY = isExplorerXYView();
  if (elements.explorerTemplateControl) {
    const showsTemplates = explorerContextTopic === "" && !explorerContextDetailCollapsed;
    elements.explorerTemplateControl.classList.toggle("is-panel-active", showsTemplates);
    elements.explorerTemplateControl.setAttribute("aria-expanded", String(showsTemplates));
  }

  elements.explorerAxisButtons.forEach((button) => {
    const axis = button.getAttribute("data-explorer-axis");
    const isActive = axis === activeAxis && !explorerInstitutionTableVisible;
    const isAvailable = Boolean(axisOptions[axis]?.isVisible);
    const isUnusedTabAxis = axis === "z" && (axisOptions.z?.codes?.length ?? 0) === 0;
    button.classList.toggle("is-active", isActive);
    button.classList.toggle("is-disabled", !isAvailable);
    button.disabled = !isAvailable;
    button.hidden = isUnusedTabAxis || (isXYMode && (axis === "x" || axis === "y"));
    button.setAttribute("aria-disabled", String(!isAvailable));
    button.setAttribute("aria-selected", String(isActive && isAvailable));
    syncExplorerAxisRatioIndicator(button, ratioContribution?.axis === axis ? ratioContribution : null);
  });

  Object.entries(elements.explorerAxisCaptions).forEach(([axis, element]) => {
    if (!element) return;

    if (axis === "template") {
      const activeTemplate = getActiveExplorerTemplate();
      element.title = activeTemplate?.label || activeExplorerTemplateId;
      element.replaceChildren(createExplorerTemplateCaption(activeTemplate));
      return;
    }

    const axisButton = elements.explorerAxisButtons.find((button) => button.getAttribute("data-explorer-axis") === axis);
    if (axisButton?.classList.contains("has-ratio-indicator")) element.removeAttribute("title");
    else element.title = captions[axis];
    // The raw code is normally what a "<Row|Column|Tab> : <code>" pill
    // shows, but "All Currency" (see explorer.js) is a display sentinel,
    // not a real code meant to be shown as-is.
    const displayCode = axisCodes[axis] === EXPLORER_ALL_CURRENCIES_CODE ? EXPLORER_ALL_CURRENCIES_LABEL : axisCodes[axis];
    element.replaceChildren(createAxisCaptionLine(displayCode, axis));
  });

  if (elements.explorerXYAxisSummary) {
    elements.explorerXYAxisSummary.hidden = !isXYMode;
    elements.explorerXYAxisSummary.classList.toggle("is-active", isXY && !explorerInstitutionTableVisible);
    elements.explorerXYAxisSummary.setAttribute("aria-selected", String(isXY && !explorerInstitutionTableVisible));
    if (isXYMode) for (const axis of ["y", "x"]) {
      const part = elements.explorerXYAxisCaptions?.[axis];
      if (!part) continue;
      const displayCode = axisCodes[axis] === EXPLORER_ALL_CURRENCIES_CODE
        ? EXPLORER_ALL_CURRENCIES_LABEL : axisCodes[axis];
      part.querySelector(".explorer-xy-axis-value").textContent = `${getExplorerAxisDisplayName(axis)} : ${displayCode || "none"}`;
      part.title = captions[axis];
      syncExplorerAxisRatioIndicator(part, ratioContribution?.axis === axis ? ratioContribution : null);
    }
  }
}

function syncExplorerAxisRatioIndicator(button, denominatorLabel) {
  const existingBadge = button.querySelector(".axis-ratio-indicator");
  if (!denominatorLabel) {
    existingBadge?.remove();
    button.classList.remove("has-ratio-indicator", "is-ratio-inactive");
    button.removeAttribute("aria-description");
    return;
  }

  const badge = existingBadge || document.createElement("span");
  badge.className = "axis-ratio-indicator";
  badge.textContent = "%";
  badge.setAttribute("aria-hidden", "true");
  badge.ratioContribution = denominatorLabel;
  if (!existingBadge) {
    badge.addEventListener("pointerenter", () => showExplorerRatioPopover(badge));
    badge.addEventListener("pointerleave", scheduleExplorerRatioPopoverHide);
    button.append(badge);
  }

  const isEnabled = denominatorLabel.enabled !== false;
  button.classList.toggle("has-ratio-indicator", true);
  button.classList.toggle("is-ratio-inactive", !isEnabled);
  button.setAttribute("aria-description", `${isEnabled ? "Displayed as a ratio" : "Displayed as raw data"}. Denominator: ${formatExplorerRatioDenominator(denominatorLabel)}`);
}

function showExplorerRatioPopover(badge) {
  window.clearTimeout(explorerRatioPopoverHideTimer);
  const contribution = badge.ratioContribution;
  if (!contribution) return;

  if (!explorerRatioPopover) {
    explorerRatioPopover = document.createElement("div");
    explorerRatioPopover.className = "axis-ratio-popover";
    explorerRatioPopover.setAttribute("role", "group");
    explorerRatioPopover.addEventListener("pointerenter", () => window.clearTimeout(explorerRatioPopoverHideTimer));
    explorerRatioPopover.addEventListener("pointerleave", scheduleExplorerRatioPopoverHide);
    document.body.append(explorerRatioPopover);
    explorerRatioPopoverOutsideClickHandler = (event) => {
      if (explorerRatioPopover?.contains(event.target) || explorerRatioPopoverBadge?.contains(event.target)) return;
      closeExplorerRatioPopover();
    };
    document.addEventListener("pointerdown", explorerRatioPopoverOutsideClickHandler);
  }
  explorerRatioPopoverBadge = badge;

  const isEnabled = contribution.enabled !== false;
  const status = document.createElement("span");
  status.className = "axis-ratio-popover-status";
  status.textContent = isEnabled ? "Displayed as a ratio" : "Displayed as raw data";

  const denominator = document.createElement("span");
  denominator.className = "axis-ratio-popover-denominator";
  denominator.textContent = `Denominator: ${formatExplorerRatioDenominator(contribution)}`;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "axis-ratio-popover-toggle";
  toggle.textContent = isEnabled ? "Show raw data" : "Apply denominator";
  toggle.addEventListener("click", () => {
    if (!toggleExplorerContributionBase(contribution.axis, contribution.baseCode)) return;
    contribution.enabled = contribution.enabled === false;
    status.textContent = contribution.enabled ? "Displayed as a ratio" : "Displayed as raw data";
    toggle.textContent = contribution.enabled ? "Show raw data" : "Apply denominator";
  });

  explorerRatioPopover.replaceChildren(status, denominator, toggle);
  const badgeRect = badge.getBoundingClientRect();
  explorerRatioPopover.hidden = false;
  const popoverRect = explorerRatioPopover.getBoundingClientRect();
  const preferredLeft = badgeRect.right + 8;
  const left = preferredLeft + popoverRect.width <= window.innerWidth - 8
    ? preferredLeft
    : Math.max(8, badgeRect.left - popoverRect.width - 8);
  const top = Math.min(badgeRect.top, window.innerHeight - popoverRect.height - 8);
  explorerRatioPopover.style.left = `${left}px`;
  explorerRatioPopover.style.top = `${Math.max(8, top)}px`;
}

function scheduleExplorerRatioPopoverHide() {
  window.clearTimeout(explorerRatioPopoverHideTimer);
  explorerRatioPopoverHideTimer = window.setTimeout(() => {
    closeExplorerRatioPopover();
  }, 180);
}

function closeExplorerRatioPopover() {
  window.clearTimeout(explorerRatioPopoverHideTimer);
  const contribution = explorerRatioPopoverBadge?.ratioContribution;
  if (contribution?.enabled === false) {
    const context = getActiveExplorerContext();
    const base = context.contributionBaseByAxis[contribution.axis];
    if (base && String(base.pointCode ?? "") === String(contribution.baseCode ?? "")) {
      context.contributionBaseByAxis[contribution.axis] = null;
      const state = getLatestState();
      if (state) rerenderApp(state);
    }
  }
  explorerRatioPopover?.remove();
  explorerRatioPopover = null;
  explorerRatioPopoverBadge = null;
  if (explorerRatioPopoverOutsideClickHandler) {
    document.removeEventListener("pointerdown", explorerRatioPopoverOutsideClickHandler);
    explorerRatioPopoverOutsideClickHandler = null;
  }
}

function toggleExplorerContributionBase(axis, pointCode) {
  const base = getActiveExplorerContext().contributionBaseByAxis[axis];
  if (!base || String(base.pointCode ?? "") !== String(pointCode ?? "")) return false;

  base.enabled = base.enabled === false;
  saveExplorerScrollPosition();
  const state = getLatestState();
  if (state) rerenderApp(state);
  return true;
}

function formatExplorerRatioDenominator(contribution) {
  const axisLabel = getExplorerAxisDisplayName(contribution.axis);
  const code = String(contribution.baseCode ?? "").trim();
  const coordinate = ({ x: "x_axis_rc_code", y: "y_axis_rc_code", z: "z_axis_rc_code", tab: "z_axis_rc_code" })[contribution.axis];
  const mapping = coordinate
    ? getLatestState()?.dimensionMapping?.find(contribution.tableId, coordinate, contribution.baseCode)
    : null;
  const description = String(mapping?.description ?? splitHierarchyPath(contribution.label ?? "").at(-1) ?? "").trim();
  const identity = [axisLabel, code].filter(Boolean).join(" ");
  return description ? `${identity} (${description})` : identity;
}

// The template uses the same compact pill shape as the switchable axes, but
// deliberately remains static: template changes still happen in the panel.
function createExplorerTemplateCaption(activeTemplate) {
  const wrapper = document.createElement("span");
  wrapper.className = "explorer-template-static-lines";

  const code = document.createElement("span");
  code.className = "explorer-template-static-code";
  code.textContent = activeTemplate?.tableId || activeExplorerTemplateId || "-";
  wrapper.append(code);

  if (activeTemplate?.description) {
    const description = document.createElement("span");
    description.className = "explorer-template-static-description";
    description.textContent = activeTemplate.description;
    wrapper.append(description);
  }

  return wrapper;
}

function renderExplorerContextPanel(state) {
  if (!elements.explorerContextPanel) return;

  if (explorerContextTopic === "geography" && state?.rows?.length && !getActiveExplorerGeographyAxis()) {
    explorerContextTopic = "";
    explorerGeographySearch = "";
    explorerGeographySearchDraft = "";
  }

  if (explorerContextTopic) revealExplorerContextDetail();
  else syncExplorerContextDetailVisibility();
  updateUrlExplorerContextPanel();

  syncExplorerBenchmarkPlacement();
  if (explorerContextTopic !== "benchmark-mode") {
    destroyExplorerBenchmarkChart(elements.explorerBenchmarkChart);
    if (!explorerBenchmarkExpanded) destroyExplorerBenchmarkChart(elements.explorerBenchmarkExpandedChart);
  }
  renderExplorerSelectionPane();

  if (explorerContextTopic === "jst-code") {
    renderExplorerJstSelectionPanel(state);
    return;
  }

  if (explorerContextTopic === "reference-date") {
    renderExplorerReferenceDatePanel(state);
    return;
  }

  if (explorerContextTopic === "unit") {
    replaceExplorerContextDetail(createUnitSelectionPanel({
      selectedUnit: state?.selectedUnit,
      onSelect: (unit) => updateSelectedUnit(unit)
    }));
    return;
  }

  if (explorerContextTopic === "geography") {
    renderExplorerGeographyPanel(state);
    return;
  }

  if (explorerContextTopic === "display-mode") {
    renderExplorerDisplayModePanel();
    return;
  }

  if (explorerContextTopic === "benchmark-mode") {
    renderExplorerBenchmarkModePanel(state);
    return;
  }

  if (explorerContextTopic === "kri-formula") {
    renderExplorerKriFormulaPanel(state);
    return;
  }

  if (explorerContextTopic === "peer-selection") {
    renderExplorerPeerSelectionPanel(state);
    return;
  }

  const activeTemplate = getActiveExplorerTemplate();
  const article = document.createElement("article");
  article.className = "explorer-context-article";

  if (explorerReturnTarget?.module) {
    article.append(createExplorerReturnButton(explorerReturnTarget));
  }

  // The lower pane shows templates by default. The selection and its actions
  // live in a separate, permanent pane above and cannot be replaced here.
  const searchResults = getExplorerAdvancedSearchResults(state);
  article.append(createExplorerTemplateList(searchResults.templates, activeTemplate?.id ?? activeExplorerTemplateId));
  const previousScrollTop = elements.explorerContextDetail?.scrollTop ?? 0;
  replaceExplorerContextDetail(article);
  if (elements.explorerContextDetail) elements.explorerContextDetail.scrollTop = previousScrollTop;
}

function getExplorerSelectionSnapshot() {
  const context = getActiveExplorerContext();
  return { templateId: activeExplorerTemplateId, x: context.selectedXCode || "", y: context.selectedYCode || "", z: context.selectedZCode || "" };
}

function getExplorerSelectionHistory(state = getLatestState()) {
  const dataset = state?.fileName || state?.activeDatasetId;
  if (!dataset) return null;
  const key = `agora-explorer:selection-history:v1:${dataset}`;
  if (!explorerSelectionHistories.has(key)) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Storage may be unavailable. */ }
    explorerSelectionHistories.set(key, createExplorerSelectionHistory(saved));
  }
  return { key, history: explorerSelectionHistories.get(key) };
}

function persistExplorerSelectionHistory(entry) {
  try { localStorage.setItem(entry.key, JSON.stringify(entry.history.serialize())); } catch { /* Keep in-memory navigation available. */ }
}

function recordExplorerSelectionHistory(state) {
  if (explorerHistoryReplay || !state?.rows?.length) return;
  const entry = getExplorerSelectionHistory(state);
  if (entry?.history.record(getExplorerSelectionSnapshot())) persistExplorerSelectionHistory(entry);
}

function isExplorerHistorySelectionActive() {
  return explorerHistoryReplay || Boolean(explorerHistoryRestoredSelection
    && explorerHistoryRestoredSelection.dataset === getLatestState()?.activeDatasetId
    && explorerHistoryRestoredSelection.query === explorerAdvancedSearchQuery
    && sameExplorerSelection(explorerHistoryRestoredSelection.selection, getExplorerSelectionSnapshot()));
}

function navigateExplorerSelectionHistory(direction) {
  const state = getLatestState();
  const entry = getExplorerSelectionHistory(state);
  const selection = entry?.history.peek(direction);
  if (!selection || !getExplorerTemplates(state).some((template) => template.id === selection.templateId)) return;
  saveExplorerScrollPosition();
  // History stores coordinates only. Carry the current view to the target
  // template rather than restoring that template's previous viewing mode.
  const current = getActiveExplorerContext();
  const view = {
    activeAxis: current.selectedAxis ?? current.activeAxis,
    selectedReferenceLabel: current.selectedReferenceLabel,
    selectedCellColumnIndex: current.selectedCellColumnIndex
  };
  hasInteractedWithExplorerSelection = true;
  activeExplorerTemplateId = selection.templateId;
  const target = getActiveExplorerContext();
  Object.assign(target, view, { selectedXCode: selection.x, selectedYCode: selection.y, selectedZCode: selection.z });
  explorerHistoryRestoredSelection = { selection, query: explorerAdvancedSearchQuery, dataset: state.activeDatasetId };
  if (selection.templateId === "KRI" && explorerContextTopic === "kri-formula") pinnedKriFormulaCode = selection.y;
  if (selection.templateId === "KRI" && view.activeAxis === "y") {
    const codes = getExplorerKriMatchingCodesInOrder(state, getActiveExplorerTemplate());
    const index = codes.indexOf(selection.y);
    explorerKriPageResetKey = `${activeExplorerTemplateId}:${state.activeDatasetId}:${state.selectedJst}:${explorerAdvancedSearchQuery}`;
    explorerKriPageIndex = index < 0 ? 0 : Math.floor(index / EXPLORER_KRI_PAGE_SIZE);
  }
  entry.history.move(direction);
  persistExplorerSelectionHistory(entry);
  updateUrlTemplateParam(activeExplorerTemplateId);
  updateUrlExplorerSelectionParams();
  explorerHistoryReplay = true;
  try { rerenderApp(state); } finally { explorerHistoryReplay = false; }
}

function createExplorerSelectionHistoryControls() {
  const controls = document.createElement("nav");
  controls.className = "explorer-selection-history";
  controls.setAttribute("aria-label", "Selection history");
  const history = getExplorerSelectionHistory()?.history;
  for (const [direction, label, text, enabled] of [
    [-1, "Previous selection", "Previous", history?.canBack],
    [1, "Next selection", "Next", history?.canForward]
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.disabled = !enabled;
    button.addEventListener("click", () => navigateExplorerSelectionHistory(direction));
    controls.append(button);
  }
  return controls;
}

function renderExplorerSelectionPane() {
  const showBenchmarkSelection = explorerContextTopic === "benchmark-mode"
    && !explorerContextDetailCollapsed && !explorerSelectionDescriptionExpanded;
  if (elements.explorerContextSelection) {
    elements.explorerContextSelection.replaceChildren(
      ...(explorerSelectionDescriptionExpanded || showBenchmarkSelection ? [createExplorerSelectionSummaryCard()] : [])
    );
  }
  elements.explorerContextPanel?.classList.toggle("is-selection-description-expanded", explorerSelectionDescriptionExpanded);
  elements.explorerContextPanel?.classList.toggle("is-benchmark-selection-visible", showBenchmarkSelection);
  elements.explorerSelectionHistory?.replaceChildren(createExplorerSelectionHistoryControls());
}

function setExplorerSelectionDescriptionExpanded(expanded) {
  if (!EXPLORER_SELECTION_DESCRIPTION_ENABLED) expanded = false;
  if (!expanded && !explorerSelectionDescriptionExpanded) return;
  explorerSelectionDescriptionExpanded = expanded;
  explorerDescriptionTableFocusRequested = expanded;
  explorerContributorHighlight = null;
  updateUrlExplorerContextPanel();
  renderExplorerSelectionPane();
  syncExplorerContributorHighlights();
  const button = elements.explorerActiveFilters?.querySelector(".explorer-filter-chip-description .cost-of-risk-filter-chip-toggle");
  const chip = button?.parentElement;
  chip?.classList.toggle("is-open", expanded);
  button?.setAttribute("aria-expanded", String(expanded));
  button?.setAttribute("aria-label", "Show description");
  if (button) button.title = "Show description";
}

// The only parts of the context panel whose content actually depends on
// which row/cell/column is selected - everything else there (template
// list, JST list, geography, evolution frequency, ...) stays exactly the
// same when the selection changes. Used both for the row/cell click fast
// path (see refreshExplorerSelectionChrome) instead of the full
// renderExplorerContextPanel, and again after a full render's table is
// rebuilt so this reads the freshly rendered series instead of the
// previous template's (see getExplorerSelectedPointMetrics).
function refreshExplorerSelectionDependentContextPanel(state) {
  renderExplorerSelectionPane();

  if (explorerContextTopic === "reference-date") {
    renderExplorerReferenceDatePanel(state);
  } else if (explorerContextTopic === "jst-code") {
    renderExplorerJstSelectionPanel(state);
  } else if (explorerContextTopic === "kri-formula") {
    // The formula shown is the selected KRI's own - changes with the
    // selection just like the description panel above.
    renderExplorerKriFormulaPanel(state);
  }
}

function replaceExplorerContextDetail(...nodes) {
  if (!elements.explorerContextDetail) return;
  elements.explorerContextDetail.replaceChildren(...nodes);
}

function renderExplorerJstSelectionPanel(state) {
  const institutionOptions = state?.institutionOptions ?? state?.jstOptions ?? [];
  const dictionary = state?.institutionDictionary ?? {};
  const selectedInstitutionId = state?.selectedInstitutionId ?? state?.selectedJst;
  const article = document.createElement("article");
  article.className = "explorer-context-article explorer-jst-selection-panel";

  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "Institution";

  const list = document.createElement("div");
  list.className = "explorer-jst-selection-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Institution");

  institutionOptions.forEach((institutionId) => {
    const entry = getInstitutionDisplayInfo(dictionary, institutionId);
    const isActive = institutionId === selectedInstitutionId;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "explorer-jst-selection-row";
    row.classList.toggle("has-institution-dictionary", Boolean(entry));
    row.classList.toggle("is-active", isActive);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(isActive));
    row.dataset.explorerJstCode = institutionId;

    const label = document.createElement("span");
    label.className = "explorer-institution-label";
    const identity = document.createElement("span");
    identity.className = "explorer-institution-identity";
    const name = document.createElement("span");
    name.className = "explorer-institution-name";
    name.textContent = entry?.institutionName || institutionId;
    identity.append(name);
    if (entry) {
      const details = document.createElement("span");
      details.className = "explorer-institution-details";
      details.textContent = [entry.consolidationLevel, entry.jstCode].filter(Boolean).join(" — ");
      identity.append(details);
    }
    label.append(identity);
    row.append(label);
    row.addEventListener("click", () => {
      const latestState = getLatestState();
      if (institutionId === (latestState?.selectedInstitutionId ?? latestState?.selectedJst)) return;
      updateSelectedJst(institutionId);
    });
    list.append(row);
  });

  article.append(title, list);
  replaceExplorerContextDetail(article);
}

function getExplorerReferencePanelDates(dates) {
  if (isExplorerXYView()) return [...dates].reverse();
  // Reuse the rendered columns so frequency, history depth and anchor match
  // exactly. Before the table is rendered, apply its same date selection.
  const visibleDates = lastRenderedExplorerTableSeries && !lastRenderedExplorerTableSeries.xy
    ? lastRenderedExplorerTableSeries.dateColumns
    : computeExplorerVisibleDateIndexes(dates).map(index => dates[index]);
  return [...visibleDates].reverse();
}

function renderExplorerReferenceDatePanel(state) {
  const article = document.createElement("article");
  article.className = "explorer-context-article explorer-reference-date-panel";

  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "Reference date";

  const benchmark = buildExplorerBenchmark(state?.selectedJst ? [state.selectedJst] : []);
  const selectedReference = getSelectedExplorerReference(state);
  const valuesByReference = new Map((benchmark.series[0]?.values ?? []).map((point) => [point.label, point.value]));
  const unavailableDates = getExplorerTaxonomyUnavailableReferenceLabels(
    lastRenderedExplorerTableSeries, getSelectedExplorerCodeForActiveAxis()
  );
  const list = document.createElement("div");
  list.className = "explorer-jst-selection-list explorer-reference-date-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Reference date");

  getExplorerReferencePanelDates(benchmark.dates).forEach((reference) => {
    const isActive = reference.label === selectedReference?.label;
    const isUnavailable = unavailableDates.has(reference.label);
    const row = document.createElement("button");
    row.type = "button";
    row.className = "explorer-jst-selection-row explorer-reference-date-row";
    row.classList.toggle("is-active", isActive);
    row.classList.toggle("is-taxonomy-unavailable", isUnavailable);
    row.disabled = isUnavailable;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(isActive));
    if (isUnavailable) {
      row.setAttribute("aria-disabled", "true");
      row.title = "This data point is not defined in the taxonomy applicable to this reference date";
    }

    const label = document.createElement("span");
    label.textContent = getExplorerFullDateColumnLabel(reference);
    const metric = document.createElement("span");
    metric.className = "explorer-reference-date-value";
    const rawValue = valuesByReference.get(reference.label);
    metric.textContent = isUnavailable ? "" : Number.isFinite(rawValue) ? formatBenchmarkValue(rawValue, benchmark) : "—";
    row.append(label, metric);
    row.addEventListener("click", () => {
      selectExplorerReferenceDate(reference.label);
    });
    list.append(row);
  });

  article.append(title, list);
  replaceExplorerContextDetail(article);
}

function selectExplorerReferenceDate(referenceLabel) {
  const context = getActiveExplorerContext();
  if (!referenceLabel || context.selectedReferenceLabel === referenceLabel) return false;
  if (getExplorerTaxonomyUnavailableReferenceLabels(
    lastRenderedExplorerTableSeries, getSelectedExplorerCodeForActiveAxis()
  ).has(referenceLabel)) return false;
  context.selectedReferenceLabel = referenceLabel;
  context.selectedCellColumnIndex = 0;
  saveExplorerScrollPosition();
  const state = getLatestState();
  if (state) {
    // Temporal tables already contain every visible reference date: only
    // the selected column and surrounding chrome need updating. XY values
    // do depend on the date, so rebuild that table directly while deferring
    // the chrome until the fresh series exists. This avoids a global app
    // render and repeated reference-panel benchmark calculations.
    if (isExplorerXYView()) {
      renderExplorer(state, { deferChromeUntilTable: true });
    } else {
      refreshExplorerSelectionOnly(state);
    }
  }
  return true;
}

function selectExplorerBenchmarkReferenceDate(referenceLabel) {
  shouldCenterExplorerReferenceColumn = true;
  const changed = selectExplorerReferenceDate(referenceLabel);
  if (!changed) scheduleExplorerReferenceColumnCentering();
}

function scheduleExplorerReferenceColumnCentering() {
  if (!shouldCenterExplorerReferenceColumn || elements.explorerTableWrap?.hidden) return;
  requestAnimationFrame(() => {
    if (!shouldCenterExplorerReferenceColumn || elements.explorerTableWrap?.hidden) return;
    const context = getActiveExplorerContext();
    const selectedColumnIndex = Math.max(0, Number(context.selectedCellColumnIndex) || 0);
    const selectedHeader = elements.explorerTable.querySelector(`thead th[data-explorer-date-column="${selectedColumnIndex}"]`);
    if (!selectedHeader) return;

    shouldCenterExplorerReferenceColumn = false;
    const viewport = elements.explorerTableWrap.getBoundingClientRect();
    const column = selectedHeader.getBoundingClientRect();
    const isFullyVisible = column.left >= viewport.left && column.right <= viewport.right;
    if (isFullyVisible) return;

    const targetLeft = Math.max(0, Math.min(
      elements.explorerTableWrap.scrollWidth - elements.explorerTableWrap.clientWidth,
      elements.explorerTableWrap.scrollLeft
        + column.left - viewport.left
        + (column.width / 2)
        - (viewport.width / 2)
    ));
    context.scrollByAxis[context.activeAxis] = {
      left: targetLeft,
      top: elements.explorerTableWrap.scrollTop
    };
    elements.explorerTableWrap.scrollTo({ left: targetLeft, behavior: "smooth" });
  });
}

function selectExplorerGeographyLayout(value) {
  if (explorerGeographyLayout === value) return;
  explorerGeographyLayout = value;
  const context = getActiveExplorerContext();
  context.expandedPathsByAxis.z.clear();
  context.defaultExpandedPathsInitializedByAxis.z = false;
  context.treeViewModeByAxis.z = null;
  updateUrlExplorerSelectionParams();
  saveExplorerScrollPosition();
  if (getLatestState()) rerenderApp(getLatestState());
}

function renderExplorerGeographyPanel(state) {
  const article = document.createElement("article");
  article.className = "explorer-context-article explorer-geography-panel";
  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "Geography layout";

  const layoutList = document.createElement("div");
  layoutList.className = "explorer-geography-layout-list";
  EXPLORER_GEOGRAPHY_LAYOUTS.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "explorer-geography-layout-option";
    button.classList.toggle("is-active", option.value === explorerGeographyLayout);
    button.setAttribute("aria-pressed", String(option.value === explorerGeographyLayout));
    const label = document.createElement("span");
    label.textContent = option.label;
    const detail = document.createElement("span");
    detail.textContent = option.description;
    button.append(label, detail);
    button.addEventListener("click", () => selectExplorerGeographyLayout(option.value));
    layoutList.append(button);
  });

  article.append(createExplorerGeographySearchControls(state));
  article.append(title, layoutList);
  replaceExplorerContextDetail(article);
}

function createExplorerGeographySearchControls(state) {
  const fragment = document.createDocumentFragment();
  const countries = getExplorerGeographyCountries(state);
  const selectedCountry = countries.find((country) => country.code === explorerGeographySearch);
  if (selectedCountry && explorerGeographySearchDraft === explorerGeographySearch) {
    explorerGeographySearchDraft = selectedCountry.name;
  }
  const searchControl = document.createElement("div");
  searchControl.className = "explorer-geography-search-control";
  const search = document.createElement("input");
  search.type = "search";
  search.className = "explorer-geography-search";
  search.placeholder = "Search for a country…";
  search.setAttribute("aria-label", "Search for a country by name or ISO code");
  search.autocomplete = "off";
  search.value = explorerGeographySearchDraft;
  const suggestions = document.createElement("div");
  suggestions.className = "explorer-geography-suggestions";
  suggestions.setAttribute("role", "listbox");
  suggestions.hidden = true;
  const renderSuggestions = () => {
    const matches = getExplorerCountrySearchMatches(countries, explorerGeographySearchDraft).slice(0, 8);
    suggestions.replaceChildren();
    matches.forEach((country) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "explorer-geography-suggestion";
      option.setAttribute("role", "option");
      const name = document.createElement("span");
      name.textContent = country.name;
      const code = document.createElement("span");
      code.textContent = country.code;
      option.append(name, code);
      option.addEventListener("mousedown", (event) => event.preventDefault());
      option.addEventListener("click", () => {
        applyExplorerCountrySearch(country);
      });
      suggestions.append(option);
    });
    suggestions.hidden = explorerGeographySearchDraft.trim().length === 0 || matches.length === 0;
  };
  search.addEventListener("input", () => {
    explorerGeographySearchDraft = search.value;
    renderSuggestions();
  });
  search.addEventListener("focus", renderSuggestions);
  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const firstSuggestion = suggestions.querySelector(".explorer-geography-suggestion");
    if (!firstSuggestion) return;
    event.preventDefault();
    firstSuggestion.click();
  });
  search.addEventListener("blur", () => window.setTimeout(() => { suggestions.hidden = true; }, 0));
  searchControl.append(search, suggestions);

  fragment.append(searchControl);
  if (explorerGeographySearch) {
    const badge = document.createElement("span");
    badge.className = "explorer-geography-country-badge";
    const badgeLabel = document.createElement("span");
    badgeLabel.textContent = selectedCountry?.name ?? explorerGeographySearch;
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "explorer-geography-country-badge-clear";
    clear.setAttribute("aria-label", `Clear ${badgeLabel.textContent} country search`);
    clear.title = "Clear country search";
    clear.textContent = "×";
    clear.addEventListener("click", () => applyExplorerCountrySearch(null));
    badge.append(badgeLabel, clear);
    fragment.append(badge);
  }
  return fragment;
}

function getExplorerCountrySearchMatches(countries, query) {
  const normalizedQuery = normalizeExplorerMetadataSearchText(query);
  if (!normalizedQuery) return [];
  return countries.map((country) => {
    const code = normalizeExplorerMetadataSearchText(country.code);
    const name = normalizeExplorerMetadataSearchText(country.name);
    const aliases = normalizeExplorerMetadataSearchText(EXPLORER_COUNTRY_SEARCH_ALIASES.get(country.code) ?? "");
    const terms = `${code} ${name} ${aliases}`;
    let score = 0;
    if (code === normalizedQuery || aliases.split(" ").includes(normalizedQuery)) score = 100;
    else if (name === normalizedQuery) score = 95;
    else if (name.startsWith(normalizedQuery)) score = 80;
    else if (aliases.split(" ").some((term) => term.startsWith(normalizedQuery))) score = 70;
    else if (terms.includes(normalizedQuery)) score = 50;
    return { ...country, score };
  }).filter((country) => country.score > 0)
    .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name, "en"));
}

function applyExplorerCountrySearch(country) {
  if (!country) {
    clearExplorerCountrySearch();
    return;
  }
  const context = getActiveExplorerContext();
  saveExplorerScrollPosition();
  explorerGeographySearch = country.code;
  explorerGeographySearchDraft = country.name;
  context.activeAxis = "z";
  context.selectedZCode = country.code;
  hasInteractedWithExplorerSelection = true;
  shouldRevealExplorerAxisSelection = true;
  updateUrlExplorerSelectionParams();
  if (getLatestState()) rerenderApp(getLatestState());
}

function clearExplorerCountrySearch() {
  if (!explorerGeographySearch && !explorerGeographySearchDraft) return;
  explorerGeographySearch = "";
  explorerGeographySearchDraft = "";
  for (const root of [elements.explorerContextDetail, elements.explorerActiveFilters]) {
    const search = root?.querySelector(".explorer-geography-search");
    if (search) search.value = "";
    const suggestions = root?.querySelector(".explorer-geography-suggestions");
    if (suggestions) suggestions.hidden = true;
    root?.querySelector(".explorer-geography-country-badge")?.remove();
  }
  updateUrlExplorerSelectionParams();
}

function isExplorerGeographyGroupedLayout() {
  return explorerGeographyLayout === "euro-first" || explorerGeographyLayout === "world-regions";
}

function getExplorerGeographyExpandedGroupLabels(context, groups, allGroups = groups) {
  const level = context.treeViewModeByAxis.z;
  if (allGroups.length && !context.defaultExpandedPathsInitializedByAxis.z) {
    if (getExplorerDefaultExpandDepthForAxis("z") > 0) allGroups.forEach(({ label }) =>
      context.expandedPathsByAxis.z.add(normalizeHierarchyPath(label)));
    context.defaultExpandedPathsInitializedByAxis.z = true;
  }
  return new Set(groups.filter(({ label }) => Number.isInteger(level)
    ? level > 1
    : context.expandedPathsByAxis.z.has(normalizeHierarchyPath(label)))
    .map(({ label }) => label));
}

function applyExplorerGeographyPresentation(series, state, orderedCodes, pageGroupLabels) {
  const geographyAxis = getActiveExplorerGeographyAxis();
  if (!geographyAxis || getActiveExplorerAxis() !== geographyAxis) return series;

  const countriesByCode = new Map(getExplorerGeographyCountries(state).map((country) => [country.code, country]));
  const countries = series.rows.map((row) => {
    const code = normalizeAxisCode(row.code, geographyAxis);
    const country = countriesByCode.get(code) ?? { code, name: row.displayDescription || row.description || code };
    return {
      ...country,
      row
    };
  });
  const groups = explorerGeographyLayout === "relevance"
    ? [{ label: "", countries: sortExplorerGeographyCountriesByCodeOrder(countries, orderedCodes) }]
    : groupExplorerCountries(countries);
  const groupedLayout = isExplorerGeographyGroupedLayout();
  const rows = groups.flatMap(({ label, countries: groupedCountries }) => groupedCountries.map((country) => ({
    ...country.row,
    description: groupedLayout ? `${label} > ${country.name}` : country.name,
    displayDescription: country.name,
    hierarchyPath: groupedLayout ? `${label} > ${country.name}` : country.name,
    indentLevel: groupedLayout ? 1 : 0,
    parentPath: groupedLayout ? label : ""
  })));
  return {
    ...series,
    rows,
    geographyGroupLabels: groupedLayout ? pageGroupLabels ?? [] : []
  };
}

function addExplorerGeographyGroupRows(series, state, template) {
  const labels = series.geographyGroupLabels;
  if (!labels?.length) return series;
  const rowsByGroup = new Map(labels.map((label) => [label, []]));
  const otherRows = [];
  series.rows.forEach((row) => {
    const groupRows = rowsByGroup.get(row.parentPath);
    if (groupRows) groupRows.push(row);
    else otherRows.push(row);
  });
  const emptyValues = series.dateColumns.map((column) => ({
    date: column.date, label: column.label, value: null
  }));
  const rows = labels.flatMap((label) => [
    createVirtualExplorerRow(label, label, 0, emptyValues),
    ...rowsByGroup.get(label)
  ]);
  return {
    ...series,
    rows: [...rows, ...otherRows],
    mainTaxonomyFramework: series.mainTaxonomyFramework
      || state.selectedTaxonomiesByTemplate?.[template?.tableId] || ""
  };
}

function sortExplorerGeographyCountriesByCodeOrder(countries, orderedCodes = []) {
  const positionByCode = new Map(orderedCodes.map((code, index) => [code, index]));
  return [...countries].sort((left, right) =>
    (positionByCode.get(left.code) ?? Infinity) - (positionByCode.get(right.code) ?? Infinity));
}

function compareExplorerNamedValues(left, right, values, direction) {
  const a = values.get(left.code);
  const b = values.get(right.code);
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : left.name.localeCompare(right.name, "en");
  if (!Number.isFinite(b)) return -1;
  return (direction === "ascending" ? a - b : b - a) || left.name.localeCompare(right.name, "en");
}

function getExplorerCountryDateSort(state) {
  if (!state || !explorerDateColumnSort?.dateLabel ||
    !explorerDateColumnSort.key.startsWith(`${getExplorerDateSortScope("countries")}:`)) return null;
  const context = getActiveExplorerContext();
  return {
    direction: explorerDateColumnSort.direction,
    values: getExplorerGeographyLatestValues(state, {
      tableId: getActiveExplorerTemplate()?.tableId,
      selectedXCode: context.selectedXCode,
      selectedYCode: context.selectedYCode,
      referenceLabel: explorerDateColumnSort.dateLabel
    })
  };
}

function getExplorerGeographyMatchingCodesInOrder(state, template, context) {
  let countries = getExplorerGeographyCountries(state);

  const searchResults = getExplorerAdvancedSearchResults(state);
  if (searchResults.hasQuery) {
    const templateResult = searchResults.byTemplate.get(template.id);
    if (!templateResult) return [];
    if (templateResult.restrictedAxis === "z") {
      countries = countries.filter((country) => templateResult.matchesByAxis.z.has(country.code));
    }
  }
  const dateSort = getExplorerCountryDateSort(state);
  if (dateSort) {
    if (explorerGeographyLayout === "relevance") {
      return [...countries].sort((left, right) => compareExplorerNamedValues(
        left, right, dateSort.values, dateSort.direction)).map((country) => country.code);
    }
    return groupExplorerCountries(countries).flatMap((group) => group.countries.map((country) => country.code));
  }
  if (explorerGeographyLayout === "relevance") {
    const latestValues = getExplorerGeographyLatestValues(state, {
      tableId: template.tableId,
      selectedXCode: context.selectedXCode,
      selectedYCode: context.selectedYCode
    });
    countries.sort((left, right) => {
      const leftValue = latestValues.get(left.code);
      const rightValue = latestValues.get(right.code);
      if (leftValue === undefined && rightValue !== undefined) return 1;
      if (rightValue === undefined && leftValue !== undefined) return -1;
      return (rightValue ?? 0) - (leftValue ?? 0) || left.name.localeCompare(right.name, "en");
    });
    return countries.map((country) => country.code);
  }
  return groupExplorerCountries(countries)
    .flatMap((group) => group.countries.map((country) => country.code));
}

function getExplorerGeographyCountries(state) {
  const tableId = getActiveExplorerTemplate()?.tableId;
  const axis = getActiveExplorerGeographyAxis();
  if (!tableId || !axis) return [];
  const codes = getExplorerAxisOptions(state, tableId)[axis]?.codes ?? [];
  const descriptions = new Map((state?.explorerPoints ?? [])
    .filter((point) => point.tableId === tableId && point.coordinate === `${axis}_axis_rc_code`)
    .map((point) => [normalizeAxisCode(point.code, axis), point.description]));
  return codes.map((code) => {
    const normalizedCode = normalizeAxisCode(code, axis);
    let displayName = "";
    try {
      displayName = REGION_DISPLAY_NAMES?.of(normalizedCode) ?? "";
    } catch {
      displayName = "";
    }
    return {
      code: normalizedCode,
      name: displayName && displayName !== normalizedCode
        ? displayName
        : descriptions.get(normalizedCode) || normalizedCode
    };
  });
}

function groupExplorerCountries(countries) {
  const dateSort = getExplorerCountryDateSort(getLatestState());
  const alphabetic = (values) => [...values].sort((left, right) => dateSort
    ? compareExplorerNamedValues(left, right, dateSort.values, dateSort.direction)
    : left.name.localeCompare(right.name, "en", { sensitivity: "base" }));
  if (explorerGeographyLayout === "alphabetical") {
    return [{ label: "", countries: alphabetic(countries) }];
  }
  const definitions = explorerGeographyLayout === "world-regions"
    ? [
        ["Europe", (code) => EUROPE_CODES.has(code)],
        ["Middle East", (code) => MIDDLE_EAST_CODES.has(code)],
        ["Africa", (code) => AFRICA_CODES.has(code)],
        ["Americas", (code) => AMERICAS_CODES.has(code)],
        ["Asia-Pacific", () => true]
      ]
    : [
        ["Euro area", (code) => EURO_AREA_CODES.has(code)],
        ["European Union outside the euro area", (code) => EU_CODES.has(code)],
        ["Other European countries", (code) => EUROPE_CODES.has(code)],
        ["Rest of the world", () => true]
      ];
  const remaining = new Set(countries);
  return definitions.map(([label, matches]) => {
    const matchesForGroup = alphabetic([...remaining].filter((country) => matches(country.code)));
    matchesForGroup.forEach((country) => remaining.delete(country));
    return { countries: matchesForGroup, label };
  }).filter((group) => group.countries.length > 0);
}

function selectExplorerDisplayMode(value, frequency = null) {
  const displayChanged = explorerGlobalDisplayMode !== value;
  const frequencyChanged = frequency !== null && explorerGlobalEvolutionFrequency !== frequency;
  if (!displayChanged && !frequencyChanged) return;
  explorerGlobalDisplayMode = value;
  if (frequencyChanged) explorerGlobalEvolutionFrequency = frequency;
  updateUrlExplorerSelectionParams();
  const context = getActiveExplorerContext();
  if (displayChanged) context.selectedCellColumnIndex = 0;
  saveExplorerScrollPosition();
  if (getLatestState()) rerenderApp(getLatestState());
}

function renderExplorerDisplayModePanel() {
  const article = document.createElement("article");
  article.className = "explorer-context-article explorer-display-mode-panel";
  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "Table display";
  const list = document.createElement("div");
  list.className = "explorer-jst-selection-list explorer-display-mode-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Table display");

  EXPLORER_DISPLAY_OPTIONS.forEach((option) => {
    const isActive = option.value === explorerGlobalDisplayMode;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "explorer-jst-selection-row explorer-display-mode-row";
    row.classList.toggle("is-active", isActive);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(isActive));
    const label = document.createElement("span");
    label.textContent = option.label;
    const detail = document.createElement("span");
    detail.textContent = option.description;
    row.append(label, detail);
    row.addEventListener("click", () => selectExplorerDisplayMode(option.value));
    list.append(row);
  });

  article.append(title, list);
  if (!isExplorerXYView()) {
    article.append(createExplorerHistoryDepthControl(), createExplorerEvolutionFrequencyControl());
  }
  replaceExplorerContextDetail(article);
}

// The unit of "history depth" tracks whatever period the evolution
// frequency currently walks (see getExplorerEvolutionStep) - months for
// Monthly, quarters for Quarterly, and so on - instead of a fixed
// calendar-year window that didn't mean the same thing across tables.
function getExplorerHistoryUnitLabel(count) {
  const singular = {
    annual: "year",
    monthly: "month",
    quarterly: "quarter",
    semiannual: "semester"
  }[getActiveExplorerEvolutionOption().value] ?? "period";
  return count === 1 ? singular : `${singular}s`;
}

function getExplorerActiveDateColumns() {
  const state = getLatestState();
  const template = getActiveExplorerTemplate();
  return getExplorerTemplateReferenceDates(state, template?.tableId);
}

function createExplorerHistoryDepthControl() {
  const dateColumns = getExplorerActiveDateColumns();
  const step = getExplorerEvolutionStep(dateColumns);
  const requestedAnchorIndex = dateColumns.findIndex((column) => column.label === explorerAnchorReferenceLabel);
  const anchorIndex = requestedAnchorIndex >= 0 ? requestedAnchorIndex : dateColumns.length - 1;

  let maximumPeriods = 0;
  for (let index = anchorIndex - step; index >= 0; index -= step) maximumPeriods += 1;
  explorerGlobalHistoryPeriods = Math.min(explorerGlobalHistoryPeriods, maximumPeriods);

  const section = document.createElement("section");
  section.className = "explorer-history-depth-control";
  const heading = document.createElement("div");
  heading.className = "explorer-history-depth-heading";
  const label = document.createElement("span");
  label.textContent = "History depth";
  const value = document.createElement("span");
  value.className = "explorer-history-depth-value";
  const updateValue = (periods) => {
    value.textContent = periods === 0
      ? "Latest period only"
      : `Latest + ${periods} prior ${getExplorerHistoryUnitLabel(periods)}`;
  };
  updateValue(explorerGlobalHistoryPeriods);
  heading.append(label, value);

  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = String(maximumPeriods);
  input.step = "1";
  input.value = String(explorerGlobalHistoryPeriods);
  input.disabled = maximumPeriods === 0;
  input.setAttribute("aria-label", `History depth in prior ${getExplorerHistoryUnitLabel(2)}`);
  input.addEventListener("input", () => updateValue(Number(input.value)));
  input.addEventListener("change", () => {
    explorerGlobalHistoryPeriods = Number(input.value);
    saveExplorerScrollPosition();
    if (getLatestState()) rerenderApp(getLatestState());
  });

  const hint = document.createElement("p");
  hint.textContent = "Limits the table only. The benchmark always uses the full available history.";
  section.append(heading, input, hint);
  return section;
}

function createExplorerEvolutionFrequencyControl() {
  const section = document.createElement("section");
  section.className = "explorer-history-depth-control explorer-evolution-frequency-control";
  const heading = document.createElement("div");
  heading.className = "explorer-history-depth-heading";
  const label = document.createElement("span");
  label.textContent = "Evolution frequency";
  const value = document.createElement("span");
  value.className = "explorer-history-depth-value";
  const activeIndex = Math.max(0, EXPLORER_EVOLUTION_OPTIONS.findIndex((option) => (
    option.value === explorerGlobalEvolutionFrequency
  )));
  const updateValue = (index) => {
    value.textContent = EXPLORER_EVOLUTION_OPTIONS[index]?.label ?? EXPLORER_EVOLUTION_OPTIONS[0].label;
  };
  updateValue(activeIndex);
  heading.append(label, value);

  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = String(EXPLORER_EVOLUTION_OPTIONS.length - 1);
  input.step = "1";
  input.value = String(activeIndex);
  input.setAttribute("aria-label", "Evolution frequency");
  input.addEventListener("input", () => updateValue(Number(input.value)));
  input.addEventListener("change", () => {
    const option = EXPLORER_EVOLUTION_OPTIONS[Number(input.value)];
    if (!option || explorerGlobalEvolutionFrequency === option.value) return;
    explorerGlobalEvolutionFrequency = option.value;
    saveExplorerScrollPosition();
    if (getLatestState()) rerenderApp(getLatestState());
  });

  const ticks = document.createElement("div");
  ticks.className = "explorer-evolution-frequency-ticks";
  EXPLORER_EVOLUTION_OPTIONS.forEach((option) => {
    const tick = document.createElement("span");
    tick.textContent = option.label;
    ticks.append(tick);
  });
  section.append(heading, input, ticks);
  return section;
}

function selectExplorerBenchmarkMode(value) {
  const state = getLatestState();
  const activeMode = state?.peerDisplayMode === "anonymised" ? "anonymised" : "explicit";
  if (activeMode === value) return;
  hasInteractedWithExplorerSelection = true;
  saveExplorerScrollPosition();
  updatePeerDisplayMode(value);
}

function renderExplorerBenchmarkModePanel() {
  const article = document.createElement("article");
  article.className = "explorer-context-article explorer-benchmark-mode-panel";
  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "Benchmark display";
  const list = document.createElement("div");
  list.className = "explorer-jst-selection-list explorer-benchmark-mode-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Benchmark display");
  const activeMode = getLatestState()?.peerDisplayMode === "anonymised" ? "anonymised" : "explicit";
  EXPLORER_BENCHMARK_MODE_OPTIONS.forEach((option) => {
    const isActive = activeMode === option.value;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "explorer-jst-selection-row explorer-benchmark-mode-row";
    row.classList.toggle("is-active", isActive);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(isActive));
    const label = document.createElement("span");
    label.textContent = option.label;
    const detail = document.createElement("span");
    detail.textContent = option.detail;
    row.append(label, detail);
    row.addEventListener("click", () => selectExplorerBenchmarkMode(option.value));
    list.append(row);
  });
  article.append(title, list);
  replaceExplorerContextDetail(article);
}

function renderExplorerPeerSelectionPanel(state) {
  const jstOptions = state?.jstOptions ?? [];
  const selectedPeers = new Set((state?.peerJstCodes ?? jstOptions) ?? []);
  const selectedCount = jstOptions.filter((jstCode) => selectedPeers.has(jstCode)).length;

  const article = document.createElement("article");
  article.className = "explorer-context-article cost-of-risk-peer-selection-panel";

  const eyebrow = document.createElement("div");
  eyebrow.className = "explorer-context-eyebrow";
  eyebrow.textContent = "Benchmark peers";

  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "Peers";

  const lead = document.createElement("p");
  lead.className = "explorer-context-lead";
  lead.textContent = jstOptions.length > 0
    ? `${selectedCount} of ${jstOptions.length} institutions selected for benchmark views. Changes are applied immediately.`
    : "Load a dataset to choose the institutions included in benchmark views.";

  article.append(eyebrow, title, lead);

  if (jstOptions.length > 0) {
    article.append(renderExplorerPeerDisplayControl(state));

    const actions = document.createElement("div");
    actions.className = "cost-of-risk-peer-selection-actions";
    actions.append(
      createExplorerPeerSelectionButton("Select all", () => updateExplorerPeerSelection(jstOptions)),
      createExplorerPeerSelectionButton("Deselect all", () => updateExplorerPeerSelection([]))
    );

    const list = document.createElement("div");
    list.className = "cost-of-risk-peer-selection-list";
    jstOptions.forEach((jstCode) => {
      const row = document.createElement("label");
      row.className = "cost-of-risk-peer-selection-row";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = jstCode;
      checkbox.checked = selectedPeers.has(jstCode);
      checkbox.addEventListener("change", (event) => {
        const nextPeers = new Set(selectedPeers);
        if (event.target.checked) {
          nextPeers.add(jstCode);
        } else {
          nextPeers.delete(jstCode);
        }
        updateExplorerPeerSelection([...nextPeers]);
      });

      const label = document.createElement("span");
      label.textContent = jstCode;
      row.append(checkbox, label);
      list.append(row);
    });

    article.append(actions, list);
  }

  article.append(createExplorerContextItem("How it is used", [
    "The selected institution always remains visible in benchmark charts.",
    "The peers selected here define the comparison population for explicit peer curves and anonymized percentile distributions.",
    "Leaving no peer selected means the benchmark population is empty until peers are selected again."
  ].join("\n")));

  const hint = document.createElement("p");
  hint.className = "explorer-context-hint";
  hint.textContent = "Use Select all or individual checkboxes to adjust the peer set; charts refresh as soon as the selection changes.";
  article.append(hint);

  replaceExplorerContextDetail(article);
}

function renderExplorerPeerDisplayControl(state) {
  const activeMode = state?.peerDisplayMode === "anonymised" ? "anonymised" : "explicit";
  const block = document.createElement("section");
  block.className = "cost-of-risk-peer-display-panel";

  const label = document.createElement("div");
  label.className = "cost-of-risk-peer-display-label";
  label.textContent = "Display";

  const group = document.createElement("div");
  group.className = "cost-of-risk-peer-display-group";
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", "Peer display mode");
  group.append(
    createExplorerPeerDisplayOption("Explicit", "explicit", activeMode),
    createExplorerPeerDisplayOption("Anonymized", "anonymised", activeMode)
  );

  block.append(label, group);
  return block;
}

function createExplorerPeerDisplayOption(label, mode, activeMode) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cost-of-risk-peer-display-option";
  button.classList.toggle("is-active", mode === activeMode);
  button.dataset.peerDisplayMode = mode;
  button.setAttribute("role", "radio");
  button.setAttribute("aria-checked", String(mode === activeMode));
  button.textContent = label;
  button.addEventListener("click", () => updateExplorerPeerDisplayMode(mode));
  return button;
}

function updateExplorerPeerDisplayMode(peerDisplayMode) {
  const update = explorerPeerSelectionActions?.updatePeerDisplayMode ?? updatePeerDisplayMode;
  update?.(peerDisplayMode);
}

function createExplorerPeerSelectionButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cost-of-risk-peer-selection-button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function updateExplorerPeerSelection(peerJstCodes) {
  if (!explorerPeerSelectionActions?.updatePeerJstCodes) return;
  explorerPeerSelectionActions.updatePeerJstCodes(peerJstCodes);
}

function createExplorerReturnButton(target) {
  const button = document.createElement("button");
  button.className = "explorer-context-back";
  button.type = "button";
  button.textContent = `Back to ${target.label || "previous module"}`;
  button.addEventListener("click", () => {
    const moduleName = target.module;
    explorerReturnTarget = null;
    if (moduleName) setActiveModule(moduleName);
  });
  return button;
}

function createExplorerCellRangeContext(range, selectedUnit) {
  const section = document.createElement("section");
  section.className = "explorer-context-item explorer-context-range";

  const title = document.createElement("h3");
  title.textContent = "Quick sum";

  const value = document.createElement("p");
  value.className = "explorer-context-range-value";
  value.textContent = formatExplorerCellRangeValue(range, selectedUnit);

  const detail = document.createElement("p");
  const rangeLabel = getExplorerCellRangeLabel(range);
  const rangeCountLabel = range.rangeCount > 1 ? ` across ${range.rangeCount} ranges` : "";
  detail.textContent = `${range.count} selected values${rangeCountLabel}${rangeLabel ? ` - ${rangeLabel}` : ""}.`;

  section.append(title, value, detail);
  return section;
}

function formatExplorerCellRangeValue(range, selectedUnit) {
  if (range.kind === "ratio") return formatContributionPercentValue(range.sum);

  return formatMetricValue(range.sum, selectedUnit, range.kind === "unit" ? "Unit" : "");
}

function getExplorerCellRangeLabel(range) {
  if (range.orientation === "multiple") return "";

  return range.orientation === "row"
    ? [range.startDate, range.endDate].filter(Boolean).join(" to ")
    : [range.startLabel, range.endLabel].filter(Boolean).join(" to ");
}

function createExplorerContextItem(label, value) {
  const item = document.createElement("section");
  item.className = "explorer-context-item";

  const heading = document.createElement("h3");
  heading.textContent = label;

  const body = document.createElement("p");
  body.textContent = value;
  body.title = value;

  item.append(heading, body);
  return item;
}

// A row's full hierarchy path can run to several hundred characters (every
// ancestor level joined together) - truncating the middle keeps the code
// and the start of the path (usually a generic top-level label repeated
// across many rows) while preserving the tail, which carries the actual
// specific detail for this exact row. The full text is still available on
// hover (see the .title assignment at the call site).
const EXPLORER_SUMMARY_TEXT_MAX_LENGTH = 130;
const EXPLORER_SUMMARY_TEXT_PREFIX_LENGTH = 30;

function truncateExplorerSummaryText(text) {
  if (text.length <= EXPLORER_SUMMARY_TEXT_MAX_LENGTH) return text;

  const suffixLength = EXPLORER_SUMMARY_TEXT_MAX_LENGTH - EXPLORER_SUMMARY_TEXT_PREFIX_LENGTH - 3;
  return `${text.slice(0, EXPLORER_SUMMARY_TEXT_PREFIX_LENGTH)}...${text.slice(-suffixLength)}`;
}

// Mirrors the size/shape of Credit Risk's small selected-data card. Benchmark
// display is controlled exclusively from the filter row; this permanent pane
// now retains only the action tied directly to the selected hierarchy node.
function createExplorerSelectionSummaryCard() {
  const captions = getExplorerAxisCaptions();
  const selectedReference = getSelectedExplorerReference();
  const pane = document.createElement("div");
  pane.className = "explorer-selection-summary-pane";

  const description = document.createElement("div");
  description.className = "explorer-selection-summary-description";

  const lines = [
    ["Row", captions.y],
    ["Column", captions.x],
    ["Tab", captions.z]
  ].filter(([, value]) => value);

  if (lines.length === 0) {
    description.textContent = "Select a cell in the table to see its details here.";
    pane.append(description);
    return pane;
  }
  if (EXPLORER_SELECTION_DESCRIPTION_ENABLED) {
    pane.classList.toggle("is-description-expanded", explorerSelectionDescriptionExpanded);
  }

  // The headline leads with the figure itself - what the card exists to
  // show - before the Row/Column/Tab detail underneath it, instead of
  // burying "Value"/"Reference date" as two more same-weight lines at the
  // very bottom.
  description.append(createExplorerSelectionHeadline(getExplorerSelectedPointMetrics(), selectedReference));

  lines.forEach(([label, value]) => {
    const line = document.createElement("p");
    line.className = "explorer-selection-summary-line";
    const strong = document.createElement("span");
    strong.className = "explorer-selection-summary-label";
    strong.textContent = `${label}: `;
    const content = document.createElement("span");
    content.className = "explorer-selection-summary-content";
    content.textContent = truncateExplorerSummaryText(value);
    content.title = value;
    line.append(strong, content);
    description.append(line);
  });

  if (!EXPLORER_SELECTION_DESCRIPTION_ENABLED) {
    pane.append(description);
    return pane;
  }

  const expandedDescription = document.createElement("div");
  expandedDescription.id = "explorer-selection-description";
  expandedDescription.className = "explorer-selection-summary-expanded-description";
  expandedDescription.setAttribute("aria-hidden", String(!explorerSelectionDescriptionExpanded));
  if (explorerSelectionDescriptionExpanded) expandedDescription.append(createExplorerDescriptionContent());
  pane.append(description, expandedDescription);
  return pane;
}

function createExplorerTaxonomyStatus() {
  if (!isExplorerXYView()) return null;
  const state = getLatestState();
  const activeTemplate = getActiveExplorerTemplate();
  const tableId = activeTemplate?.tableId ?? activeTemplate?.id ?? "";
  const selected = state?.selectedTaxonomiesByTemplate?.[tableId] ?? "";
  if (!selected) return null;

  const status = document.createElement("span");
  status.className = "explorer-xy-taxonomy-status";
  status.textContent = `DPM 2.0 · Framework ${selected}`;
  status.setAttribute("aria-label", `DPM 2.0 taxonomy, framework ${selected}`);
  return status;
}

function createExplorerSelectionHeadline(metrics, selectedReference) {
  const headline = document.createElement("p");
  headline.className = "explorer-selection-summary-headline";

  const label = document.createElement("span");
  label.className = "explorer-selection-summary-headline-label";
  label.textContent = "Selected value : ";
  headline.append(label);

  const valueText = document.createElement("span");
  valueText.className = "explorer-selection-summary-headline-value";
  const value = metrics && Number.isFinite(metrics.currentValue)
    ? formatMetricValue(metrics.currentValue, metrics.selectedUnit, metrics.format)
    : "-";
  const referenceLabel = selectedReference ? getExplorerFullDateColumnLabel(selectedReference) : "";
  valueText.textContent = referenceLabel ? `${value} as of ${referenceLabel}` : value;
  headline.append(valueText);

  return headline;
}

// Reuses the series already computed for the currently rendered table
// (lastRenderedExplorerTableSeries - see renderExplorerTable) instead of
// calling buildExplorerAxisSeries again: this used to redo the exact same
// per-row, per-date-column computation as the full table render just to
// read one row's values, on every single row/cell click.
function getExplorerSelectedPointMetrics() {
  const state = getLatestState();
  if (explorerInstitutionTableVisible && state?.selectedJst) {
    const reference = getSelectedExplorerReference(state);
    const benchmark = buildExplorerBenchmark([state.selectedJst], { onlyDateLabel: reference?.label ?? "" });
    return {
      currentValue: benchmark.series[0]?.values[0]?.value ?? null,
      format: benchmark.isContribution ? "percentage" : benchmark.format,
      changes: [], parentLabel: "", parentShare: null, parentValue: null,
      selectedUnit: state.selectedUnit
    };
  }
  const selectedCode = getSelectedExplorerCodeForActiveAxis();
  if (!state || !selectedCode || !lastRenderedExplorerTableSeries) return null;

  const rows = lastRenderedExplorerTableSeries.rows.map(normalizeExplorerSeriesRow);
  const selectedReference = getSelectedExplorerReference(state);
  if (lastRenderedExplorerTableSeries.xy) {
    const oppositeCode = getActiveExplorerContext()[lastRenderedExplorerTableSeries.columnAxis === "x" ? "selectedXCode" : "selectedYCode"];
    const index = lastRenderedExplorerTableSeries.dateColumns.findIndex((column) => column.code === oppositeCode);
    const row = rows.find((item) => item.code === selectedCode && !item.values[index]?.isTaxonomyUnavailable)
      ?? rows.find((item) => item.code === selectedCode);
    const point = row?.values[index];
    return { currentValue: point?.value ?? null, format: point?.format || "", changes: [],
      parentLabel: "", parentShare: null, parentValue: null, selectedUnit: state.selectedUnit };
  }
  const currentIndex = lastRenderedExplorerTableSeries.dateColumns.findIndex((column) => column.label === selectedReference?.label);
  const row = rows.find((item) => item.code === selectedCode && !item.values[currentIndex]?.isTaxonomyUnavailable)
    ?? rows.find((item) => item.code === selectedCode);
  if (!row || currentIndex < 0) return null;

  const currentValue = row.values[currentIndex]?.value ?? null;
  const changes = [
    { label: "Quarter-on-quarter", offset: 1 },
    { label: "Six-month change", offset: 2 },
    { label: "Year-on-year", offset: 4 }
  ].map(({ label, offset }) => {
    const previousValue = currentIndex >= offset ? row.values[currentIndex - offset]?.value ?? null : null;
    const absolute = Number.isFinite(currentValue) && Number.isFinite(previousValue)
      ? currentValue - previousValue
      : null;
    const relative = Number.isFinite(absolute) && previousValue !== 0
      ? absolute / Math.abs(previousValue)
      : null;
    return { absolute, label, previousValue, relative };
  });
  const parentPath = normalizeHierarchyPath(row.parentPath);
  const parentRow = parentPath
    ? rows.find((item) => normalizeHierarchyPath(item.hierarchyPath) === parentPath)
    : null;
  const parentValue = parentRow?.values?.[currentIndex]?.value ?? null;
  const parentShare = Number.isFinite(currentValue) && Number.isFinite(parentValue) && parentValue !== 0
    ? currentValue / Math.abs(parentValue)
    : null;
  return {
    changes,
    currentValue,
    format: row.format,
    parentLabel: parentRow?.description ?? "",
    parentShare,
    parentValue,
    selectedUnit: state.selectedUnit
  };
}

function getExplorerDescriptionChildren(state, template, axis, selectedReference) {
  const selectedCode = getSelectedExplorerCodeForActiveAxis();
  if (!selectedCode || !["x", "y", "z"].includes(axis)) return [];
  const tableId = template.tableId;
  const normalizeCode = (code) => normalizeAxisCode(code, axis, tableId);
  const findChildren = (points, dateIndex = -1) => {
    const parent = points.find((point) => normalizeCode(point.code) === normalizeCode(selectedCode)
      && (dateIndex < 0 || !point.values?.[dateIndex]?.isTaxonomyUnavailable));
    if (!parent) return [];
    const parentPath = normalizeHierarchyPath(parent.hierarchyPath);
    if (!parentPath) return [];
    const seen = new Set();
    return points.filter((point) => {
      const code = normalizeCode(point.code);
      if (!code || point.isVirtual || seen.has(code)
        || normalizeHierarchyPath(point.parentPath) !== parentPath
        || (dateIndex >= 0 && point.values?.[dateIndex]?.isTaxonomyUnavailable)) return false;
      seen.add(code);
      return true;
    }).map((point) => ({
      code: normalizeCode(point.code),
      label: splitHierarchyPath(point.displayDescription || point.description || point.code).at(-1) || point.code,
      path: normalizeHierarchyPath(point.hierarchyPath),
      format: point.format || ""
    }));
  };
  const rendered = lastRenderedExplorerTableSeries;
  if (rendered && !rendered.xy) {
    const dateIndex = rendered.dateColumns.findIndex((date) => date.label === selectedReference.label);
    if (dateIndex >= 0) {
      const children = findChildren(rendered.rows.map(normalizeExplorerSeriesRow), dateIndex);
      if (children.length) return children;
    }
  }
  const framework = getTaxonomyFrameworkForDate(state, tableId, selectedReference.date);
  const frameworkPoints = getTaxonomyDataForTemplateFramework(state, tableId, framework)?.explorerPoints ?? [];
  const coordinate = `${axis}_axis_rc_code`;
  const taxonomyChildren = findChildren(frameworkPoints.filter((point) => point.tableId === tableId
    && point.coordinate === coordinate));
  return taxonomyChildren.length ? taxonomyChildren
    : findChildren(getExplorerAxisPointsConfig(state, tableId, axis, template.id));
}

function getExplorerQuarterlyChildMovements(state, template, axis, selections, selectedReference, previous, children) {
  const indexes = getCompleteAxisColumnIndexes(state.columns ?? []);
  const previousDate = getExplorerTemplateReferenceDates(state, template.tableId)
    .find((date) => date.label === previous.label);
  if (!indexes || !previousDate || !children.length) return [];
  const values = new Map(children.map((child) => [child.code, {
    ...child, current: 0, previous: 0, currentCount: 0, previousCount: 0
  }]));
  const requireBlankZ = explorerTableHasCurrencyZAxis(state, template.tableId);
  const axisColumns = {
    x: indexes.xAxisRcCode,
    y: indexes.yAxisRcCode,
    z: indexes.zAxisRcCode
  };
  for (const row of getExplorerRowsForTemplate(state, template.tableId)) {
    if (row[indexes.jstCode] !== state.selectedJst) continue;
    if (["x", "y", "z"].some((candidate) => {
      if (candidate === axis) return false;
      const selected = selections[`selected${candidate.toUpperCase()}Code`];
      const code = normalizeAxisCode(row[axisColumns[candidate]], candidate, template.tableId);
      return selected ? code !== selected : candidate === "z" && requireBlankZ && code !== "";
    })) continue;
    const code = normalizeAxisCode(row[axisColumns[axis]], axis, template.tableId);
    const child = values.get(code);
    if (!child) continue;
    for (const [key, date] of [["current", selectedReference], ["previous", previousDate]]) {
      const raw = String(row[date.index] ?? "").trim();
      if (!raw) continue;
      const value = parseNumericValue(raw, NaN);
      if (!Number.isFinite(value)) continue;
      child[key] += value;
      child[`${key}Count`]++;
    }
  }
  return [...values.values()].map((child) => ({
    ...child,
    current: child.currentCount ? child.current : null,
    previous: child.previousCount ? child.previous : null
  }));
}

function createExplorerDescriptionContent() {
  const article = document.createElement("article");
  article.className = "explorer-context-article explorer-description-panel";

  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "Evolution";
  article.append(title);

  const state = getLatestState();
  const template = getActiveExplorerTemplate();
  const context = getActiveExplorerContext();
  const selectedReference = getSelectedExplorerReference(state);
  if (!state || !template || !selectedReference) {
    const empty = document.createElement("p");
    empty.className = "explorer-description-empty";
    empty.textContent = "Select a reported value to see its history.";
    article.append(empty);
    return article;
  }

  const selections = getCompleteExplorerSelectionsForBenchmark(context, context.activeAxis);
  const denominator = getExplorerBenchmarkContributionContext(context, context.activeAxis);
  const history = buildExplorerSelectionHistory(state, {
    tableId: template.tableId,
    institutionId: state.selectedJst,
    selections,
    denominator,
    format: getBenchmarkValueFormat(state, template.tableId, context)
  });
  const insights = analyzeExplorerSelectionHistory(history, selectedReference.label, getActiveExplorerEvolutionOption().months);
  const formatValue = (value) => formatMetricValue(value, state.selectedUnit, history.format);
  if (!insights.chartPoints.length) {
    const empty = document.createElement("p");
    empty.className = "explorer-description-empty";
    empty.textContent = "No historical observations are available for this selection.";
    article.append(empty);
    return article;
  }

  article.append(createExplorerSelectionHistoryChart(insights.chartPoints, formatValue, {
    selectedLabel: selectedReference.label,
    comparisons: insights.chartComparisons,
    formatChange: (change) => formatExplorerHistoryChange(change, history.format, state.selectedUnit)
  }));
  const current = history.points[insights.currentIndex];
  article.append(createExplorerQuarterlyDescription({
    state, template, context, selectedReference, selections, denominator, history, insights, current
  }));
  if (current?.status !== "valid") {
    const note = document.createElement("p");
    note.className = "explorer-description-empty";
    note.textContent = current?.status === "code-unavailable"
      ? "This code does not exist at the selected date."
      : "No value was reported for the selected date.";
    article.append(note);
  }

  if (insights.direction) article.append(createExplorerDescriptionObservation(insights.direction));
  if (insights.unusual) {
    article.append(createExplorerDescriptionObservation(
      `Unusually large move compared with ${insights.unusual.comparisonCount} earlier changes.`,
      true
    ));
  }
  const unavailableCount = insights.chartPoints.filter((point) => point.status === "code-unavailable").length;
  const missingCount = insights.chartPoints.filter((point) => point.status === "missing").length;
  if (unavailableCount || missingCount) {
    const note = document.createElement("p");
    note.className = "explorer-description-data-note";
    note.textContent = [
      unavailableCount ? `${unavailableCount} date${unavailableCount === 1 ? "" : "s"} before this code existed` : "",
      missingCount ? `${missingCount} date${missingCount === 1 ? "" : "s"} without a reported value` : ""
    ].filter(Boolean).join(" · ");
    article.append(note);
  }

  const metrics = getExplorerSelectedPointMetrics();
  if (Number.isFinite(metrics?.parentShare) && metrics.parentLabel) {
    const parent = document.createElement("p");
    parent.className = "explorer-description-parent";
    const share = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(metrics.parentShare * 100);
    parent.textContent = `The selected figure represents ${share} % of its parent, ${metrics.parentLabel}.`;
    article.append(parent);
  }

  return article;
}

function formatExplorerRelativeMovement(relative) {
  const sign = relative > 0 ? "+" : relative < 0 ? "−" : "";
  const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 })
    .format(Math.abs(relative) * 100);
  return `${sign}${number} %`;
}

function formatExplorerContributionPoints(points) {
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 })
    .format(Math.abs(points));
  return `${sign}${number} pp`;
}

function getExplorerContributorHighlightKey() {
  const state = getLatestState();
  const context = getActiveExplorerContext();
  const axis = context.activeAxis;
  const denominator = getExplorerBenchmarkContributionContext(context, axis);
  return JSON.stringify([
    state?.activeDatasetId || state?.fileName || "", state?.selectedJst || "",
    getActiveExplorerTemplate()?.id || "", axis, getSelectedExplorerCodeForActiveAxis(),
    context.selectedXCode, context.selectedYCode, context.selectedZCode,
    getSelectedExplorerReference(state)?.label || "",
    denominator?.tableId || "", denominator?.selections || null
  ]);
}

function applyExplorerDescriptionTableFocus(table, row, current, previous) {
  if (!row || !current) return;
  row.classList.add("is-contributor-focus-row");
  current.classList.add("is-contributor-value-highlight");
  previous?.classList.add("is-contributor-value-highlight");
  const focusedDates = new Set([current, previous].filter(Boolean)
    .map((cell) => cell.dataset.explorerCellDate));
  const parentPath = normalizeHierarchyPath(row.dataset.parentPath);
  const parent = parentPath ? [...table.querySelectorAll("tbody tr[data-normalized-path]")]
    .find((candidate) => candidate.dataset.normalizedPath === parentPath && !candidate.hidden) : null;
  if (parent) {
    const parentCells = [...parent.querySelectorAll("td[data-explorer-cell-date]")]
      .filter((cell) => focusedDates.has(cell.dataset.explorerCellDate)
        && Number.isFinite(Number(cell.dataset.explorerCellValue)));
    if (parentCells.length) {
      parent.classList.add("is-contributor-focus-row");
      parentCells.forEach((cell) => cell.classList.add("is-contributor-value-highlight"));
    }
  }
  const dateIndexes = [];
  table.querySelectorAll("thead th[data-explorer-date-column]").forEach((header) => {
    const index = Number(header.dataset.explorerDateColumn);
    if ([current, previous].filter(Boolean)
      .some((cell) => Number(cell.dataset.explorerCellColumn) === index)) {
      header.classList.add("is-contributor-context-date");
      dateIndexes.push(index);
    }
  });
  table.querySelectorAll("thead th[data-explorer-year-column-start]").forEach((header) => {
    const start = Number(header.dataset.explorerYearColumnStart);
    const end = Number(header.dataset.explorerYearColumnEnd);
    if (dateIndexes.some((index) => index >= start && index <= end)) {
      header.classList.add("is-contributor-context-date");
    }
  });
  table.classList.add("is-contributor-focus-active");
  return parent;
}

function focusExplorerSelectedDescription(table) {
  const state = getLatestState();
  const series = lastRenderedExplorerTableSeries;
  const template = getActiveExplorerTemplate();
  if (!explorerDescriptionTableFocusRequested || !explorerSelectionDescriptionExpanded
    || !state || !series || series.xy
    || !template || explorerGlobalDisplayMode === "focus") return;
  const reference = getSelectedExplorerReference(state);
  const currentDate = series.dateColumns.find((date) => date.label === reference?.label);
  if (!currentDate?.date) return;
  const monthKey = (date) => date.getFullYear() * 12 + date.getMonth();
  const previousDate = series.dateColumns.find((date) =>
    monthKey(date.date) === monthKey(currentDate.date) - 3);
  const selectedCode = getSelectedExplorerCodeForActiveAxis();
  const row = [...table.querySelectorAll("tbody tr[data-point-code]")]
    .find((candidate) => candidate.dataset.pointCode === selectedCode
      && !candidate.hidden
      && candidate.querySelector(`td[data-explorer-cell-date="${currentDate.label}"][data-explorer-cell-value]`));
  if (!row) return;
  const current = [...row.querySelectorAll("td[data-explorer-cell-date]")]
    .find((cell) => cell.dataset.explorerCellDate === currentDate.label);
  const previous = previousDate ? [...row.querySelectorAll("td[data-explorer-cell-date]")]
    .find((cell) => cell.dataset.explorerCellDate === previousDate.label
      && cell.hasAttribute("data-explorer-cell-value")) : null;
  const parent = applyExplorerDescriptionTableFocus(table, row, current, previous);
  const currentValue = Number(current.dataset.explorerCellValue);
  const previousValue = previous ? Number(previous.dataset.explorerCellValue) : null;
  const delta = previousValue === null ? null : currentValue - previousValue;
  const parentPrevious = parent && previousDate
    ? [...parent.querySelectorAll("td[data-explorer-cell-date]")]
      .find((cell) => cell.dataset.explorerCellDate === previousDate.label) : null;
  const parentValue = parentPrevious?.hasAttribute("data-explorer-cell-value")
    ? Number(parentPrevious.dataset.explorerCellValue) : null;
  const format = current.dataset.explorerCellKind === "ratio"
    ? "Percent" : current.dataset.explorerExportFormat || "";
  const points = delta !== null && Number.isFinite(parentValue) && parentValue !== 0
    && !isPercentFormat(format) && !isUnitFormat(format)
    ? delta / Math.abs(parentValue) * 100 : null;
  renderExplorerContributorPopover(row, {
    child: { current: currentValue, previous: previousValue, delta, points, format },
    detailOptions: { parentDelta: null, isAdditive: false, selectedUnit: state.selectedUnit }
  }, current, previous);
}

function syncExplorerContributorHighlights() {
  const table = elements.explorerTable;
  if (!table) return;
  explorerContributorPopover?.remove();
  explorerContributorPopover = null;
  explorerContributorPopoverAnchor = null;
  table.classList.remove("is-contributor-focus-active");
  table.querySelectorAll(".is-contributor-highlight, .is-contributor-value-highlight, .is-contributor-focus-row, .is-contributor-context-date")
    .forEach((element) => {
      element.classList.remove("is-contributor-highlight", "is-contributor-value-highlight",
        "is-contributor-focus-row", "is-contributor-context-date");
  });
  let highlight = explorerContributorHighlight;
  if (highlight && highlight.key !== getExplorerContributorHighlightKey()) {
    explorerContributorHighlight = null;
    highlight = null;
  }
  if (!highlight) {
    focusExplorerSelectedDescription(table);
    return;
  }
  if (lastRenderedExplorerTableSeries?.xy && highlight.axis === "x") {
    table.querySelectorAll("thead th[data-explorer-xy-column-code], tbody td[data-explorer-xy-column-code]")
      .forEach((cell) => {
        cell.classList.toggle("is-contributor-highlight", cell.dataset.explorerXyColumnCode === highlight.code);
      });
    const header = [...table.querySelectorAll("thead th[data-explorer-xy-column-code]")]
      .find((cell) => cell.dataset.explorerXyColumnCode === highlight.code);
    if (header) renderExplorerContributorPopover(header, highlight);
    return;
  }
  let detailAnchor = null;
  table.querySelectorAll("tbody tr[data-point-code]").forEach((row) => {
    const matches = row.dataset.pointCode === highlight.code && row.dataset.normalizedPath === highlight.path;
    row.classList.toggle("is-contributor-highlight", matches);
    if (matches) {
      const cells = [...row.querySelectorAll("td[data-explorer-cell-date]")];
      const current = cells.find((cell) => cell.dataset.explorerCellDate === highlight.currentLabel);
      const previous = cells.find((cell) => cell.dataset.explorerCellDate === highlight.previousLabel);
      current?.classList.add("is-contributor-value-highlight");
      previous?.classList.add("is-contributor-value-highlight");
      if (!detailAnchor && !row.hidden) detailAnchor = { row, current, previous };
    }
  });
  if (detailAnchor) {
    const { row, current, previous } = detailAnchor;
    applyExplorerDescriptionTableFocus(table, row, current, previous);
    renderExplorerContributorPopover(row, highlight, current, previous);
  }
}

function highlightExplorerContributor(child, axis) {
  explorerContributorHighlight = {
    key: getExplorerContributorHighlightKey(), axis, code: child.code, path: child.path,
    currentLabel: child.currentLabel, previousLabel: child.previousLabel,
    child, detailOptions: child.detailOptions
  };
  syncExplorerContributorHighlights();
}

function renderExplorerContributorPopover(anchor, highlight, current = null, previous = null) {
  const card = createExplorerContributorDetail(highlight.child, highlight.detailOptions);
  card.classList.add("explorer-contributor-popover");
  elements.explorerTableWrap.append(card);
  explorerContributorPopover = card;
  explorerContributorPopoverAnchor = { anchor, current, previous };
  positionExplorerContributorPopover();
}

function scheduleExplorerContributorPopoverPosition() {
  if (explorerContributorPopoverFrame) return;
  explorerContributorPopoverFrame = requestAnimationFrame(() => {
    explorerContributorPopoverFrame = 0;
    positionExplorerContributorPopover();
  });
}

function positionExplorerContributorPopover() {
  const card = explorerContributorPopover;
  const target = explorerContributorPopoverAnchor;
  const wrap = elements.explorerTableWrap;
  if (!card || !target || !wrap) return;
  const { anchor, current, previous } = target;
  if (!anchor.isConnected || anchor.hidden || wrap.hidden) {
    card.hidden = true;
    return;
  }
  const viewport = wrap.getBoundingClientRect();
  const anchorBounds = anchor.getBoundingClientRect();
  if (!viewport.width || !viewport.height || anchorBounds.bottom < viewport.top
    || anchorBounds.top > viewport.bottom) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  const width = Math.min(310, viewport.width - 16);
  card.style.width = `${width}px`;
  const dateCells = [current, previous].filter(Boolean)
    .map((cell) => cell.getBoundingClientRect());
  const dateLeft = dateCells.length ? Math.min(...dateCells.map((bounds) => bounds.left)) : anchorBounds.left;
  const left = Math.max(viewport.left + 8, Math.min(dateLeft, viewport.right - width - 8));
  const height = card.getBoundingClientRect().height;
  const bottomLimit = Math.min(viewport.bottom, window.innerHeight) - 8;
  const below = anchorBounds.bottom + 8;
  const top = below + height <= bottomLimit ? below
    : Math.max(viewport.top + 8, anchorBounds.top - height - 8);
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
}

function revealExplorerContributor(child, axis) {
  const table = elements.explorerTable;
  const wrap = elements.explorerTableWrap;
  if (!table || !wrap) return false;
  if (lastRenderedExplorerTableSeries?.xy && axis === "x") {
    const header = [...table.querySelectorAll("thead th[data-explorer-xy-column-code]")]
      .find((cell) => cell.dataset.explorerXyColumnCode === child.code);
    if (!header) return false;
    const viewport = wrap.getBoundingClientRect();
    const target = header.getBoundingClientRect();
    const left = wrap.scrollLeft + target.left - viewport.left - viewport.width / 2 + target.width / 2;
    wrap.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
    highlightExplorerContributor(child, axis);
    return true;
  }
  const findRow = () => [...table.querySelectorAll("tbody tr[data-point-code]")]
    .find((row) => row.dataset.pointCode === child.code && row.dataset.normalizedPath === child.path);
  let row = findRow();
  if (!row || row.hidden) {
    const expandedPaths = getActiveExplorerExpandedPaths();
    const ancestors = getHierarchyAncestorPaths(child.path);
    if (ancestors.some((path) => !expandedPaths.has(path)) && lastRenderedExplorerTableSeries) {
      saveExplorerScrollPosition();
      ancestors.forEach((path) => expandedPaths.add(path));
      const context = getActiveExplorerContext();
      context.treeViewModeByAxis[axis] = null;
      context.defaultExpandedPathsInitializedByAxis[axis] = true;
      table.replaceChildren();
      renderExplorerTable(lastRenderedExplorerTableSeries, lastRenderedExplorerSelectedUnit);
      applyExplorerSelection();
      restoreExplorerScrollPosition();
      row = findRow();
    }
  }
  if (row?.hidden && getActiveExplorerSearchQuery()) {
    getActiveExplorerContext().searchByAxis[axis] = "";
    const searchInput = document.querySelector("#explorer-search");
    if (searchInput) searchInput.value = "";
    applyExplorerSearchFilter();
  }
  if (!row || row.hidden) return false;
  row.focus({ preventScroll: true });
  scrollExplorerRowIntoViewQuickly(row);
  highlightExplorerContributor(child, axis);
  const values = [...row.querySelectorAll("td.is-contributor-value-highlight")];
  if (values.length) {
    const leftEdge = Math.min(...values.map((cell) => cell.getBoundingClientRect().left));
    const rightEdge = Math.max(...values.map((cell) => cell.getBoundingClientRect().right));
    const viewport = wrap.getBoundingClientRect();
    const targetLeft = wrap.scrollLeft + (leftEdge + rightEdge) / 2
      - viewport.left - viewport.width / 2;
    wrap.scrollLeft = Math.max(0, Math.min(targetLeft, wrap.scrollWidth - wrap.clientWidth));
  }
  return true;
}

function createExplorerContributorDetail(child, { parentDelta, isAdditive, selectedUnit }) {
  const detail = document.createElement("div");
  detail.className = "explorer-description-contributor-detail";
  const metrics = document.createElement("div");
  metrics.className = "explorer-description-contributor-metrics";
  const appendMetric = (label, value) => {
    const metric = document.createElement("div");
    const name = document.createElement("span");
    name.textContent = label;
    const result = document.createElement("strong");
    result.textContent = value;
    metric.append(name, result);
    metrics.append(metric);
  };
  if (Number.isFinite(child.delta) && !isPercentFormat(child.format) && !isUnitFormat(child.format)) {
    appendMetric("Absolute change", formatExplorerHistoryChange(child.delta, child.format, selectedUnit));
  }
  appendMetric("Change", !Number.isFinite(child.delta) ? "No comparable value"
    : isPercentFormat(child.format) || isUnitFormat(child.format)
      ? formatExplorerHistoryChange(child.delta, child.format, selectedUnit)
      : child.previous !== 0
        ? formatExplorerRelativeMovement(child.delta / Math.abs(child.previous))
        : "New amount (zero base)");
  if (Number.isFinite(child.points)) {
    appendMetric("Contribution to parent growth", formatExplorerContributionPoints(child.points));
  }
  if (isAdditive && Number.isFinite(parentDelta) && parentDelta !== 0) {
    appendMetric("Share of parent’s net change",
      formatExplorerRelativeMovement(child.delta / parentDelta));
  }
  detail.append(metrics);
  return detail;
}

function createExplorerQuarterlyDescription({ state, template, context, selectedReference,
  selections, denominator, history, insights, current }) {
  const section = document.createElement("section");
  section.className = "explorer-description-quarterly";
  const heading = document.createElement("h3");
  heading.textContent = "Quarterly change";
  section.append(heading);
  const comparison = insights.chartComparisons.find((item) => item.months === 3);
  const movement = document.createElement("p");
  movement.className = "explorer-description-quarterly-movement";
  if (!Number.isFinite(comparison?.absolute)) {
    movement.textContent = "No comparable reported value three months earlier.";
    section.append(movement);
    return section;
  }
  const previousLabel = getExplorerFullDateColumnLabel(comparison.previous);
  const absolute = formatExplorerHistoryChange(comparison.absolute, history.format, state.selectedUnit);
  const relative = Number.isFinite(comparison.relative)
    ? formatExplorerRelativeMovement(comparison.relative) : "";
  movement.textContent = isPercentFormat(history.format)
    ? `${absolute}${relative ? ` (${relative} relative)` : ""} vs ${previousLabel}`
    : `${absolute}${relative ? ` (${relative})` : ""} vs ${previousLabel}`;
  section.append(movement);

  if (denominator || isPercentFormat(history.format) || isUnitFormat(history.format)
    || current?.status !== "valid" || comparison.previous?.status !== "valid") return section;
  const children = getExplorerDescriptionChildren(state, template, context.activeAxis, selectedReference)
    .filter((child) => !isPercentFormat(child.format) && !isUnitFormat(child.format));
  if (!children.length) return section;
  const movements = getExplorerQuarterlyChildMovements(state, template, context.activeAxis,
    selections, selectedReference, comparison.previous, children);
  const breakdown = analyzeExplorerQuarterlyContributors(current.value, comparison.previous.value, movements);
  if (!breakdown?.contributors.length) return section;

  const subheading = document.createElement("h4");
  subheading.textContent = breakdown.isAdditive ? "Main contributors" : "Notable child movements";
  section.append(subheading);
  const list = document.createElement("ul");
  list.className = "explorer-description-contributors";
  breakdown.contributors.forEach((child) => {
    const contributor = {
      ...child, currentLabel: selectedReference.label, previousLabel: comparison.previous.label,
      detailOptions: {
        parentDelta: current.value - comparison.previous.value,
        isAdditive: breakdown.isAdditive,
        selectedUnit: state.selectedUnit
      }
    };
    const item = document.createElement("li");
    const link = document.createElement("button");
    link.type = "button";
    link.className = "explorer-description-contributor-link";
    link.title = `Go to ${child.label} in the table`;
    const label = document.createElement("span");
    label.textContent = child.label;
    const points = document.createElement("strong");
    points.textContent = formatExplorerContributionPoints(child.points);
    link.append(label, points);
    const showDetail = () => {
      list.querySelectorAll(".explorer-description-contributor-link.is-active")
        .forEach((element) => element.classList.remove("is-active"));
      link.classList.add("is-active");
    };
    link.addEventListener("click", () => {
      if (revealExplorerContributor(contributor, context.activeAxis)) showDetail();
    });
    item.append(link);
    list.append(item);
    if (explorerContributorHighlight?.key === getExplorerContributorHighlightKey()
      && explorerContributorHighlight.code === contributor.code
      && explorerContributorHighlight.path === contributor.path) showDetail();
  });
  section.append(list);
  const note = document.createElement("p");
  note.className = "explorer-description-contributors-note";
  note.textContent = breakdown.isAdditive
    ? "Contributions are measured against the parent's value in the previous quarter."
    : "Reported child movements may not add up to the parent's total change.";
  section.append(note);
  return section;
}

function formatExplorerHistoryChange(change, format, selectedUnit) {
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";
  if (isPercentFormat(format)) {
    const points = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(Math.abs(change) * 100);
    return `${sign}${points} pp`;
  }
  const value = formatMetricValue(Math.abs(change), selectedUnit, format);
  return `${sign}${value}${isUnitFormat(format) ? "" : ` ${getUnitFilterLabel(selectedUnit)}`}`;
}

function createExplorerDescriptionObservation(text, isUnusual = false) {
  const note = document.createElement("p");
  note.className = `explorer-description-observation${isUnusual ? " is-unusual" : ""}`;
  note.textContent = text;
  return note;
}

function createExplorerSelectionHistoryChart(points, formatValue, { selectedLabel, comparisons, formatChange }) {
  const wrapper = document.createElement("div");
  wrapper.className = "explorer-description-chart";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 360 164");
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", "Historical values for the selected cell. Select a date to change the reference date.");
  const valid = points.filter((point) => point.status === "valid");
  const values = valid.map((point) => point.value);
  const minimum = valid.length ? Math.min(...values) : 0;
  const maximum = valid.length ? Math.max(...values) : 0;
  const padding = minimum === maximum ? Math.max(Math.abs(minimum) * 0.08, 1) : (maximum - minimum) * 0.12;
  const lower = minimum - padding;
  const upper = maximum + padding;
  const xAt = (index) => points.length === 1 ? 180 : 16 + index * 328 / (points.length - 1);
  const yAt = (value) => 148 - (value - lower) / (upper - lower) * 66;
  const draw = (tag, attributes) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)));
    svg.append(node);
    return node;
  };
  const selectedIndex = points.findIndex((point) => point.label === selectedLabel);
  draw("line", { x1: 16, x2: 344, y1: 156, y2: 156, class: "explorer-description-chart-axis" });
  if (selectedIndex >= 0) {
    draw("line", { x1: xAt(selectedIndex), x2: xAt(selectedIndex), y1: 71, y2: 158,
      class: "explorer-description-chart-selected-guide" });
  }

  // Both arrows point to the selected date. Their origins are the actual
  // observations three and twelve calendar months earlier, never an estimate
  // obtained by counting displayed columns.
  for (const [months, y] of [[12, 28], [3, 56]]) {
    const comparison = comparisons.find((item) => item.months === months);
    const fromIndex = points.findIndex((point) => point.label === comparison?.previous?.label);
    if (selectedIndex < 0 || fromIndex < 0 || !Number.isFinite(comparison?.absolute)) continue;
    const x1 = xAt(fromIndex);
    const x2 = xAt(selectedIndex);
    if (x2 <= x1 + 8) continue;
    draw("line", { x1, y1: y, x2: x2 - 6, y2: y, class: "explorer-description-chart-arrow" });
    draw("path", { d: `M ${x2 - 7} ${y - 4} L ${x2} ${y} L ${x2 - 7} ${y + 4}`,
      class: "explorer-description-chart-arrow-head" });
    const text = draw("text", { x: 16, y: y - 9, class: "explorer-description-chart-arrow-label" });
    text.textContent = `${months === 3 ? "3m" : "1y"}  ${formatChange(comparison.absolute)}`;
  }

  if (!valid.length) {
    const empty = draw("text", { x: 180, y: 118, "text-anchor": "middle",
      class: "explorer-description-chart-empty" });
    empty.textContent = "No reported values";
  }
  const tooltip = document.createElement("div");
  tooltip.className = "explorer-description-chart-tooltip";
  tooltip.hidden = true;
  points.forEach((point, index) => {
    const x = xAt(index);
    const previous = points[index - 1];
    if (point.status === "valid" && previous?.status === "valid") {
      draw("line", { x1: xAt(index - 1), y1: yAt(previous.value), x2: x, y2: yAt(point.value),
        class: "explorer-description-chart-line" });
    }
    if (point.status === "valid") {
      draw("circle", { cx: x, cy: yAt(point.value), r: index === selectedIndex ? 4.5 : 2.8,
        class: index === selectedIndex ? "explorer-description-chart-point is-selected" : "explorer-description-chart-point" });
    } else if (point.status === "missing") {
      draw("circle", { cx: x, cy: 156, r: 2.8, class: "explorer-description-chart-missing" });
    }
    const left = index === 0 ? x - 7 : (xAt(index - 1) + x) / 2;
    const right = index === points.length - 1 ? x + 7 : (x + xAt(index + 1)) / 2;
    const available = point.status !== "code-unavailable";
    const hit = draw("rect", { x: left, y: 72, width: right - left, height: 90,
      class: `explorer-description-chart-hit${available ? " is-selectable" : ""}` });
    const pointLabel = getExplorerFullDateColumnLabel(point);
    const detail = point.status === "valid" ? formatValue(point.value)
      : point.status === "code-unavailable" ? "Code unavailable" : "Not reported";
    hit.setAttribute("aria-label", `${pointLabel}: ${detail}`);
    if (available) {
      hit.setAttribute("role", "button");
      hit.setAttribute("tabindex", "0");
      hit.addEventListener("click", () => selectExplorerBenchmarkReferenceDate(point.label));
      hit.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        selectExplorerBenchmarkReferenceDate(point.label);
      });
    }
    const showTooltip = () => {
      tooltip.textContent = `${pointLabel} · ${detail}`;
      tooltip.style.left = `${Math.max(20, Math.min(80, x / 360 * 100))}%`;
      tooltip.hidden = false;
    };
    hit.addEventListener("pointerenter", showTooltip);
    hit.addEventListener("pointerleave", () => { tooltip.hidden = true; });
    hit.addEventListener("focus", showTooltip);
    hit.addEventListener("blur", () => { tooltip.hidden = true; });
  });
  const dates = document.createElement("div");
  dates.className = "explorer-description-chart-dates";
  const start = document.createElement("span");
  start.textContent = getExplorerFullDateColumnLabel(points[0]);
  const end = document.createElement("span");
  end.textContent = getExplorerFullDateColumnLabel(points.at(-1));
  dates.append(start, end);
  wrapper.append(svg, tooltip, dates);
  return wrapper;
}

// Phrasing for the handful of functions common enough in the KRI dictionary
// to warrant a dedicated shape (see renderExplorerKriFormulaNode) instead of
// the generic "NAME(...)" block every other function still gets.
function renderExplorerKriFormulaPanel(state) {
  const article = document.createElement("article");
  article.className = "explorer-context-article explorer-kri-formula-panel";

  const title = document.createElement("h2");
  title.className = "explorer-context-title";
  title.textContent = "KRI formula";
  article.append(title);

  const selectedCode = pinnedKriFormulaCode ?? getSelectedExplorerCodeForActiveAxis();
  const entry = selectedCode ? state?.explorerKriFormulas?.get(selectedCode) : null;

  if (selectedCode !== explorerKriFormulaExpandedRootCode) {
    explorerKriFormulaExpandedRootCode = selectedCode;
    explorerKriFormulaExpandedCodes = new Set();
  }

  if (!selectedCode || !entry?.formula) {
    const empty = document.createElement("p");
    empty.className = "explorer-description-empty";
    empty.textContent = "No formula is documented for this indicator.";
    article.append(empty);
    replaceExplorerContextDetail(article);
    return;
  }

  const lead = document.createElement("p");
  lead.className = "explorer-description-lead";
  lead.append("How ", createExplorerKriFormulaCodeButton(selectedCode), " is computed:");
  article.append(lead);

  const node = parseKriFormula(entry.formula);
  const tree = document.createElement("div");
  tree.className = "explorer-kri-formula-tree";
  // The root KRI itself seeds the ancestor chain, so a kriref that loops
  // straight back to it (A references A, or A -> B -> A) is caught by the
  // circular-reference guard in createExplorerKriFormulaReferenceNode
  // instead of letting the user expand it into an identical copy forever.
  tree.append(renderExplorerKriFormulaNode(node, state, [selectedCode]));
  article.append(tree);

  replaceExplorerContextDetail(article);
}

function renderExplorerKriFormulaNode(node, state, ancestors = []) {
  switch (node.type) {
    case "call":
      return renderExplorerKriFormulaCall(node, state, ancestors);
    case "binary":
      return renderExplorerKriFormulaBinary(node, state, ancestors);
    case "unary": {
      const wrapper = document.createElement("span");
      wrapper.className = "explorer-kri-formula-inline";
      const minus = document.createElement("span");
      minus.className = "explorer-kri-formula-op";
      minus.textContent = "−";
      wrapper.append(minus, renderExplorerKriFormulaNode(node.operand, state, ancestors));
      return wrapper;
    }
    case "cellref":
      return createExplorerKriFormulaCellRefChip(node);
    case "spedpi":
      return createExplorerKriFormulaChip(`Internal data point ${node.code}${formatExplorerKriOffsetSuffix(node.offset)}`);
    case "kriref":
      return createExplorerKriFormulaReferenceNode(node, state, ancestors);
    case "list":
      return createExplorerKriFormulaChip(`[${node.values.map((value) => describeExplorerKriLiteral(value)).join(", ")}]`);
    case "number":
      return createExplorerKriFormulaChip(node.value, true);
    case "string":
      return createExplorerKriFormulaChip(`"${node.value}"`, true);
    case "wildcard":
      return createExplorerKriFormulaChip("(all)", true);
    case "ident":
      return createExplorerKriFormulaChip(node.value, true);
    case "text":
    default:
      return createExplorerKriFormulaRawText(node.value ?? "");
  }
}

function describeExplorerKriLiteral(node) {
  if (typeof node === "string") return node;
  if (node.type === "string") return `"${node.value}"`;
  if (node.type === "number") return node.value;
  return "?";
}

function formatExplorerKriOffsetSuffix(offset) {
  const description = describeExplorerKriOffset(offset);
  return description ? ` (${description})` : "";
}

function describeExplorerKriCellRef(node) {
  const parts = [`Template ${node.template}`];
  if (node.row) parts.push(`Row ${node.row.join(", ")}`);
  if (node.column) parts.push(`Column ${node.column.join(", ")}`);
  if (node.sheet) parts.push(`Sheet ${node.sheet.join(", ")}`);
  return parts.join(" — ") + formatExplorerKriOffsetSuffix(node.offset);
}

// Whole card is clickable - unlike a kriref, there's no separate "code" part
// here worth isolating. Clicking it opens the classic template/row/column
// view for that cell (the same screen reachable via the normal template
// selection), highlighted on the referenced point - while the "Query
// formula" panel itself stays exactly as it is (see pinnedKriFormulaCode)
// so the user can keep exploring the KRI's other referenced cells.
function createExplorerKriFormulaCellRefChip(node) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "explorer-kri-formula-chip is-clickable";
  chip.textContent = describeExplorerKriCellRef(node);
  chip.addEventListener("click", (event) => {
    event.stopPropagation();
    openExplorerKriFormulaCellRef(node);
  });
  return chip;
}

const EXPLORER_KRI_FORMULA_AXIS_COORDINATES = {
  x: "x_axis_rc_code",
  y: "y_axis_rc_code",
  z: "z_axis_rc_code"
};

function dimValuesAreWildcard(values) {
  return Array.isArray(values) && values.some((value) => value === "*");
}

// Both ends of a dash range (or the single value itself) are candidate
// "anchor" codes, just to find which section of a multi-section template
// (see resolveExplorerTemplateSelectionId) this cellref actually belongs to
// - the full range itself is only expanded afterwards, against that
// section's own points (see expandExplorerKriFormulaDimCodes).
function collectExplorerKriFormulaDimAnchors(values, axis) {
  if (!Array.isArray(values)) return [];
  const anchors = new Set();
  values.forEach((value) => {
    if (typeof value !== "string" || value === "*") return;
    const [start, end = start] = value.split("-");
    anchors.add(normalizeAxisCode(start, axis));
    anchors.add(normalizeAxisCode(end, axis));
  });
  return [...anchors];
}

// Only a code actually present among this table/section's own points is
// ever returned - a code that doesn't exist is dropped rather than guessed
// at, so an empty result reliably means nothing matched and the caller can
// refuse to navigate (see openExplorerKriFormulaCellRef).
function expandExplorerKriFormulaDimCodes(values, axis, tableId) {
  if (!Array.isArray(values)) return [];
  const coordinate = EXPLORER_KRI_FORMULA_AXIS_COORDINATES[axis];
  const points = getLatestState()?.explorerPoints ?? [];
  const codes = new Set();

  values.forEach((value) => {
    if (typeof value !== "string" || value === "*") return;
    const [start, end = start] = value.split("-");
    const normalizedStart = normalizeAxisCode(start, axis);
    const normalizedEnd = normalizeAxisCode(end, axis);
    const matches = points.filter((point) => (
      point.tableId === tableId
      && point.coordinate === coordinate
      && point.code >= normalizedStart
      && point.code <= normalizedEnd
    ));
    matches.forEach((point) => codes.add(point.code));
  });

  return [...codes];
}

// A table split into sections sharing the same tableId (see
// resolveExplorerTemplateSelectionId, used elsewhere for deep links) needs
// its own strict resolution here: unlike that one, this never defaults to
// the first section when it can't tell which one actually has this row - it
// returns null instead, so the caller does not move at all.
function resolveExplorerKriFormulaCellRefSectionId(rootTableId, node) {
  const candidates = getExplorerTemplates(getLatestState()).filter((template) => template.tableId === rootTableId);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0].id;

  const anchors = collectExplorerKriFormulaDimAnchors(node.row, "y");
  if (anchors.length === 0) return null;

  const points = getLatestState()?.explorerPoints ?? [];
  const match = candidates.find((candidate) => anchors.some((code) => points.some((point) => (
    point.tableId === candidate.id && point.coordinate === "y_axis_rc_code" && point.code === code
  ))));
  return match?.id ?? null;
}

function applyExplorerCellRefRangePeek(codes) {
  codes.forEach((code) => {
    const row = elements.explorerTable.querySelector(`tbody tr[data-point-code="${CSS.escape(code)}"]`);
    if (row) row.classList.add("is-peek-highlighted");
  });
}

// Opens the classic template/row/column/tab view for a formula's cellref,
// with the referenced cell(s) actually highlighted there - the same view
// reachable by picking that template and selecting that row by hand. If any
// part of it can't be confidently resolved (wrong/unknown template, a row
// that isn't actually in this dataset, an ambiguous section...) this does
// nothing at all rather than falling back to some other template or row.
function openExplorerKriFormulaCellRef(node) {
  const rootTableId = normalizeKriFormulaTemplateId(node.template);
  if (!rootTableId) return;

  const selectionId = resolveExplorerKriFormulaCellRefSectionId(rootTableId, node);
  if (!selectionId) return;

  const rowCodes = expandExplorerKriFormulaDimCodes(node.row, "y", selectionId);
  if (rowCodes.length === 0) return;

  let columnCode = "";
  if (node.column && !dimValuesAreWildcard(node.column)) {
    const columnCodes = expandExplorerKriFormulaDimCodes(node.column, "x", rootTableId);
    if (columnCodes.length === 0) return;
    [columnCode] = columnCodes;
  }

  let sheetCode = "";
  if (node.sheet && !dimValuesAreWildcard(node.sheet)) {
    const sheetCodes = expandExplorerKriFormulaDimCodes(node.sheet, "z", rootTableId);
    if (sheetCodes.length === 0) return;
    [sheetCode] = sheetCodes;
  }

  // An old metadata search can otherwise redirect the next render to its
  // first match, even though this click explicitly chose another template.
  if (explorerAdvancedSearchQuery) clearExplorerAdvancedSearch();
  hasInteractedWithExplorerSelection = true;
  activeExplorerTemplateId = selectionId;
  updateUrlTemplateParam(activeExplorerTemplateId);

  const context = getExplorerContextForTemplate(selectionId);
  context.activeAxis = "y";
  context.selectedYCode = rowCodes[0];
  if (columnCode) context.selectedXCode = columnCode;
  if (sheetCode) context.selectedZCode = sheetCode;

  shouldFocusOpenedExplorerPoint = true;
  pendingExplorerCellRefPeekCodes = rowCodes.length > 1 ? rowCodes.slice(1) : null;
  updateUrlExplorerSelectionParams();

  const state = getLatestState();
  if (state) rerenderApp(state);
}

function createExplorerKriFormulaChip(text, isLiteral = false) {
  const chip = document.createElement("span");
  chip.className = "explorer-kri-formula-chip";
  chip.classList.toggle("is-literal", isLiteral);
  chip.textContent = text;
  return chip;
}

// Only the KRI code itself is clickable (not its description), rendered as
// plain inline text - not a boxed chip - to keep the tree readable. Clicking
// it must not act like a real selection: it only scrolls to and briefly
// highlights the referenced row in the main table (see peekExplorerRowByCode)
// - the formula panel itself must stay exactly as it is, since it was
// reached from an explicit user choice that a table click should not
// silently override.
// Shared by every place a KRI code should let the user peek at that KRI's
// row (see peekExplorerRowByCode) without changing font size - it always
// inherits its container's font, so it reads as plain text made clickable.
function createExplorerKriFormulaCodeButton(code) {
  const codeButton = document.createElement("button");
  codeButton.type = "button";
  codeButton.className = "explorer-kri-formula-kriref-code";
  codeButton.textContent = code;
  codeButton.addEventListener("click", (event) => {
    event.stopPropagation();
    peekExplorerRowByCode(code);
  });
  return codeButton;
}

// A kriref is the one leaf in the tree that can itself be a whole formula
// (every other leaf - a cellref, an internal data point, a literal - is a
// true terminal). The "+" lets the user unfold that sub-formula in place,
// at one indent level deeper, without leaving the current KRI's tree - the
// referenced code is still also a plain clickable jump (createExplorerKriFormulaCodeButton),
// exactly as before.
function createExplorerKriFormulaReferenceNode(node, state, ancestors = []) {
  const wrapper = document.createElement("div");
  wrapper.className = "explorer-kri-formula-kriref";

  const header = document.createElement("div");
  header.className = "explorer-kri-formula-kriref-header";

  const subEntry = state?.explorerKriFormulas?.get(node.code);
  const isCircular = ancestors.includes(node.code);
  const canExpand = Boolean(subEntry?.formula) && !isCircular;

  let toggle = null;
  if (canExpand) {
    toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "explorer-kri-formula-kriref-toggle";
    toggle.textContent = "+";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", `Show how ${node.code} is computed`);
    header.append(toggle);
  }

  header.append(createExplorerKriFormulaCodeButton(node.code));

  const rest = (subEntry?.name ? ` — ${subEntry.name}` : "") + formatExplorerKriOffsetSuffix(node.offset);
  if (rest) header.append(document.createTextNode(rest));

  if (isCircular) {
    const note = document.createElement("span");
    note.className = "explorer-kri-formula-kriref-note";
    note.textContent = "(circular reference)";
    header.append(note);
  }

  wrapper.append(header);

  if (toggle) {
    let expansion = null;
    const buildExpansion = () => {
      expansion = document.createElement("div");
      expansion.className = "explorer-kri-formula-kriref-expansion";
      expansion.append(
        renderExplorerKriFormulaNode(parseKriFormula(subEntry.formula), state, [...ancestors, node.code])
      );
      wrapper.append(expansion);
      toggle.textContent = "−";
      toggle.setAttribute("aria-expanded", "true");
    };

    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (expansion) {
        expansion.remove();
        expansion = null;
        toggle.textContent = "+";
        toggle.setAttribute("aria-expanded", "false");
        explorerKriFormulaExpandedCodes.delete(node.code);
        return;
      }

      buildExpansion();
      explorerKriFormulaExpandedCodes.add(node.code);
    });

    // Restores this toggle's open state across a rerender triggered from
    // inside the panel itself (a cellref click - see
    // openExplorerKriFormulaCellRef) instead of always starting collapsed.
    if (explorerKriFormulaExpandedCodes.has(node.code)) buildExpansion();
  }

  return wrapper;
}

function createExplorerKriFormulaRawText(text) {
  const wrapper = document.createElement("div");
  wrapper.className = "explorer-kri-formula-raw";
  const note = document.createElement("p");
  note.className = "explorer-description-empty";
  note.textContent = text.startsWith("http")
    ? "No structured formula is available - see the reference below:"
    : "No structured formula could be parsed for this indicator - raw definition:";
  const value = document.createElement("p");
  value.className = "explorer-kri-formula-raw-value";
  value.textContent = text;
  wrapper.append(note, value);
  return wrapper;
}

const EXPLORER_KRI_FORMULA_BINARY_SYMBOLS = {
  PLUS: "+",
  MINUS: "−",
  STAR: "×",
  SLASH: "÷",
  POW: "^",
  EQ: "=",
  DEQ: "=",
  NE: "≠",
  CARETEQ: "≠",
  LE: "≤",
  GE: "≥",
  LT: "<",
  GT: ">",
  AND: "AND",
  OR: "OR",
  IN: "is one of"
};

function renderExplorerKriFormulaBinary(node, state, ancestors) {
  const wrapper = document.createElement("span");
  wrapper.className = "explorer-kri-formula-inline";
  const op = document.createElement("span");
  op.className = "explorer-kri-formula-op";
  op.textContent = EXPLORER_KRI_FORMULA_BINARY_SYMBOLS[node.op] ?? node.op;
  wrapper.append(
    renderExplorerKriFormulaNode(node.left, state, ancestors),
    op,
    renderExplorerKriFormulaNode(node.right, state, ancestors)
  );
  return wrapper;
}

// DIVIDE and IFN read much more clearly with their arguments explicitly
// labelled (numerator/denominator, condition/then/else) than as a plain
// numbered list - every other known function just gets a label and a list
// of its arguments, and anything unrecognised falls back to its own name.
function renderExplorerKriFormulaCall(node, state, ancestors) {
  const name = node.name.toUpperCase();

  if (name === "DIVIDE" && node.args.length === 2) {
    return createExplorerKriFormulaBlock("Ratio", [
      ["Numerator", node.args[0]],
      ["Denominator", node.args[1]]
    ], state, ancestors);
  }

  if (name === "IFN" && node.args.length === 3) {
    return createExplorerKriFormulaBlock("Conditional value", [
      ["If", node.args[0]],
      ["Then", node.args[1]],
      ["Else", node.args[2]]
    ], state, ancestors);
  }

  if (name === "COALESCE") {
    return createExplorerKriFormulaBlock("First available value among", node.args.map((arg, index) => (
      [`Option ${index + 1}`, arg]
    )), state, ancestors);
  }

  const label = EXPLORER_KRI_FORMULA_FUNCTION_LABELS[name] ?? `${node.name}(...)`;
  return createExplorerKriFormulaBlock(label, node.args.map((arg) => [null, arg]), state, ancestors);
}

function createExplorerKriFormulaBlock(label, items, state, ancestors) {
  const block = document.createElement("div");
  block.className = "explorer-kri-formula-block";
  const heading = document.createElement("p");
  heading.className = "explorer-kri-formula-block-label";
  heading.textContent = label;
  block.append(heading);

  const list = document.createElement("div");
  list.className = "explorer-kri-formula-block-items";
  items.forEach(([itemLabel, node]) => {
    const item = document.createElement("div");
    item.className = "explorer-kri-formula-item";
    if (itemLabel) {
      const itemHeading = document.createElement("span");
      itemHeading.className = "explorer-kri-formula-item-label";
      itemHeading.textContent = `${itemLabel}:`;
      item.append(itemHeading);
    }
    item.append(renderExplorerKriFormulaNode(node, state, ancestors));
    list.append(item);
  });
  block.append(list);
  return block;
}

// The template axis-tab is now a static display only (see index.html):
// this list is the only way left to switch templates, so it's always
// visible in the context panel rather than behind a click.
// A row with no data for the selected JST already shows as dashes in the
// table (see getPreferredExplorerAxisCodes), which is enough feedback once
// you're looking at it - but there's no reason to open a template at all if
// the whole thing is empty for this JST, hence the badge in the list.
function isExplorerTemplateEmptyForJst(state, template) {
  if (!state?.selectedJst) return false;

  const rows = getExplorerRowsForTemplate(state, template.tableId);
  if (rows.length === 0) return true;
  if (template.id === template.tableId) return false;

  // Sectioned template (see EXPLORER_TEMPLATE_ROW_SECTIONS): the real
  // table can have rows while none of them belong to this section's own
  // y-axis codes.
  const indexes = getCompleteAxisColumnIndexes(state.columns);
  const sectionYCodes = new Set(getConfiguredExplorerAxisCodes(state, template.id, "y"));
  if (!indexes || sectionYCodes.size === 0) return false;

  return !rows.some((row) => sectionYCodes.has(normalizeAxisCode(row[indexes.yAxisRcCode], "y")));
}

function createExplorerTemplateList(templates, activeTemplateId) {
  const section = document.createElement("section");
  section.className = "explorer-template-list-section";

  const list = document.createElement("div");
  list.className = "explorer-template-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Template");

  if (templates.length === 0) {
    const empty = document.createElement("div");
    empty.className = "explorer-template-search-empty";
    empty.textContent = "No metadata matches this search.";
    list.append(empty);
  }

  const state = getLatestState();
  const sections = groupExplorerTemplatesByFamily(templates, state?.explorerTemplateGroups);
  sections.forEach(({ group, templates: groupTemplates }) => {
    if (group) list.append(createExplorerTemplateGroupHeader(group));

    groupTemplates.forEach((template) => {
      const isActive = template.id === activeTemplateId;
      const option = document.createElement("button");
      option.type = "button";
      option.className = "explorer-template-option";
      option.classList.toggle("is-active", isActive);
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(isActive));
      option.title = template.label;

      const code = document.createElement("span");
      code.className = "explorer-template-option-code";
      code.textContent = template.tableId;
      option.append(code);

      if (template.description) {
        const description = document.createElement("span");
        description.className = "explorer-template-option-description";
        description.textContent = template.description;
        option.append(description);
      }

      if (isExplorerTemplateEmptyForJst(state, template)) {
        const badge = document.createElement("span");
        badge.className = "explorer-template-option-empty-badge";
        badge.textContent = "Empty";
        option.append(badge);
      }

      option.addEventListener("click", () => setActiveExplorerTemplate(template.id));
      list.append(option);
    });
  });

  section.append(list);
  return section;
}

function scheduleExplorerContextOptionReveal(selector) {
  requestAnimationFrame(() => {
    const container = elements.explorerContextDetail;
    const target = container?.querySelector(selector);
    if (!target) return;
    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (targetRect.top >= containerRect.top && targetRect.bottom <= containerRect.bottom) return;
    const centeredDelta = (targetRect.top - containerRect.top)
      - (containerRect.height / 2 - targetRect.height / 2);
    container.scrollTop = Math.max(0, container.scrollTop + centeredDelta);
  });
}

function createExplorerTemplateGroupHeader(group) {
  const header = document.createElement("div");
  header.className = "explorer-template-group-header";
  header.textContent = group;
  return header;
}

function getExplorerAxisDisplayName(axis) {
  if (axis === "template") return "Template";
  if (axis === "x") return "Column";
  if (axis === "z") return "Tab";
  return "Row";
}

// Compact by design: the box shows only "<Row|Column|Tab> : <code>" — the
// full description (previously shown as a second line) is still available
// as a hover tooltip (see the element.title assignment in
// renderExplorerAxisTabs), it's just not duplicated inline anymore.
function createAxisCaptionLine(code, axis = "") {
  const wrapper = document.createElement("span");
  wrapper.className = "axis-tab-lines";
  const line = document.createElement("span");
  line.className = "axis-tab-line axis-tab-main";
  line.textContent = `${getExplorerAxisDisplayName(axis)} : ${code || "none"}`;
  wrapper.append(line);

  return wrapper;
}

function createAxisRatioClearButton(axis) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "axis-ratio-clear";
  button.setAttribute("aria-label", "Remove ratio");
  button.textContent = "x";
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearExplorerContributionBase(axis);
  });
  return button;
}

function getExplorerAxisCaptions() {
  const context = getActiveExplorerContext();
  const activeTemplateForCaptions = getActiveExplorerTemplate();
  const tableId = activeTemplateForCaptions?.tableId ?? EXPLORER_TARGET.tableId;
  const yConfigTableId = activeTemplateForCaptions?.id ?? tableId;
  const yPoint = getLatestState()?.explorerPoints?.find((point) => (
    point.tableId === yConfigTableId
    && point.code === context.selectedYCode
    && point.coordinate === "y_axis_rc_code"
  ));
  const zPoint = getLatestState()?.explorerPoints?.find((point) => (
    point.tableId === tableId
    && point.code === context.selectedZCode
    && point.coordinate === "z_axis_rc_code"
  ));
  const xDescription = getLatestState()?.dimensionMapping
    ?.find(tableId, "x_axis_rc_code", context.selectedXCode)
    ?.fullDescription;
  const selectedReference = getSelectedExplorerReference();
  const selectedDateIndex = lastRenderedExplorerTableSeries?.dateColumns?.findIndex((column) => column.label === selectedReference?.label) ?? -1;
  const renderedPoint = (code) => lastRenderedExplorerTableSeries?.rows
    ?.find((row) => row.code === code && !row.values?.[selectedDateIndex]?.isTaxonomyUnavailable)
    ?? lastRenderedExplorerTableSeries?.rows?.find((row) => row.code === code);
  const renderedX = renderedPoint(context.selectedXCode);
  const renderedY = renderedPoint(context.selectedYCode);
  const renderedZ = renderedPoint(context.selectedZCode);

  return {
    // activeTemplate.label is already "<tableId> - <description>" (see
    // getExplorerTemplateLabel), so it's used as-is here instead of going
    // through formatExplorerAxisCaption like the other axes, which would
    // double the table ID (e.g. "F_01.01 - F_01.01 - Own funds").
    template: activeTemplateForCaptions?.label || activeExplorerTemplateId,
    x: formatExplorerAxisCaption(context.selectedXCode, xDescription || renderedX?.fullDescription || renderedX?.description || (context.selectedXCode ? `X ${context.selectedXCode}` : "")),
    y: formatExplorerAxisCaption(context.selectedYCode, yPoint?.fullDescription || yPoint?.description || renderedY?.fullDescription || renderedY?.description || (context.selectedYCode ? `Y ${context.selectedYCode}` : "")),
    z: context.selectedZCode === EXPLORER_ALL_CURRENCIES_CODE
      ? EXPLORER_ALL_CURRENCIES_LABEL
      : formatExplorerAxisCaption(context.selectedZCode, zPoint?.fullDescription || zPoint?.description || renderedZ?.fullDescription || renderedZ?.description || (context.selectedZCode ? `Z ${context.selectedZCode}` : ""))
  };
}

// Same "<CODE> - <LIBELLÉ>" convention used for the Explorer table's Code
// column: axis captions must show the same code as the row it points at.
function formatExplorerAxisCaption(code, label) {
  if (!code) return label || "";
  return label ? `${code} - ${label}` : code;
}

function getExplorerOwnAxisContribution(axis) {
  const context = getActiveExplorerContext();
  const base = context.contributionBaseByAxis[axis];
  if (!base?.path || (!base.pointCode && !base.selections)) return null;

  const selectedCode = getSelectedExplorerCodeForAxis(context, axis);
  const selectedPath = getExplorerAxisCodePath(axis, selectedCode);
  const basePath = normalizeHierarchyPath(base.path);

  if (base.scope === "selection") {
    if (!base.numeratorCode || String(selectedCode ?? "") !== String(base.numeratorCode)) return null;
  } else if (base.type !== "common" && !selectedPath.startsWith(`${basePath} > `)) return null;

  return {
    axis,
    baseCode: base.pointCode,
    basePath,
    enabled: base.enabled !== false,
    label: String(base.label ?? "").replaceAll(">", "/"),
    numeratorCode: base.numeratorCode,
    scope: base.scope,
    selections: base.selections,
    tableId: base.tableId,
    type: base.type
  };
}

function getSelectedExplorerCodeForActiveAxis() {
  const context = getActiveExplorerContext();
  if (context.activeAxis === "template") return activeExplorerTemplateId;
  if (context.activeAxis === "x") return context.selectedXCode;
  if (context.activeAxis === "z") return context.selectedZCode;
  return context.selectedYCode;
}


// A deep-linked/searched point can land inside a collapsed branch. Since
// collapsed rows no longer exist in the DOM to expand from, this expands
// its ancestors against the row data itself, before the visible-rows filter
// runs, so the target row is simply part of this render's output.
function expandExplorerAncestorsForSelectedCode(tableRows) {
  const selectedCode = getSelectedExplorerCodeForActiveAxis();
  if (!selectedCode) return;

  const selectedRow = tableRows.find((row) => row.code === selectedCode);
  if (!selectedRow) return;

  const expandedPaths = getActiveExplorerExpandedPaths();
  getHierarchyAncestorPaths(selectedRow.hierarchyPath).forEach((path) => {
    expandedPaths.add(path);
  });
}

// Falls back to this when a template has no entry (or no value for this
// axis) in ITS_explorer_default_expand_depth.csv.
const DEFAULT_EXPLORER_EXPAND_DEPTH = 3;

function getExplorerDefaultExpandDepthForAxis(activeAxis) {
  const template = getActiveExplorerTemplate();
  if (!template) return DEFAULT_EXPLORER_EXPAND_DEPTH;

  // Keyed by the template's own selection id (what shows up in the template
  // list and the URL) for every axis - for a table split into row-sections
  // (see EXPLORER_TEMPLATE_ROW_SECTIONS in explorer.js) that's the section
  // id (e.g. "C_75.01#central-bank"), not the shared real table_id.
  const configuredDepth = getExplorerDefaultExpandDepth(getLatestState()?.explorerDefaultExpandDepth, template.id, activeAxis);
  return configuredDepth ?? DEFAULT_EXPLORER_EXPAND_DEPTH;
}

function expandDefaultExplorerPaths(rows, parentPaths) {
  const context = getActiveExplorerContext();
  const activeAxis = context.activeAxis;
  if (context.defaultExpandedPathsInitializedByAxis[activeAxis]) return;

  const expandedPaths = context.expandedPathsByAxis[activeAxis];
  const defaultDepth = getExplorerDefaultExpandDepthForAxis(activeAxis);

  rows.forEach((row) => {
    const path = normalizeHierarchyPath(row.hierarchyPath);
    if (parentPaths.has(path) && (row.indentLevel ?? 0) < defaultDepth) {
      expandedPaths.add(path);
    }
  });

  context.defaultExpandedPathsInitializedByAxis[activeAxis] = true;
}

function applyExplorerTreeViewMode(parentPaths) {
  const context = getActiveExplorerContext();
  const level = context.treeViewModeByAxis[context.activeAxis];
  if (!Number.isInteger(level)) return;
  const expandedPaths = getActiveExplorerExpandedPaths();
  expandedPaths.clear();
  if (context.activeAxis === getActiveExplorerGeographyAxis() && isExplorerGeographyGroupedLayout()) {
    if (level > 1) groupExplorerCountries(getExplorerGeographyCountries(getLatestState()))
      .forEach(({ label }) => expandedPaths.add(normalizeHierarchyPath(label)));
    return;
  }
  parentPaths.forEach((path) => {
    if (splitHierarchyPath(path).length < level) expandedPaths.add(path);
  });
}

function getExplorerTreeMaxLevel(parentPaths) {
  let maxLevel = 1;
  parentPaths.forEach((path) => {
    maxLevel = Math.max(maxLevel, splitHierarchyPath(path).length + 1);
  });
  return maxLevel;
}

function getExplorerTreeCurrentLevel(parentPaths) {
  const expandedPaths = getActiveExplorerExpandedPaths();
  let deepestExpanded = 0;
  let shallowestCollapsed = Infinity;
  parentPaths.forEach((path) => {
    const depth = splitHierarchyPath(path).length;
    if (expandedPaths.has(path)) deepestExpanded = Math.max(deepestExpanded, depth);
    else shallowestCollapsed = Math.min(shallowestCollapsed, depth);
  });
  return deepestExpanded < shallowestCollapsed ? deepestExpanded + 1 : null;
}

function updateExplorerTreeLevelControl(control, parentPaths) {
  const buttons = control.querySelector(".explorer-tree-level-buttons");
  const maxLevel = getExplorerTreeMaxLevel(parentPaths);
  if (buttons.children.length !== maxLevel) {
    buttons.replaceChildren(...Array.from({ length: maxLevel }, (_, index) => {
      const level = index + 1;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "explorer-tree-level-button";
      button.textContent = String(level);
      button.setAttribute("aria-label", `Show table through level ${level}`);
      button.title = `Show table through level ${level}`;
      button.addEventListener("click", () => setExplorerTreeViewLevel(level));
      return button;
    }));
  }
  const currentLevel = getExplorerTreeCurrentLevel(parentPaths);
  [...buttons.children].forEach((button, index) => {
    const isActive = index + 1 === currentLevel;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function createExplorerTreeLevelControl() {
  const control = document.createElement("span");
  control.className = "explorer-tree-level-control";
  const buttons = document.createElement("span");
  buttons.className = "explorer-tree-level-buttons";
  buttons.setAttribute("role", "group");
  buttons.setAttribute("aria-label", "Table detail level");
  control.append(buttons);
  return control;
}

function setExplorerTreeViewLevel(level) {
  const series = lastRenderedExplorerTableSeries;
  if (!series) return;
  const parentPaths = lastRenderedExplorerParentPaths;
  if (!parentPaths.size || level < 1 || level > getExplorerTreeMaxLevel(parentPaths)) return;

  saveExplorerScrollPosition();
  const context = getActiveExplorerContext();
  context.treeViewModeByAxis[context.activeAxis] = level;
  context.defaultExpandedPathsInitializedByAxis[context.activeAxis] = true;
  if (context.activeAxis === getActiveExplorerGeographyAxis() && isExplorerGeographyGroupedLayout()) {
    const state = getLatestState();
    shouldFocusOpenedExplorerPoint = false;
    shouldRevealExplorerAxisSelection = false;
    const expandedPaths = getActiveExplorerExpandedPaths();
    expandedPaths.clear();
    if (level > 1 && state) groupExplorerCountries(getExplorerGeographyCountries(state))
      .forEach(({ label }) => expandedPaths.add(normalizeHierarchyPath(label)));
    if (state) rerenderApp(state);
    return;
  }
  applyExplorerTreeViewMode(parentPaths);

  elements.explorerTable.replaceChildren();
  renderExplorerTable(series, lastRenderedExplorerSelectedUnit);
  applyExplorerSelection();
  restoreExplorerScrollPosition();
}

function createDescriptionContent(seriesRow, normalizedPath, isParent, options = {}) {
  const fragment = document.createDocumentFragment();
  if (seriesRow.isTaxonomySectionHeader) {
    const frameworkLabel = document.createElement("span");
    frameworkLabel.className = "taxonomy-framework-label";
    frameworkLabel.textContent = seriesRow.displayDescription || seriesRow.description;
    fragment.append(frameworkLabel);
    return fragment;
  }

  const content = document.createElement("span");
  content.className = "tree-cell-content";
  const expandedPaths = getActiveExplorerExpandedPaths();
  const parts = splitHierarchyPath(seriesRow.hierarchyPath);

  createTreeConnectors(parts, normalizedPath, isParent).forEach((connector) => {
    fragment.append(connector);
  });

  if (isParent) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "tree-toggle";
    toggle.dataset.togglePath = normalizedPath;
    toggle.setAttribute("aria-expanded", String(expandedPaths.has(normalizedPath)));
    toggle.textContent = expandedPaths.has(normalizedPath) ? "-" : "+";
    content.append(toggle);
  } else {
    const spacer = document.createElement("span");
    spacer.className = "tree-toggle-spacer";
    content.append(spacer);
  }

  const label = document.createElement("span");
  label.className = "tree-label";
  const baseLabel = seriesRow.displayDescription || seriesRow.description;
  label.textContent = baseLabel;
  content.append(label);

  if (options.isDenominatorBase) {
    content.append(createDenominatorBadge(options.ratioAxis));
  }

  fragment.append(content);

  return fragment;
}

function createDenominatorBadge(axis) {
  const badge = document.createElement("span");
  badge.className = "denominator-badge";

  const label = document.createElement("span");
  label.textContent = "denominator";

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "axis-ratio-clear denominator-clear";
  clearButton.setAttribute("aria-label", "Remove denominator");
  clearButton.textContent = "x";
  clearButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearExplorerContributionBase(axis);
  });

  badge.append(label, clearButton);
  return badge;
}

function createTreeConnectors(parts, normalizedPath, isParent) {
  const expandedPaths = getActiveExplorerExpandedPaths();
  const connectors = [];

  for (let index = 0; index < parts.length - 1; index += 1) {
    const ancestorPath = normalizeHierarchyPath(parts.slice(0, index + 1).join(" > "));
    if (!expandedPaths.has(ancestorPath)) continue;

    connectors.push(createTreeConnector(index));
  }

  if (isParent && expandedPaths.has(normalizedPath)) {
    connectors.push(createTreeConnector(Math.max(0, parts.length - 1), true));
  }

  return connectors;
}

function createTreeConnector(level, startsUnderToggle = false) {
  const connector = document.createElement("span");
  connector.className = startsUnderToggle
    ? "tree-connector starts-under-toggle"
    : "tree-connector";
  connector.style.setProperty("--connector-level", level);
  connector.setAttribute("aria-hidden", "true");
  return connector;
}


function toggleExplorerPath(path) {
  const context = getActiveExplorerContext();
  context.treeViewModeByAxis[context.activeAxis] = null;
  const expandedPaths = getActiveExplorerExpandedPaths();
  saveExplorerScrollPosition();

  if (expandedPaths.has(path)) {
    collapseExplorerPath(path);
  } else {
    expandedPaths.add(path);
  }

  if (context.activeAxis === getActiveExplorerGeographyAxis() && isExplorerGeographyGroupedLayout()) {
    shouldFocusOpenedExplorerPoint = false;
    shouldRevealExplorerAxisSelection = false;
    if (getLatestState()) rerenderApp(getLatestState());
    return;
  }

  // Expanding/collapsing a branch only changes which rows are visible, not
  // the underlying series - rebuild just the table from the series already
  // computed for the last full render instead of running the whole app
  // render pipeline again.
  if (lastRenderedExplorerTableSeries) {
    elements.explorerTable.replaceChildren();
    renderExplorerTable(lastRenderedExplorerTableSeries, lastRenderedExplorerSelectedUnit);
    applyExplorerSelection();
    restoreExplorerScrollPosition();
    return;
  }

  const rows = [...elements.explorerTable.querySelectorAll("tbody tr[data-normalized-path]")];
  applyExplorerTreeState(getParentPathsFromRenderedRows(rows), getExplicitPathsFromRenderedRows(rows));
}

function collapseExplorerPath(path) {
  const expandedPaths = getActiveExplorerExpandedPaths();

  expandedPaths.delete(path);
  [...expandedPaths].forEach((expandedPath) => {
    if (expandedPath.startsWith(`${path} > `)) expandedPaths.delete(expandedPath);
  });
}

function applyExplorerTreeState(parentPaths, explicitPaths) {
  const rows = [...elements.explorerTable.querySelectorAll("tbody tr[data-normalized-path]")];
  const expandedPaths = getActiveExplorerExpandedPaths();
  const rowHeights = new Map(rows.map((row) => [row.dataset.normalizedPath, row.getBoundingClientRect().height]));

  rows.forEach((row) => {
    const path = row.dataset.normalizedPath;
    const isParent = parentPaths.has(path);
    const isExpanded = expandedPaths.has(path);
    row.dataset.treeHidden = String(hasCollapsedExplicitAncestor(path, explicitPaths));
    row.classList.toggle("is-tree-parent", isParent);
    row.classList.remove("is-sticky-parent");
    row.classList.toggle("is-tree-expanded", isParent && isExpanded);
    row.classList.toggle("is-tree-collapsed", isParent && !isExpanded);
    setStickyParentPosition(row, isParent, rowHeights);

    const toggle = row.querySelector("[data-toggle-path]");
    if (toggle) {
      toggle.textContent = isExpanded ? "-" : "+";
      toggle.setAttribute("aria-expanded", String(isExpanded));
      toggle.setAttribute("aria-label", isExpanded ? "Replier" : "Déplier");
    }
  });

  applyExplorerSearchFilter();
}

function applyExplorerSearchFilter() {
  const rows = [...elements.explorerTable.querySelectorAll("tbody tr[data-normalized-path]")];
  const query = getActiveExplorerSearchQuery();

  if (!query) {
    rows.forEach((row) => {
      row.hidden = row.dataset.treeHidden === "true";
      row.classList.remove("is-search-match");
    });
    scheduleExplorerContributorPopoverPosition();
    scheduleExplorerStickyParentsUpdate();
    return;
  }

  const visiblePaths = new Set();
  const matchedPaths = new Set();

  rows.forEach((row) => {
    if (!row.dataset.searchText?.includes(query)) return;

    const path = row.dataset.normalizedPath;
    matchedPaths.add(path);
    getHierarchyAncestorPaths(row.dataset.hierarchyPath).forEach((ancestorPath) => {
      visiblePaths.add(ancestorPath);
    });
    visiblePaths.add(path);
  });

  rows.forEach((row) => {
    const path = row.dataset.normalizedPath;
    row.hidden = !visiblePaths.has(path);
    row.classList.toggle("is-search-match", matchedPaths.has(path));
  });

  scheduleExplorerContributorPopoverPosition();
  scheduleExplorerStickyParentsUpdate();
}

function getActiveExplorerSearchQuery() {
  return getActiveExplorerSearchRawValue()
    .trim()
    .toLocaleLowerCase("fr-FR");
}

function getActiveExplorerSearchRawValue() {
  const context = getActiveExplorerContext();
  return String(context.activeAxis === "template"
    ? explorerTemplateAxisState.search
    : context.searchByAxis[context.activeAxis] ?? "");
}

function createExplorerSearchText(seriesRow) {
  return [
    seriesRow.description,
    seriesRow.hierarchyPath,
    String(seriesRow.hierarchyPath ?? "").replaceAll(">", "/")
  ]
    .join(" ")
    .toLocaleLowerCase("fr-FR");
}


// Rows don't all share the same height — descriptions can wrap onto 2 or 3
// lines — so the sticky offset for a nested parent row must be the actual
// summed height of its ancestor rows, not indentLevel * a uniform guess.
function getExplorerAncestorStickyHeight(row, rowHeights) {
  return getHierarchyAncestorPaths(row.dataset.hierarchyPath).reduce((sum, path) => {
    return sum + (rowHeights.get(path) ?? EXPLORER_STICKY_PARENT_ROW_HEIGHT);
  }, 0);
}

function setStickyParentPosition(row, isParent, rowHeights) {
  if (!isParent) {
    row.style.removeProperty("--sticky-top");
    return;
  }

  const headerHeight = elements.explorerTable.querySelector("thead")?.getBoundingClientRect().height ?? 0;
  const ancestorHeight = getExplorerAncestorStickyHeight(row, rowHeights);
  row.style.setProperty("--sticky-top", `${headerHeight + ancestorHeight}px`);
}

export function scheduleExplorerStickyParentsUpdate() {
  if (explorerStickyFrame) return;

  explorerStickyFrame = requestAnimationFrame(() => {
    explorerStickyFrame = 0;
    updateExplorerStickyParents();
  });
}

function updateExplorerStickyParents() {
  if (!elements.explorerTableWrap) return;

  const rows = [...elements.explorerTable.querySelectorAll("tbody tr[data-normalized-path]")];
  const headerHeight = elements.explorerTable.querySelector("thead")?.getBoundingClientRect().height ?? 0;
  const rowHeights = new Map(rows.map((row) => [row.dataset.normalizedPath, row.getBoundingClientRect().height]));
  const scrollTop = elements.explorerTableWrap.scrollTop;
  const stickyStack = new Map();

  rows.forEach((row) => {
    row.classList.remove("is-sticky-parent");

    if (!row.classList.contains("is-tree-parent") || row.hidden) return;

    const indentLevel = Number(row.dataset.indentLevel) || 0;
    const activationTop = scrollTop + headerHeight + getExplorerAncestorStickyHeight(row, rowHeights);

    if (row.offsetTop > activationTop) return;

    stickyStack.set(indentLevel, row);
    [...stickyStack.keys()].forEach((level) => {
      if (level > indentLevel) stickyStack.delete(level);
    });
  });

  stickyStack.forEach((row) => {
    row.classList.add("is-sticky-parent");
  });
}

function hasCollapsedExplicitAncestor(path, explicitPaths) {
  const parts = splitHierarchyPath(path);
  const expandedPaths = getActiveExplorerExpandedPaths();

  for (let index = 0; index < parts.length - 1; index += 1) {
    const ancestor = normalizeHierarchyPath(parts.slice(0, index + 1).join(" > "));
    if (explicitPaths.has(ancestor) && !expandedPaths.has(ancestor)) return true;
  }

  return false;
}

function getParentPathsFromRenderedRows(rows) {
  return getParentPaths(rows.map((row) => ({
    hierarchyPath: row.dataset.hierarchyPath
  })));
}

function getExplicitPathsFromRenderedRows(rows) {
  return new Set(rows.map((row) => row.dataset.normalizedPath).filter(Boolean));
}

// Clicking an XY header leaf (see renderExplorerXYHeader) selects that
// column on its own, the same way clicking a body cell already sets both
// the row and the column together (see selectExplorerRow's xyColumnCode) -
// this just skips the row half of it, since no row was clicked.
function selectExplorerXYColumn(code) {
  const series = lastRenderedExplorerTableSeries;
  if (!series?.xy || !code) return;

  const context = getActiveExplorerContext();
  const columnIsX = series.columnAxis === "x";
  if (getLatestState()?.impossibleXYCombinations?.isImpossible(
    getActiveExplorerTemplate()?.tableId,
    columnIsX ? code : context.selectedXCode,
    columnIsX ? context.selectedYCode : code
  )) return;

  hasInteractedWithExplorerSelection = true;
  context[columnIsX ? "selectedXCode" : "selectedYCode"] = code;
  syncExplorerXYColumnSelection(series);

  if (getLatestState()) {
    saveExplorerScrollPosition();
    refreshExplorerSelectionOnly(getLatestState());
    return;
  }
  applyExplorerSelection();
}

function selectExplorerRow(pointCode, options = {}) {
  const { shouldFocus = false, cellColumnIndex, cellDate = "", xyColumnCode } = options;
  const context = getActiveExplorerContext();
  if (isExplorerXYView() && getLatestState()?.impossibleXYCombinations?.isImpossible(
    getActiveExplorerTemplate()?.tableId,
    xyColumnCode ?? context.selectedXCode,
    pointCode || context.selectedYCode
  )) return;
  clearExplorerCountrySearch();
  hasInteractedWithExplorerSelection = true;
  const activeAxis = context.activeAxis;

  // Only overwrite the highlighted cell when a specific cell was clicked
  // (see the click handler). Row-only selection — keyboard nav, hierarchy
  // toggles — leaves whichever column was last picked untouched.
  if (Number.isFinite(cellColumnIndex)) {
    context.selectedCellColumnIndex = cellColumnIndex;
  }
  if (cellDate) {
    context.selectedReferenceLabel = cellDate;
    context.selectedCellColumnIndex = 0;
  }

  if (activeAxis === "y") {
    context.selectedYCode = pointCode || context.selectedYCode;
  } else if (activeAxis === "z") {
    context.selectedZCode = pointCode || context.selectedZCode;
  } else {
    context.selectedXCode = pointCode || context.selectedXCode;
  }
  if (isExplorerXYView() && xyColumnCode !== undefined) {
    if (activeAxis === "y") context.selectedXCode = xyColumnCode;
    else context.selectedYCode = xyColumnCode;
  }
  syncExplorerXYColumnSelection();
  const selectedCode = getSelectedExplorerCodeForActiveAxis();

  // A genuine click on a KRI row is the one case where the formula panel
  // SHOULD follow the selection - as opposed to browsing another template's
  // cells via a formula's own cellref/kriref links (see
  // openExplorerKriFormulaCellRef and peekExplorerRowByCode).
  if (explorerContextTopic === "kri-formula" && activeAxis === "y" && getActiveExplorerTemplate()?.tableId === "KRI") {
    pinnedKriFormulaCode = selectedCode;
  }

  // Both callers of shouldFocus (a click, or Enter/Space on an already
  // keyboard-focused row) act on a row that's necessarily on-screen already
  // - scrollIntoView: false keeps this to the a11y focus() move only, with
  // no forced scroll (see focusSelectedExplorerRow).
  if (getLatestState()) {
    saveExplorerScrollPosition();
    refreshExplorerSelectionOnly(getLatestState());
    if (shouldFocus && selectedCode) focusSelectedExplorerRow(false);
    return;
  }

  applyExplorerSelection();
  if (shouldFocus && selectedCode) focusSelectedExplorerRow(false);
}

// A cell flagged opens-into-next-duplicate has had its shared border with
// the next cell removed (see markDuplicateExplorerXYGroupLabels) because
// that next cell is blank and restates the same concept - the two read as
// one continuous region. When the first one is the selected column's own
// header, the highlight needs to visibly continue across that open border
// instead of stopping dead against it, so walk the chain (it can be more
// than one hop long) and highlight every cell still open to the next.
function highlightExplorerXYOpenDuplicateChain(header) {
  let current = header;
  while (current?.classList.contains("opens-into-next-duplicate")) {
    const next = current.nextElementSibling;
    if (!next?.classList.contains("is-duplicate-label")) break;
    next.classList.add("is-selected-date-header");
    current = next;
  }
}

function applyExplorerSelection() {
  const rows = [...elements.explorerTable.querySelectorAll("tbody tr")];

  elements.explorerTable.querySelectorAll(".is-selected-date-column, .is-selected-date-header, .is-selected-year-header").forEach((element) => {
    element.classList.remove("is-selected-date-column", "is-selected-date-header", "is-selected-year-header");
  });

  rows.forEach((row) => {
    row.classList.remove(
      "is-selected",
      "is-ancestor",
      "is-family",
      "is-descendant",
      "is-selected-child",
      "is-leaf-parent-highlight",
      "is-leaf-sibling-highlight",
      // A real selection/render is exactly when a formula-panel "peek"
      // highlight (see peekExplorerRowByCode) should stop being shown.
      "is-peek-highlighted"
    );
    row.removeAttribute("aria-selected");
    row.style.removeProperty("--highlight-start");
    row.style.removeProperty("--parent-highlight-start");
    row.querySelectorAll("td.is-selected-cell").forEach((cell) => cell.classList.remove("is-selected-cell"));
  });

  if (explorerGlobalDisplayMode !== "focus") {
    const selectedColumnIndex = getActiveExplorerContext().selectedCellColumnIndex ?? 0;
    const selectedHeader = elements.explorerTable.querySelector(`thead th[data-explorer-date-column="${selectedColumnIndex}"]`);
    selectedHeader?.classList.add("is-selected-date-header");
    highlightExplorerXYOpenDuplicateChain(selectedHeader);
    const selectedYearHeader = [...elements.explorerTable.querySelectorAll("thead th.explorer-year-header")].find((header) => (
      selectedColumnIndex >= Number(header.dataset.explorerYearColumnStart)
      && selectedColumnIndex <= Number(header.dataset.explorerYearColumnEnd)
    ));
    selectedYearHeader?.classList.add("is-selected-year-header");
  }

  syncExplorerContributorHighlights();

  const selectedCode = getSelectedExplorerCodeForActiveAxis();
  if (!selectedCode) return;

  const selectedRow = rows.find((row) => row.dataset.pointCode === selectedCode);
  const selectedPath = selectedRow?.dataset.normalizedPath || "";
  const selectedIndentLevel = Number(selectedRow?.dataset.indentLevel) || 0;
  const highlightStart = getExplorerHighlightStart(selectedIndentLevel);

  if (selectedPath) {
    const orderedAncestorPaths = getHierarchyAncestorPaths(selectedRow.dataset.hierarchyPath);
    const ancestorPaths = new Set(orderedAncestorPaths);
    const isSelectedLeaf = selectedRow.dataset.isParent !== "true";
    const parentPath = normalizeHierarchyPath(selectedRow.dataset.parentPath);

    rows.forEach((row) => {
      const path = row.dataset.normalizedPath || "";
      const isSelectedChild = path.startsWith(`${selectedPath} > `);
      row.classList.toggle("is-selected-child", isSelectedChild);
      row.classList.toggle("is-ancestor", ancestorPaths.has(path));
      if (isSelectedChild) row.style.setProperty("--highlight-start", highlightStart);
    });

    if (isSelectedLeaf && parentPath) {
      applyLeafFamilyHighlight(rows, selectedRow, parentPath);
    }
  }

  const selectedCellColumnIndex = getActiveExplorerContext().selectedCellColumnIndex ?? 0;

  rows.forEach((row) => {
    if (row.dataset.pointCode === selectedCode) {
      row.classList.add("is-selected");
      row.setAttribute("aria-selected", "true");
      row.style.setProperty("--highlight-start", highlightStart);
      const selectedCell = row.querySelector(`td[data-explorer-cell-column="${selectedCellColumnIndex}"]`);
      if (selectedCell) selectedCell.classList.add("is-selected-cell");
    }
  });
}

function applyLeafFamilyHighlight(rows, selectedRow, parentPath) {
  const parentRow = rows.find((row) => row.dataset.normalizedPath === parentPath);
  const parentHighlightStart = getExplorerHighlightStart(Number(parentRow?.dataset.indentLevel) || 0);

  selectedRow.style.setProperty("--parent-highlight-start", parentHighlightStart);

  rows.forEach((row) => {
    const path = row.dataset.normalizedPath || "";

    if (path === parentPath) {
      row.classList.add("is-leaf-parent-highlight");
      row.style.setProperty("--highlight-start", parentHighlightStart);
      return;
    }

    if (row !== selectedRow && path.startsWith(`${parentPath} > `)) {
      row.classList.add("is-leaf-sibling-highlight");
      row.style.setProperty("--highlight-start", parentHighlightStart);
    }
  });
}

function getExplorerHighlightStart(indentLevel) {
  const offset = elements.explorerTable.classList.contains("has-taxonomy-timeline") ? 8 : 18;
  return `${offset + (indentLevel * 18)}px`;
}

function moveExplorerSelection(direction) {
  const rows = getVisibleSelectableExplorerRows();
  if (rows.length === 0) return;

  const focusedRow = document.activeElement?.closest?.("tbody tr[data-point-code]");
  const currentCode = getSelectedExplorerCodeForActiveAxis() || focusedRow?.dataset.pointCode || "";
  const currentIndex = rows.findIndex((row) => row.dataset.pointCode === currentCode);
  const fallbackIndex = direction > 0 ? 0 : rows.length - 1;
  const nextIndex = currentIndex === -1
    ? fallbackIndex
    : Math.min(Math.max(currentIndex + direction, 0), rows.length - 1);

  setSelectedExplorerCodeForActiveAxis(rows[nextIndex].dataset.pointCode);
  recordExplorerSelectionHistory(getLatestState());
  refreshExplorerSelectionChrome(getLatestState(), { selectionOnly: true });
  applyExplorerSelection();
  focusSelectedExplorerRow();
}

function setSelectedExplorerCodeForActiveAxis(pointCode) {
  hasInteractedWithExplorerSelection = true;
  const context = getActiveExplorerContext();

  if (context.activeAxis === "y") {
    context.selectedYCode = pointCode;
  } else if (context.activeAxis === "z") {
    context.selectedZCode = pointCode;
  } else {
    context.selectedXCode = pointCode || EXPLORER_TARGET.xAxisRcCode;
  }
}

function getVisibleSelectableExplorerRows() {
  return [...elements.explorerTable.querySelectorAll("tbody tr[data-point-code]")]
    .filter((row) => !row.hidden);
}

// Clicking a KRI reference inside the formula panel (see
// renderExplorerKriFormulaNode) should let the user see which row that
// reference points to, without treating it as an actual selection: the
// formula panel itself must stay exactly as it is - only an explicit click
// on a row in the table changes the real selection (see selectExplorerRow).
// So this only scrolls to and highlights the row, deliberately not touching
// context.selectedYCode/applyExplorerSelection - it's a preview, not a pick.
function peekExplorerRowByCode(code) {
  if (!code) return;

  // If a cellref click (see openExplorerKriFormulaCellRef) has since
  // navigated the main view away from the KRI template, there is no KRI row
  // left to scroll to in place - fall back to a real jump back to it.
  if (getActiveExplorerTemplate()?.tableId !== "KRI") {
    if (openExplorerPoint({ tableId: "KRI", yCode: code })) {
      const state = getLatestState();
      if (state) rerenderApp(state);
    }
    return;
  }

  elements.explorerTable.querySelectorAll("tbody tr.is-peek-highlighted").forEach((row) => {
    row.classList.remove("is-peek-highlighted");
  });

  if (!jumpToExplorerKriPageForCode(code)) return;
  const target = elements.explorerTable.querySelector(`tbody tr[data-point-code="${CSS.escape(code)}"]`);
  if (!target) return;

  target.classList.add("is-peek-highlighted");
  scrollExplorerRowIntoViewQuickly(target);
}

// KRI's row axis only ever renders one page at a time (see
// EXPLORER_KRI_PAGE_SIZE) - a code not on the current page doesn't exist in
// the DOM (or even in the computed series) yet, so jumping to it (a kriref
// peek, or opening a real selection via focusSelectedExplorerRow) means
// finding which page it's actually on and switching there first. If an
// active search would hide it, the search is cleared - the point of
// jumping to a specific reference is to see it, not to stay filtered.
// Returns false only when the code genuinely doesn't exist in this dataset.
function jumpToExplorerKriPageForCode(code) {
  const template = getActiveExplorerTemplate();
  if (!code || template?.tableId !== "KRI") return false;

  const state = getLatestState();
  if (!state) return false;

  const hadSearch = Boolean(explorerAdvancedSearchQuery);
  if (hadSearch) clearExplorerAdvancedSearch();

  const allCodes = getExplorerAxisPointsConfig(state, template.tableId, "y", template.id).map((point) => point.code);
  const index = allCodes.indexOf(code);
  if (index === -1) return false;

  const targetPage = Math.floor(index / EXPLORER_KRI_PAGE_SIZE);
  const pageChanged = targetPage !== explorerKriPageIndex;
  explorerKriPageIndex = targetPage;
  // renderExplorer resets the page to 0 whenever this key changes (a
  // genuinely new row set) - update it to match the post-clear state here
  // too, or that reset would immediately override the jump just made above.
  explorerKriPageResetKey = `${activeExplorerTemplateId}:${state.activeDatasetId}:${state.selectedJst}:${explorerAdvancedSearchQuery}`;
  if (pageChanged || hadSearch) rerenderApp(state);
  return true;
}

function clearExplorerAdvancedSearch() {
  explorerAdvancedSearchQuery = "";
  explorerAdvancedSearchCache = null;
  if (elements.explorerAdvancedSearch) elements.explorerAdvancedSearch.value = "";
  const url = createUrlState();
  setOrDeleteUrlParam(url, EXPLORER_SEARCH_URL_PARAM, "");
  replaceExplorerUrlState(url);
}

// A plain instant jump feels like nothing happened, and the browser's native
// "smooth" scrollIntoView can take a while on a long table (it scales with
// distance) - so animate the scroll ourselves over a short, fixed duration:
// fast, but still visibly a scroll.
function scrollExplorerRowIntoViewQuickly(target, duration = 160) {
  const wrap = elements.explorerTableWrap;
  if (!wrap) {
    target.scrollIntoView({ block: "center", behavior: "instant" });
    return;
  }

  const wrapRect = wrap.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const delta = (targetRect.top - wrapRect.top) - (wrapRect.height / 2 - targetRect.height / 2);
  const startTop = wrap.scrollTop;
  const endTop = Math.max(0, Math.min(startTop + delta, wrap.scrollHeight - wrap.clientHeight));
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - (1 - progress) * (1 - progress);
    wrap.scrollTop = startTop + (endTop - startTop) * eased;
    if (progress < 1) requestAnimationFrame(step);
  }

  requestAnimationFrame(step);
}

// scrollIntoView: false is for a plain click on an already-visible row/cell
// (see selectExplorerRow's shouldFocus) - the user just clicked it, so it
// cannot possibly be off-screen, and forcibly recentering the table on
// every click was an unwanted side effect the user explicitly rejected.
// Only the "reveal a selection that might genuinely be off-screen" callers
// (initial template load, template switch, axis-tab switch, cross-template
// cellref navigation) want the actual scroll.
function focusSelectedExplorerRow(scrollIntoView = true) {
  // For KRI, renderExplorer already made sure the selected code's own page
  // was what got fetched (see its shouldFocusOpenedExplorerPoint check) -
  // nothing left to do here but find the row it already rendered.
  const selectedCode = getSelectedExplorerCodeForActiveAxis();
  const row = elements.explorerTable.querySelector(`tbody tr[data-point-code="${CSS.escape(selectedCode)}"]`);
  // Reported false lets the caller keep its "still need to reveal this"
  // flag set instead of clearing it - the row can genuinely not exist yet
  // on an early render pass (data still loading, a filter not yet applied,
  // KRI paginated to the wrong page), and silently giving up here meant the
  // scroll never happened even once real data arrived on a later render.
  if (!row || row.hidden) return false;

  row.focus({ preventScroll: true });
  if (!scrollIntoView) return true;
  // Keep the scroll inside the table. Native scrollIntoView also scrolls
  // overflow:hidden ancestors (including the whole Explorer panel), which
  // can move the filters and axis buttons underneath the application header.
  const selectedCell = row.querySelector("td.is-selected-cell");
  const wrap = elements.explorerTableWrap;
  if (!wrap) return true;
  const target = selectedCell ?? row;
  const wrapRect = wrap.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const centeredTop = wrap.scrollTop + targetRect.top - wrapRect.top
    - (wrapRect.height - targetRect.height) / 2;
  wrap.scrollTop = Math.max(0, centeredTop);
  if (selectedCell) {
    if (targetRect.right > wrapRect.right) {
      wrap.scrollLeft += targetRect.right - wrapRect.right;
    } else if (targetRect.left < wrapRect.left) {
      wrap.scrollLeft += targetRect.left - wrapRect.left;
    }
  }
  return true;
}

export function saveExplorerScrollPosition() {
  if (!elements.explorerTableWrap) return;

  const context = getActiveExplorerContext();
  if (context.activeAxis === "template") {
    explorerTemplateAxisState.scroll = {
      left: elements.explorerTableWrap.scrollLeft,
      top: elements.explorerTableWrap.scrollTop
    };
    return;
  }

  context.scrollByAxis[context.activeAxis] = {
    left: elements.explorerTableWrap.scrollLeft,
    top: elements.explorerTableWrap.scrollTop
  };
}

function restoreExplorerScrollPosition() {
  if (!elements.explorerTableWrap) return;

  const context = getActiveExplorerContext();
  const position = context.activeAxis === "template"
    ? explorerTemplateAxisState.scroll
    : context.scrollByAxis[context.activeAxis] ?? { left: 0, top: 0 };
  elements.explorerTableWrap.scrollLeft = position.left;
  elements.explorerTableWrap.scrollTop = position.top;
  scheduleExplorerStickyParentsUpdate();
}
