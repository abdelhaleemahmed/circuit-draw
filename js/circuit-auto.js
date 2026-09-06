/**
 * circuit-auto.js v4 — Zone-based auto-layout engine
 * ────────────────────────────────────────────────────
 * Generates positioned circuit configs from netlist descriptions.
 *
 * Architecture: Zone-based layout
 * ┌──────────────────────────────────────┐
 * │ LABEL ZONE (component labels/values) │
 * ├──────┬──────────────────────┬────────┤
 * │      │ ROW 0 (main path)    │        │
 * │ LEFT │ R1 ── R2 ── R3       │ RIGHT  │
 * │ (bat)├──────────────────────┤(return)│
 * │      │ ROW 1 (branch 1)     │        │
 * │      │ R4 ── R5             │        │
 * │      ├──────────────────────┤        │
 * │      │ ROW N (branch N)     │        │
 * ├──────┴──────────────────────┴────────┤
 * │ BOTTOM ZONE (return wire)            │
 * └──────────────────────────────────────┘
 *
 * Rules:
 *   - Battery in LEFT zone, centered vertically
 *   - Signal flows left→right through component rows
 *   - Split/rejoin wires go vertically between rows
 *   - Return wire in BOTTOM + RIGHT zones
 *   - No wire crosses a component zone
 *
 * Usage:
 *   autoCircuit('id', {
 *     components: [...],
 *     connections: ['bat.+ → R1 → bat.-'],
 *   });
 */

// ═══════════════════════════════════════════════════════════════════════
// LAYOUT CONSTANTS
// ═══════════════════════════════════════════════════════════════════════

const GRID    = 10;
const COMP    = 120;   // two-terminal component length
const COMP_S  = 60;    // short component (LED, diode)
const H_GAP   = 30;    // horizontal gap between components
const V_GAP   = 100;   // vertical gap between rows
const PAD     = 50;    // outer padding
const BAT_W   = 50;    // width reserved for battery column
const SPLIT_W = 20;    // width of split/rejoin wire column
const RET_W   = 30;    // width of right return column
const RET_PAD = 40;    // padding below lowest row for return wire

const TWO_TERM    = new Set(['resistor','capacitor','inductor','led','diode','switch','pot']);
const POINT_TYPES = new Set(['battery','voltage_source','ground','ic','opamp']);
const SHORT_TYPES = new Set(['led','diode']);

// ═══════════════════════════════════════════════════════════════════════
// CONNECTION PARSER
// ═══════════════════════════════════════════════════════════════════════

function _resolve(ref, compMap, role) {
  if (ref.includes('.')) return ref;
  const c = compMap[ref];
  if (!c) return ref;
  if (c.type === 'battery' || c.type === 'voltage_source')
    return ref + (role === 'src' ? '.+' : '.-');
  if (c.type === 'ground') return ref + '.gnd';
  if (TWO_TERM.has(c.type)) return ref + (role === 'src' ? '.2' : '.1');
  return ref;
}

function parseConns(strs, compMap) {
  const edges = [];
  strs.forEach(s => {
    const parts = s.split(/\s*(?:→|->)\s*/).map(t => t.trim()).filter(Boolean);
    for (let i = 0; i < parts.length - 1; i++) {
      edges.push({
        from: _resolve(parts[i], compMap, 'src'),
        to:   _resolve(parts[i + 1], compMap, 'dst'),
      });
    }
  });
  return edges;
}

// ═══════════════════════════════════════════════════════════════════════
// TOPOLOGY ANALYSIS
// ═══════════════════════════════════════════════════════════════════════

function analyzePaths(components, edges, sourceId) {
  const compMap = {};
  components.forEach(c => { compMap[c.id] = c; });

  const adj = {};
  edges.forEach(e => {
    (adj[e.from] = adj[e.from] || []).push(e.to);
    (adj[e.to]   = adj[e.to]   || []).push(e.from);
  });

  const srcP = sourceId + '.+';
  const srcN = sourceId + '.-';
  const allPaths = [];

  function dfs(term, path, visited) {
    const compId = term.split('.')[0];
    if (term === srcN && path.length > 0) {
      allPaths.push([...path]);
      return;
    }
    const comp = compMap[compId];
    if (!comp) return;

    let exits = [];
    if (TWO_TERM.has(comp.type)) {
      const pin = term.split('.')[1];
      exits = [compId + '.' + (pin === '1' ? '2' : '1')];
    } else if (comp.type === 'ic') {
      const pins = Object.keys(comp.pins || {});
      exits = pins.map(p => compId + '.' + p).filter(t => t !== term);
    } else if (POINT_TYPES.has(comp.type) && compId !== sourceId) {
      if (comp.type === 'ground') {
        exits = term === compId + '.gnd' ? [] : [compId + '.gnd'];
      }
    }

    exits.forEach(exitTerm => {
      (adj[exitTerm] || []).forEach(nextTerm => {
        const nextComp = nextTerm.split('.')[0];
        if (nextComp === sourceId && nextTerm === srcN) {
          allPaths.push([...path]);
          return;
        }
        if (visited.has(nextComp)) return;
        visited.add(nextComp);
        path.push(nextComp);
        dfs(nextTerm, path, visited);
        path.pop();
        visited.delete(nextComp);
      });
    });
  }

  (adj[srcP] || []).forEach(firstTerm => {
    const firstComp = firstTerm.split('.')[0];
    dfs(firstTerm, [firstComp], new Set([firstComp]));
  });

  return allPaths;
}

