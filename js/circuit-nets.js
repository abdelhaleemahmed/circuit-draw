/**
 * circuit-nets.js v1.0 — Net-based layout engine
 * ────────────────────────────────────────────────
 * Replaces DFS path analysis with proper electrical net extraction,
 * topological sorting, and grid-based component placement.
 *
 * Dependencies: circuit-draw.js (component registry)
 *
 * Architecture:
 *   extractNets()        — group connected terminals into electrical nets
 *   classifyNets()       — identify power, ground, and signal nets
 *   buildComponentGraph()— directed graph of component signal flow
 *   topoSort()           — topological ordering with cycle detection
 *   assignGrid()         — place components in column/row grid
 *   minimizeCrossings()  — barycenter heuristic to reduce crossings
 *   detectBuses()        — find shared power/ground rails
 *   NetLayout            — main API tying it all together
 *
 * Usage:
 *   const layout = new NetLayout(components, connections);
 *   const { stages, rows, nets, buses } = layout.compute();
 */

// ═══════════════════════════════════════════════════════════════════════
// NET EXTRACTION — Union-Find based
// ═══════════════════════════════════════════════════════════════════════

/**
 * Union-Find (Disjoint Set) data structure for grouping terminals.
 */
class UnionFind {
  constructor() {
    this._parent = {};
    this._rank = {};
  }

  find(x) {
    if (!(x in this._parent)) {
      this._parent[x] = x;
      this._rank[x] = 0;
    }
    if (this._parent[x] !== x) {
      this._parent[x] = this.find(this._parent[x]); // path compression
    }
    return this._parent[x];
  }

  union(a, b) {
    const ra = this.find(a), rb = this.find(b);
    if (ra === rb) return;
    // union by rank
    if (this._rank[ra] < this._rank[rb]) {
      this._parent[ra] = rb;
    } else if (this._rank[ra] > this._rank[rb]) {
      this._parent[rb] = ra;
    } else {
      this._parent[rb] = ra;
      this._rank[ra]++;
    }
  }

  connected(a, b) {
    return this.find(a) === this.find(b);
  }

  /** Return all groups as Map<root, Set<member>> */
  groups() {
    const g = new Map();
    for (const x of Object.keys(this._parent)) {
      const root = this.find(x);
      if (!g.has(root)) g.set(root, new Set());
      g.get(root).add(x);
    }
    return g;
  }
}

/**
 * Extract electrical nets from edges.
 * A net is a set of terminals that are electrically connected.
 *
 * Also unions the two pins of two-terminal components (current flows
 * through them, making pin 1 and pin 2 part of the same path but
 * NOT the same net — we keep them separate since they're at different
 * potentials). Only external connections create nets.
 *
 * @param {Array<{from,to}>} edges — parsed connection edges
 * @returns {Array<{id, terminals: Set<string>}>}
 */
function extractNets(edges) {
  const uf = new UnionFind();

  // Each edge connects two terminals in the same net
  edges.forEach(e => {
    uf.union(e.from, e.to);
  });

  // Build net list
  const groups = uf.groups();
  const nets = [];
  let idx = 0;
  for (const [root, members] of groups) {
    nets.push({
      id: 'N' + idx,
      terminals: members,
      root,
    });
    idx++;
  }

  return nets;
}

/**
 * Classify nets as power, ground, or signal.
 *
 * @param {Array} nets — from extractNets()
 * @param {Array} components — component list with types
 * @returns {Array} nets with added `type` field ('power'|'ground'|'signal')
 */
function classifyNets(nets, components) {
  const compMap = {};
  components.forEach(c => { compMap[c.id] = c; });

  return nets.map(net => {
    let type = 'signal';

    for (const term of net.terminals) {
      const [compId, pin] = term.split('.');
      const comp = compMap[compId];
      if (!comp) continue;

      if ((comp.type === 'battery' || comp.type === 'voltage_source') && pin === '+') {
        type = 'power';
        break;
      }
      if ((comp.type === 'battery' || comp.type === 'voltage_source') && pin === '-') {
        type = 'ground';
        break;
      }
      if (comp.type === 'ground') {
        type = 'ground';
        break;
      }
    }

    return { ...net, type };
  });
}

// ═══════════════════════════════════════════════════════════════════════
// COMPONENT GRAPH — Directed signal flow
// ═══════════════════════════════════════════════════════════════════════

