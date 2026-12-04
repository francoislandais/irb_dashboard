import { parseCsv } from "./data/csvParser.js?v=20260917-kri-formula";
import { parseInstitutionDictionaryCsv } from "./data/institutionDictionary.js?v=20260925-institution-dictionary";
import { removeEmptyReferenceColumns, validateCsvDataset } from "./data/csvSchema.js?v=20260925-institution-id";
import { expandScaledReferenceValues } from "./data/core/valueScale.js";
import { buildDataIndexes, getIndexedInstitutionIds } from "./data/dataIndex.js?v=20260925-institution-id";
import { normalizeGeographicCountryAxisCodes } from "./data/geographicCountryAxis.js";
import { normalizeIrrbbCurrencyAxisCodes } from "./data/irrbbCurrencyAxis.js";
import { loadTaxonomyDimensionData } from "./data/taxonomyDimensionData.js?v=20261003-startup-progress";
import { loadExplorerDefaultExpandDepth } from "./data/explorerDefaultExpandDepth.js?v=20260917-kri-formula";
import { loadExplorerTemplateGroups } from "./data/explorerTemplateGroups.js?v=20260917-funding-plan-last";
import { loadExplorerKriFormulas } from "./data/explorerKriFormula.js?v=20261005-formula-navigation";
import { loadImpossibleXYCombinations } from "./data/impossibleXYCombinations.js?v=20260917-kri-formula";
import {
  clearStoredDatasetFileHandle,
  clearStoredFileHandle,
  getStoredDatasetFileHandles,
  getStoredFileHandle,
  hasReadPermission,
  isFileSystemAccessSupported,
  openCsvFile,
  readFileFromHandle,
  storeDatasetFileHandle,
  storeFileHandle
} from "./data/localFileSource.js?v=20260704-local-source";
import { createDataStore } from "./data/dataStore.js?v=20261204-credit-peer-toggles";
import { renderAppState, wireUi } from "./ui/dataScreen.js?v=20261204-explorer-scroll-boundary";
import {
  buildStandaloneHtml,
  getStandaloneModuleDependencies,
  resolveStandaloneModulePath
} from "./standaloneExport.mjs?v=20261003-startup-progress";
import { createUrlState, readUrlStateParams, replaceUrlState } from "./ui/urlState.js";

const store = createDataStore();
const INSTITUTION_URL_PARAM = "institution";
const LEGACY_JST_URL_PARAM = "jst";
const MODULE_URL_PARAM = "module";
const DATASET_URL_PARAM = "dataset";
const HEADER_URL_PARAM = "header";
const UNIT_URL_PARAM = "unit";
const PEERS_EXCLUDED_URL_PARAM = "peers_excluded";
const PEER_DISPLAY_MODE_URL_PARAM = "peer_mode";
const MODULE_URL_VALUES = new Set(["explorer", "irb", "credit-risk", "approaches", "irb-mechanics", "irb-grades", "irb-grade-density", "capital-impact"]);
const MODULE_URL_ALIASES = new Map([["cet-1", "irb"]]);
const standaloneData = window.__AGORA_STANDALONE_DATA__ ?? null;
let currentCsvText = standaloneData?.csvText ?? "";
let currentCsvFileName = standaloneData?.fileName ?? "";
const csvTextByDatasetId = new Map();
let taxonomyLoadSequence = 0;

if (standaloneData) document.body.classList.add("is-standalone-app");

