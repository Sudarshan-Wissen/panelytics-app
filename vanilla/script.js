(function(){
  "use strict";

  // ---------- Config ----------
  var PASS_RESULTS = ["HIRE", "MUST_HIRE"];
  var FAIL_RESULTS = ["REJECT", "KNOWLEDGE_GAP"];
  var EXCLUDED_RESULTS = ["NA"];
  var BATCH_SIZE = 400; // rows per UI refresh during streaming
  var MONTHS = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};

  var BASE_COLUMNS = [
    { key: "Panelist", label: "Panelist", numeric: false },
    { key: "Skill", label: "Skill", numeric: false },
    { key: "Round", label: "Round", numeric: false },
    { key: "Interviews", label: "Rounds taken", numeric: true },
    { key: "Passes", label: "Selected", numeric: true },
    { key: "ClearedR2", label: "Cleared R2", numeric: true, funnel: true },
    { key: "ClearedTechEd", label: "Cleared TechEd", numeric: true, funnel: true },
    { key: "Hit_Ratio_Pct", label: "Hit ratio", numeric: true, suffix: "%", pendingAware: true }
  ];
  var DETAILS_COLUMN = { key: "Details", label: "", numeric: false, sortable: false };
  var SIGNAL_COLUMN = { key: "Signal", label: "Signal", numeric: false, sortable: false };

  // Variables referenced in custom formulas that are only known once the whole
  // file has finished parsing. A custom formula that mentions any of these
  // shows "…" while streaming, same as the built-in downstream/hit columns.
  var PENDING_VARS = ["DownstreamRejected", "Selected", "HitRatio", "DownstreamRejectRate", "ClearedR2", "ClearedTechEd"];
  // Tokens blocked from custom formulas to keep eval scoped to arithmetic only.
  var FORMULA_BLOCKLIST = /constructor|prototype|window|document|eval|Function|import|require|globalThis|=>|;/i;
  var FORMULA_ALLOWED_CHARS = /^[0-9a-zA-Z_+\-*/%.()\s<>=!&|,?:]+$/;

  // ---------- State ----------
  var rowBuffer = [];
  var rowsSeen = 0;
  var unmappedResults = {};
  var roundMapping = {}; // raw "Interview Set Name" -> { round, count, id } — for the detection-check panel
  var roundMappingIdCounter = 0;
  var roundMappingIdToKey = {}; // id -> raw "Interview Set Name", so the UI never has to build selectors from raw text
  var roundOverrides = {}; // raw "Interview Set Name" -> manually assigned round, set from the detection-check panel
  var isFinal = false;
  var latestStats = [];
  var sortState = { key: "Hit_Ratio_Pct", dir: "desc" };
  var filters = { round: "ALL", search: "", minInterviews: 1, dateFrom: null, dateTo: null };
  var renderScheduled = false;
  var currentFileName = "";
  var currentWorkbook = null;
  var totalRowsKnown = null; // known upfront for Excel; null (indeterminate) while streaming CSV
  var EXCEL_EXTENSIONS = ["xlsx", "xls", "xlsm", "xlsb"];
  var assignedTechEdPanelist = {}; // candidate email (lowercase) -> panelist, read from the R1/R2 sheet's "Teched" assignment column
  var candidateSkill = {}; // candidate email (lowercase) -> skill/track, derived from the R1/R2 "Interview Set Name"
  var techedAssignmentColumnKey = null; // resolved actual header name for that assignment column, per load
  var r1r2DateColumnKey = null; // resolved actual header name for the interview date column on the R1/R2 sheet

  // Global toggles for what counts as a full Select — edited via the sidebar
  // checkboxes. Precedence: Final Status "Joined" (if enabled) beats TechEd
  // (if enabled and data exists), which beats R2 (if enabled, and only used
  // when there's no TechEd data at all for that candidate).
  var finalSelectSettings = {
    techEdSelect: true,
    r2Fallback: true,
    finalStatusJoined: true
  };
  var expandedGroups = {}; // panelist||round -> true, tracks which drill-down rows are open across re-renders
  var customColumns = []; // { id, name, formula, decimals, suffix }
  var customColIdCounter = 0;

  // ---------- DOM refs ----------
  var dropzone = document.getElementById("dropzone");
  var fileInput = document.getElementById("fileInput");
  var fileTypeError = document.getElementById("fileTypeError");
  var fileBar = document.getElementById("fileBar");
  var fileNameEl = document.getElementById("fileName");
  var changeFileBtn = document.getElementById("changeFileBtn");
  var toggleDropzoneBtn = document.getElementById("toggleDropzoneBtn");
  var sheetSelectWrap = document.getElementById("sheetSelectWrap");
  var sheetSelect = document.getElementById("sheetSelect");
  var techedSheetSelectWrap = document.getElementById("techedSheetSelectWrap");
  var techedSheetSelect = document.getElementById("techedSheetSelect");
  var techedColumnWarning = document.getElementById("techedColumnWarning");
  var progressSection = document.getElementById("progressSection");
  var meterFill = document.getElementById("meterFill");
  var meterCount = document.getElementById("meterCount");
  var meterStatus = document.getElementById("meterStatus");
  var warningsBox = document.getElementById("warningsBox");
  var roundMappingBox = document.getElementById("roundMappingBox");
  var roundMappingBody = document.getElementById("roundMappingBody");
  var summaryCards = document.getElementById("summaryCards");
  var summaryCardsEyebrow = document.getElementById("summaryCardsEyebrow");
  var dataCoverage = document.getElementById("dataCoverage");
  var dataCoverageBody = document.getElementById("dataCoverageBody");
  var finalSelectSection = document.getElementById("finalSelectSection");
  var controlsSection = document.getElementById("controlsSection");
  var tableSection = document.getElementById("tableSection");
  var scrollHint = document.getElementById("scrollHint");
  var tableHeadRow = document.getElementById("tableHeadRow");
  var tableBody = document.getElementById("tableBody");
  var emptyState = document.getElementById("emptyState");
  var roundFilter = document.getElementById("roundFilter");
  var searchInput = document.getElementById("searchInput");
  var minInterviewsInput = document.getElementById("minInterviewsInput");
  var dateFromInput = document.getElementById("dateFromInput");
  var dateToInput = document.getElementById("dateToInput");
  var resetBtn = document.getElementById("resetBtn");
  var exportBtn = document.getElementById("exportBtn");
  var formulasBtn = document.getElementById("formulasBtn");
  var formulasBtnLabel = document.getElementById("formulasBtnLabel");
  var closeDrawerBtn = document.getElementById("closeDrawerBtn");
  var formulasDrawer = document.getElementById("formulasDrawer");
  var drawerResizer = document.getElementById("drawerResizer");
  var customNameInput = document.getElementById("customNameInput");
  var customFormulaInput = document.getElementById("customFormulaInput");
  var customDecimalsInput = document.getElementById("customDecimalsInput");
  var customSuffixInput = document.getElementById("customSuffixInput");
  var addCustomBtn = document.getElementById("addCustomBtn");
  var customFormulaError = document.getElementById("customFormulaError");

  // ---------- Final select criteria ----------
  var techEdSelectCheckbox = document.getElementById("techEdSelectCheckbox");
  var r2FallbackCheckbox = document.getElementById("r2FallbackCheckbox");
  var finalStatusJoinedCheckbox = document.getElementById("finalStatusJoinedCheckbox");
  var finalOutcomeRuleText = document.getElementById("finalOutcomeRuleText");

  function updateFinalOutcomeRuleText(){
    var parts = [];
    if (finalSelectSettings.finalStatusJoined) parts.push('Final Status "Joined"');
    if (finalSelectSettings.techEdSelect) parts.push("TechEd Select");
    if (finalSelectSettings.r2Fallback) parts.push("R2 Select (no TechEd data)");
    finalOutcomeRuleText.textContent = parts.length
      ? parts.join(" → Selected · else ") + " → Selected · else Rejected"
      : "No criteria enabled. Everything counts as Rejected";
  }

  function onFinalSelectSettingChange(){
    finalSelectSettings.techEdSelect = techEdSelectCheckbox.checked;
    finalSelectSettings.r2Fallback = r2FallbackCheckbox.checked;
    finalSelectSettings.finalStatusJoined = finalStatusJoinedCheckbox.checked;
    updateFinalOutcomeRuleText();
    if (rowBuffer.length) scheduleRender(isFinal);
  }
  techEdSelectCheckbox.addEventListener("change", onFinalSelectSettingChange);
  r2FallbackCheckbox.addEventListener("change", onFinalSelectSettingChange);
  finalStatusJoinedCheckbox.addEventListener("change", onFinalSelectSettingChange);
  updateFinalOutcomeRuleText();
  var customColumnsList = document.getElementById("customColumnsList");

  // ---------- Sidebar wiring ----------
  // The ratio guide is docked open by default; the header button and the
  // in-panel button both toggle it, keeping the label in sync either way.
  function setSidebarVisible(visible){
    formulasDrawer.classList.toggle("hidden", !visible);
    formulasBtnLabel.textContent = visible ? "Hide ratio guide" : "Show ratio guide";
  }
  function toggleSidebar(){
    setSidebarVisible(formulasDrawer.classList.contains("hidden"));
  }
  formulasBtn.addEventListener("click", toggleSidebar);
  closeDrawerBtn.addEventListener("click", function(){ setSidebarVisible(false); });

  // ---------- Sidebar resize (drag the left edge) ----------
  // Only meaningful in the docked desktop layout (>900px) — below that the
  // sidebar stacks full-width below the table and the handle is hidden.
  var DRAWER_MIN_WIDTH = 280;
  var DRAWER_MAX_WIDTH = 640;
  var isResizingDrawer = false;

  function resizeDrawerTo(clientX){
    var newWidth = window.innerWidth - clientX;
    newWidth = Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, newWidth));
    formulasDrawer.style.width = newWidth + "px";
  }
  function startDrawerResize(){
    if (window.innerWidth <= 900) return; // stacked layout — handle is hidden anyway
    isResizingDrawer = true;
    drawerResizer.classList.add("dragging");
    document.body.style.userSelect = "none";
  }
  function stopDrawerResize(){
    if (!isResizingDrawer) return;
    isResizingDrawer = false;
    drawerResizer.classList.remove("dragging");
    document.body.style.userSelect = "";
  }

  drawerResizer.addEventListener("mousedown", function(e){
    startDrawerResize();
    e.preventDefault();
  });
  document.addEventListener("mousemove", function(e){
    if (!isResizingDrawer) return;
    resizeDrawerTo(e.clientX);
  });
  document.addEventListener("mouseup", stopDrawerResize);

  drawerResizer.addEventListener("touchstart", function(e){
    startDrawerResize();
    e.preventDefault();
  }, { passive: false });
  document.addEventListener("touchmove", function(e){
    if (!isResizingDrawer || !e.touches.length) return;
    resizeDrawerTo(e.touches[0].clientX);
    e.preventDefault();
  }, { passive: false });
  document.addEventListener("touchend", stopDrawerResize);

  // ---------- Custom ratio formulas ----------
  function evaluateFormula(expr, vars){
    try{
      var argNames = Object.keys(vars);
      var argValues = argNames.map(function(k){ return vars[k]; });
      var fn = new Function(argNames.join(","), "return (" + expr + ");");
      var result = fn.apply(null, argValues);
      return (typeof result === "number" && isFinite(result)) ? result : null;
    } catch(e){
      return null;
    }
  }

  function validateFormula(expr){
    if (!expr || !expr.trim()) return "Enter a formula.";
    if (!FORMULA_ALLOWED_CHARS.test(expr)) return "Formula can only use the listed variables, numbers, and math operators.";
    if (FORMULA_BLOCKLIST.test(expr)) return "That formula isn't allowed. Stick to arithmetic on the listed variables.";
    // Dry-run with sample numbers to catch syntax errors before adding the column.
    var sample = { Interviews: 10, Passes: 6, Fails: 4, DownstreamRejected: 2, Selected: 4, PassRate: 60, DownstreamRejectRate: 33.3, HitRatio: 66.7 };
    var testResult = evaluateFormula(expr, sample);
    if (testResult === null) return "Couldn't evaluate that formula. Check the syntax and variable names.";
    return null;
  }

  function formulaUsesPendingVar(expr){
    return PENDING_VARS.some(function(v){ return expr.indexOf(v) !== -1; });
  }

  function rowToFormulaVars(row){
    return {
      Interviews: row.Interviews,
      Passes: row.Passes,
      Fails: row.Interviews - row.Passes,
      ClearedR2: row.ClearedR2 === null ? null : row.ClearedR2,
      ClearedTechEd: row.ClearedTechEd === null ? null : row.ClearedTechEd,
      DownstreamRejected: row.DownstreamRejectedCount === null ? null : row.DownstreamRejectedCount,
      Selected: row.SelectedCount === null ? null : row.SelectedCount,
      PassRate: row.Pass_Rate_Pct,
      DownstreamRejectRate: row.Downstream_Reject_Rate_Pct,
      HitRatio: row.Hit_Ratio_Pct
    };
  }

  addCustomBtn.addEventListener("click", function(){
    var name = customNameInput.value.trim();
    var formula = customFormulaInput.value.trim();
    var decimals = Math.max(0, Math.min(4, parseInt(customDecimalsInput.value, 10) || 0));
    var suffix = customSuffixInput.value;

    if (!name){
      showFormulaError("Give the column a name.");
      return;
    }
    var err = validateFormula(formula);
    if (err){
      showFormulaError(err);
      return;
    }

    customFormulaError.classList.add("hidden");
    customColIdCounter++;
    customColumns.push({ id: customColIdCounter, name: name, formula: formula, decimals: decimals, suffix: suffix });

    customNameInput.value = "";
    customFormulaInput.value = "";
    renderCustomColumnsList();
    renderTable();
  });

  function showFormulaError(msg){
    customFormulaError.textContent = msg;
    customFormulaError.classList.remove("hidden");
  }

  function renderCustomColumnsList(){
    if (!customColumns.length){ customColumnsList.innerHTML = ""; return; }
    customColumnsList.innerHTML = customColumns.map(function(c){
      return '<div class="custom-col-chip">' +
        '<div><div>' + escapeHtml(c.name) + '</div><div class="chip-formula">' + escapeHtml(c.formula) + '</div></div>' +
        '<button data-id="' + c.id + '" aria-label="Remove ' + escapeHtml(c.name) + '">✕</button>' +
      '</div>';
    }).join("");
    Array.prototype.forEach.call(customColumnsList.querySelectorAll("button"), function(btn){
      btn.addEventListener("click", function(){
        var id = parseInt(btn.getAttribute("data-id"), 10);
        customColumns = customColumns.filter(function(c){ return c.id !== id; });
        renderCustomColumnsList();
        renderTable();
      });
    });
  }

  // ---------- Upload wiring ----------
  dropzone.addEventListener("click", function(){ fileInput.click(); });
  dropzone.addEventListener("keydown", function(e){
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
  });
  ["dragenter","dragover"].forEach(function(evt){
    dropzone.addEventListener(evt, function(e){
      e.preventDefault(); e.stopPropagation();
      dropzone.classList.add("dragover");
    });
  });
  ["dragleave","drop"].forEach(function(evt){
    dropzone.addEventListener(evt, function(e){
      e.preventDefault(); e.stopPropagation();
      dropzone.classList.remove("dragover");
    });
  });
  dropzone.addEventListener("drop", function(e){
    var files = e.dataTransfer.files;
    if (files && files.length) handleFile(files[0]);
  });
  fileInput.addEventListener("change", function(e){
    if (e.target.files && e.target.files.length) handleFile(e.target.files[0]);
  });
  changeFileBtn.addEventListener("click", function(){
    fileInput.value = "";
    fileInput.click();
  });
  toggleDropzoneBtn.addEventListener("click", function(){
    var collapsed = dropzone.classList.toggle("hidden");
    toggleDropzoneBtn.textContent = collapsed ? "Show upload area" : "Hide upload area";
  });

  function getFileExtension(name){
    var parts = String(name || "").split(".");
    return parts.length > 1 ? parts.pop().toLowerCase() : "";
  }

  function handleFile(file){
    var ext = getFileExtension(file.name);
    var isCsv = ext === "csv";
    var isExcel = EXCEL_EXTENSIONS.indexOf(ext) !== -1;

    if (!isCsv && !isExcel){
      fileTypeError.textContent = 'Unsupported file type ".' + ext + '". Please upload a CSV or Excel file (.csv, .xlsx, .xls, .xlsm, .xlsb).';
      fileTypeError.classList.remove("hidden");
      return;
    }
    fileTypeError.classList.add("hidden");

    resetState();
    currentFileName = file.name;
    fileNameEl.textContent = file.name;
    fileBar.classList.remove("hidden");
    dropzone.classList.add("hidden");
    toggleDropzoneBtn.textContent = "Show upload area";
    sheetSelectWrap.classList.add("hidden");
    techedSheetSelectWrap.classList.add("hidden");
    techedColumnWarning.classList.add("hidden");
    emptyState.classList.add("hidden");
    progressSection.classList.remove("hidden");
    warningsBox.classList.add("hidden");
    roundMappingBox.classList.add("hidden");
    meterStatus.textContent = "Reading file…";

    if (isCsv){
      parseCsvFile(file);
    } else {
      parseExcelFile(file);
    }
  }

  function parseCsvFile(file){
    totalRowsKnown = null;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      worker: true,
      step: function(results){
        var raw = results.data;
        rowsSeen++;
        if (r1r2DateColumnKey === null && rowsSeen === 1){
          r1r2DateColumnKey = resolveHeader(raw, [
            /^interview$/i,
            /^interview\s*date$/i,
            /^interview[\s_-]*date\/?time$/i,
            /^date$/i
          ]);
        }
        var cleaned = cleanRow(raw);
        if (cleaned) rowBuffer.push(cleaned);
        if (rowsSeen % BATCH_SIZE === 0) scheduleRender(false);
      },
      complete: function(){
        isFinal = true;
        scheduleRender(true);
      },
      error: function(err){
        meterStatus.textContent = "Error reading file: " + (err && err.message ? err.message : "unknown error");
      }
    });
  }

  function parseExcelFile(file){
    var reader = new FileReader();
    reader.onload = function(e){
      try {
        var data = new Uint8Array(e.target.result);
        currentWorkbook = XLSX.read(data, { type: "array" });
        var sheetNames = currentWorkbook.SheetNames || [];
        if (!sheetNames.length){
          meterStatus.textContent = "This workbook has no sheets to read.";
          return;
        }
        var defaults = populateSheetSelectors(sheetNames);
        loadData(defaults.r1r2, defaults.teched);
      } catch (err){
        meterStatus.textContent = "Error reading Excel file: " + (err && err.message ? err.message : "unknown error");
      }
    };
    reader.onerror = function(){
      meterStatus.textContent = "Error reading file.";
    };
    reader.readAsArrayBuffer(file);
  }

  // Populates both sheet dropdowns and picks sensible defaults: a sheet named
  // like "TechEd" (if any) becomes the TechEd default, and the first other
  // sheet becomes the R1/R2 default. With exactly two sheets and no obvious
  // name match, the second sheet is assumed to be TechEd as a common layout.
  function populateSheetSelectors(sheetNames){
    if (sheetNames.length <= 1){
      sheetSelectWrap.classList.add("hidden");
      techedSheetSelectWrap.classList.add("hidden");
      return { r1r2: sheetNames[0] || null, teched: null };
    }

    var optionsHtml = sheetNames.map(function(n){
      return '<option value="' + escapeHtml(n) + '">' + escapeHtml(n) + "</option>";
    }).join("");
    sheetSelect.innerHTML = optionsHtml;
    techedSheetSelect.innerHTML = '<option value="">None</option>' + optionsHtml;
    sheetSelectWrap.classList.remove("hidden");
    techedSheetSelectWrap.classList.remove("hidden");

    var techMatch = sheetNames.filter(function(n){ return /tech/i.test(n); })[0] || null;
    var r1r2Default = techMatch ? (sheetNames.filter(function(n){ return n !== techMatch; })[0] || sheetNames[0]) : sheetNames[0];
    var techedDefault = techMatch || (sheetNames.length === 2 ? sheetNames[1] : "");

    sheetSelect.value = r1r2Default;
    techedSheetSelect.value = techedDefault;

    return { r1r2: r1r2Default, teched: techedDefault || null };
  }

  sheetSelect.addEventListener("change", function(){
    loadData(sheetSelect.value, techedSheetSelect.value || null);
  });
  techedSheetSelect.addEventListener("change", function(){
    loadData(sheetSelect.value, techedSheetSelect.value || null);
  });

  // Finds the actual header key on a sample row matching any of the given
  // patterns, so column lookups survive minor naming/spacing/case variants
  // (e.g. "TechED Decision" vs "Tech Ed Decision") instead of needing an
  // exact match.
  function resolveHeader(sampleRow, patterns){
    if (!sampleRow) return null;
    var keys = Object.keys(sampleRow);
    for (var p = 0; p < patterns.length; p++){
      for (var i = 0; i < keys.length; i++){
        if (patterns[p].test(String(keys[i]).trim())) return keys[i];
      }
    }
    return null;
  }

  // Finds the R1/R2 sheet's interview-date column. Tries common name
  // variants first ("Interview", "Interview Date", etc.); if none match,
  // falls back to content-sniffing — scanning sample values in every column
  // and picking whichever one is mostly parseable as a date. This means a
  // renamed or unexpected column still gets picked up automatically instead
  // of silently leaving "Data coverage" blank.
  function detectDateColumnKey(rows){
    if (!rows || !rows.length) return null;

    var byName = resolveHeader(rows[0], [
      /^interview$/i,
      /^interview\s*date$/i,
      /^interview[\s_-]*date\/?time$/i,
      /^date$/i
    ]);
    if (byName) return byName;

    var keys = Object.keys(rows[0]);
    var sampleSize = Math.min(rows.length, 30);
    var bestKey = null, bestScore = 0;

    keys.forEach(function(key){
      var checked = 0, hits = 0;
      for (var i = 0; i < sampleSize; i++){
        var val = rows[i][key];
        if (val === undefined || val === null || String(val).trim() === "") continue;
        checked++;
        if (parseDate(val)) hits++;
      }
      if (checked === 0) return;
      var score = hits / checked;
      // Require both a strong hit rate and a minimum number of confirmed
      // hits, so a mostly-blank column with one lucky match doesn't win.
      if (score > bestScore && hits >= Math.min(3, checked)){
        bestScore = score;
        bestKey = key;
      }
    });

    return bestScore >= 0.6 ? bestKey : null;
  }

  function loadData(r1r2SheetName, techedSheetName){
    // Reprocesses everything from scratch — same as a fresh upload — whenever
    // either sheet selection changes.
    rowBuffer = [];
    rowsSeen = 0;
    unmappedResults = {};
    roundMapping = {};
    roundMappingIdCounter = 0;
    roundMappingIdToKey = {};
    roundOverrides = {};
    assignedTechEdPanelist = {};
    candidateSkill = {};
    isFinal = false;
    latestStats = [];
    progressSection.classList.remove("hidden");
    warningsBox.classList.add("hidden");
    roundMappingBox.classList.add("hidden");
    techedColumnWarning.classList.add("hidden");

    var r1r2Rows = r1r2SheetName ? XLSX.utils.sheet_to_json(currentWorkbook.Sheets[r1r2SheetName], { defval: "", raw: false }) : [];
    var techedRows = techedSheetName ? XLSX.utils.sheet_to_json(currentWorkbook.Sheets[techedSheetName], { defval: "", raw: false }) : [];

    // Optional column on the R1/R2 sheet naming the assigned TechEd panelist
    // for each candidate — this is how we attribute TechEd rows (which don't
    // carry an interviewer column of their own) to a panelist.
    techedAssignmentColumnKey = resolveHeader(r1r2Rows[0], [/^tech\s*-?\s*ed$/i]);
    r1r2DateColumnKey = detectDateColumnKey(r1r2Rows);

    var techedCols = null;
    if (techedRows.length){
      techedCols = {
        email: resolveHeader(techedRows[0], [/^candidate\s*email$/i, /^email$/i]),
        decision: resolveHeader(techedRows[0], [/^tech\s*-?\s*ed\s*decision$/i]),
        date: resolveHeader(techedRows[0], [/^profile\s*shared\s*date$/i]),
        name: resolveHeader(techedRows[0], [/^candidate\s*name$/i]),
        finalStatus: resolveHeader(techedRows[0], [/^final\s*status$/i])
      };
      if (!techedCols.email || !techedCols.decision){
        techedColumnWarning.textContent = 'Could not find "CandidateEmail" and/or "TechED Decision" columns in the selected TechEd sheet. Skipping it.';
        techedColumnWarning.classList.remove("hidden");
        techedRows = [];
        techedCols = null;
      }
    }

    totalRowsKnown = r1r2Rows.length + techedRows.length;

    if (r1r2Rows.length){
      meterStatus.textContent = "Processing R1/R2 sheet…";
    }
    processRowsArray(r1r2Rows, cleanRow, function(){
      if (techedRows.length){
        meterStatus.textContent = "Processing TechEd sheet…";
        processRowsArray(techedRows, function(raw){ return cleanTechEdRow(raw, techedCols); }, finishLoad);
      } else {
        finishLoad();
      }
    });
  }

  function finishLoad(){
    isFinal = true;
    scheduleRender(true);
  }

  // Shared batch processor for any source that's already a full in-memory
  // array of row objects (i.e. Excel, where SheetJS parses synchronously).
  // Chunks work with setTimeout so the tab stays responsive on large sheets.
  // `cleaner` lets this run either R1/R2 rows or TechEd rows through the
  // right cleaning function; `onDone` fires once this array is fully consumed
  // (which may hand off to a second phase rather than finishing outright).
  function processRowsArray(rows, cleaner, onDone){
    var i = 0;
    function step(){
      var end = Math.min(i + BATCH_SIZE, rows.length);
      for (; i < end; i++){
        rowsSeen++;
        var cleaned = cleaner(rows[i]);
        if (cleaned) rowBuffer.push(cleaned);
      }
      if (i < rows.length){
        scheduleRender(false);
        setTimeout(step, 0);
      } else {
        onDone();
      }
    }
    step();
  }

  function resetState(){
    rowBuffer = [];
    rowsSeen = 0;
    unmappedResults = {};
    roundMapping = {};
    roundMappingIdCounter = 0;
    roundMappingIdToKey = {};
    roundOverrides = {};
    assignedTechEdPanelist = {};
    candidateSkill = {};
    techedAssignmentColumnKey = null;
    r1r2DateColumnKey = null;
    isFinal = false;
    latestStats = [];
    totalRowsKnown = null;
    currentWorkbook = null;
  }

  // ---------- Cleaning ----------
  function cleanRow(raw){
    if (!raw || !raw["Interviewer"] || !raw["Candidate"] || !raw["Result"]) return null;

    var result = String(raw["Result"]).trim().toUpperCase();
    if (EXCLUDED_RESULTS.indexOf(result) !== -1) return null;

    var outcome;
    if (PASS_RESULTS.indexOf(result) !== -1) outcome = "Pass";
    else if (FAIL_RESULTS.indexOf(result) !== -1) outcome = "Fail";
    else {
      unmappedResults[result] = (unmappedResults[result] || 0) + 1;
      return null;
    }

    var rawSetName = raw["Interview Set Name"];
    var mappingKey = rawSetName || "(blank)";
    var round = roundOverrides.hasOwnProperty(mappingKey) ? roundOverrides[mappingKey] : extractRound(rawSetName);
    var dateKey = r1r2DateColumnKey || "Interview";
    var date = parseDate(raw[dateKey]);

    if (!roundMapping[mappingKey]){
      roundMappingIdCounter++;
      roundMapping[mappingKey] = { round: round, count: 0, id: roundMappingIdCounter };
      roundMappingIdToKey[roundMappingIdCounter] = mappingKey;
    }
    roundMapping[mappingKey].count++;

    // Lowercased so a candidate/panelist joins correctly across sheets even if
    // casing differs between the R1/R2 export and the TechEd export.
    var candidate = String(raw["Candidate"]).trim().toLowerCase();
    var panelist = String(raw["Interviewer"]).trim().toLowerCase();

    if (techedAssignmentColumnKey){
      var assignedRaw = raw[techedAssignmentColumnKey];
      if (assignedRaw && String(assignedRaw).trim() && !assignedTechEdPanelist[candidate]){
        assignedTechEdPanelist[candidate] = String(assignedRaw).trim().toLowerCase();
      }
    }

    // Remember this candidate's skill/track so TechEd rows (whose sheet has no
    // set-name column) can inherit it instead of showing "Unspecified".
    var skill = extractSkill(rawSetName);
    if (skill !== "Unspecified" && !candidateSkill[candidate]){
      candidateSkill[candidate] = skill;
    }

    return {
      panelist: panelist,
      candidate: candidate,
      setName: mappingKey,
      skill: skill,
      round: round,
      outcome: outcome,
      date: date
    };
  }

  // TechEd sheet has no per-row interviewer column — the panelist comes from
  // the R1/R2 sheet's assignment column instead, joined by candidate email.
  function cleanTechEdRow(raw, cols){
    if (!cols || !cols.email || !cols.decision) return null;

    var emailRaw = raw[cols.email];
    var decisionRaw = raw[cols.decision];
    if (!emailRaw || !decisionRaw) return null;

    var candidate = String(emailRaw).trim().toLowerCase();
    if (!candidate) return null;

    var decisionNorm = String(decisionRaw).trim().toUpperCase();
    var outcome;
    if (decisionNorm.indexOf("SELECT") !== -1){
      outcome = "Pass";
    } else if (decisionNorm.indexOf("REJECT") !== -1 || decisionNorm.indexOf("KG") !== -1 || decisionNorm.indexOf("KNOWLEDGE") !== -1){
      outcome = "Fail";
    } else {
      // e.g. "TechED Scheduled", blank, or anything else pending/undecided —
      // excluded entirely, same policy as an "NA" result on R1/R2.
      return null;
    }

    var panelist = assignedTechEdPanelist[candidate] || "Unassigned TechEd panelist";
    var date = cols.date ? parseDate(raw[cols.date]) : null;
    var candidateName = cols.name ? String(raw[cols.name] || "").trim() : "";
    var finalStatusRaw = cols.finalStatus ? String(raw[cols.finalStatus] || "").trim() : "";

    return {
      panelist: panelist,
      candidate: candidate,
      candidateName: candidateName,
      finalStatusRaw: finalStatusRaw,
      setName: "TechEd sheet",
      skill: candidateSkill[candidate] || "Unspecified",
      round: "TECHED",
      outcome: outcome,
      date: date
    };
  }

  // Order matters: check TechEd first (it's a name, not a number), then R2
  // before R1, since some naming conventions append trailing text that could
  // otherwise create ambiguity. Each pattern covers common phrasings:
  // R2 / R-2 / Round 2 / Round-2 / 2nd Round / Second Round (and R1 equivalents).
  var TECHED_RE = /tech\s*-?\s*ed/i;
  var R2_RE = /\br\s*-?\s*2\b|round\s*-?\s*2\b|2nd\s*round\b|second\s*round\b/i;
  var R1_RE = /\br\s*-?\s*1\b|round\s*-?\s*1\b|1st\s*round\b|first\s*round\b/i;

  function extractRound(setName){
    if (!setName || typeof setName !== "string") return "Unknown";
    if (TECHED_RE.test(setName)) return "TECHED";
    if (R2_RE.test(setName)) return "R2";
    if (R1_RE.test(setName)) return "R1";
    return "Unknown";
  }

  // The skill/track is whatever remains in "Interview Set Name" once the
  // round marker is stripped out — e.g. "R1 Java Revamped" -> "Java Revamped".
  // Grouping by skill as well as round matters because a panelist can be
  // well-calibrated on one stack and poorly calibrated on another.
  function extractSkill(setName){
    if (!setName || typeof setName !== "string") return "Unspecified";
    var s = String(setName)
      .replace(TECHED_RE, " ")
      .replace(/\br\s*-?\s*[12]\b/gi, " ")
      .replace(/round\s*-?\s*[12]\b/gi, " ")
      .replace(/\b(1st|2nd|first|second)\s*round\b/gi, " ")
      .replace(/[-–_|:]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return s || "Unspecified";
  }

  function parseDate(str){
    if (!str || typeof str !== "string") return null;
    var m = str.trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/);
    if (!m) return null;
    var day = parseInt(m[1], 10);
    var monKey = m[2].toLowerCase();
    var mon = MONTHS.hasOwnProperty(monKey) ? MONTHS[monKey] : null;
    if (mon === null) return null;
    var year = parseInt(m[3], 10);
    if (year < 100) year += 2000;
    var d = new Date(year, mon, day);
    return isNaN(d.getTime()) ? null : d;
  }

  // ---------- Aggregation ----------
  // Recomputed on every aggregate() pass; keyed by candidate email, holds the
  // full per-candidate profile and decision so the drill-down view can show
  // exactly why each candidate counted as Selected or Rejected.
  var latestCandidateProfiles = {};
  var latestCandidateDecisions = {}; // candidate email -> { selected, basis, comments }, from the most recent final aggregate() pass
  var latestGroupRows = {}; // "panelist||round" -> raw candidate-level rows currently in that group, for the drill-down view

  function buildCandidateProfiles(rows){
    var profiles = {};
    function getProfile(candidate){
      if (!profiles[candidate]){
        profiles[candidate] = {
          candidate: candidate,
          candidateName: "",
          r1Outcome: null, r2Outcome: null, techEdOutcome: null,
          techEdRowExists: false, techEdConflict: false, techEdUnassigned: false,
          finalStatusRaw: "", finalStatusJoined: false
        };
      }
      return profiles[candidate];
    }

    rows.forEach(function(r){
      var p = getProfile(r.candidate);
      if (r.round === "R1"){
        p.r1Outcome = (p.r1Outcome === "Fail" || r.outcome === "Fail") ? "Fail" : "Pass";
      } else if (r.round === "R2"){
        p.r2Outcome = (p.r2Outcome === "Fail" || r.outcome === "Fail") ? "Fail" : "Pass";
      } else if (r.round === "TECHED"){
        if (p.techEdRowExists && p.techEdOutcome && p.techEdOutcome !== r.outcome) p.techEdConflict = true;
        p.techEdOutcome = (p.techEdOutcome === "Fail" || r.outcome === "Fail") ? "Fail" : "Pass";
        p.techEdRowExists = true;
        if (r.panelist === "Unassigned TechEd panelist") p.techEdUnassigned = true;
        if (r.candidateName && !p.candidateName) p.candidateName = r.candidateName;
        if (r.finalStatusRaw && !p.finalStatusRaw) p.finalStatusRaw = r.finalStatusRaw;
      }
    });

    Object.keys(profiles).forEach(function(c){
      profiles[c].finalStatusJoined = /joined/i.test(profiles[c].finalStatusRaw);
    });
    return profiles;
  }

  function decideCandidateOutcome(profile, settings){
    var selected, basis;
    if (settings.finalStatusJoined && profile.finalStatusJoined){
      selected = true;
      basis = "Final Status: Joined";
    } else if (settings.techEdSelect && profile.techEdOutcome){
      selected = profile.techEdOutcome === "Pass";
      basis = "TechEd " + (selected ? "Select" : "Reject");
    } else if (settings.r2Fallback && !profile.techEdOutcome && profile.r2Outcome){
      selected = profile.r2Outcome === "Pass";
      basis = "R2 " + (selected ? "Select" : "Reject");
    } else if (profile.r2Outcome){
      // R2 data exists but isn't being used as a select signal here — either
      // the R2-fallback setting is off, or TechEd data exists and TechEd
      // itself isn't enabled as a signal either. Report what R2 said, but it
      // doesn't count as Selected under the current settings.
      selected = false;
      basis = "R2 " + (profile.r2Outcome === "Pass" ? "Select" : "Reject") + " (not used)";
    } else if (profile.r1Outcome){
      selected = false;
      basis = "R1 " + (profile.r1Outcome === "Pass" ? "Select" : "Reject");
    } else {
      selected = false;
      basis = "No round data";
    }

    var comments = [];
    if (profile.techEdRowExists && profile.techEdUnassigned){
      comments.push("TechEd interviewer name mismatch or not found");
    }
    if (!profile.techEdRowExists && profile.r2Outcome === "Pass"){
      comments.push("TechEd data not available; R2 result used as final");
    }
    if (profile.techEdConflict){
      comments.push("Multiple conflicting TechEd decisions found for this candidate");
    }
    if (!profile.techEdRowExists && !profile.r2Outcome && profile.r1Outcome === "Pass"){
      comments.push("No R2 or TechEd data available yet");
    }

    return { selected: selected, basis: basis, comments: comments.join("; ") };
  }

  function aggregate(rows, includeFinalOutcome){
    var decisions = {};
    var profiles = buildCandidateProfiles(rows);
    if (includeFinalOutcome){
      Object.keys(profiles).forEach(function(c){
        decisions[c] = decideCandidateOutcome(profiles[c], finalSelectSettings);
      });
    }
    latestCandidateProfiles = profiles;

    var groups = {};
    for (var j = 0; j < rows.length; j++){
      var r = rows[j];
      var skill = r.skill || "Unspecified";
      var key = r.panelist + "||" + skill + "||" + r.round;
      if (!groups[key]) groups[key] = { panelist: r.panelist, skill: skill, round: r.round, total: 0, passRows: [], rows: [] };
      groups[key].total++;
      groups[key].rows.push(r);
      if (r.outcome === "Pass") groups[key].passRows.push(r.candidate);
    }

    var out = [];
    Object.keys(groups).forEach(function(key){
      var g = groups[key];
      var passCount = g.passRows.length;
      var passRate = g.total ? round1(100 * passCount / g.total) : 0;

      // Funnel counts: of the candidates THIS panelist passed in THIS round,
      // how many went on to clear each later round. Columns are named after
      // fixed rounds (not "next"/"last") so a number is never ambiguous about
      // which round it refers to.
      //   undefined -> still parsing, show "…" (a later round's rows may not
      //                have streamed in yet, so any number now would be wrong)
      //   null      -> not applicable for this row's round, show "—"
      var clearedR2, clearedTechEd;
      if (!includeFinalOutcome){
        clearedR2 = undefined; clearedTechEd = undefined;
      } else {
        clearedR2 = (g.round === "R1") ? 0 : null;
        clearedTechEd = (g.round === "R1" || g.round === "R2") ? 0 : null;
        for (var n = 0; n < g.passRows.length; n++){
          var p = profiles[g.passRows[n]];
          if (!p) continue;
          if (clearedR2 !== null && p.r2Outcome === "Pass") clearedR2++;
          if (clearedTechEd !== null && p.techEdOutcome === "Pass") clearedTechEd++;
        }
      }

      var downstreamPct = null, hitPct = null, rejectedCount = null, selectedCount = null;
      if (includeFinalOutcome){
        rejectedCount = 0;
        for (var k = 0; k < g.passRows.length; k++){
          var d = decisions[g.passRows[k]];
          if (d && !d.selected) rejectedCount++;
        }
        selectedCount = passCount - rejectedCount;
        downstreamPct = passCount ? round1(100 * rejectedCount / passCount) : 0;
        hitPct = passCount ? round1(100 * selectedCount / passCount) : 0;
      }

      out.push({
        Panelist: g.panelist,
        Skill: g.skill,
        Round: g.round,
        Interviews: g.total,
        Passes: passCount,
        ClearedR2: clearedR2,
        ClearedTechEd: clearedTechEd,
        Pass_Rate_Pct: passRate,
        Downstream_Reject_Rate_Pct: downstreamPct,
        Hit_Ratio_Pct: hitPct,
        DownstreamRejectedCount: rejectedCount,
        SelectedCount: selectedCount,
        GroupKey: key
      });
      latestGroupRows[key] = g.rows;
    });
    if (includeFinalOutcome) latestCandidateDecisions = decisions;
    return out;
  }

  function round1(n){ return Math.round(n * 10) / 10; }

  // ---------- Render scheduling ----------
  function scheduleRender(final){
    if (renderScheduled && !final) return;
    renderScheduled = true;
    requestAnimationFrame(function(){
      renderScheduled = false;
      updateProgressUI(final);
      latestStats = aggregate(rowBuffer, final);
      populateRoundFilterOptions();
      renderSummaryCards(final);
      renderDataCoverage();
      renderWarnings();
      renderRoundMapping();
      renderTable();
      if (final) finishUI();
    });
  }

  function updateProgressUI(final){
    var pct;
    if (final){
      pct = 100;
    } else if (totalRowsKnown){
      pct = Math.min(99, Math.round(100 * rowsSeen / totalRowsKnown));
    } else {
      // Total row count isn't known ahead of time while streaming a CSV, so
      // show an indeterminate-ish creep during parsing instead of a real %.
      pct = Math.min(90, 20 + Math.floor(rowsSeen / 50));
    }
    meterFill.style.width = pct + "%";
    meterCount.textContent = totalRowsKnown
      ? rowsSeen.toLocaleString() + " / " + totalRowsKnown.toLocaleString() + " rows" + (final ? " · done" : "")
      : rowsSeen.toLocaleString() + " rows" + (final ? " · done" : "");
    meterStatus.textContent = final
      ? "Parsed " + rowsSeen.toLocaleString() + " rows. Resolving final outcomes across rounds…"
      : "Processing in batches of " + BATCH_SIZE + "…";
  }

  function finishUI(){
    progressSection.classList.add("hidden");
  }

  // ---------- Warnings ----------
  function renderWarnings(){
    var keys = Object.keys(unmappedResults);
    if (!keys.length){ warningsBox.classList.add("hidden"); return; }
    var parts = keys.map(function(k){ return k + " (" + unmappedResults[k] + ")"; });
    warningsBox.innerHTML = "<strong>Unrecognized result values ignored:</strong>" + parts.join(", ");
    warningsBox.classList.remove("hidden");
  }

  // ---------- Round detection diagnostics ----------
  function renderRoundMapping(){
    var keys = Object.keys(roundMapping);
    if (!keys.length){ roundMappingBox.classList.add("hidden"); return; }

    // Preserve anything the user has typed but not yet applied, in case a
    // background render (e.g. mid-stream) would otherwise wipe it out.
    var inProgress = {};
    Array.prototype.forEach.call(roundMappingBody.querySelectorAll(".round-override-input"), function(inp){
      if (inp.value) inProgress[inp.getAttribute("data-id")] = inp.value;
    });

    keys.sort(function(a, b){ return roundMapping[b].count - roundMapping[a].count; });
    roundMappingBody.innerHTML = keys.map(function(k){
      var entry = roundMapping[k];
      var overrideNote = roundOverrides.hasOwnProperty(k) ? ' <span class="round-override-tag">(manual)</span>' : "";
      var cellClass = "round-cell" + (entry.round === "Unknown" ? " round-unknown" : "");
      var currentValue = inProgress.hasOwnProperty(entry.id) ? inProgress[entry.id] : entry.round;
      return "<tr><td>" + escapeHtml(k) + '</td><td class="' + cellClass + '">' +
        '<div class="round-override">' +
          '<input type="text" class="round-override-input" data-id="' + entry.id + '" placeholder="e.g. R1" value="' + escapeHtml(currentValue) + '">' +
          '<button type="button" class="round-override-apply" data-id="' + entry.id + '">Apply</button>' +
        '</div>' + overrideNote +
        '</td><td class="num">' + entry.count + "</td></tr>";
    }).join("");
    roundMappingBox.classList.remove("hidden");
  }

  function commitRoundOverride(id, rawValue){
    var key = roundMappingIdToKey[id];
    if (!key) return;
    var val = String(rawValue || "").trim();
    if (!val) return;
    applyRoundOverride(key, val.toUpperCase());
  }

  function applyRoundOverride(key, newRound){
    roundOverrides[key] = newRound;
    if (roundMapping[key]) roundMapping[key].round = newRound;
    for (var i = 0; i < rowBuffer.length; i++){
      if (rowBuffer[i].setName === key) rowBuffer[i].round = newRound;
    }
    scheduleRender(isFinal);
  }

  roundMappingBody.addEventListener("click", function(e){
    if (!e.target.classList.contains("round-override-apply")) return;
    var id = e.target.getAttribute("data-id");
    var input = roundMappingBody.querySelector('.round-override-input[data-id="' + id + '"]');
    commitRoundOverride(id, input ? input.value : "");
  });
  roundMappingBody.addEventListener("keydown", function(e){
    if (e.key !== "Enter" || !e.target.classList.contains("round-override-input")) return;
    e.preventDefault();
    commitRoundOverride(e.target.getAttribute("data-id"), e.target.value);
  });

  // ---------- Filters ----------
  function populateRoundFilterOptions(){
    var rounds = {};
    latestStats.forEach(function(s){ rounds[s.Round] = true; });
    var existing = Array.prototype.slice.call(roundFilter.options).map(function(o){ return o.value; });
    Object.keys(rounds).sort().forEach(function(r){
      if (existing.indexOf(r) === -1){
        var opt = document.createElement("option");
        opt.value = r; opt.textContent = r;
        roundFilter.appendChild(opt);
      }
    });
  }

  function attachCustomValues(rows){
    rows.forEach(function(row){
      customColumns.forEach(function(col){
        var colKey = "custom_" + col.id;
        if (!isFinal && formulaUsesPendingVar(col.formula)){
          row[colKey] = null;
        } else {
          row[colKey] = evaluateFormula(col.formula, rowToFormulaVars(row));
        }
      });
    });
    return rows;
  }

  function getFilteredSorted(){
    var minInt = parseInt(filters.minInterviews, 10) || 0;
    var searchLower = filters.search.trim().toLowerCase();

    var rowsForDateFilter = rowBuffer;
    var useDateFilter = filters.dateFrom || filters.dateTo;
    var statsSource = latestStats;

    if (useDateFilter){
      var from = filters.dateFrom ? new Date(filters.dateFrom) : null;
      var to = filters.dateTo ? new Date(filters.dateTo) : null;
      var dateFilteredRows = rowsForDateFilter.filter(function(r){
        if (!r.date) return false;
        if (from && r.date < from) return false;
        if (to && r.date > to) return false;
        return true;
      });
      statsSource = aggregate(dateFilteredRows, isFinal);
    }

    attachCustomValues(statsSource);

    var filtered = statsSource.filter(function(s){
      if (filters.round !== "ALL" && s.Round !== filters.round) return false;
      if (s.Interviews < minInt) return false;
      if (searchLower){
        var haystack = (s.Panelist + " " + (s.Skill || "")).toLowerCase();
        if (haystack.indexOf(searchLower) === -1) return false;
      }
      return true;
    });

    var key = sortState.key;
    var dir = sortState.dir === "asc" ? 1 : -1;
    filtered.sort(function(a, b){
      var av = a[key], bv = b[key];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === "string") return dir * av.localeCompare(bv);
      return dir * (av - bv);
    });

    return filtered;
  }

  // ---------- Summary cards ----------
  function renderSummaryCards(final){
    if (!latestStats.length){
      summaryCardsEyebrow.classList.add("hidden");
      summaryCards.classList.add("hidden");
      finalSelectSection.classList.add("hidden");
      return;
    }
    finalSelectSection.classList.remove("hidden");
    var totalInterviews = 0, totalPasses = 0, weightedHit = 0, hitDenom = 0;
    var panelists = {};
    latestStats.forEach(function(s){
      totalInterviews += s.Interviews;
      totalPasses += s.Passes;
      panelists[s.Panelist] = true;
      if (s.Hit_Ratio_Pct !== null){ weightedHit += s.Hit_Ratio_Pct * s.Passes; hitDenom += s.Passes; }
    });
    var avgPassRate = totalInterviews ? round1(100 * totalPasses / totalInterviews) : 0;
    var avgHit = hitDenom ? round1(weightedHit / hitDenom) : null;

    // Hit ratio leads the row (bigger, in the primary accent) because it's
    // the app's headline signal, not just one tile among equals; the eye
    // should land there first.
    summaryCards.innerHTML =
      statCard("Avg hit ratio", final ? (avgHit === null ? "—" : avgHit + "%") : "…", true) +
      statCard("Avg pass rate", avgPassRate + "%") +
      statCard("Interviews processed", totalInterviews.toLocaleString()) +
      statCard("Panelists", Object.keys(panelists).length.toLocaleString());

    summaryCardsEyebrow.classList.remove("hidden");
    summaryCards.classList.remove("hidden");
  }

  function formatDateDisplay(d){
    var months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
  }

  function dateRangeText(dates){
    if (!dates.length) return "No dated rows available";
    var min = new Date(Math.min.apply(null, dates));
    var max = new Date(Math.max.apply(null, dates));
    return formatDateDisplay(min) + " – " + formatDateDisplay(max);
  }

  // Reflects the full uploaded dataset's date span (not affected by the
  // date-range filter below) — this is "what data do we have", not "what's
  // currently shown".
  function renderDataCoverage(){
    if (!rowBuffer.length){ dataCoverage.classList.add("hidden"); return; }
    var r1r2Dates = [], techEdDates = [];
    rowBuffer.forEach(function(r){
      if (!r.date) return;
      if (r.round === "R1" || r.round === "R2") r1r2Dates.push(r.date);
      else if (r.round === "TECHED") techEdDates.push(r.date);
    });
    dataCoverageBody.innerHTML =
      '<div class="data-coverage-item"><p class="label">R1 &amp; R2 data</p><p class="value">' + dateRangeText(r1r2Dates) + "</p></div>" +
      '<div class="data-coverage-item"><p class="label">TechEd data</p><p class="value">' + dateRangeText(techEdDates) + "</p></div>";
    dataCoverage.classList.remove("hidden");
  }

  function statCard(label, value, lead){
    var cls = lead ? "stat-card stat-card-lead" : "stat-card";
    return '<div class="' + cls + '"><p class="label">' + label + '</p><p class="value">' + value + "</p></div>";
  }

  // ---------- Table ----------
  function getActiveColumns(){
    var customCols = customColumns.map(function(c){
      return { key: "custom_" + c.id, label: c.name, numeric: true, pendingAware: true, custom: c };
    });
    return [DETAILS_COLUMN].concat(BASE_COLUMNS).concat(customCols).concat([SIGNAL_COLUMN]);
  }

  function renderTableHead(){
    var columns = getActiveColumns();
    tableHeadRow.innerHTML = "";
    columns.forEach(function(col){
      var th = document.createElement("th");
      if (col.numeric) th.classList.add("num");
      var arrow = "";
      if (sortState.key === col.key) arrow = '<span class="arrow">' + (sortState.dir === "asc" ? "▲" : "▼") + "</span>";
      th.innerHTML = col.label + arrow;
      if (col.sortable !== false){
        th.addEventListener("click", function(){
          if (sortState.key === col.key){
            sortState.dir = sortState.dir === "asc" ? "desc" : "asc";
          } else {
            sortState.key = col.key;
            sortState.dir = "desc";
          }
          renderTable();
        });
      }
      tableHeadRow.appendChild(th);
    });
  }

  function getSignal(row){
    if (row.Passes < 5) return { label: "Low sample", cls: "signal-neutral" };
    if (row.Hit_Ratio_Pct === null) return { label: "Computing…", cls: "signal-neutral" };
    if (row.Hit_Ratio_Pct >= 50) return { label: "Strong", cls: "signal-good" };
    if (row.Hit_Ratio_Pct >= 30) return { label: "Watch", cls: "signal-watch" };
    return { label: "Miscalibrated", cls: "signal-poor" };
  }

  function renderTable(){
    var columns = getActiveColumns();
    renderTableHead(); // cheap enough (few columns) to always rebuild, keeps custom columns in sync

    var rows = getFilteredSorted();
    if (!rows.length){
      tableBody.innerHTML = '<tr><td colspan="' + columns.length + '" style="text-align:center;color:var(--muted);padding:2rem;">No rows match the current filters.</td></tr>';
    } else {
      tableBody.innerHTML = rows.map(function(r){
        var signal = getSignal(r);
        var isOpen = !!expandedGroups[r.GroupKey];
        var cells = "";
        cells += '<td class="expand-cell"><button type="button" class="row-expand-toggle" data-key="' + escapeHtml(r.GroupKey) + '" aria-label="Toggle interview details" aria-expanded="' + isOpen + '">' + (isOpen ? "▾" : "▸") + "</button></td>";
        cells += "<td>" + escapeHtml(r.Panelist) + "</td>";
        cells += "<td>" + escapeHtml(r.Skill) + "</td>";
        cells += "<td>" + escapeHtml(r.Round) + "</td>";
        cells += '<td class="num">' + r.Interviews + "</td>";
        cells += '<td class="num strong-num">' + r.Passes + "</td>";
        cells += funnelCell(r.ClearedR2, r.Passes);
        cells += funnelCell(r.ClearedTechEd, r.Passes);
        cells += cellOrPending(r.Hit_Ratio_Pct, 1, "%");
        customColumns.forEach(function(c){
          var val = r["custom_" + c.id];
          cells += cellOrPending(val, c.decimals, c.suffix || "");
        });
        cells += '<td><span class="badge ' + signal.cls + '">' + signal.label + "</span></td>";
        var mainRow = "<tr>" + cells + "</tr>";
        var detailRow = isOpen ? buildDetailRowHtml(r.GroupKey, columns.length) : "";
        return mainRow + detailRow;
      }).join("");
    }

    controlsSection.classList.remove("hidden");
    tableSection.classList.remove("hidden");
    scrollHint.classList.remove("hidden");
  }

  function buildDetailRowHtml(groupKey, colspan){
    var rows = latestGroupRows[groupKey] || [];
    if (!rows.length){
      return '<tr class="detail-row"><td colspan="' + colspan + '"><div class="detail-wrap"><p class="detail-empty">No interview rows found for this group.</p></div></td></tr>';
    }

    var lines = rows.map(function(r){
      var profile = latestCandidateProfiles[r.candidate];
      var decision = latestCandidateDecisions[r.candidate];
      return {
        name: (profile && profile.candidateName) || r.candidateName || "",
        email: r.candidate,
        basis: decision ? decision.basis : "Computing…",
        finalStatus: (profile && profile.finalStatusRaw) || r.finalStatusRaw || "",
        comments: decision ? decision.comments : ""
      };
    });

    var bodyHtml = lines.map(function(l){
      return "<tr>" +
        "<td>" + (l.name ? escapeHtml(l.name) : "—") + "</td>" +
        "<td>" + escapeHtml(l.email) + "</td>" +
        "<td>" + escapeHtml(l.basis) + "</td>" +
        "<td>" + (l.finalStatus ? escapeHtml(l.finalStatus) : "—") + "</td>" +
        "<td>" + (l.comments ? escapeHtml(l.comments) : "—") + "</td>" +
      "</tr>";
    }).join("");

    return '<tr class="detail-row"><td colspan="' + colspan + '">' +
      '<div class="detail-wrap"><table class="detail-table"><thead><tr>' +
        "<th>Candidate Name</th><th>Candidate Email</th><th>Final result considered</th><th>Final Status (TechEd)</th><th>Comments</th>" +
      "</tr></thead><tbody>" + bodyHtml + "</tbody></table></div>" +
    "</td></tr>";
  }

  function cellOrPending(val, decimals, suffix){
    if (val === null || val === undefined) return '<td class="num pending">…</td>';
    var shown = (typeof decimals === "number") ? val.toFixed(decimals) : val;
    return '<td class="num">' + shown + (suffix || "") + "</td>";
  }

  // A funnel step: the raw count, plus that count as a share of what this
  // panelist passed. The percentage is what makes drop-off legible — "8" means
  // nothing without knowing it came from 30 selects.
  //   undefined -> still parsing ("…"),  null -> not applicable ("—")
  function funnelCell(val, passes){
    if (val === undefined) return '<td class="num pending">…</td>';
    if (val === null) return '<td class="num funnel-na">—</td>';
    var pct = passes ? Math.round(100 * val / passes) : 0;
    return '<td class="num"><span class="funnel-count">' + val + '</span>' +
           '<span class="funnel-pct">' + pct + '%</span></td>';
  }

  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c];
    });
  }

  // ---------- Controls wiring ----------
  tableBody.addEventListener("click", function(e){
    var btn = e.target.classList.contains("row-expand-toggle") ? e.target : null;
    if (!btn) return;
    var key = btn.getAttribute("data-key");
    expandedGroups[key] = !expandedGroups[key];
    renderTable();
  });
  roundFilter.addEventListener("change", function(){ filters.round = roundFilter.value; renderTable(); });
  searchInput.addEventListener("input", function(){ filters.search = searchInput.value; renderTable(); });
  minInterviewsInput.addEventListener("input", function(){ filters.minInterviews = minInterviewsInput.value; renderTable(); });
  dateFromInput.addEventListener("change", function(){ filters.dateFrom = dateFromInput.value || null; renderTable(); });
  dateToInput.addEventListener("change", function(){ filters.dateTo = dateToInput.value || null; renderTable(); });

  resetBtn.addEventListener("click", function(){
    filters = { round: "ALL", search: "", minInterviews: 1, dateFrom: null, dateTo: null };
    roundFilter.value = "ALL";
    searchInput.value = "";
    minInterviewsInput.value = 1;
    dateFromInput.value = "";
    dateToInput.value = "";
    renderTable();
  });

  exportBtn.addEventListener("click", function(){
    var rows = getFilteredSorted();
    var header = ["Panelist","Skill","Round","Rounds_Taken","Selected","Cleared_R2","Cleared_TechEd","Pass_Rate_Pct","Downstream_Reject_Rate_Pct","Hit_Ratio_Pct"]
      .concat(customColumns.map(function(c){ return c.name; }));
    var lines = [header.map(csvEscape).join(",")];
    rows.forEach(function(r){
      var line = [
        csvEscape(r.Panelist), csvEscape(r.Skill), r.Round, r.Interviews, r.Passes,
        r.ClearedR2 === null ? "" : r.ClearedR2,
        r.ClearedTechEd === null ? "" : r.ClearedTechEd,
        r.Pass_Rate_Pct,
        r.Downstream_Reject_Rate_Pct === null ? "" : r.Downstream_Reject_Rate_Pct,
        r.Hit_Ratio_Pct === null ? "" : r.Hit_Ratio_Pct
      ];
      customColumns.forEach(function(c){
        var val = r["custom_" + c.id];
        line.push(val === null || val === undefined ? "" : val.toFixed(c.decimals));
      });
      lines.push(line.join(","));
    });
    var blob = new Blob([lines.join("\n")], { type: "text/csv" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "panelytics_results.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  function csvEscape(s){
    s = String(s);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
})();