function buildRows(components, allPaths, sourceId) {
  const compMap = {};
  components.forEach(c => { compMap[c.id] = c; });

  // Check for explicit row hints
  const hasHints = components.some(c => c.row !== undefined);

  if (hasHints) {
    // Use hints: group by row number
    const rowMap = {};
    components.forEach(c => {
      if (c.id === sourceId || POINT_TYPES.has(c.type)) return;
      const r = c.row !== undefined ? c.row : 0;
      (rowMap[r] = rowMap[r] || []).push(c.id);
    });
    const rowNums = Object.keys(rowMap).map(Number).sort((a, b) => a - b);
    return rowNums.map(n => ({ components: rowMap[n], isMain: n === rowNums[0] }));
  }

  // Auto-detect: longest path = row 0, others = additional rows
  allPaths.sort((a, b) => b.length - a.length);
  const mainPath = allPaths[0] || [];
  const mainSet = new Set(mainPath);
  const used = new Set();

  const rows = [{ components: [...mainPath], isMain: true }];
  mainPath.forEach(c => used.add(c));

  for (let i = 1; i < allPaths.length; i++) {
    const branchComps = allPaths[i].filter(c => !used.has(c));
    if (branchComps.length === 0) continue;
    branchComps.forEach(c => used.add(c));
    rows.push({ components: branchComps, isMain: false });
  }

  return rows;
}

// ═══════════════════════════════════════════════════════════════════════
// ZONE CALCULATOR
// ═══════════════════════════════════════════════════════════════════════

function calculateZones(rows, compMap) {
  // Calculate widths needed for each row
  function rowWidth(row) {
    let w = 0;
    row.components.forEach((id, i) => {
      const c = compMap[id];
      if (!c) return;
      if (c.type === 'ic') {
        w += (c.w || 120) + H_GAP;
      } else if (TWO_TERM.has(c.type)) {
        w += (SHORT_TYPES.has(c.type) ? COMP_S : COMP) + H_GAP;
      }
    });
    return w;
  }

  const maxRowWidth = Math.max(...rows.map(rowWidth), 200);

  const zones = {
    // X zones
    leftX:    PAD,                                    // battery center X
    splitX:   PAD + BAT_W + SPLIT_W,                  // split/rejoin column X
    compX:    PAD + BAT_W + SPLIT_W + H_GAP,          // component area start X
    rightX:   PAD + BAT_W + SPLIT_W + H_GAP + maxRowWidth + RET_W, // return wire X

    // Y zones (one per row)
    labelY:   PAD - 20,                                // top label zone
    rowY:     [],                                      // component row Y values
    bottomY:  0,                                       // return wire Y (calculated after rows)

    // Dimensions
    width:    0,
    height:   0,
  };

  // Assign Y to each row
  rows.forEach((row, i) => {
    zones.rowY.push(PAD + i * V_GAP);
  });

  // Bottom zone: below all rows
  const lastRowY = zones.rowY[zones.rowY.length - 1] || PAD;
  zones.bottomY = lastRowY + RET_PAD + (rows.length > 1 ? 20 : 40);

  // Total dimensions
  zones.width  = zones.rightX + PAD;
  zones.height = zones.bottomY + PAD;

  return zones;
}

// ═══════════════════════════════════════════════════════════════════════
// PLACEMENT ENGINE (zone-aware)
// ═══════════════════════════════════════════════════════════════════════

