/**
 * ═══════════════════════════════════════════════════════════════════════════
 * JOS STATISTICS CORE ENGINE  v2.0
 * Single Source of Truth for all statistics data in Job on Street
 *
 * ARCHITECTURE:
 *   - One canonical localStorage key: "josStatisticsData"
 *   - Both admin.html and index.html read/write ONLY this key
 *   - All KPIs, charts, placements, sectors, seekers, companies live here
 *   - Admin writes → localStorage event fires → index.html re-renders
 *
 * FLOW:
 *   Admin: edit → saveStatistics() → localStorage → [storage event] → index re-renders
 *   Import: CSV/XLSX → mergeCSVData() → saveStatistics() → auto-KPI derivation
 *   Index:  loadStatistics() → renderKPIs() + renderCharts() on scroll intersect
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ── CANONICAL STORAGE KEY ──────────────────────────────────────────────────
const JOS_STATS_KEY = 'josStatisticsData';

// ── VERSION ────────────────────────────────────────────────────────────────
const JOS_STATS_VERSION = '2.0';

// ── DEFAULT DATA STRUCTURE ─────────────────────────────────────────────────
/**
 * The single source of truth object shape.
 * All fields are always present; empty arrays/objects for unset data.
 */
const JOS_STATS_DEFAULTS = {
  metadata: {
    version: JOS_STATS_VERSION,
    lastUpdated: 0,
    lastImportedSeekersCount: 0,
    lastImportedCompaniesCount: 0
  },
  // KPI cards for each panel (matches index.html element IDs)
  kpis: {
    seeker: [
      { id: 'kpiCompanies',       label: 'Companies Hiring',    value: 0, suffix: '+', sublabel: 'in selected filter' },
      { id: 'kpiPositions',       label: 'Open Positions',      value: 0, suffix: '',  sublabel: 'vacancies available' },
      { id: 'kpiLocations',       label: 'Drive Locations',     value: 0, suffix: '+', sublabel: 'active zones' },
      { id: 'kpiPlaced',          label: 'Placed This Month',   value: 0, suffix: '+', sublabel: 'successful placements' }
    ],
    recruiter: [
      { id: 'kpiSeekers',         label: 'Registered Seekers',  value: 0, suffix: '+', sublabel: 'total candidates' },
      { id: 'kpiSkilled',         label: 'Skilled Candidates',  value: 0, suffix: '',  sublabel: 'with relevant skills' },
      { id: 'kpiFreshers',        label: 'Freshers',            value: 0, suffix: '',  sublabel: '0-1 year experience' },
      { id: 'kpiExperienced',     label: 'Experienced',         value: 0, suffix: '+', sublabel: '1+ years experience' }
    ],
    placements: [
      { id: 'kpiTotalPlaced',     label: 'Total Placed',        value: 0, suffix: '',  sublabel: 'candidates placed so far' },
      { id: 'kpiMonthPlaced',     label: 'Placed This Month',   value: 0, suffix: '',  sublabel: 'current month count' },
      { id: 'kpiPlacedCompanies', label: 'Hiring Companies',    value: 0, suffix: '',  sublabel: 'companies who hired' },
      { id: 'kpiPlacedDrives',    label: 'Drive Locations',     value: 0, suffix: '',  sublabel: 'active drive zones' }
    ]
  },
  // Chart data for each panel (matches index.html canvas IDs)
  charts: {
    seeker: [
      { id: 'chartSeekerSector',   title: 'Open Roles by Companies',     type: 'bar',      indexAxis: 'y', labels: ['Retail','IT','Healthcare','Finance','Manufacturing','Logistics'], values: [42,38,29,24,18,15] },
      { id: 'chartSeekerLocation', title: 'Companies by Location',        type: 'doughnut', cutout: '60%',  labels: ['Andheri','Bandra','Dadar','Kurla','Thane','Navi Mumbai'],        values: [28,22,18,14,12,10] },
      { id: 'chartSeekerRoles',    title: 'Open Positions by Department', type: 'doughnut', cutout: '55%',  labels: ['Sales','Operations','Customer Service','Tech','HR','Finance'],    values: [35,25,20,10,6,4] },
      { id: 'chartSeekerTrend',    title: 'Salary Ranges Offered',        type: 'bar',      labels: ['10-15k','15-20k','20-25k','25-30k','30-40k','40k+'],                            values: [18,32,28,14,6,2] }
    ],
    recruiter: [
      { id: 'chartRecruiterSector',   title: 'Seekers by Industry Sector',  type: 'bar',      indexAxis: 'y', labels: ['Retail','IT','Healthcare','Finance','Manufacturing','Hospitality'], values: [520,380,290,240,180,150] },
      { id: 'chartRecruiterLocation', title: 'Seekers by Work Location',     type: 'bar',      labels: ['Andheri','Bandra','Dadar','Kurla','Thane','Navi Mumbai'],                        values: [380,290,240,200,160,130] },
      { id: 'chartRecruiterSkills',   title: 'Candidate Type Breakdown',     type: 'doughnut', cutout: '55%',  labels: ['Freshers','Experienced 1-2 yrs','Senior 3+ yrs'],                  values: [40,35,25] },
      { id: 'chartRecruiterTrend',    title: 'Preferred Location Breakdown', type: 'line',     labels: ['Jan','Feb','Mar','Apr','May','Jun'],                                              values: [120,145,160,180,210,240] }
    ],
    placements: [
      { id: 'chartPlacementSector',   title: 'Roles Companies Are Hiring For', type: 'bar',      indexAxis: 'y', labels: ['Sales Executive','Customer Service','Operations','IT Support','HR','Finance'], values: [38,30,25,18,10,8] },
      { id: 'chartPlacementLocation', title: 'Seekers by Preferred Location',  type: 'doughnut', cutout: '60%',  labels: ['Andheri','Bandra','Dadar','Kurla','Thane','Navi Mumbai'],                      values: [28,22,18,14,12,10] },
      { id: 'chartPlacementTrend',    title: 'Salary Ranges Offered',          type: 'bar',      labels: ['10-15k','15-20k','20-25k','25-30k','30-40k','40k+'],                                          values: [18,32,28,14,6,2] },
      { id: 'chartPlacementType',     title: 'Seeker Experience Breakdown',    type: 'doughnut', cutout: '55%',  labels: ['Fresher','Experienced (1-2 yrs)','Senior (3+ yrs)','Career Switch'],             values: [35,30,25,10] }
    ]
  },
  // Hero stats bar counters (index.html #stats-bar)
  statsBar: [
    { number: 0, suffix: '+', label: 'Registered Job Seekers' },
    { number: 0, suffix: '+', label: 'Partner Companies' },
    { number: 0, suffix: '',  label: 'Open Positions' },
    { number: 0, suffix: '+', label: 'Active Drive Locations' }
  ],
  // Placement records (sector|role|location → { placed, positions, companies })
  placements: {},
  // Sector taxonomy (drives filter dropdowns in index.html)
  sectors: [],
  // Raw CSV row arrays — auto-populated on import, used for auto-KPI derivation
  seekers: [],   // Array of row objects from jobseekers CSV
  companies: [], // Array of row objects from companies CSV
  // Manual KPI overrides (set explicitly by admin — highest priority)
  overrides: {
    seekers: {},
    companies: {},
    monthPlaced: 0,
    driveLocations: 0
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// CORE LOAD / SAVE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * loadStatistics()
 * Reads the canonical josStatisticsData from localStorage.
 * Deep-merges with defaults to ensure all keys always exist.
 * @returns {Object} Full statistics state object
 */
function loadStatistics() {
  try {
    const raw = localStorage.getItem(JOS_STATS_KEY);
    if (!raw) return JSON.parse(JSON.stringify(JOS_STATS_DEFAULTS));
    const parsed = JSON.parse(raw);
    // Deep merge: ensure every default key is present even if not in stored data
    return _deepMerge(JSON.parse(JSON.stringify(JOS_STATS_DEFAULTS)), parsed);
  } catch (e) {
    console.warn('[JOS Stats] Load failed, using defaults:', e);
    return JSON.parse(JSON.stringify(JOS_STATS_DEFAULTS));
  }
}

/**
 * saveStatistics(data)
 * Persists the full statistics object with versioning timestamp.
 * Triggers cross-tab sync via the storage event on index.html.
 * @param {Object} data - Full stats state to persist
 */
function saveStatistics(data) {
  try {
    data.metadata = data.metadata || {};
    data.metadata.version = JOS_STATS_VERSION;
    data.metadata.lastUpdated = Date.now();
    localStorage.setItem(JOS_STATS_KEY, JSON.stringify(data));
    // Legacy keys kept for backward compat (removed from primary reads)
    // These can be cleared in a future migration
  } catch (e) {
    console.error('[JOS Stats] Save failed:', e);
    // Surface error to admin UI if available
    if (typeof showToast === 'function') showToast('⚠ Storage save failed — data may not persist.', 'error');
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// AUTO-KPI DERIVATION
// ═══════════════════════════════════════════════════════════════════════════

/**
 * autoDerivKPIs(data)
 * Calculates all KPI values from raw seekers/companies arrays.
 * Called automatically after every CSV/XLSX import.
 * Manual overrides in data.overrides always win.
 * @param {Object} data - Full stats state (mutated in place)
 */
function autoDerivKPIs(data) {
  const seekers   = data.seekers   || [];
  const companies = data.companies || [];

  // ── Helper: count unique non-empty values for a field ──
  function uniqueVals(rows, field) {
    const set = new Set();
    rows.forEach(r => {
      const v = (r[field] || '').trim();
      v.split(/[,;]/).map(x => x.trim()).filter(Boolean).forEach(x => set.add(x));
    });
    return set;
  }

  // ── Seeker panel KPIs ──
  const totalPositions = companies.reduce((sum, c) => {
    const dept = (c['Positions_Per_Dept'] || '').trim();
    return sum + (dept && dept !== 'N/A' ? dept.split(/[,;]/).filter(Boolean).length : 0);
  }, 0) || companies.length;
  const uniqueLocs = uniqueVals(companies, 'Locations');

  // Manual override wins when set (>0)
  const ovr = data.overrides || {};
  if (companies.length > 0) {
    data.kpis.seeker[0].value = ovr.companies > 0 ? ovr.companies : companies.length;
    data.kpis.seeker[1].value = ovr.positions > 0 ? ovr.positions : totalPositions;
    data.kpis.seeker[2].value = ovr.driveLocations > 0 ? ovr.driveLocations : (uniqueLocs.size || companies.length);
    data.kpis.seeker[3].value = ovr.monthPlaced || 0;
  }

  // ── Recruiter panel KPIs ──
  if (seekers.length > 0) {
    const freshers    = seekers.filter(s => (s['Experience_Status'] || '').toLowerCase().includes('fresher')).length;
    const experienced = seekers.filter(s => !(s['Experience_Status'] || '').toLowerCase().includes('fresher')).length;
    const skilled     = seekers.filter(s => s['Experience_Status'] && !['fresher','1 year'].includes((s['Experience_Status'] || '').toLowerCase())).length;
    data.kpis.recruiter[0].value = seekers.length;
    data.kpis.recruiter[1].value = skilled;
    data.kpis.recruiter[2].value = freshers;
    data.kpis.recruiter[3].value = experienced;
  }

  // ── Placements panel KPIs ──
  const totalPlaced = Object.values(data.placements || {}).reduce((s, v) => s + (v.placed || 0), 0);
  data.kpis.placements[0].value = totalPlaced;
  data.kpis.placements[1].value = ovr.monthPlaced || 0;
  data.kpis.placements[2].value = companies.length;
  data.kpis.placements[3].value = ovr.driveLocations > 0 ? ovr.driveLocations : (uniqueLocs.size || companies.length);

  // ── Stats bar hero counters ──
  data.statsBar[0].number = seekers.length;
  data.statsBar[1].number = companies.length;
  data.statsBar[2].number = totalPositions;
  data.statsBar[3].number = uniqueLocs.size || companies.length;
}

// ═══════════════════════════════════════════════════════════════════════════
// AUTO-CHART DERIVATION
// ═══════════════════════════════════════════════════════════════════════════

/**
 * autoDerivCharts(data)
 * Builds chart labels/values from raw seekers/companies arrays.
 * Called automatically after every CSV/XLSX import.
 * @param {Object} data - Full stats state (mutated in place)
 */
function autoDerivCharts(data) {
  const seekers   = data.seekers   || [];
  const companies = data.companies || [];
  if (!seekers.length && !companies.length) return;

  // ── Aggregation helpers ──
  function countBy(rows, field) {
    const map = {};
    rows.forEach(r => {
      (r[field] || '').split(/[,;]/).map(v => v.trim()).filter(Boolean)
        .forEach(v => { map[v] = (map[v] || 0) + 1; });
    });
    return map;
  }
  function topN(map, n = 8) {
    const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n);
    return { labels: sorted.map(e => e[0]), values: sorted.map(e => e[1]) };
  }

  // ── SEEKER PANEL charts ──
  if (companies.length) {
    const roles  = topN(countBy(companies, 'Job_Roles'), 8);
    const locs   = topN(countBy(companies, 'Locations'), 8);
    const depts  = topN(countBy(companies, 'Positions_Per_Dept'), 8);
    const sals   = countBy(companies, 'Salary_Range');
    const salSorted = Object.entries(sals).sort((a, b) => {
      const pa = parseFloat(a[0]), pb = parseFloat(b[0]);
      return isNaN(pa) || isNaN(pb) ? a[0].localeCompare(b[0]) : pa - pb;
    });
    if (roles.labels.length)  { data.charts.seeker[0].labels = roles.labels;  data.charts.seeker[0].values = roles.values; }
    if (locs.labels.length)   { data.charts.seeker[1].labels = locs.labels;   data.charts.seeker[1].values = locs.values; }
    if (depts.labels.length)  { data.charts.seeker[2].labels = depts.labels;  data.charts.seeker[2].values = depts.values; }
    if (salSorted.length)     { data.charts.seeker[3].labels = salSorted.map(e => e[0]); data.charts.seeker[3].values = salSorted.map(e => e[1]); }
  }

  // ── RECRUITER PANEL charts ──
  if (seekers.length) {
    const sectors = topN(countBy(seekers, 'Sector'), 8);
    const wlocs   = topN(countBy(seekers, 'Expected_Location'), 8);
    const expMap  = countBy(seekers, 'Experience_Status');
    const expEntries = Object.entries(expMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (sectors.labels.length)  { data.charts.recruiter[0].labels = sectors.labels;                data.charts.recruiter[0].values = sectors.values; }
    if (wlocs.labels.length)    { data.charts.recruiter[1].labels = wlocs.labels;                  data.charts.recruiter[1].values = wlocs.values; }
    if (expEntries.length)      { data.charts.recruiter[2].labels = expEntries.map(e => e[0]);      data.charts.recruiter[2].values = expEntries.map(e => e[1]); }
    if (wlocs.labels.length)    { data.charts.recruiter[3].labels = wlocs.labels;                  data.charts.recruiter[3].values = wlocs.values; }
  }

  // ── PLACEMENTS PANEL charts (hybrid: companies + seekers) ──
  if (companies.length) {
    const roles = topN(countBy(companies, 'Job_Roles'), 8);
    const sals  = countBy(companies, 'Salary_Range');
    const salSorted = Object.entries(sals).sort((a, b) => {
      const pa = parseFloat(a[0]), pb = parseFloat(b[0]);
      return isNaN(pa) || isNaN(pb) ? a[0].localeCompare(b[0]) : pa - pb;
    });
    if (roles.labels.length) { data.charts.placements[0].labels = roles.labels; data.charts.placements[0].values = roles.values; }
    if (salSorted.length)    { data.charts.placements[2].labels = salSorted.map(e => e[0]); data.charts.placements[2].values = salSorted.map(e => e[1]); }
  }
  if (seekers.length) {
    const wlocs  = topN(countBy(seekers, 'Expected_Location'), 8);
    const expMap = countBy(seekers, 'Experience_Status');
    const expEntries = Object.entries(expMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (wlocs.labels.length) { data.charts.placements[1].labels = wlocs.labels;            data.charts.placements[1].values = wlocs.values; }
    if (expEntries.length)   { data.charts.placements[3].labels = expEntries.map(e => e[0]); data.charts.placements[3].values = expEntries.map(e => e[1]); }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// CSV / XLSX IMPORT ENGINE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * parseCSVCore(text)
 * Robust CSV parser: handles quoted fields, embedded commas, escaped quotes.
 * @returns {Array<Object>} Array of row objects keyed by header
 */
function parseCSVCore(text) {
  if (!text || !text.trim()) return [];
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  function parseLine(line) {
    const r = []; let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') { inQ = !inQ; }
      else if (c === ',' && !inQ) { r.push(cur.trim()); cur = ''; }
      else { cur += c; }
    }
    r.push(cur.trim());
    return r;
  }

  const headers = parseLine(lines[0]);
  return lines.slice(1).map(line => {
    const vals = parseLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h.trim()] = (vals[i] || '').trim(); });
    return obj;
  }).filter(r => Object.values(r).some(v => v));
}

/**
 * validateAndMergeCSV(sheetType, rows, data, options)
 * Validates rows, prevents duplicates, appends new records.
 * @param {string}  sheetType - 'seekers' | 'companies'
 * @param {Array}   rows      - Parsed row objects
 * @param {Object}  data      - Current statistics state (mutated)
 * @param {Object}  options   - { overwrite: false }
 * @returns {{ added, duplicates, invalid, errors }}
 */
function validateAndMergeCSV(sheetType, rows, data, options = {}) {
  const isSeeker  = sheetType === 'seekers';
  const keyField  = isSeeker ? 'Full_Name' : 'Company_Name';
  const required  = isSeeker
    ? ['Full_Name', 'Profile', 'Expected_Location', 'Work_Type']
    : ['Company_Name', 'Job_Roles', 'Locations'];

  const existing  = data[sheetType] || [];
  const existingKeys = new Set(existing.map(r => (r[keyField] || '').toLowerCase().trim()));

  let added = 0, duplicates = 0, invalid = 0;
  const errors = [];

  rows.forEach((row, idx) => {
    // Validate required fields
    const missingFields = required.filter(f => !row[f] || !row[f].trim());
    if (missingFields.length) {
      invalid++;
      if (errors.length < 5) errors.push(`Row ${idx + 2}: missing ${missingFields.join(', ')}`);
      return;
    }
    // Validate numeric sanity
    const numFields = isSeeker ? [] : ['Salary_Range'];
    // (non-critical — just log, don't skip)

    // Duplicate check
    const rowKey = (row[keyField] || '').toLowerCase().trim();
    if (!options.overwrite && existingKeys.has(rowKey)) {
      duplicates++;
      return;
    }

    existingKeys.add(rowKey);
    if (options.overwrite) {
      const existIdx = existing.findIndex(r => (r[keyField] || '').toLowerCase().trim() === rowKey);
      if (existIdx >= 0) { existing[existIdx] = row; } else { existing.push(row); added++; }
    } else {
      existing.push(row);
      added++;
    }
  });

  data[sheetType] = existing;
  if (isSeeker) data.metadata.lastImportedSeekersCount = existing.length;
  else          data.metadata.lastImportedCompaniesCount = existing.length;

  return { added, duplicates, invalid, errors };
}

// ═══════════════════════════════════════════════════════════════════════════
// CHART RENDER ENGINE (used by both admin preview + index.html)
// ═══════════════════════════════════════════════════════════════════════════

const _JOS_CHART_COLORS = {
  REDS:  ['rgba(204,0,0,0.85)','rgba(204,0,0,0.65)','rgba(204,0,0,0.5)','rgba(204,0,0,0.38)','rgba(204,0,0,0.28)','rgba(204,0,0,0.18)','rgba(204,0,0,0.12)','rgba(204,0,0,0.08)'],
  GOLDS: ['rgba(212,160,23,0.85)','rgba(212,160,23,0.65)','rgba(212,160,23,0.5)','rgba(212,160,23,0.38)','rgba(212,160,23,0.28)','rgba(212,160,23,0.18)','rgba(212,160,23,0.12)'],
  RED:   'rgba(204,0,0,0.85)',
  GOLD:  'rgba(212,160,23,0.85)'
};

const _JOS_TOOLTIP_OPTS = {
  plugins: {
    legend: { labels: { color: '#E8E8E8', font: { family: 'Open Sans', size: 12 } } },
    tooltip: { backgroundColor: '#2D2D2D', borderColor: 'rgba(204,0,0,0.85)', borderWidth: 1, titleColor: '#ffffff', bodyColor: '#E8E8E8' }
  }
};

/**
 * buildChartConfig(chartDef)
 * Returns a Chart.js configuration object from a chart definition.
 * @param {Object} chartDef - { id, title, type, labels, values, indexAxis?, cutout? }
 * @returns {Object} Chart.js config
 */
function buildChartConfig(chartDef) {
  const { title, type, labels, values, indexAxis, cutout } = chartDef;
  const { REDS, GOLDS, RED, GOLD } = _JOS_CHART_COLORS;
  const bgColors = [...GOLDS, ...REDS];

  if (type === 'doughnut') {
    return {
      type: 'doughnut',
      data: { labels, datasets: [{ data: values, backgroundColor: bgColors, borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: true, cutout: cutout || '55%', ..._JOS_TOOLTIP_OPTS }
    };
  }
  if (type === 'line') {
    return {
      type: 'line',
      data: { labels, datasets: [{ label: title, data: values, borderColor: GOLD, backgroundColor: 'rgba(212,160,23,0.1)', tension: 0.4, fill: true, pointBackgroundColor: GOLD, pointRadius: 5 }] },
      options: { responsive: true, maintainAspectRatio: true, ..._JOS_TOOLTIP_OPTS }
    };
  }
  // bar (default)
  return {
    type: 'bar',
    data: { labels, datasets: [{ label: title, data: values, backgroundColor: labels.map((_, i) => REDS[i % REDS.length]), borderRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: true, indexAxis: indexAxis || 'x', ..._JOS_TOOLTIP_OPTS }
  };
}

/**
 * renderChartOnCanvas(canvasId, chartDef, chartRegistry)
 * Destroys any existing chart on the canvas and renders a fresh one.
 * @param {string} canvasId      - The canvas element ID
 * @param {Object} chartDef      - Chart definition object
 * @param {Object} chartRegistry - Map of canvasId → Chart instance (for cleanup)
 */
function renderChartOnCanvas(canvasId, chartDef, chartRegistry) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  if (!chartDef.labels || !chartDef.labels.length) return;

  // Destroy existing instance to prevent ghost charts
  if (chartRegistry[canvasId]) {
    try { chartRegistry[canvasId].destroy(); } catch (e) {}
    delete chartRegistry[canvasId];
  }

  try {
    chartRegistry[canvasId] = new Chart(canvas, buildChartConfig(chartDef));
  } catch (e) {
    console.warn('[JOS Stats] Chart render failed for', canvasId, e);
  }
}

/**
 * renderAllChartsForPanel(panel, chartRegistry)
 * Renders all 4 charts for a given statistics panel.
 * @param {string} panel         - 'seeker' | 'recruiter' | 'placements'
 * @param {Object} chartRegistry - Persistent map for chart instance tracking
 */
function renderAllChartsForPanel(panel, chartRegistry) {
  const data = loadStatistics();
  const panelCharts = data.charts[panel] || [];
  panelCharts.forEach(chartDef => {
    renderChartOnCanvas(chartDef.id, chartDef, chartRegistry);
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// KPI RENDER ENGINE (index.html)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * animKPIValue(elementId, targetValue)
 * Animates a KPI counter from 0 to target with Indian number formatting.
 */
function animKPIValue(elementId, targetValue) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const target = Math.max(0, Math.floor(targetValue));
  let cur = 0;
  const step = Math.max(1, Math.ceil(target / 40));
  el.textContent = '0';
  const t = setInterval(() => {
    cur = Math.min(cur + step, target);
    el.textContent = cur.toLocaleString('en-IN');
    if (cur >= target) clearInterval(t);
  }, 30);
}

/**
 * renderKPIsForPanel(panel)
 * Reads KPI values from canonical store and animates all 4 KPI elements.
 * @param {string} panel - 'seeker' | 'recruiter' | 'placements'
 */
function renderKPIsForPanel(panel) {
  const data = loadStatistics();
  const kpis = data.kpis[panel] || [];
  kpis.forEach(k => {
    if (k.value >= 0) animKPIValue(k.id, k.value);
  });
}

/**
 * renderStatsBar(data)
 * Populates the hero stats bar (index.html #stats-bar → #statsGrid).
 * Uses statsBar from canonical store; falls back to derived values.
 */
function renderStatsBar(data) {
  const statsGrid = document.getElementById('statsGrid');
  if (!statsGrid) return;
  const statsBar = (data.statsBar && data.statsBar.some(s => s.number > 0))
    ? data.statsBar
    : [
      { number: (data.seekers || []).length,   suffix: '+', label: 'Registered Job Seekers' },
      { number: (data.companies || []).length, suffix: '+', label: 'Partner Companies' },
      { number: data.kpis.seeker[1].value,     suffix: '',  label: 'Open Positions' },
      { number: data.kpis.seeker[2].value,     suffix: '+', label: 'Active Drive Locations' }
    ];

  statsGrid.innerHTML = statsBar.map(s => `
    <div class="stat-item">
      <span class="stat-number" data-count-to="${s.number}" data-suffix="${s.suffix}">0</span>
      <span class="stat-label">${s.label}</span>
    </div>`).join('');
}

// ═══════════════════════════════════════════════════════════════════════════
// FILTER HELPERS (index.html statistics section)
// ═══════════════════════════════════════════════════════════════════════════

function filterCompaniesCore(companies, role, location) {
  return companies.filter(r => {
    const rl = !role || role === 'all' || (r['Job_Roles'] || '').toLowerCase().includes(role.toLowerCase());
    const lc = !location || location === 'all' || (r['Locations'] || '').toLowerCase().includes(location.toLowerCase());
    return rl && lc;
  });
}

function filterSeekersCore(seekers, role, location) {
  return seekers.filter(r => {
    const rl = !role || role === 'all' || (r['Profile'] || r['Expertise'] || '').toLowerCase().includes(role.toLowerCase());
    const lc = !location || location === 'all' || (r['Expected_Location'] || r['City'] || '').toLowerCase().includes(location.toLowerCase());
    return rl && lc;
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// VALIDATION HELPERS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * validateKPIValue(val)
 * Returns { ok, value, message } after checking for NaN, negatives, etc.
 */
function validateKPIValue(val) {
  const n = parseFloat(val);
  if (isNaN(n))  return { ok: false, value: 0,  message: 'Value must be a number' };
  if (n < 0)     return { ok: false, value: 0,  message: 'Value cannot be negative' };
  if (n > 1e9)   return { ok: false, value: n,  message: 'Value seems unrealistically large' };
  return { ok: true, value: Math.floor(n), message: '' };
}

/**
 * validateChartDataset(labels, values)
 * Returns { ok, message } for chart data integrity.
 */
function validateChartDataset(labels, values) {
  if (!labels || !labels.length) return { ok: false, message: 'No labels provided' };
  if (!values || !values.length) return { ok: false, message: 'No values provided' };
  if (labels.length !== values.length) return { ok: false, message: 'Label/value count mismatch' };
  if (labels.some(l => !l || !l.trim())) return { ok: false, message: 'Empty label detected' };
  if (values.some(v => isNaN(v) || v < 0)) return { ok: false, message: 'Invalid value detected (NaN or negative)' };
  return { ok: true, message: '' };
}

// ═══════════════════════════════════════════════════════════════════════════
// DEBOUNCE UTILITY
// ═══════════════════════════════════════════════════════════════════════════

function _josDebounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// DEEP MERGE UTILITY
// ═══════════════════════════════════════════════════════════════════════════

function _deepMerge(target, source) {
  if (typeof source !== 'object' || source === null) return source;
  if (Array.isArray(source)) return source; // arrays replaced, not merged
  const result = Object.assign({}, target);
  Object.keys(source).forEach(key => {
    if (typeof source[key] === 'object' && !Array.isArray(source[key]) && source[key] !== null
        && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      result[key] = _deepMerge(target[key], source[key]);
    } else {
      result[key] = source[key];
    }
  });
  return result;
}

// ═══════════════════════════════════════════════════════════════════════════
// MIGRATION: Import legacy keys into canonical store
// ═══════════════════════════════════════════════════════════════════════════

/**
 * migrateLegacyData()
 * One-time migration: reads old scattered localStorage keys and merges into
 * the canonical josStatisticsData key. Safe to run on every page load.
 */
function migrateLegacyData() {
  // Already migrated?
  const existing = loadStatistics();
  if (existing.metadata.version === JOS_STATS_VERSION && existing.metadata.lastUpdated > 0) {
    // Check if we need to pull in new CSV data that arrived since last migration
    const seekersCsv   = localStorage.getItem('jos_seekers_csv');
    const companiesCsv = localStorage.getItem('jos_companies_csv');
    let changed = false;

    if (seekersCsv) {
      const rows = parseCSVCore(seekersCsv);
      if (rows.length !== existing.metadata.lastImportedSeekersCount) {
        existing.seekers = rows;
        existing.metadata.lastImportedSeekersCount = rows.length;
        changed = true;
      }
    }
    if (companiesCsv) {
      const rows = parseCSVCore(companiesCsv);
      if (rows.length !== existing.metadata.lastImportedCompaniesCount) {
        existing.companies = rows;
        existing.metadata.lastImportedCompaniesCount = rows.length;
        changed = true;
      }
    }

    if (changed) {
      autoDerivKPIs(existing);
      autoDerivCharts(existing);
      saveStatistics(existing);
    }
    return;
  }

  // First-time migration from legacy keys
  const data = JSON.parse(JSON.stringify(JOS_STATS_DEFAULTS));

  // Migrate KPIs from jos_kpi_data
  try {
    const legacyKPI = JSON.parse(localStorage.getItem('jos_kpi_data') || '{}');
    ['seeker','recruiter','placements'].forEach(panel => {
      if (legacyKPI[panel] && legacyKPI[panel].length === 4) data.kpis[panel] = legacyKPI[panel];
    });
  } catch (e) {}

  // Migrate chart data from jos_chart_data
  try {
    const legacyChart = JSON.parse(localStorage.getItem('jos_chart_data') || '{}');
    ['seeker','recruiter','placements'].forEach(panel => {
      if (legacyChart[panel] && legacyChart[panel].length === 4) data.charts[panel] = legacyChart[panel];
    });
  } catch (e) {}

  // Migrate placement overrides
  try {
    const mp = localStorage.getItem('jos_month_placed');
    const dl = localStorage.getItem('jos_drive_locations');
    if (mp) data.overrides.monthPlaced = parseInt(mp) || 0;
    if (dl) data.overrides.driveLocations = parseInt(dl) || 0;
  } catch (e) {}

  // Migrate raw CSV data
  try {
    const sc = localStorage.getItem('jos_seekers_csv');
    if (sc) { const rows = parseCSVCore(sc); data.seekers = rows; data.metadata.lastImportedSeekersCount = rows.length; }
  } catch (e) {}
  try {
    const cc = localStorage.getItem('jos_companies_csv');
    if (cc) { const rows = parseCSVCore(cc); data.companies = rows; data.metadata.lastImportedCompaniesCount = rows.length; }
  } catch (e) {}

  // Migrate stats data (placements/sectors)
  try {
    const sd = JSON.parse(localStorage.getItem('jos_stats_data') || '{}');
    if (sd.sectors) data.sectors = sd.sectors;
    if (sd.companies) data.placements = sd.companies; // key rename: companies → placements in new schema
  } catch (e) {}

  // Derive everything from raw data
  if (data.seekers.length || data.companies.length) {
    autoDerivKPIs(data);
    autoDerivCharts(data);
  }

  saveStatistics(data);
  console.info('[JOS Stats] Migrated legacy data to canonical store');
}

// Run migration on load
migrateLegacyData();