/** Known two-terminal types */
const TWO_TERM_NETS = new Set([
  'resistor', 'capacitor', 'inductor', 'led', 'diode', 'switch', 'pot', 'fuse'
]);

/**
 * Build a directed graph of component-to-component signal flow.
 * Edges go from a component's output terminal to the next component's
 * input terminal, following the connection topology.
 *
 * @param {Array} components
 * @param {Array<{from,to}>} edges
 * @returns {{adj: Map<string,Set<string>>, sources: string[], sinks: string[]}}
 */
function buildComponentGraph(components, edges) {
  const compMap = {};
  components.forEach(c => { compMap[c.id] = c; });

  // Map terminal → component ID
  const termToComp = {};
  edges.forEach(e => {
    termToComp[e.from] = e.from.split('.')[0];
    termToComp[e.to] = e.to.split('.')[0];
  });

  // Build directed adjacency: component → set of downstream components
  const adj = new Map();
  const inDeg = {};
  components.forEach(c => {
    adj.set(c.id, new Set());
    inDeg[c.id] = 0;
  });

  // For each edge, determine direction based on pin roles.
  // Skip return-to-source edges (they close the circuit loop
  // but don't represent forward signal flow).
  edges.forEach(e => {
    const fromComp = e.from.split('.')[0];
    const toComp = e.to.split('.')[0];
    if (fromComp === toComp) return; // internal connection

    const fromPin = e.from.split('.')[1];
    const toPin = e.to.split('.')[1];
    const fc = compMap[fromComp];
    const tc = compMap[toComp];

    // Skip return edges: anything connecting TO a source's negative terminal
    // (bat.-, VS.-). These close the loop but aren't forward signal flow.
    if (tc && (tc.type === 'battery' || tc.type === 'voltage_source') && toPin === '-') {
      return;
    }
    // Also skip edges FROM a source's negative terminal
    if (fc && (fc.type === 'battery' || fc.type === 'voltage_source') && fromPin === '-') {
      return;
    }
    // Skip ground connections (return path, not signal)
    if ((tc && tc.type === 'ground') || (fc && fc.type === 'ground')) {
      return;
    }

    // Determine forward direction
    let isForward = true;

    if (fc && (fc.type === 'battery' || fc.type === 'voltage_source')) {
      isForward = (fromPin === '+');
    } else if (fc && TWO_TERM_NETS.has(fc.type)) {
      isForward = (fromPin === '2');
    } else if (fc && fc.type === 'ic' && fc.pins) {
      const side = fc.pins[fromPin];
      isForward = (side === 'right' || side === 'bottom');
    }

    if (isForward) {
      if (adj.has(fromComp)) adj.get(fromComp).add(toComp);
      inDeg[toComp] = (inDeg[toComp] || 0) + 1;
    } else {
      if (adj.has(toComp)) adj.get(toComp).add(fromComp);
      inDeg[fromComp] = (inDeg[fromComp] || 0) + 1;
    }
  });

  // Identify sources (no incoming) and sinks (no outgoing)
  const sources = components
    .filter(c => (inDeg[c.id] || 0) === 0)
    .map(c => c.id);

  const sinks = components
    .filter(c => !adj.has(c.id) || adj.get(c.id).size === 0)
    .map(c => c.id);

  return { adj, inDeg, sources, sinks };
}

// ═══════════════════════════════════════════════════════════════════════
// TOPOLOGICAL SORT — with cycle detection
// ═══════════════════════════════════════════════════════════════════════

/**
 * Kahn's algorithm for topological sort.
 * Returns components ordered by signal flow stage.
 * Handles cycles gracefully by placing cycle members in the last stage.
 *
 * @param {Array} components
 * @param {Map<string,Set<string>>} adj — adjacency map
 * @param {object} inDeg — in-degree counts
 * @returns {{stages: Array<string[]>, hasCycle: boolean, cycleMembers: string[]}}
 */