function placeInZones(components, rows, zones, sourceId, compMap) {
  const pos = {};

  // ── Place components in rows ─────────────────────────────────────
  rows.forEach((row, rowIdx) => {
    let x = zones.compX;
    const y = zones.rowY[rowIdx];

    row.components.forEach(id => {
      const c = compMap[id];
      if (!c) return;

      if (c.type === 'ic') {
        const w = c.w || 120, h = c.h || 70;
        // IC center Y = row Y so left/right pins align with the row wire
        pos[id] = { mode: 'ic', x: x + w / 2, y: y, w, h };
        x += w + H_GAP;
      } else if (TWO_TERM.has(c.type)) {
        const len = SHORT_TYPES.has(c.type) ? COMP_S : COMP;
        pos[id] = { mode: '2t', x, y, toX: x + len, toY: y };
        x += len + H_GAP;
      } else if (c.type === 'ground') {
        pos[id] = { mode: 'pt', x, y: y + 60 };
        x += H_GAP;
      }
    });
  });

  // ── Place battery in LEFT zone ───────────────────────────────────
  // Center vertically between first and last row
  const firstRowY = zones.rowY[0];
  const lastRowY  = zones.rowY[zones.rowY.length - 1] || firstRowY;
  const batMidY   = (firstRowY + lastRowY) / 2;
  // Offset so + terminal aligns with first row when only 1 row
  const batY = rows.length === 1 ? firstRowY + 19 : batMidY + 10;
  pos[sourceId] = { mode: 'src', x: zones.leftX, y: batY, orient: 'vertical' };

  // ── Place remaining unpositioned components ──────────────────────
  components.forEach(c => {
    if (pos[c.id] || c.id === sourceId) return;
    if (c.type === 'ground') {
      // Find what the ground connects to (check edges) and place below it
      // Default: below the center of the circuit
      let gndX = zones.compX + 60;
      // Check if any IC has a GND pin connected to this ground
      components.forEach(other => {
        if (other.type === 'ic' && pos[other.id]) {
          gndX = pos[other.id].x;
        }
      });
      pos[c.id] = { mode: 'pt', x: gndX, y: zones.bottomY };
    }
  });

  return pos;
}

// ═══════════════════════════════════════════════════════════════════════
// ZONE-BASED WIRE ROUTER
// ═══════════════════════════════════════════════════════════════════════
// All wires follow zone boundaries:
//   - Horizontal within a row
//   - Vertical between rows (at splitX or rightX)
//   - Horizontal in bottom zone
// No wire ever goes diagonal.