const actions = {
  getState() {
    return store.getState();
  },

  async chooseFile() {
    try {
      const source = await openCsvFile();
      if (!source) return;

      if (source.kind === "persistent") {
        const datasetId = createDatasetId("local");
        await storeFileHandle(source.handle);
        await storeDatasetFileHandle({ id: datasetId, fileName: source.file.name, handle: source.handle });
        await loadFile(source.file, source.handle ?? null, {
          datasetId,
          datasetLabel: source.file.name,
          source: "local"
        });
      } else {
        await clearStoredFileHandle();
        await loadFile(source.file, null, {
          datasetId: createDatasetId("session"),
          datasetLabel: source.file.name,
          source: "session"
        });
      }
    } catch (error) {
      if (isPickerAbort(error)) return;
      store.setError(error);
    }
  },

  async reloadFile() {
    const state = store.getState();
    const handle = state.fileHandle ?? await getStoredFileHandle();
    if (!handle) {
      await actions.chooseFile();
      return;
    }

    try {
      const file = await readFileFromHandle(handle);
      await loadFile(file, handle, {
        datasetId: state.activeDatasetId || createDatasetId("local"),
        datasetLabel: state.fileName || file.name,
        source: "local"
      });
    } catch (error) {
      store.setError(error);
    }
  },

  async forgetFile() {
    const state = store.getState();
    if (state.activeDatasetId) {
      csvTextByDatasetId.delete(state.activeDatasetId);
      await clearStoredDatasetFileHandle(state.activeDatasetId);
      await clearStoredFileHandle();
      store.forgetDataset(state.activeDatasetId);
      updateUrlDatasetParam(store.getState().activeDatasetId);
      updateUrlModuleParam(store.getState().activeModule);
      return;
    }
    await clearStoredFileHandle();
    store.reset();
    updateUrlDatasetParam("");
  },

  async setActiveDataset(datasetId) {
    const dataset = store.getState().datasets.find((candidate) => candidate.id === datasetId);
    if (dataset?.isLoaded === false) {
      try {
        const file = await readFileFromHandle(dataset.fileHandle);
        await loadFile(file, dataset.fileHandle, {
          datasetId: dataset.id,
          datasetLabel: dataset.label || dataset.fileName,
          source: dataset.source || "local"
        });
      } catch (error) {
        store.setError(error);
        return;
      }
    } else {
      store.setActiveDataset(datasetId);
    }
    updateUrlDatasetParam(store.getState().activeDatasetId);
    updateUrlModuleParam(store.getState().activeModule);
    updateUrlInstitutionParam(store.getState().selectedInstitutionId);
    applyUrlPeerExclusions(store.getState().jstOptions);
    updateUrlPeerExclusionsParam(store.getState());
  },

  updateDatasetLabel(label) {
    store.setDatasetLabel(label);
  },

  updateSelectedInstitution(institutionId) {
    store.setSelectedInstitutionId(institutionId);
    updateUrlInstitutionParam(institutionId);
  },

  updateSelectedJst(jstCode) {
    actions.updateSelectedInstitution(jstCode);
  },

  loadInstitutionDictionary(csvText, fileName) {
    try {
      store.setInstitutionDictionary(parseInstitutionDictionaryCsv(csvText), fileName);
    } catch (error) {
      store.setInstitutionDictionaryError(error);
    }
  },

  setInstitutionDictionaryError(error) {
    store.setInstitutionDictionaryError(error);
  },

  updateSelectedUnit(unit) {
    store.setSelectedUnit(unit);
    updateUrlUnitParam(store.getState().selectedUnit);
  },

  updatePeerJstCodes(peerJstCodes) {
    store.setPeerJstCodes(peerJstCodes);
    updateUrlPeerExclusionsParam(store.getState());
  },

  updateCreditRiskPeerJstCodes(peerJstCodes) {
    store.setCreditRiskPeerJstCodes(peerJstCodes);
  },

  updatePeerDisplayMode(peerDisplayMode) {
    store.setPeerDisplayMode(peerDisplayMode);
    updateUrlPeerDisplayModeParam(store.getState().peerDisplayMode);
  },

  updateExplorerTaxonomy(referenceDate = "") {
    return applyTaxonomyDimensionData(referenceDate);
  },

  setActiveModule(activeModule) {
    store.setActiveModule(activeModule);
    updateUrlModuleParam(activeModule);
  },

  async exportStandalone() {
    try {
      await exportStandaloneHtml();
    } catch (error) {
      store.setError(error);
    }
  }
};

const initialModule = getUrlModuleParam();
if (initialModule) store.setActiveModule(initialModule);
store.setPeerDisplayMode(getUrlPeerDisplayModeParam());
updateUrlPeerDisplayModeParam(store.getState().peerDisplayMode);
store.setSelectedUnit(getUrlUnitParam());
updateUrlUnitParam(store.getState().selectedUnit);