function topoSort(components, adj, inDeg) {
  const inDegree = { ...inDeg };
  const queue = [];
  const stages = [];

  // Seed with zero in-degree nodes
  components.forEach(c => {
    if ((inDegree[c.id] || 0) === 0) queue.push(c.id);
  });

  let processed = 0;

  while (queue.length > 0) {
    // All current queue members are in the same stage
    const stage = [...queue];
    stages.push(stage);
    processed += stage.length;

    const nextQueue = [];
    for (const id of stage) {
      const neighbors = adj.get(id) || new Set();
      for (const nid of neighbors) {
        inDegree[nid]--;
        if (inDegree[nid] === 0) {
          nextQueue.push(nid);
        }
      }
    }

    queue.length = 0;
    queue.push(...nextQueue);
  }

  // Cycle detection: if not all components were processed
  const allIds = new Set(components.map(c => c.id));
  const processedIds = new Set(stages.flat());
  const cycleMembers = [...allIds].filter(id => !processedIds.has(id));

  if (cycleMembers.length > 0) {
    stages.push(cycleMembers); // append cycle members as final stage
  }

  return {
    stages,
    hasCycle: cycleMembers.length > 0,
    cycleMembers,
  };
}

// ═══════════════════════════════════════════════════════════════════════
// GRID ASSIGNMENT — Column/Row placement
// ═══════════════════════════════════════════════════════════════════════

/**
 * Assign components to a grid.
 * Columns = signal flow stages (from topoSort).
 * Rows = parallel branches within each stage.
 *
 * @param {Array<string[]>} stages — from topoSort
 * @param {Map<string,Set<string>>} adj — adjacency
 * @returns {Array<{id, col, row}>}
 */
function assignGrid(stages, adj) {
  const grid = [];
  const posMap = {}; // id → {col, row}

  stages.forEach((stage, col) => {
    stage.forEach((id, row) => {
      grid.push({ id, col, row });
      posMap[id] = { col, row };
    });
  });

  return { grid, posMap, cols: stages.length, rows: Math.max(...stages.map(s => s.length)) };
}

/**
 * Barycenter heuristic for crossing minimization.
 * Reorders nodes within each stage to minimize edge crossings
 * with adjacent stages.
 *
 * Runs multiple sweeps (left-to-right, then right-to-left) until stable.
 *
 * @param {Array<string[]>} stages — mutable, will be reordered in place
 * @param {Map<string,Set<string>>} adj — adjacency
 * @param {number} maxSweeps — max iterations (default 4)
 * @returns {Array<string[]>} reordered stages
 */
function minimizeCrossings(stages, adj, maxSweeps = 4) {
  if (stages.length < 2) return stages;

  // Build reverse adjacency for right-to-left sweeps
  const radj = new Map();
  for (const [from, tos] of adj) {
    for (const to of tos) {
      if (!radj.has(to)) radj.set(to, new Set());
      radj.get(to).add(from);
    }
  }

  // Position lookup: id → row index within its stage
  function buildPosMap() {
    const pm = {};
    stages.forEach((stage, col) => {
      stage.forEach((id, row) => { pm[id] = row; });
    });
    return pm;
  }

  /**
   * Compute barycenter for a node: average row position of its
   * neighbors in the reference stage.
   */
  function barycenter(id, neighbors, posMap) {
    const positions = [];
    for (const nid of (neighbors.get(id) || [])) {
      if (nid in posMap) positions.push(posMap[nid]);
    }
    if (positions.length === 0) return posMap[id] ?? 0;
    return positions.reduce((s, v) => s + v, 0) / positions.length;
  }

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let changed = false;

    // Left-to-right: reorder each stage based on predecessors
    for (let c = 1; c < stages.length; c++) {
      const pm = buildPosMap();
      const scored = stages[c].map(id => ({
        id,
        bc: barycenter(id, radj, pm),
      }));
      scored.sort((a, b) => a.bc - b.bc);
      const newOrder = scored.map(s => s.id);
      if (newOrder.join(',') !== stages[c].join(',')) {
        stages[c] = newOrder;
        changed = true;
      }
    }

    // Right-to-left: reorder each stage based on successors
    for (let c = stages.length - 2; c >= 0; c--) {
      const pm = buildPosMap();
      const scored = stages[c].map(id => ({
        id,
        bc: barycenter(id, adj, pm),
      }));
      scored.sort((a, b) => a.bc - b.bc);
      const newOrder = scored.map(s => s.id);
      if (newOrder.join(',') !== stages[c].join(',')) {
        stages[c] = newOrder;
        changed = true;
      }
    }

    if (!changed) break; // converged
  }

  return stages;
}

// ═══════════════════════════════════════════════════════════════════════
// BUS DETECTION
// ═══════════════════════════════════════════════════════════════════════

/**
 * Detect bus wires: nets that connect 3 or more components.
 * These can be rendered as thicker lines with labels.
 *
 * @param {Array} nets — classified nets
 * @param {Array} components
 * @returns {Array<{netId, type, components: string[]}>}
 */