function routeWires(edges, rows, zones, pos, sourceId, compMap) {
  const wires = [];
  const junctions = [];
  const points = []; // {id: 'P1', x, y, desc, isJunction}

  let _pIdx = 0;
  function P(x, y, desc, isJunction) {
    _pIdx++;
    const id = 'P' + _pIdx;
    points.push({ id, x: Math.round(x), y: Math.round(y), desc, isJunction: !!isJunction });
    return id;
  }

  const mainRow = rows[0]?.components || [];
  const mainSet = new Set(mainRow);

  // ── Inter-component wires (same row, adjacent) ───────────────────
  const mainEdgeSet = new Set();
  for (let i = 0; i < mainRow.length - 1; i++) {
    mainEdgeSet.add(`${mainRow[i]}→${mainRow[i + 1]}`);
    mainEdgeSet.add(`${mainRow[i + 1]}→${mainRow[i]}`);
  }

  edges.forEach(e => {
    const fc = e.from.split('.')[0];
    const tc = e.to.split('.')[0];
    if (fc === sourceId || tc === sourceId) return; // handled below
    if (mainEdgeSet.has(`${fc}→${tc}`) || mainEdgeSet.has(`${tc}→${fc}`)) {
      wires.push([e.from, e.to]);
      return;
    }
    // Non-main edges within same branch row
    for (const row of rows) {
      const ids = row.components;
      const fi = ids.indexOf(fc);
      const ti = ids.indexOf(tc);
      if (fi >= 0 && ti >= 0 && Math.abs(fi - ti) === 1) {
        wires.push([e.from, e.to]);
        return;
      }
    }
    // Cross-row edges handled by branch wiring below
  });

  // ── Battery → split → first component ───────────────────────────
  if (mainRow.length > 0) {
    const firstId = mainRow[0];
    const firstComp = compMap[firstId];
    let firstTerm = firstId + '.1';
    if (firstComp?.type === 'ic') {
      const pins = Object.keys(firstComp.pins || {});
      firstTerm = firstId + '.' + (pins.find(p => firstComp.pins[p] === 'left') || pins[0]);
    }

    const topY = zones.rowY[0];

    P(zones.leftX, topY, 'bat.+ wire corner', false);
    P(zones.splitX, topY, 'fork: bat→row0, ↓row1+', true);

    wires.push([
      sourceId + '.+',
      [zones.leftX, topY],
      [zones.splitX, topY],
      firstTerm
    ]);
  }

  // ── Find rejoin X: just after the widest row's last component ───
  let rejoinX = zones.compX;
  rows.forEach(row => {
    const lastId = row.components[row.components.length - 1];
    const lastPos = pos[lastId];
    if (lastPos) {
      const endX = (lastPos.toX || lastPos.x || 0) + H_GAP;
      if (endX > rejoinX) rejoinX = endX;
    }
  });

  // ── Main path: last component → rejoinX → return wire ──────────
  if (mainRow.length > 0) {
    const lastId = mainRow[mainRow.length - 1];
    const lastComp = compMap[lastId];
    let lastTerm = lastId + '.2';
    if (lastComp?.type === 'ic') {
      const pins = Object.keys(lastComp.pins || {});
      lastTerm = lastId + '.' + (pins.find(p => lastComp.pins[p] === 'right') || pins[pins.length - 1]);
    }

    const topY = zones.rowY[0];

    if (rows.length > 1) {
      P(rejoinX, topY, 'merge corner: row0→↓return', false);
      P(rejoinX, zones.bottomY, 'return corner: ↓→left', false);
      P(zones.leftX, zones.bottomY, 'return corner: →bat.-', false);

      wires.push([lastTerm, [rejoinX, topY]]);
      wires.push([
        [rejoinX, topY],
        [rejoinX, zones.bottomY],
        [zones.leftX, zones.bottomY],
        sourceId + '.-'
      ]);
    } else {
      P(rejoinX, topY, 'return corner: row0→↓', false);
      P(rejoinX, zones.bottomY, 'return corner: ↓→left', false);
      P(zones.leftX, zones.bottomY, 'return corner: →bat.-', false);

      wires.push([
        lastTerm,
        [rejoinX, topY],
        [rejoinX, zones.bottomY],
        [zones.leftX, zones.bottomY],
        sourceId + '.-'
      ]);
    }
  }

  // ── Branch wires ─────────────────────────────────────────────────
  for (let i = 1; i < rows.length; i++) {
    const branch = rows[i].components;
    if (branch.length === 0) continue;

    const branchY = zones.rowY[i];
    const firstBranch = branch[0];
    const lastBranch = branch[branch.length - 1];
    const topY = zones.rowY[0];

    P(zones.splitX, branchY, 'fork corner: ↓→' + firstBranch, false);

    wires.push([
      [zones.splitX, topY],
      [zones.splitX, branchY],
      firstBranch + '.1'
    ]);
    // Fork top: 3 wires meet = junction
    junctions.push([zones.splitX, topY]);

    P(rejoinX, branchY, 'merge: ' + lastBranch + '→↑row0', true);

    wires.push([
      lastBranch + '.2',
      [rejoinX, branchY],
      [rejoinX, topY]
    ]);
    // Merge bottom: 3 wires meet = junction
    junctions.push([rejoinX, branchY]);
  }

  // ── Ground wires ─────────────────────────────────────────────────
  // Ground symbol should sit on the return wire. IC.GND connects down
  // to the return wire, and the ground symbol is at that junction.
  edges.forEach(e => {
    const fc = e.from.split('.')[0];
    const tc = e.to.split('.')[0];
    const fComp = compMap[fc];
    const tComp = compMap[tc];
    if (fComp?.type === 'ground' || tComp?.type === 'ground') {
      const gndComp = fComp?.type === 'ground' ? fc : tc;
      const otherTerm = fComp?.type === 'ground' ? e.to : e.from;
      const gndPos = pos[gndComp];

      if (gndPos) {
        // Route: IC.GND → down to return wire Y → ground symbol below
        P(gndPos.x, zones.bottomY, 'ground junction on return wire', true);
        wires.push([otherTerm, [gndPos.x, zones.bottomY]]);
        wires.push([[gndPos.x, zones.bottomY], e.from.includes('ground') ? e.from : e.to]);
        junctions.push([gndPos.x, zones.bottomY]);
      }
    }
  });

  return { wires, junctions, points };
}

// ═══════════════════════════════════════════════════════════════════════
// CONFIG BUILDER
// ═══════════════════════════════════════════════════════════════════════

function buildConfig(components, pos, zones, wires, junctions, arrows, options) {
  const config = {
    width:  Math.ceil(zones.width / GRID) * GRID,
    height: Math.ceil(zones.height / GRID) * GRID,
    grid: GRID,
    showValidation: options.showValidation !== false,
    skipNearMiss: true,
    components: [],
    wires,
    junctions,
    currentArrows: arrows,
    labels: options.labels || [],
    annotations: options.annotations || [],
    _connectionStrings: options.connections || [],
  };

  components.forEach(c => {
    const p = pos[c.id];
    if (!p) return;
    const comp = { ...c };
    if (p.mode === '2t') {
      comp.x = p.x; comp.y = p.y; comp.toX = p.toX; comp.toY = p.toY;
    } else if (p.mode === 'ic') {
      comp.x = p.x; comp.y = p.y;
    } else {
      comp.x = p.x; comp.y = p.y;
      if (p.orient) comp.orient = p.orient;
    }
    config.components.push(comp);
  });

  return config;
}

// ═══════════════════════════════════════════════════════════════════════
// A* WIRE ROUTING (uses circuit-router.js when available)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Route wires using A* instead of zone-based routing.
 * Requires circuit-router.js to be loaded.
 *
 * @param {object} config — built config with positioned components
 * @param {Array} edges — parsed connection edges [{from, to}, ...]
 * @param {string} containerId — container for probe render
 * @param {object} routerOpts — router options from desc.router
 * @returns {{wires, junctions}|null} — null if router unavailable
 */