async function loadFile(file, handle, options = {}) {
  const text = await file.text();
  if (!document.body.classList.contains("is-app-loading")) setStartupStage("indexing");
  currentCsvText = text;
  currentCsvFileName = file.name;
  await loadCsvText(text, file.name, handle, new Date(), options);
}

async function loadCsvText(text, fileName, handle, loadedAt, options = {}) {
  const rawParsed = parseCsv(text);
  const expanded = expandScaledReferenceValues(rawParsed);
  normalizeGeographicCountryAxisCodes(expanded.columns, expanded.rows);
  normalizeIrrbbCurrencyAxisCodes(expanded.columns, expanded.rows);
  const parsed = removeEmptyReferenceColumns(expanded.columns, expanded.rows);
  validateCsvDataset(parsed.columns, parsed.rows);
  const dataIndexes = buildDataIndexes(parsed.columns, parsed.rows);
  const institutionOptions = getIndexedInstitutionIds({ dataIndexes });
  const extractionTimestamp = getExtractionTimestamp(parsed.columns, parsed.rows);
  const datasetId = options.datasetId || createDatasetId(options.source || "local");
  csvTextByDatasetId.set(datasetId, text);
  store.setData({
    file: { name: fileName },
    fileHandle: handle,
    columns: parsed.columns,
    dataIndexes,
    datasetId,
    datasetLabel: options.datasetLabel || fileName,
    extractionTimestamp,
    source: options.source || "local",
    institutionOptions,
    jstOptions: institutionOptions,
    rows: parsed.rows,
    loadedAt
  });
  updateUrlDatasetParam(store.getState().activeDatasetId);
  updateUrlModuleParam(store.getState().activeModule);

  const urlInstitution = getUrlInstitutionParam();
  const matchedInstitution = findMatchingInstitutionId(institutionOptions, urlInstitution);
  if (matchedInstitution) store.setSelectedInstitutionId(matchedInstitution);
  applyUrlPeerExclusions(institutionOptions);
}

function getExtractionTimestamp(columns, rows) {
  const index = columns.findIndex((column) => (
    ["extraction_timestamp", "extraction timestamp"].includes(String(column ?? "").trim().toLowerCase())
  ));
  if (index === -1) return "";
  return String(rows[0]?.[index] ?? "").trim();
}

async function loadStandaloneData() {
  if (!hasStandaloneCsvData()) return false;

  currentCsvText = await readStandaloneCsvText(standaloneData);
  setStartupStage("indexing");
  currentCsvFileName = standaloneData.fileName || "embedded-data.csv";
  await loadCsvText(
    currentCsvText,
    currentCsvFileName,
    null,
    new Date(standaloneData.loadedAt || Date.now()),
    {
      datasetId: "embedded",
      datasetLabel: "Données embarquées",
      source: "embedded"
    }
  );
  if (standaloneData.institutionDictionaryBase64) {
    const dictionaryCsvText = await readStandaloneCsvText({
      csvCompression: standaloneData.institutionDictionaryCompression,
      csvBase64: standaloneData.institutionDictionaryBase64,
      csvByteLength: standaloneData.institutionDictionaryByteLength
    });
    actions.loadInstitutionDictionary(
      dictionaryCsvText,
      standaloneData.institutionDictionaryFileName || "institution_dictionary.csv"
    );
  }
  store.setCapabilityNotice("Version portable : les données sont intégrées dans ce fichier HTML.");
  return true;
}

function hasStandaloneCsvData() {
  return Boolean(standaloneData?.csvText || standaloneData?.csvBase64);
}

async function readStandaloneCsvText(payload) {
  if (payload?.csvCompression === "gzip-base64" && payload.csvBase64) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("Ce navigateur ne permet pas de décompresser les données de cette version portable.");
    }
    const compressed = base64ToUint8Array(payload.csvBase64);
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).text();
  }
  return payload?.csvText ?? "";
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function getUrlInstitutionParam() {
  const params = readUrlStateParams();
  return params.get(INSTITUTION_URL_PARAM) ?? params.get(LEGACY_JST_URL_PARAM) ?? "";
}