function detectBuses(nets, components) {
  const buses = [];

  nets.forEach(net => {
    // Get unique component IDs in this net
    const compIds = new Set();
    for (const term of net.terminals) {
      compIds.add(term.split('.')[0]);
    }

    if (compIds.size >= 3) {
      buses.push({
        netId: net.id,
        type: net.type,
        components: [...compIds],
        terminals: [...net.terminals],
      });
    }
  });

  return buses;
}

// ═══════════════════════════════════════════════════════════════════════
// MULTI-SOURCE DETECTION
// ═══════════════════════════════════════════════════════════════════════

/**
 * Detect multiple voltage sources and floating sub-circuits.
 *
 * @param {Array} components
 * @param {Array} nets
 * @returns {{sources: Array, subCircuits: Array<Set<string>>}}
 */
function detectMultiSource(components, nets) {
  const sources = components.filter(c =>
    c.type === 'battery' || c.type === 'voltage_source'
  );

  // Find connected sub-circuits using net connectivity
  const uf = new UnionFind();
  components.forEach(c => uf.find(c.id)); // initialize all

  nets.forEach(net => {
    const compIds = [];
    for (const term of net.terminals) {
      compIds.push(term.split('.')[0]);
    }
    // All components in the same net are in the same sub-circuit
    for (let i = 1; i < compIds.length; i++) {
      uf.union(compIds[0], compIds[i]);
    }
  });

  // Also union components connected through their internal pins
  // (e.g., current flows through a resistor from pin 1 to pin 2)
  components.forEach(c => {
    // A component's own pins are in the same sub-circuit
    // (already handled by edges connecting to both pins)
  });

  const groups = uf.groups();
  const subCircuits = [];
  for (const [root, members] of groups) {
    if (members.size > 0) subCircuits.push(members);
  }

  return { sources, subCircuits };
}

// ═══════════════════════════════════════════════════════════════════════
// NET LAYOUT — Main API
// ═══════════════════════════════════════════════════════════════════════

/**
 * High-level net-based layout engine.
 * Takes components and connections, returns a complete layout plan.
 */
class NetLayout {
  /**
   * @param {Array} components — component config array
   * @param {Array<string>} connectionStrings — ['bat.+ → R1 → bat.-', ...]
   * @param {object} [options]
   */
  constructor(components, connectionStrings, options = {}) {
    this.components = components;
    this.connectionStrings = connectionStrings;
    this.options = options;

    // Build component map
    this._compMap = {};
    components.forEach(c => { this._compMap[c.id] = c; });

    // Results (populated by compute())
    this.nets = null;
    this.stages = null;
    this.grid = null;
    this.buses = null;
    this.multiSource = null;
    this._computed = false;
  }

  /**
   * Run the full layout pipeline.
   * @returns {this}
   */
  compute() {
    // Step 1: Parse connections
    const edges = this._parseConns(this.connectionStrings);

    // Step 2: Extract and classify nets
    this.nets = classifyNets(extractNets(edges), this.components);

    // Step 3: Build component graph and topological sort
    const { adj, inDeg, sources, sinks } = buildComponentGraph(this.components, edges);
    const { stages, hasCycle, cycleMembers } = topoSort(this.components, adj, inDeg);

    // Step 4: Minimize crossings
    this.stages = minimizeCrossings(stages, adj, this.options.maxSweeps || 4);

    // Step 5: Assign grid positions
    this.grid = assignGrid(this.stages, adj);

    // Step 6: Detect buses
    this.buses = detectBuses(this.nets, this.components);

    // Step 7: Multi-source detection
    this.multiSource = detectMultiSource(this.components, this.nets);

    this._hasCycle = hasCycle;
    this._cycleMembers = cycleMembers;
    this._adj = adj;
    this._edges = edges;
    this._sources = sources;
    this._sinks = sinks;
    this._computed = true;

    return this;
  }

  // ── Results ──────────────────────────────────────────────────────

  /** Get layout summary for debugging */
  getSummary() {
    if (!this._computed) this.compute();
    return {
      netCount: this.nets.length,
      netsByType: {
        power: this.nets.filter(n => n.type === 'power').length,
        ground: this.nets.filter(n => n.type === 'ground').length,
        signal: this.nets.filter(n => n.type === 'signal').length,
      },
      stageCount: this.stages.length,
      stages: this.stages,
      hasCycle: this._hasCycle,
      cycleMembers: this._cycleMembers,
      busCount: this.buses.length,
      sourceCount: this.multiSource.sources.length,
      subCircuitCount: this.multiSource.subCircuits.length,
      grid: this.grid,
    };
  }