function routeWiresAStar(config, edges, containerId, routerOpts) {
  // Check if router is available
  if (typeof CircuitRouter === 'undefined') return null;

  const opts = routerOpts || {};
  const w = config.width;
  const h = config.height;

  // Probe render to get actual terminal positions
  const probeConfig = { ...config, wires: [], junctions: [], probeOnly: true };
  const svg = drawCircuit(containerId, probeConfig);
  if (!svg || !svg._terminals) return null;

  const terms = svg._terminals.all();
  const router = new CircuitRouter(w, h, {
    cellSize:         opts.cellSize         || GRID,
    turnPenalty:      opts.turnPenalty       ?? 5,
    crossingPenalty:  opts.crossingPenalty   ?? 20,
    proximityPenalty: opts.proximityPenalty  ?? 2,
    componentPadding: opts.componentPadding  ?? 4,
  });

  // Add obstacles from component body bounds
  config.components.forEach(comp => {
    if (typeof getComponentBodyBounds === 'function') {
      const bounds = getComponentBodyBounds(comp);
      if (bounds) router.addObstacle(bounds, 0);
    }
  });

  // Build nets from edges — each edge becomes a routable net
  // Group edges that share the same terminal (e.g., bat.+ → split → R1, R2)
  const netWires = [];
  const netJunctions = [];

  edges.forEach((e, idx) => {
    const fromPx = terms[e.from];
    const toPx   = terms[e.to];
    if (!fromPx || !toPx) {
      // Terminal not found — skip this edge
      console.warn(`circuit-auto [A*]: terminal not found for edge ${e.from} → ${e.to}`);
      return;
    }

    router.addNet(
      `${e.from}->${e.to}`,
      { x: fromPx[0], y: fromPx[1] },
      { x: toPx[0],   y: toPx[1] }
    );
  });

  const results = router.route();

  // Convert results to wire format with terminal names at endpoints
  results.forEach(r => {
    if (!r.success || !r.pixelPath) return;

    // Extract terminal names from net ID
    const parts = r.id.split('->');
    const startTerm = parts[0];
    const endTerm   = parts[1];

    const wire = [startTerm];
    for (let i = 1; i < r.pixelPath.length - 1; i++) {
      wire.push(r.pixelPath[i]);
    }
    wire.push(endTerm);
    netWires.push(wire);
  });

  // Detect junctions: terminals that appear in more than one wire
  const termUsage = {};
  edges.forEach(e => {
    termUsage[e.from] = (termUsage[e.from] || 0) + 1;
    termUsage[e.to]   = (termUsage[e.to]   || 0) + 1;
  });
  Object.entries(termUsage).forEach(([term, count]) => {
    if (count > 1 && terms[term]) {
      netJunctions.push(terms[term]);
    }
  });

  return { wires: netWires, junctions: netJunctions };
}

// ═══════════════════════════════════════════════════════════════════════
// PUBLIC API
// ═══════════════════════════════════════════════════════════════════════

/**
 * Render a circuit with automatic placement and routing: describe the parts and
 * how they connect, and the net-based layout engine positions them while the A*
 * router draws the wires. The flexible middle ground between a template
 * ({@link autoTemplate}) and full manual control ({@link drawCircuit}).
 *
 * @param {string} containerId - id of the DOM element to render the SVG into
 * @param {Object} desc - circuit description
 * @param {Array<Object>} desc.components - components, e.g. {id,type,label,value}
 * @param {Array<string>} desc.connections - connection strings, e.g. 'bat.+ -> R1 -> bat.-'
 * @param {Object} [desc.router] - router options (see {@link CircuitRouter})
 * @param {boolean} [desc.showCurrent] - draw current-direction arrows
 * @returns {SVGElement|undefined} the rendered <svg>, or undefined if the container is missing
 */