function updateUrlInstitutionParam(institutionId) {
  const url = createUrlState();
  if (institutionId) {
    url.searchParams.set(INSTITUTION_URL_PARAM, institutionId);
  } else {
    url.searchParams.delete(INSTITUTION_URL_PARAM);
  }
  url.searchParams.delete(LEGACY_JST_URL_PARAM);
  replaceAppUrlState(url);
}

function getUrlModuleParam() {
  const module = readUrlStateParams().get(MODULE_URL_PARAM) ?? "";
  if (MODULE_URL_ALIASES.has(module)) return MODULE_URL_ALIASES.get(module);
  return MODULE_URL_VALUES.has(module) ? module : "";
}

function updateUrlModuleParam(activeModule) {
  const url = createUrlState();
  if (MODULE_URL_VALUES.has(activeModule)) {
    url.searchParams.set(MODULE_URL_PARAM, activeModule);
  } else {
    url.searchParams.delete(MODULE_URL_PARAM);
  }
  replaceAppUrlState(url);
}

function getUrlDatasetParam() {
  return readUrlStateParams().get(DATASET_URL_PARAM) ?? "";
}

function updateUrlDatasetParam(datasetId) {
  const url = createUrlState();
  if (datasetId) {
    url.searchParams.set(DATASET_URL_PARAM, datasetId);
  } else {
    url.searchParams.delete(DATASET_URL_PARAM);
  }
  replaceAppUrlState(url);
}

function getUrlPeerExclusionsParam() {
  return readUrlStateParams()
    .get(PEERS_EXCLUDED_URL_PARAM)
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean) ?? [];
}

function applyUrlPeerExclusions(jstOptions) {
  const excludedFromUrl = getUrlPeerExclusionsParam();
  if (excludedFromUrl.length === 0 || jstOptions.length === 0) return;

  const excludedNormalized = new Set(excludedFromUrl.map(normalizeJstForUrlMatch));
  const peerJstCodes = jstOptions.filter((jstCode) => (
    !excludedNormalized.has(normalizeJstForUrlMatch(jstCode))
  ));
  store.setPeerJstCodes(peerJstCodes.length > 0 ? peerJstCodes : jstOptions);
  updateUrlPeerExclusionsParam(store.getState());
}

function updateUrlPeerExclusionsParam(state = store.getState()) {
  const url = createUrlState();
  const jstOptions = state.jstOptions ?? [];
  const selectedPeers = new Set(state.peerJstCodes?.length ? state.peerJstCodes : jstOptions);
  const excludedPeers = jstOptions.filter((jstCode) => !selectedPeers.has(jstCode));

  if (excludedPeers.length > 0) {
    url.searchParams.set(PEERS_EXCLUDED_URL_PARAM, excludedPeers.join(","));
  } else {
    url.searchParams.delete(PEERS_EXCLUDED_URL_PARAM);
  }
  replaceAppUrlState(url);
}

function getUrlPeerDisplayModeParam() {
  return readUrlStateParams().get(PEER_DISPLAY_MODE_URL_PARAM) === "anonymised"
    ? "anonymised"
    : "explicit";
}

function updateUrlPeerDisplayModeParam(peerDisplayMode) {
  const url = createUrlState();
  url.searchParams.set(
    PEER_DISPLAY_MODE_URL_PARAM,
    peerDisplayMode === "anonymised" ? "anonymised" : "explicit"
  );
  replaceAppUrlState(url);
}

function getUrlUnitParam() {
  const unit = readUrlStateParams().get(UNIT_URL_PARAM) ?? "";
  return ["millions", "billions", "thousands", "euros"].includes(unit) ? unit : "millions";
}

function updateUrlUnitParam(unit) {
  const url = createUrlState();
  url.searchParams.set(UNIT_URL_PARAM, ["billions", "thousands", "euros"].includes(unit) ? unit : "millions");
  replaceAppUrlState(url);
}

function replaceAppUrlState(url) {
  replaceUrlState(url);
}