  /**
   * Convert grid layout to zone-compatible placement.
   * Returns positions that circuit-auto.js can use for rendering.
   *
   * @param {object} layoutOptions — { padX, padY, compWidth, compGap, rowGap }
   * @returns {{positions: object, width: number, height: number}}
   */
  toZonePositions(layoutOptions = {}) {
    if (!this._computed) this.compute();

    const PAD   = layoutOptions.padX    || 50;
    const TOP   = layoutOptions.padY    || 70;
    const compW = layoutOptions.compWidth || 120;
    const GAP   = layoutOptions.compGap  || 40;
    const ROW_H = layoutOptions.rowGap   || 100;
    const BAT_COL_W = 50;  // width reserved for battery column
    const RET_PAD   = 60;  // space below components for return wire

    const positions = {};

    // Separate sources (col 0) from other components
    // Sources go in a left column; other components flow right
    const sourceIds = new Set(
      this.components
        .filter(c => c.type === 'battery' || c.type === 'voltage_source')
        .map(c => c.id)
    );

    // Compute sub-circuit rows: each sub-circuit occupies a vertical band
    const subCircuits = this.multiSource.subCircuits;
    let currentY = TOP;

    for (let sci = 0; sci < subCircuits.length; sci++) {
      const scMembers = subCircuits[sci];
      const scComps = this.components.filter(c => scMembers.has(c.id));
      const scSources = scComps.filter(c => sourceIds.has(c.id));
      const scOthers = scComps.filter(c => !sourceIds.has(c.id));

      // Place components left-to-right (following stage order)
      const stageOrder = this.stages.flat().filter(id => scMembers.has(id) && !sourceIds.has(id));

      const wireY = currentY; // horizontal wire level for this sub-circuit

      // Scale component width: shorter for fewer components
      const cw = stageOrder.length <= 1 ? 80
               : stageOrder.length <= 2 ? 100
               : compW;

      // Place non-source components along the wire
      let x = PAD + BAT_COL_W + GAP;
      stageOrder.forEach(id => {
        const comp = this._compMap[id];
        if (!comp) return;
        if (comp.type === 'ic') {
          positions[id] = { mode: 'ic', x: x + (comp.w || 120) / 2, y: wireY, w: comp.w || 120, h: comp.h || 70 };
          x += (comp.w || 120) + GAP;
        } else if (comp.type === 'ground') {
          positions[id] = { mode: 'pt', x, y: wireY + 40 };
          x += GAP;
        } else {
          positions[id] = { mode: '2t', x, y: wireY, toX: x + cw, toY: wireY };
          x += cw + GAP;
        }
      });

      // Place battery so bat.+ aligns with wireY.
      // Vertical battery: bat.+ is at y - 19, so y = wireY + 19.
      scSources.forEach(src => {
        positions[src.id] = { mode: 'src', x: PAD, y: wireY + 19, orient: 'vertical' };
      });

      currentY += ROW_H + RET_PAD;
    }

    // Handle components not in any sub-circuit (orphans)
    this.components.forEach(c => {
      if (positions[c.id]) return;
      positions[c.id] = { mode: '2t', x: PAD, y: currentY, toX: PAD + compW, toY: currentY };
      currentY += ROW_H;
    });

    const maxX = Math.max(
      ...Object.values(positions).map(p => (p.toX || p.x || 0) + GAP),
      PAD * 2 + BAT_COL_W + compW
    );
    const width = maxX + PAD;
    const height = currentY;

    return { positions, width, height };
  }

  // ── Internal ─────────────────────────────────────────────────────

  /** Parse connection strings (reuses circuit-auto.js format) */
  _parseConns(strs) {
    const edges = [];
    strs.forEach(s => {
      const parts = s.split(/\s*(?:→|->)\s*/).map(t => t.trim()).filter(Boolean);
      for (let i = 0; i < parts.length - 1; i++) {
        edges.push({
          from: this._resolve(parts[i], 'src'),
          to:   this._resolve(parts[i + 1], 'dst'),
        });
      }
    });
    return edges;
  }