function autoCircuit(containerId, desc) {
  const components = desc.components || [];
  const compMap = {};
  components.forEach(c => { compMap[c.id] = c; });

  // Detect if net-based layout should be used
  const sources = components.filter(c => c.type === 'battery' || c.type === 'voltage_source');
  const useNetLayout = desc.netLayout === true
    || (typeof NetLayout !== 'undefined' && sources.length > 1);

  if (useNetLayout && typeof NetLayout !== 'undefined') {
    return _netAutoCircuit(containerId, desc, components, compMap);
  }

  const sourceComp = sources[0];
  if (!sourceComp) { console.error('circuit-auto: no battery/voltage_source'); return; }

  const edges = parseConns(desc.connections || [], compMap);
  const allPaths = analyzePaths(components, edges, sourceComp.id);
  const rows = buildRows(components, allPaths, sourceComp.id);
  const zones = calculateZones(rows, compMap);
  const pos = placeInZones(components, rows, zones, sourceComp.id, compMap);

  // Zone-based routing (always compute — used as fallback and for points)
  const zoneResult = routeWires(edges, rows, zones, pos, sourceComp.id, compMap);
  let wires = zoneResult.wires;
  let junctions = zoneResult.junctions;
  const points = zoneResult.points;

  // Add terminal points
  components.forEach(c => {
    const p = pos[c.id];
    if (!p) return;
    if (p.mode === '2t') {
      points.push({ id: c.id + '.1', x: p.x, y: p.y, desc: c.id + ' pin 1 (input)', isJunction: false });
      points.push({ id: c.id + '.2', x: p.toX, y: p.toY, desc: c.id + ' pin 2 (output)', isJunction: false });
    } else if (p.mode === 'src') {
      const sp = 6, top = p.y - sp * 1.5;
      points.push({ id: c.id + '.+', x: p.x, y: Math.round(top - 10), desc: c.id + ' positive terminal', isJunction: false });
      points.push({ id: c.id + '.-', x: p.x, y: Math.round(top + sp * 3 + 10), desc: c.id + ' negative terminal', isJunction: false });
    }
  });

  const arrows = [];
  if (desc.showCurrent && rows[0]?.components.length > 0) {
    const firstPos = pos[rows[0].components[0]];
    if (firstPos) arrows.push({ x: firstPos.x - 12, y: zones.rowY[0], dir: 'right' });
  }

  const config = buildConfig(components, pos, zones, wires, junctions, arrows, desc);

  // Try A* routing if enabled (default: use if router is available)
  // Skip A* for parallel circuits (multiple rows) — zone routing handles
  // fork/merge topology better. A* excels at complex/non-standard layouts.
  const hasParallelBranches = rows.length > 1;
  const useRouter = desc.router !== false
    && desc.router !== undefined  // explicit {} means force A*
    && typeof CircuitRouter !== 'undefined'
    && !hasParallelBranches;
  // Allow explicit opt-in for parallel: { router: {} } or { router: { force: true } }
  const forceRouter = desc.router && typeof desc.router === 'object'
    && typeof CircuitRouter !== 'undefined';
  if (useRouter || forceRouter) {
    const astarResult = routeWiresAStar(config, edges, containerId, desc.router || {});
    if (astarResult) {
      config.wires = astarResult.wires;
      config.junctions = astarResult.junctions;
    }
  }

  // Show points overlay if enabled
  if (desc.showPoints) {
    config.showPoints = true;
    config._points = points;
  }

  const svg = drawCircuit(containerId, config);

  // Render point table below diagram if showPoints
  if (desc.showPoints && svg) {
    _renderPointTable(containerId, points);
  }

  return svg;
}

/**
 * Render labeled point dots on the SVG and a table below the container.
 */
function _renderPointTable(containerId, points) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Add point dots to the SVG
  const svg = container.querySelector('svg');
  if (svg) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('data-layer', 'points');

    points.forEach(p => {
      // Dot
      const color = p.isJunction ? '#e74c3c' : '#8e44ad';
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', p.x);
      circle.setAttribute('cy', p.y);
      circle.setAttribute('r', p.isJunction ? 5 : 3);
      circle.setAttribute('fill', color);
      circle.setAttribute('opacity', '0.8');
      g.appendChild(circle);

      // Label
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', p.x + 6);
      text.setAttribute('y', p.y - 6);
      text.setAttribute('fill', color);
      text.setAttribute('font-size', '9');
      text.setAttribute('font-family', 'monospace');
      text.setAttribute('font-weight', 'bold');
      text.textContent = p.id;
      g.appendChild(text);
    });

    svg.appendChild(g);
  }

  // Render HTML table below
  const table = document.createElement('table');
  table.style.cssText = 'width:100%; border-collapse:collapse; font-size:0.8rem; margin-top:0.5rem; font-family:monospace;';

  const thead = document.createElement('thead');
  thead.innerHTML = '<tr style="background:var(--bg); border-bottom:2px solid var(--border);">' +
    '<th style="padding:4px 8px; text-align:left;">Point</th>' +
    '<th style="padding:4px 8px; text-align:left;">X</th>' +
    '<th style="padding:4px 8px; text-align:left;">Y</th>' +
    '<th style="padding:4px 8px; text-align:left;">Type</th>' +
    '<th style="padding:4px 8px; text-align:left;">Description</th></tr>';
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  points.forEach(p => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid var(--border)';
    const typeLabel = p.isJunction ? '<span style="color:#e74c3c">● JUNCTION</span>' : '<span style="color:#8e44ad">○ corner/terminal</span>';
    tr.innerHTML =
      '<td style="padding:4px 8px; font-weight:bold;">' + p.id + '</td>' +
      '<td style="padding:4px 8px;">' + p.x + '</td>' +
      '<td style="padding:4px 8px;">' + p.y + '</td>' +
      '<td style="padding:4px 8px;">' + typeLabel + '</td>' +
      '<td style="padding:4px 8px;">' + p.desc + '</td>';
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  container.appendChild(table);
}