function findMatchingInstitutionId(institutionOptions, requestedInstitutionId) {
  if (!requestedInstitutionId) return "";

  const exactMatch = institutionOptions.find((institutionId) => institutionId === requestedInstitutionId);
  if (exactMatch) return exactMatch;

  const normalizedRequestedId = normalizeJstForUrlMatch(requestedInstitutionId);
  return institutionOptions.find((institutionId) => (
    normalizeJstForUrlMatch(institutionId) === normalizedRequestedId
  )) ?? "";
}

function normalizeJstForUrlMatch(value) {
  return String(value ?? "").replace(/[\s_-]+/g, "").toUpperCase();
}

async function exportStandaloneHtml() {
  const state = store.getState();
  const csvText = csvTextByDatasetId.get(state.activeDatasetId) || currentCsvText;
  const csvFileName = state.fileName || currentCsvFileName;
  if (!csvText) {
    throw new Error("Chargez un CSV avant d'exporter une version portable.");
  }

  const bundle = await getStandaloneBundle();
  const html = await buildStandaloneHtml(bundle, { csvText, fileName: csvFileName });
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const link = document.createElement("a");
  const safeName = csvFileName
    ? csvFileName.replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]+/gi, "-")
    : "agora-data";

  const downloadUrl = URL.createObjectURL(blob);
  link.href = downloadUrl;
  link.download = `agora-explorer-${safeName || "portable"}.html`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

async function getStandaloneBundle() {
  if (window.__AGORA_STANDALONE_BUNDLE__) {
    return window.__AGORA_STANDALONE_BUNDLE__;
  }

  const [indexHtml, stylesCss, creditRiskStylesCss, mappingCsv, taxonomyHistoryCsv, impossibleCombinationsCsv, defaultExpandDepthCsv, templateGroupsCsv, kriDictionaryCsv, kriDimensionMappingCsv, highchartsJs, highchartsTreemapJs, moduleSources] = await Promise.all([
    fetchAppText("index.html"),
    fetchAppText("src/styles.css"),
    fetchAppText("src/creditRiskStyles.css"),
    fetchAppText("assets/ITS_all_dimension_mapping.csv"),
    fetchAppText("assets/ITS_template_taxonomy_history.csv"),
    fetchAppText("assets/ITS_impossible_x_y.csv"),
    fetchAppText("assets/ITS_explorer_default_expand_depth.csv"),
    fetchAppText("assets/ITS_explorer_template_groups.csv"),
    fetchAppText("assets/KRI_dictionnary.csv"),
    fetchAppText("assets/KRI_dimension_mapping.csv"),
    fetchAppText("vendor/highcharts.js"),
    fetchAppText("vendor/highcharts-treemap.js"),
    collectStandaloneModuleSources("src/main.js")
  ]);

  return {
    assets: {
      "assets/ITS_all_dimension_mapping.csv": mappingCsv,
      "assets/ITS_template_taxonomy_history.csv": taxonomyHistoryCsv,
      "assets/ITS_impossible_x_y.csv": impossibleCombinationsCsv,
      "assets/ITS_explorer_default_expand_depth.csv": defaultExpandDepthCsv,
      "assets/ITS_explorer_template_groups.csv": templateGroupsCsv,
      "assets/KRI_dictionnary.csv": kriDictionaryCsv,
      "assets/KRI_dimension_mapping.csv": kriDimensionMappingCsv
    },
    highchartsJs,
    highchartsTreemapJs,
    indexHtml,
    moduleSources,
    stylesCss: `${stylesCss}\n${creditRiskStylesCss}`
  };
}

async function fetchAppText(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Impossible de préparer l'export portable : ${path} est introuvable.`);
  }
  return response.text();
}

async function collectStandaloneModuleSources(entryPath) {
  const sources = new Map();
  await collectStandaloneModuleSource(entryPath, sources);
  return Object.fromEntries(sources);
}

async function collectStandaloneModuleSource(path, sources) {
  if (sources.has(path)) return;

  const source = await fetchAppText(path);
  sources.set(path, source);

  const dependencies = getStandaloneModuleDependencies(path, source);
  await Promise.all(dependencies.map((dependencyPath) => collectStandaloneModuleSource(dependencyPath, sources)));
}