  _resolve(ref, role) {
    if (ref.includes('.')) return ref;
    const c = this._compMap[ref];
    if (!c) return ref;
    if (c.type === 'battery' || c.type === 'voltage_source')
      return ref + (role === 'src' ? '.+' : '.-');
    if (c.type === 'ground') return ref + '.gnd';
    if (TWO_TERM_NETS.has(c.type)) return ref + (role === 'src' ? '.2' : '.1');
    return ref;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════════════

/**
 * Expand net labels into electrical edges. Terminals sharing a net NAME (e.g. two
 * `VCC` labels) are the same net without a drawn wire - this returns the edges that
 * join them (a star to the first terminal of each name), for extractNets / validation.
 *
 * @param {Array<{at:string,net:string}>} netLabels - {at: terminal, net: name}
 * @returns {Array<{from:string,to:string}>} edges joining same-named terminals
 */
function expandNetLabels(netLabels) {
  const byNet = {};
  (netLabels || []).forEach((nl) => {
    if (!nl || !nl.at || !nl.net) return;
    (byNet[nl.net] = byNet[nl.net] || []).push(nl.at);
  });
  const edges = [];
  for (const net in byNet) {
    const ts = byNet[net];
    for (let i = 1; i < ts.length; i++) edges.push({ from: ts[0], to: ts[i] });
  }
  return edges;
}


/**
 * Electrical-sanity checks over the netlist (complements the geometric checks in
 * validateCircuit). Reuses extractNets + UnionFind.
 *
 * Catches a **short** (a source whose + and - land on the same net) and an
 * **unpowered subcircuit** (a connected group of 2+ components with no power source).
 * Floating terminals are already reported by validateCircuit's orphan detection, and
 * reversed polarity is intentionally NOT checked here - it needs current direction,
 * which arrives with the DC solver (O7).
 *
 * @param {Array<Object>} components - config components ({id,type,...})
 * @param {Array<{from:string,to:string}>} edges - terminal-pair connections
 * @returns {Array<{level:string,msg:string}>} issues (empty if clean)
 */
function electricalIssues(components, edges) {
  const issues = [];
  components = components || [];
  edges = (edges || []).filter((e) => e && e.from && e.to);
  const SOURCE = new Set(['battery', 'voltage_source', 'source']);
  const typeById = {};
  components.forEach((c) => { if (c && c.id) typeById[c.id] = String(c.type || '').toLowerCase(); });
  const compOf = (t) => String(t).split('.')[0];

  const nets = extractNets(edges);
  const netIndex = new Map();
  nets.forEach((n, i) => { for (const t of n.terminals) netIndex.set(t, i); });

  // (1) short: a source with + and - on the same net
  components.forEach((c) => {
    if (!c || !SOURCE.has(typeById[c.id])) return;
    const p = netIndex.get(c.id + '.+'), m = netIndex.get(c.id + '.-');
    if (p !== undefined && p === m)
      issues.push({ level: 'error', msg: `short circuit: ${c.id}.+ and ${c.id}.- are on the same net` });
  });

  // (2) unpowered: a connected component-group (2+) with no source
  const uf = new UnionFind();
  components.forEach((c) => { if (c && c.id) uf.find(c.id); });
  nets.forEach((n) => {
    const ids = [...n.terminals].map(compOf);
    for (let i = 1; i < ids.length; i++) uf.union(ids[0], ids[i]);
  });
  for (const [, members] of uf.groups()) {
    if (members.size < 2) continue;               // singletons are floating (orphan check)
    let hasSource = false;
    for (const id of members) if (SOURCE.has(typeById[id])) { hasSource = true; break; }
    if (!hasSource)
      issues.push({ level: 'warn',
        msg: `unpowered: subcircuit {${[...members].sort().join(', ')}} has no power source` });
  }

  return issues;
}


if (typeof window !== 'undefined') {
  window.UnionFind            = UnionFind;
  window.extractNets          = extractNets;
  window.classifyNets         = classifyNets;
  window.buildComponentGraph  = buildComponentGraph;
  window.topoSort             = topoSort;
  window.assignGrid           = assignGrid;
  window.minimizeCrossings    = minimizeCrossings;
  window.detectBuses          = detectBuses;
  window.detectMultiSource    = detectMultiSource;
  window.NetLayout            = NetLayout;
  window.electricalIssues     = electricalIssues;
  window.expandNetLabels      = expandNetLabels;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    UnionFind, extractNets, classifyNets, buildComponentGraph,
    topoSort, assignGrid, minimizeCrossings, detectBuses,
    detectMultiSource, NetLayout, electricalIssues, expandNetLabels,
  };
}