// ═══════════════════════════════════════════════════════════════════════
// NET-BASED AUTO CIRCUIT (uses circuit-nets.js)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Auto-layout using net-based engine for complex topologies.
 * Handles multi-source circuits, cycles, and advanced topologies
 * that the zone-based layout can't handle.
 */
function _netAutoCircuit(containerId, desc, components, compMap) {
  const nl = new NetLayout(components, desc.connections || [], desc.netLayoutOptions || {});
  nl.compute();

  const summary = nl.getSummary();
  const { positions, width, height } = nl.toZonePositions(desc.netLayoutOptions || {});

  // Build config with positioned components
  const config = {
    width:  Math.ceil(width / GRID) * GRID,
    height: Math.ceil(height / GRID) * GRID,
    grid: GRID,
    showValidation: desc.showValidation !== false,
    skipNearMiss: true,
    components: [],
    wires: [],
    junctions: [],
    currentArrows: [],
    labels: desc.labels || [],
    annotations: desc.annotations || [],
  };

  // Position components
  components.forEach(c => {
    const p = positions[c.id];
    if (!p) return;
    const comp = { ...c };
    if (p.mode === '2t') {
      comp.x = p.x; comp.y = p.y; comp.toX = p.toX; comp.toY = p.toY;
    } else if (p.mode === 'ic') {
      comp.x = p.x; comp.y = p.y;
    } else {
      comp.x = p.x; comp.y = p.y;
      if (p.orient) comp.orient = p.orient;
    }
    config.components.push(comp);
  });

  // Route wires using A* if available
  if (typeof CircuitRouter !== 'undefined') {
    const edges = nl._edges;
    const astarResult = routeWiresAStar(config, edges, containerId, desc.router || {});
    if (astarResult) {
      config.wires = astarResult.wires;
      config.junctions = astarResult.junctions;
    }
  }

  // Add annotations for multi-source and buses
  if (summary.subCircuitCount > 1) {
    config.annotations.push({
      x: 60, y: config.height - 10,
      text: `${summary.subCircuitCount} sub-circuits`,
      size: 9,
      anchor: 'start',
    });
  }

  const svg = drawCircuit(containerId, config);
  return svg;
}

// ═══════════════════════════════════════════════════════════════════════
// TEMPLATES
// ═══════════════════════════════════════════════════════════════════════

const _tpl = {};
/**
 * Register a custom template so it can be instantiated with {@link autoTemplate}.
 *
 * @param {string} n - template name
 * @param {function(Object): Object} fn - builder that receives params and returns
 *   an {@link autoCircuit} description
 */
function registerTemplate(n, fn) { _tpl[n] = fn; }
/**
 * Instantiate one of the built-in templates (led, rc, rl, voltage-divider,
 * wheatstone, common-emitter, motor-driver, ...) with your parameters and render
 * it - the quickest way to a diagram.
 *
 * @param {string} name - template name, e.g. 'led' or 'voltage-divider'
 * @param {string} containerId - id of the DOM element to render into
 * @param {Object} [params] - template-specific parameters (values, labels, flags)
 * @returns {SVGElement|undefined} the rendered <svg>, or undefined if the name is unknown
 */
function autoTemplate(name, containerId, params) {
  const fn = _tpl[name];
  if (!fn) { console.error('circuit-auto: unknown template "' + name + '"'); return; }
  return autoCircuit(containerId, fn(params));
}

registerTemplate('simple', p => {
  const c = p.component || p.components?.[0] || { type: 'resistor', label: 'R', value: '330Ω' };
  return {
    components: [
      { id: 'bat', type: 'battery', value: p.source?.value || '9V' },
      { id: 'C1', type: c.type || 'resistor', label: c.label, value: c.value },
    ],
    connections: ['bat.+ → C1 → bat.-'],
    showCurrent: p.showCurrent,
  };
});

registerTemplate('series', p => {
  const comps = (p.components || []).map((c, i) => ({ ...c, id: c.id || 'C' + (i + 1) }));
  return {
    components: [{ id: 'bat', type: 'battery', value: p.source?.value || '12V' }, ...comps],
    connections: ['bat.+ → ' + comps.map(c => c.id).join(' → ') + ' → bat.-'],
    showCurrent: p.showCurrent,
  };
});

registerTemplate('parallel', p => {
  const comps = (p.components || []).map((c, i) => ({ ...c, id: c.id || 'C' + (i + 1) }));
  return {
    components: [{ id: 'bat', type: 'battery', value: p.source?.value || '12V' }, ...comps],
    connections: comps.map(c => 'bat.+ → ' + c.id + ' → bat.-'),
    showCurrent: p.showCurrent,
  };
});