async function restoreLastFile() {
  if (!isFileSystemAccessSupported()) {
    store.setCapabilityNotice(
      "Votre navigateur ne permet pas de mémoriser l'accès au fichier. Le CSV pourra être chargé, mais il faudra le sélectionner à chaque nouvelle session."
    );
    return;
  }

  const handle = await getStoredFileHandle();
  const storedDatasets = await getStoredDatasetFileHandles();
  if (!handle && storedDatasets.length === 0) return;

  store.registerDatasetManifest(storedDatasets);

  store.setRestoring(true);
  try {
    const targetEntry = selectDatasetEntryToRestore(storedDatasets);
    if (targetEntry) {
      if (!(await hasReadPermission(targetEntry.handle))) {
        store.setRememberedFileReady(targetEntry.handle, targetEntry.fileName || targetEntry.handle.name || "");
        return;
      }
      const file = await readFileFromHandle(targetEntry.handle, { requestPermission: false });
      await loadFile(file, targetEntry.handle, {
        datasetId: targetEntry.id,
        datasetLabel: targetEntry.fileName || file.name,
        source: "local"
      });
      return;
    }

    if (!handle) return;
    if (!(await hasReadPermission(handle))) {
      store.setRememberedFileReady(handle, handle.name || "");
      return;
    }

    const file = await readFileFromHandle(handle, { requestPermission: false });
    await loadFile(file, handle, {
      datasetId: createDatasetId("local"),
      datasetLabel: file.name,
      source: "local"
    });
  } catch (error) {
    store.setError(error);
  } finally {
    store.setRestoring(false);
  }
}

function selectDatasetEntryToRestore(storedDatasets) {
  const entriesWithHandle = storedDatasets.filter((entry) => entry.handle);
  if (entriesWithHandle.length === 0) return null;

  const requestedDatasetId = getUrlDatasetParam();
  const requestedEntry = requestedDatasetId
    ? entriesWithHandle.find((entry) => entry.id === requestedDatasetId)
    : null;
  if (requestedEntry) return requestedEntry;

  return [...entriesWithHandle].sort((left, right) => (
    new Date(right.storedAt || 0) - new Date(left.storedAt || 0)
  ))[0];
}

function isPickerAbort(error) {
  return error?.name === "AbortError";
}

function createDatasetId(source) {
  return `${source || "dataset"}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

applyUrlHeaderVisibility();
wireHeaderVisibilityToggle();
startApplication();

// Header collapse is temporarily disabled: the header always stays visible,
// regardless of the "header" URL param, until this is revisited.
function applyUrlHeaderVisibility() {
  const shouldHideHeader = false;
  const shell = document.querySelector(".app-shell");
  const toggle = document.querySelector("#header-visibility-toggle");
  shell?.classList.toggle("is-header-hidden", shouldHideHeader);
  if (toggle) {
    toggle.setAttribute("aria-expanded", String(!shouldHideHeader));
    toggle.setAttribute("aria-label", shouldHideHeader ? "Show application header" : "Hide application header");
    toggle.title = shouldHideHeader ? "Show header" : "Hide header";
  }
}

function wireHeaderVisibilityToggle() {
  document.querySelector("#header-visibility-toggle")?.addEventListener("click", () => {
    const url = createUrlState();
    const shouldHideHeader = !document.querySelector(".app-shell")?.classList.contains("is-header-hidden");
    if (shouldHideHeader) url.searchParams.set(HEADER_URL_PARAM, "hidden");
    else url.searchParams.delete(HEADER_URL_PARAM);
    replaceUrlState(url);
    applyUrlHeaderVisibility();
  });
}

async function startApplication() {
  wireUi(actions);
  store.subscribe(renderAppState);
  renderAppState(store.getState());
  if (!hasStandaloneCsvData()) setStartupStage("downloading");

  try {
    await Promise.all([
      loadTaxonomyConfiguration(),
      loadImpossibleCombinations(),
      loadExplorerDefaultExpandDepthConfig(),
      loadExplorerTemplateGroupsConfig(),
      loadExplorerKriFormulasConfig(),
      hasStandaloneCsvData() ? loadStandaloneData() : restoreLastFile()
    ]);
  } catch (error) {
    store.setError(error);
  } finally {
    renderAppState(store.getState());
    await waitForApplicationPaint();
    revealApplication();
  }
}

function setStartupStage(activeStage) {
  const labels = {
    downloading: "Downloading...",
    decompressing: "Decompressing...",
    indexing: "Indexing..."
  };
  const status = document.querySelector("#startup-stage");
  if (status && labels[activeStage]) status.textContent = labels[activeStage];
  const progress = document.querySelector("#startup-progress");
  const fill = document.querySelector("#startup-progress-fill");
  const percent = document.querySelector("#startup-progress-label");
  progress?.classList.add("is-indeterminate");
  progress?.removeAttribute("aria-valuenow");
  progress?.setAttribute("aria-valuetext", labels[activeStage] || "Loading...");
  if (fill) fill.style.width = "";
  if (percent) percent.textContent = "";
}

function setStartupDownloadProgress({ loaded, total, done }) {
  if (done) {
    setStartupStage("indexing");
    return;
  }
  const progress = document.querySelector("#startup-progress");
  const fill = document.querySelector("#startup-progress-fill");
  const percent = document.querySelector("#startup-progress-label");
  if (!progress || !fill || !percent) return;
  if (!total) {
    progress.classList.add("is-indeterminate");
    progress.removeAttribute("aria-valuenow");
    progress.setAttribute("aria-valuetext", "Downloading...");
    fill.style.width = "";
    percent.textContent = "";
    return;
  }
  const value = Math.min(100, Math.round(loaded / total * 100));
  progress.classList.remove("is-indeterminate");
  progress.setAttribute("aria-valuenow", String(value));
  progress.setAttribute("aria-valuetext", `${value}% downloaded`);
  fill.style.width = `${value}%`;
  percent.textContent = `${value}%`;
}

function waitForApplicationPaint() {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
  });
}

function revealApplication() {
  const startupScreen = document.querySelector("#startup-screen");
  document.body.classList.remove("is-app-loading");
  document.body.classList.add("is-app-ready");
  startupScreen?.classList.add("is-leaving");
  window.setTimeout(() => startupScreen?.remove(), 220);
}

async function loadTaxonomyConfiguration() {
  try {
    await applyTaxonomyDimensionData("", hasStandaloneCsvData() ? undefined : setStartupDownloadProgress);
  } catch (error) {
    store.setDimensionMappingError(error);
  }
}

async function applyTaxonomyDimensionData(referenceDate = "", onDownloadProgress) {
  const sequence = ++taxonomyLoadSequence;
  try {
    const taxonomyData = await loadTaxonomyDimensionData({}, { referenceDate, onDownloadProgress });
    if (sequence === taxonomyLoadSequence) store.setTaxonomyDimensionData(taxonomyData);
  } catch (error) {
    if (sequence === taxonomyLoadSequence) store.setDimensionMappingError(error);
  }
}

async function loadImpossibleCombinations() {
  try {
    store.setImpossibleXYCombinations(await loadImpossibleXYCombinations());
  } catch (error) {
    store.setImpossibleXYCombinationsError(error);
  }
}

async function loadExplorerDefaultExpandDepthConfig() {
  try {
    store.setExplorerDefaultExpandDepth(await loadExplorerDefaultExpandDepth());
  } catch (error) {
    store.setExplorerDefaultExpandDepthError(error);
  }
}

async function loadExplorerTemplateGroupsConfig() {
  try {
    store.setExplorerTemplateGroups(await loadExplorerTemplateGroups());
  } catch (error) {
    store.setExplorerTemplateGroupsError(error);
  }
}

async function loadExplorerKriFormulasConfig() {
  try {
    store.setExplorerKriFormulas(await loadExplorerKriFormulas());
  } catch (error) {
    store.setExplorerKriFormulasError(error);
  }
}