registerTemplate('voltage-divider', p => ({
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '12V' },
    { id: 'R1', type: 'resistor', label: 'R1', value: p.r1 || '10kΩ' },
    { id: 'R2', type: 'resistor', label: 'R2', value: p.r2 || '10kΩ' },
  ],
  connections: ['bat.+ → R1 → R2 → bat.-'],
  showCurrent: p.showCurrent,
}));

registerTemplate('led', p => ({
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '9V' },
    { id: 'R1', type: 'resistor', label: 'R', value: p.resistor || '330Ω' },
    { id: 'D1', type: 'led', label: 'LED', value: p.led || '' },
  ],
  connections: ['bat.+ → R1 → D1 → bat.-'],
  showCurrent: p.showCurrent,
}));

registerTemplate('rc', p => ({
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '5V' },
    { id: 'R1', type: 'resistor', label: 'R', value: p.resistor || '10kΩ' },
    { id: 'C1', type: 'capacitor', label: 'C', value: p.capacitor || '100µF' },
  ],
  connections: ['bat.+ → R1 → C1 → bat.-'],
  showCurrent: p.showCurrent,
}));

registerTemplate('rl', p => ({
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '5V' },
    { id: 'R1', type: 'resistor', label: 'R', value: p.resistor || '100Ω' },
    { id: 'L1', type: 'inductor', label: 'L', value: p.inductor || '10mH' },
  ],
  connections: ['bat.+ → R1 → L1 → bat.-'],
  showCurrent: p.showCurrent,
}));

registerTemplate('regulator', p => ({
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '12V' },
    { id: 'U1', type: 'ic', label: p.ic || 'LM7805', sublabel: 'Linear Reg',
      color: '#2980b9', w: 120, h: 70, pins: { IN: 'left', OUT: 'right', GND: 'bottom' } },
    { id: 'RL', type: 'resistor', label: 'Load', value: p.load || '5Ω' },
    { id: 'G1', type: 'ground' },
  ],
  connections: ['bat.+ → U1.IN', 'U1.OUT → RL → bat.-', 'U1.GND → G1.gnd'],
  showCurrent: p.showCurrent,
}));

// ── Common-Emitter Amplifier ──────────────────────────────────────
registerTemplate('common-emitter', p => ({
  netLayout: true,
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '12V' },
    { id: 'Q1', type: 'npn', label: p.transistor || 'Q1' },
    { id: 'RC', type: 'resistor', label: 'RC', value: p.rc || '1kΩ' },
    { id: 'RB', type: 'resistor', label: 'RB', value: p.rb || '100kΩ' },
    { id: 'RE', type: 'resistor', label: 'RE', value: p.re || '100Ω' },
  ],
  connections: [
    'bat.+ → RC.1', 'RC.2 → Q1.C',
    'bat.+ → RB.1', 'RB.2 → Q1.B',
    'Q1.E → RE.1', 'RE.2 → bat.-',
  ],
}));

// ── Wheatstone Bridge ────────────────────────────────────────────
registerTemplate('wheatstone', p => ({
  netLayout: true,
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '9V' },
    { id: 'R1', type: 'resistor', label: 'R1', value: p.r1 || '1kΩ' },
    { id: 'R2', type: 'resistor', label: 'R2', value: p.r2 || '1kΩ' },
    { id: 'R3', type: 'resistor', label: 'R3', value: p.r3 || '1kΩ' },
    { id: 'R4', type: 'resistor', label: 'R4', value: p.r4 || '1kΩ' },
  ],
  connections: [
    'bat.+ → R1.1', 'R1.2 → R2.1', 'R2.2 → bat.-',
    'bat.+ → R3.1', 'R3.2 → R4.1', 'R4.2 → bat.-',
  ],
}));

// ── Motor Driver (NPN switch) ────────────────────────────────────
registerTemplate('motor-driver', p => ({
  netLayout: true,
  components: [
    { id: 'bat', type: 'battery', value: p.source?.value || '12V' },
    { id: 'Q1', type: 'npn', label: 'Q1' },
    { id: 'M1', type: 'motor', label: 'M1', value: p.motor || 'DC Motor' },
    { id: 'RB', type: 'resistor', label: 'RB', value: p.rb || '1kΩ' },
    { id: 'D1', type: 'diode', label: 'D1', value: 'Flyback' },
  ],
  connections: [
    'bat.+ → M1.+', 'M1.- → Q1.C',
    'Q1.E → bat.-',
    'RB.2 → Q1.B',
    'bat.+ → D1.2', 'D1.1 → Q1.C',
  ],
}));

// ═══════════════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════════════

if (typeof window !== 'undefined') {
  window.autoCircuit = autoCircuit;
  window.autoTemplate = autoTemplate;
  window.registerTemplate = registerTemplate;
}
