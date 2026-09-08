/**
 * circuit-router.js v1.0 — A* grid-based wire router
 * ───────────────────────────────────────────────────
 * Intelligent wire routing for circuit-draw.js schematics.
 * Manhattan routing (90-degree wires only) with configurable penalties.
 *
 * Dependencies: circuit-draw.js (uses CollisionMap, TerminalMap concepts)
 *
 * Architecture:
 *   MinHeap        — binary heap priority queue for A*
 *   RoutingGrid    — discrete grid overlay, obstacle/wire tracking
 *   aStarRoute()   — single-net A* pathfinder (direction-aware)
 *   simplifyPath() — reduce cell path to corner-only waypoints
 *   routeAllNets() — sequential multi-net router
 *   CircuitRouter  — main API: build grid, route nets, return wire configs
 *
 * Usage:
 *   const router = new CircuitRouter(canvasWidth, canvasHeight, {
 *     cellSize: 10,
 *     turnPenalty: 5,
 *     crossingPenalty: 20,
 *     proximityPenalty: 2,
 *     componentPadding: 12,
 *   });
 *   router.addObstacle({ x: 100, y: 40, w: 120, h: 20 });
 *   const path = router.route({ x: 50, y: 50 }, { x: 300, y: 50 });
 *   // path = [[50,50], [50,80], [300,80], [300,50]]  (corner waypoints)
 */

// ═══════════════════════════════════════════════════════════════════════
// MINHEAP — Binary heap priority queue
// ═══════════════════════════════════════════════════════════════════════
// Sorts by node.f (lowest first). O(log n) push/pop.

/**
 * Binary min-heap priority queue used by the A* router: O(log n) push and
 * extract-min, ordered by a numeric priority.
 */
class MinHeap {
  constructor() {
    this._heap = [];
  }

  get size() { return this._heap.length; }

  isEmpty() { return this._heap.length === 0; }

  push(node) {
    this._heap.push(node);
    this._bubbleUp(this._heap.length - 1);
  }

  pop() {
    const heap = this._heap;
    if (heap.length === 0) return undefined;
    if (heap.length === 1) return heap.pop();
    const top = heap[0];
    heap[0] = heap.pop();
    this._bubbleDown(0);
    return top;
  }

  _bubbleUp(i) {
    const heap = this._heap;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  }

  _bubbleDown(i) {
    const heap = this._heap;
    const n = heap.length;
    while (true) {
      let smallest = i;
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      if (left < n && heap[left].f < heap[smallest].f) smallest = left;
      if (right < n && heap[right].f < heap[smallest].f) smallest = right;
      if (smallest === i) break;
      [heap[i], heap[smallest]] = [heap[smallest], heap[i]];
      i = smallest;
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════
// ROUTING GRID — Discrete grid overlay
// ═══════════════════════════════════════════════════════════════════════
// Converts continuous SVG coordinates to discrete grid cells.
// Tracks blocked cells (components) and wired cells (routed nets).

class RoutingGrid {
  /**
   * @param {number} canvasW  — SVG canvas width in pixels
   * @param {number} canvasH  — SVG canvas height in pixels
   * @param {number} cellSize — grid cell size in pixels (default 10)
   */
  constructor(canvasW, canvasH, cellSize = 10) {
    this.cellSize = cellSize;
    this.cols = Math.ceil(canvasW / cellSize);
    this.rows = Math.ceil(canvasH / cellSize);

    // Flat arrays for performance (row-major: index = row * cols + col)
    this._blocked = new Uint8Array(this.rows * this.cols);  // 1 = blocked
    this._wired   = new Uint8Array(this.rows * this.cols);  // wire count per cell
  }

  // ── Coordinate conversion ─────────────────────────────────────────

  /** Pixel coords → grid cell */
  toCell(px, py) {
    return {
      col: Math.round(px / this.cellSize),
      row: Math.round(py / this.cellSize),
    };
  }

  /** Grid cell → pixel coords (center of cell) */
  toPixel(col, row) {
    return {
      x: col * this.cellSize,
      y: row * this.cellSize,
    };
  }

  /** Clamp to grid bounds */
  clamp(col, row) {
    return {
      col: Math.max(0, Math.min(col, this.cols - 1)),
      row: Math.max(0, Math.min(row, this.rows - 1)),
    };
  }

  // ── Index helpers ─────────────────────────────────────────────────

  _idx(col, row) { return row * this.cols + col; }

  _inBounds(col, row) {
    return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
  }

  // ── Obstacle management ───────────────────────────────────────────

  /**
   * Mark a rectangular area as blocked.
   * @param {{x,y,w,h}} rect — pixel-space rectangle
   * @param {number} padding — extra pixels of padding around rect
   */
  markBlocked(rect, padding = 0) {
    const x0 = rect.x - padding;
    const y0 = rect.y - padding;
    const x1 = rect.x + rect.w + padding;
    const y1 = rect.y + rect.h + padding;

    const c0 = Math.max(0, Math.floor(x0 / this.cellSize));
    const r0 = Math.max(0, Math.floor(y0 / this.cellSize));
    const c1 = Math.min(this.cols - 1, Math.ceil(x1 / this.cellSize));
    const r1 = Math.min(this.rows - 1, Math.ceil(y1 / this.cellSize));

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        this._blocked[this._idx(c, r)] = 1;
      }
    }
  }

  /** Unblock a specific cell (used to ensure start/end cells are routable) */
  clearCell(col, row) {
    if (this._inBounds(col, row)) {
      this._blocked[this._idx(col, row)] = 0;
    }
  }

  /** Is cell blocked by a component? */
  isBlocked(col, row) {
    if (!this._inBounds(col, row)) return true;  // out-of-bounds = blocked
    return this._blocked[this._idx(col, row)] === 1;
  }

  // ── Wire tracking ─────────────────────────────────────────────────

  /** Mark a cell as having a routed wire through it */
  markWire(col, row) {
    if (this._inBounds(col, row)) {
      this._wired[this._idx(col, row)]++;
    }
  }

  /** Does this cell already have a wire? */
  hasWire(col, row) {
    if (!this._inBounds(col, row)) return false;
    return this._wired[this._idx(col, row)] > 0;
  }

  /** Rip up every routed wire (obstacles are kept). Used by rip-up/reroute. */
  clearAllWires() {
    this._wired.fill(0);
  }

  // ── Proximity detection ───────────────────────────────────────────

  /** Is any of the 8 neighbors blocked? (for proximity penalty) */
  isNearObstacle(col, row) {
    for (let dc = -1; dc <= 1; dc++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (dc === 0 && dr === 0) continue;
        const nc = col + dc, nr = row + dr;
        if (this._inBounds(nc, nr) && this._blocked[this._idx(nc, nr)]) {
          return true;
        }
      }
    }
    return false;
  }

  // ── Nearest free cell (for terminal snapping) ─────────────────────

  /**
   * Find nearest unblocked cell to (col, row), searching outward ring by ring.
   * Returns {col, row} or null if nothing found within maxRadius.
   *
   * W5: `toward` (a {col,row} hint, usually the partner terminal) breaks ties at
   * the smallest ring in favour of the cell closest to that point, so a blocked
   * terminal snaps toward its destination and the lead-in stub is clean instead of
   * back-tracking. The minimal-displacement guarantee is preserved (we still take
   * the first ring that has any free cell); with no hint the behaviour is unchanged.
   */
  nearestFree(col, row, maxRadius = 10, toward = null) {
    if (this._inBounds(col, row) && !this.isBlocked(col, row)) {
      return { col, row };
    }
    for (let r = 1; r <= maxRadius; r++) {
      const ring = [];
      for (let dc = -r; dc <= r; dc++) {
        for (let dr = -r; dr <= r; dr++) {
          if (Math.abs(dc) !== r && Math.abs(dr) !== r) continue; // perimeter only
          const nc = col + dc, nr = row + dr;
          if (this._inBounds(nc, nr) && !this.isBlocked(nc, nr)) ring.push({ col: nc, row: nr });
        }
      }
      if (ring.length) {
        if (!toward) return ring[0];
        ring.sort((a, b) =>
          (Math.abs(a.col - toward.col) + Math.abs(a.row - toward.row)) -
          (Math.abs(b.col - toward.col) + Math.abs(b.row - toward.row)));
        return ring[0];
      }
    }
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// A* PATHFINDER — Direction-aware, single net
// ═══════════════════════════════════════════════════════════════════════

/** Four cardinal directions for Manhattan routing */
const DIRS = [
  { dc: 1,  dr: 0,  dir: 'R' },
  { dc: -1, dr: 0,  dir: 'L' },
  { dc: 0,  dr: 1,  dir: 'D' },
  { dc: 0,  dr: -1, dir: 'U' },
];

/**
 * A* pathfinder on the routing grid.
 *
 * Direction-aware: each node is (col, row, direction), so turning
 * has an explicit cost. This produces cleaner, straighter wires.
 *
 * @param {RoutingGrid} grid
 * @param {{col,row}} start
 * @param {{col,row}} goal
 * @param {object} penalties — { turn, crossing, proximity }
 * @returns {Array<{col,row}>|null} — cell path, or null if no route
 */
function aStarRoute(grid, start, goal, penalties = {}) {
  const turnPen  = penalties.turn      ?? 5;
  const crossPen = penalties.crossing  ?? 20;
  const proxPen  = penalties.proximity ?? 2;

  const open = new MinHeap();
  const gScore = new Map();
  const cameFrom = new Map();

  // State key includes direction for turn-awareness
  const key = (c, r, d) => `${c},${r},${d || ''}`;

  // Manhattan distance heuristic
  const h = (c, r) => Math.abs(c - goal.col) + Math.abs(r - goal.row);

  const startKey = key(start.col, start.row, null);
  gScore.set(startKey, 0);
  open.push({
    col: start.col,
    row: start.row,
    dir: null,
    g: 0,
    f: h(start.col, start.row),
  });

  // Track explored cells for debug visualization
  const explored = [];

  while (!open.isEmpty()) {
    const cur = open.pop();

    // Goal reached
    if (cur.col === goal.col && cur.row === goal.row) {
      return {
        path: _reconstructPath(cameFrom, cur),
        explored,
      };
    }

    explored.push({ col: cur.col, row: cur.row });

    for (const d of DIRS) {
      const nc = cur.col + d.dc;
      const nr = cur.row + d.dr;

      // Skip blocked (but allow goal cell even if marked blocked)
      if (nc === goal.col && nr === goal.row) {
        // allow — goal must be reachable
      } else if (grid.isBlocked(nc, nr)) {
        continue;
      }

      // Out of bounds
      if (!grid._inBounds(nc, nr)) continue;

      // Cost calculation
      let cost = 1;  // base step cost

      // Turn penalty
      if (cur.dir && cur.dir !== d.dir) {
        cost += turnPen;
      }

      // Crossing penalty (wire already present)
      if (grid.hasWire(nc, nr)) {
        cost += crossPen;
      }

      // Proximity penalty (near an obstacle)
      if (grid.isNearObstacle(nc, nr)) {
        cost += proxPen;
      }

      const tentativeG = cur.g + cost;
      const nKey = key(nc, nr, d.dir);

      if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
        gScore.set(nKey, tentativeG);
        cameFrom.set(nKey, cur);

        open.push({
          col: nc,
          row: nr,
          dir: d.dir,
          g: tentativeG,
          f: tentativeG + h(nc, nr),
        });
      }
    }
  }

  return null;  // no path found
}

/** Reconstruct cell path from A* cameFrom map */
function _reconstructPath(cameFrom, endNode) {
  const path = [];
  let cur = endNode;
  let curKey = `${cur.col},${cur.row},${cur.dir || ''}`;

  while (cameFrom.has(curKey)) {
    path.push({ col: cur.col, row: cur.row });
    cur = cameFrom.get(curKey);
    curKey = `${cur.col},${cur.row},${cur.dir || ''}`;
  }
  path.push({ col: cur.col, row: cur.row });

  return path.reverse();
}

// ═══════════════════════════════════════════════════════════════════════
// PATH SIMPLIFICATION — Cell path → corner waypoints
// ═══════════════════════════════════════════════════════════════════════

/**
 * Remove collinear midpoints from a cell path.
 * Input:  [{col:0,row:0}, {col:1,row:0}, {col:2,row:0}, {col:2,row:1}, {col:2,row:2}]
 * Output: [{col:0,row:0}, {col:2,row:0}, {col:2,row:2}]
 *
 * This produces clean SVG polylines with only corner points.
 */
function simplifyPath(cellPath) {
  if (!cellPath || cellPath.length <= 2) return cellPath;

  const result = [cellPath[0]];

  for (let i = 1; i < cellPath.length - 1; i++) {
    const prev = cellPath[i - 1];
    const cur  = cellPath[i];
    const next = cellPath[i + 1];

    // Direction from prev→cur vs cur→next
    const d1c = cur.col - prev.col;
    const d1r = cur.row - prev.row;
    const d2c = next.col - cur.col;
    const d2r = next.row - cur.row;

    // Keep point if direction changes (it's a corner)
    if (d1c !== d2c || d1r !== d2r) {
      result.push(cur);
    }
  }

  result.push(cellPath[cellPath.length - 1]);
  return result;
}

/**
 * Convert simplified cell path to pixel waypoints.
 * @param {Array<{col,row}>} cellPath
 * @param {RoutingGrid} grid
 * @returns {Array<number[]>} — pixel coordinate pairs
 */
function cellPathToPixels(cellPath, grid) {
  return cellPath.map(c => {
    const p = grid.toPixel(c.col, c.row);
    return [p.x, p.y];
  });
}

// ═══════════════════════════════════════════════════════════════════════
// MULTI-NET ROUTER — Route all nets sequentially
// ═══════════════════════════════════════════════════════════════════════

/**
 * Route multiple nets on the same grid, with **rip-up and reroute** (W3). Nets are
 * routed one at a time (marking their cells wired so later nets pay crossing penalties),
 * but a single order can wedge a net or pile up crossings — so this re-routes the whole
 * set from scratch in several orders (shortest-first, longest-first, then failures-first)
 * and keeps the lowest-cost result: fewest unroutable nets, then fewest crossings. The
 * result is never worse than one pass. Pass ``penalties.ripUp = false`` for a single pass,
 * or ``penalties.maxPasses`` to cap the attempts (default 4).
 *
 * @param {RoutingGrid} grid
 * @param {Array<{id, start:{col,row}, end:{col,row}}>} nets
 * @param {object} penalties - routing penalties, plus ``ripUp`` and ``maxPasses``
 * @returns {Array<{id, pixelPath, cellPath, fullPath, explored, success}>}
 */
function routeAllNets(grid, nets, penalties = {}) {
  const shortestFirst = (a, b) => (
    (Math.abs(a.end.col - a.start.col) + Math.abs(a.end.row - a.start.row)) -
    (Math.abs(b.end.col - b.start.col) + Math.abs(b.end.row - b.start.row))
  );
  const base = [...nets].sort(shortestFirst);

  // One pass (rip-up off, or too few nets to conflict): the original behaviour.
  if (penalties.ripUp === false || base.length < 2) {
    grid.clearAllWires();
    const results = _routeInOrder(grid, base, penalties);
    results.forEach((r) => { if (!r.success) console.warn(`circuit-router: no path found for net "${r.id}"`); });
    return results;
  }

  // Rip-up & reroute: try several global orderings and keep the lowest-cost result.
  // Nets are routed one at a time, so a poor order can wedge a net or pile up crossings;
  // re-routing from scratch in a better order (longest-first, or failures-first) escapes
  // that without a full negotiated-congestion router.
  const maxPasses = penalties.maxPasses || 4;
  let best = null, bestScore = null;
  for (let pass = 0; pass < maxPasses; pass++) {
    let order;
    if (pass === 0) order = base;                       // shortest-first
    else if (pass === 1) order = [...base].reverse();   // longest-first
    else order = _failedFirst(base, best);              // give the still-failing nets priority
    grid.clearAllWires();
    const results = _routeInOrder(grid, order, penalties);
    const score = _scoreRouting(results);
    if (best === null || _betterRouting(score, bestScore)) { best = results; bestScore = score; }
    if (score.failures === 0 && score.crossings === 0) break;   // optimal — stop early
    if (pass >= 1 && bestScore.failures === 0) break;           // nothing left to prioritise
  }

  // Re-apply the winning wires so the grid matches the returned paths (autoJunctions etc.).
  grid.clearAllWires();
  for (const r of best) if (r.success && r.fullPath) for (const c of r.fullPath) grid.markWire(c.col, c.row);
  best.forEach((r) => { if (!r.success) console.warn(`circuit-router: no path found for net "${r.id}"`); });
  return best;
}

/** Route a fixed ordering of nets on the current grid (one rip-up/reroute pass). */
function _routeInOrder(grid, order, penalties) {
  const results = [];
  for (const net of order) {
    grid.clearCell(net.start.col, net.start.row);
    grid.clearCell(net.end.col, net.end.row);
    const result = aStarRoute(grid, net.start, net.end, penalties);
    if (result) {
      const simplified = simplifyPath(result.path);
      for (const cell of result.path) grid.markWire(cell.col, cell.row);
      results.push({
        id: net.id,
        pixelPath: cellPathToPixels(simplified, grid),
        cellPath: simplified,
        fullPath: result.path,
        explored: result.explored,
        success: true,
      });
    } else {
      results.push({ id: net.id, pixelPath: null, cellPath: null, fullPath: null, explored: [], success: false });
    }
  }
  return results;
}

/** Cost of one routing: unroutable nets dominate, then wire crossings (shared cells). */
function _scoreRouting(results) {
  const seen = new Set();
  let crossings = 0, failures = 0;
  for (const r of results) {
    if (!r.success) { failures++; continue; }
    for (const c of r.fullPath) {
      const k = c.col + ',' + c.row;
      if (seen.has(k)) crossings++; else seen.add(k);
    }
  }
  return { failures, crossings };
}

/** Fewer failures wins; on a tie, fewer crossings wins. */
function _betterRouting(a, b) {
  if (a.failures !== b.failures) return a.failures < b.failures;
  return a.crossings < b.crossings;
}

/** Re-order so nets that failed last pass are routed first this pass. */
function _failedFirst(base, results) {
  if (!results) return base;
  const failed = new Set(results.filter((r) => !r.success).map((r) => r.id));
  if (!failed.size) return base;
  return [...base.filter((n) => failed.has(n.id)), ...base.filter((n) => !failed.has(n.id))];
}

// ═══════════════════════════════════════════════════════════════════════
// CIRCUIT ROUTER — Main API
// ═══════════════════════════════════════════════════════════════════════
// High-level interface that ties everything together.
// Builds grid from component rects, routes nets, returns wire configs.

class CircuitRouter {
  /**
   * @param {number} canvasW — SVG width in pixels
   * @param {number} canvasH — SVG height in pixels
   * @param {object} options
   */
  constructor(canvasW, canvasH, options = {}) {
    this.options = {
      cellSize:          options.cellSize          ?? 10,
      turnPenalty:       options.turnPenalty        ?? 5,
      crossingPenalty:   options.crossingPenalty    ?? 20,
      proximityPenalty:  options.proximityPenalty   ?? 2,
      componentPadding:  options.componentPadding   ?? 12,
    };

    this.grid = new RoutingGrid(canvasW, canvasH, this.options.cellSize);
    this._nets = [];
    this._results = null;
  }

  // ── Obstacle registration ──────────────────────────────────────────

  /**
   * Add a component obstacle to the grid.
   * @param {{x,y,w,h}} rect — bounding box in pixels
   * @param {number} [padding] — override default componentPadding
   */
  addObstacle(rect, padding) {
    this.grid.markBlocked(rect, padding ?? this.options.componentPadding);
  }

  /**
   * Import obstacles from a CollisionMap's rect list.
   * @param {Array<{x,y,w,h}>} rects
   */
  addObstaclesFromCollisionMap(rects) {
    for (const rect of rects) {
      this.addObstacle(rect);
    }
  }

  // ── Net registration ──────────────────────────────────────────────

  /**
   * Add a net (wire) to route.
   * @param {string} id — net identifier (e.g., 'bat.+→R1.1')
   * @param {{x,y}} startPx — start point in pixel coords
   * @param {{x,y}} endPx   — end point in pixel coords
   */
  addNet(id, startPx, endPx) {
    const start = this.grid.toCell(startPx.x, startPx.y);
    const end   = this.grid.toCell(endPx.x, endPx.y);

    // Snap to nearest free cell if terminal is inside an obstacle. W5: bias the
    // snap toward the partner terminal so the lead-in stub heads the right way.
    const freeStart = this.grid.nearestFree(start.col, start.row, 10, end);
    const freeEnd   = this.grid.nearestFree(end.col, end.row, 10, start);

    if (!freeStart || !freeEnd) {
      console.warn(`circuit-router: cannot find free cell for net "${id}"`);
      return;
    }

    this._nets.push({
      id,
      start: freeStart,
      end: freeEnd,
      startPx,
      endPx,
    });
  }

  /**
   * Add a multi-terminal net as a rectilinear minimum spanning tree (W2): connect the
   * terminals with a minimal-length tree instead of a star or hand-written pairs. Call
   * route() afterwards; junction dots at the branches are derived by autoJunctions.
   *
   * @param {string} id - base net id (segments get ':t0', ':t1', ... suffixes)
   * @param {Array<{x:number,y:number}>} pointsPx - the net's terminal pixel positions
   * @returns {number} number of tree segments added (terminals - 1)
   */
  addTree(id, pointsPx) {
    const pts = pointsPx || [];
    const edges = rectilinearMST(pts);
    edges.forEach(([i, j], k) => this.addNet(id + ':t' + k, pts[i], pts[j]));
    return edges.length;
  }

  // ── Routing ────────────────────────────────────────────────────────

  /**
   * Route all registered nets.
   * @returns {Array<{id, pixelPath, success}>}
   */
  route() {
    this._results = routeAllNets(this.grid, this._nets, {
      turn:      this.options.turnPenalty,
      crossing:  this.options.crossingPenalty,
      proximity: this.options.proximityPenalty,
    });

    // Connect terminal pixels to routed path with axis-aligned lead-ins.
    // If terminal doesn't align with the first/last waypoint, insert a
    // corner point so the connection is always horizontal + vertical
    // (never diagonal).
    for (let i = 0; i < this._results.length; i++) {
      const res = this._results[i];
      if (!res.success || !res.pixelPath) continue;

      const net = this._nets.find(n => n.id === res.id);
      if (!net) continue;

      const path = res.pixelPath;
      const sx = net.startPx.x, sy = net.startPx.y;
      const ex = net.endPx.x,   ey = net.endPx.y;

      // Start lead-in: terminal → first waypoint
      if (path[0][0] !== sx || path[0][1] !== sy) {
        const wp = path[0];
        if (wp[0] !== sx && wp[1] !== sy) {
          // Neither axis aligned — insert corner (match x of waypoint, y of terminal)
          path.unshift([sx, sy], [wp[0], sy]);
        } else {
          path.unshift([sx, sy]);
        }
      }

      // End lead-in: last waypoint → terminal
      const last = path[path.length - 1];
      if (last[0] !== ex || last[1] !== ey) {
        if (last[0] !== ex && last[1] !== ey) {
          // Neither axis aligned — insert corner
          path.push([ex, last[1]], [ex, ey]);
        } else {
          path.push([ex, ey]);
        }
      }
    }

    return this._results;
  }

  /**
   * Get wire configs suitable for drawCircuit().
   * Returns array of wire point arrays: [[x,y], [x,y], ...]
   */
  getWireConfigs() {
    if (!this._results) this.route();
    return this._results
      .filter(r => r.success)
      .map(r => r.pixelPath);
  }

  // ── Debug data ─────────────────────────────────────────────────────

  /** Get grid state for debug rendering */
  getDebugData() {
    const blocked = [];
    const wired = [];
    const g = this.grid;

    for (let r = 0; r < g.rows; r++) {
      for (let c = 0; c < g.cols; c++) {
        const px = g.toPixel(c, r);
        if (g.isBlocked(c, r)) {
          blocked.push(px);
        }
        if (g.hasWire(c, r)) {
          wired.push(px);
        }
      }
    }

    return {
      blocked,
      wired,
      nets: (this._results || []).map(r => ({
        id: r.id,
        path: r.pixelPath,
        explored: (r.explored || []).map(c => g.toPixel(c.col, c.row)),
        success: r.success,
      })),
      gridSize: g.cellSize,
      cols: g.cols,
      rows: g.rows,
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// DEBUG VISUALIZATION — SVG overlay renderer
// ═══════════════════════════════════════════════════════════════════════

/**
 * Render router debug overlay onto an SVG element.
 * Shows: blocked cells (red), wired cells (blue), explored cells (yellow),
 * routed paths (colored per net).
 *
 * @param {SVGElement} svg — the circuit SVG element
 * @param {object} debugData — from CircuitRouter.getDebugData()
 */
function renderRouterDebug(svg, debugData) {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('data-layer', 'router-debug');

  const cs = debugData.gridSize;
  const half = cs / 2;

  // Blocked cells — red squares
  for (const p of debugData.blocked) {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', p.x - half);
    rect.setAttribute('y', p.y - half);
    rect.setAttribute('width', cs);
    rect.setAttribute('height', cs);
    rect.setAttribute('fill', 'rgba(231,76,60,0.15)');
    rect.setAttribute('stroke', 'rgba(231,76,60,0.3)');
    rect.setAttribute('stroke-width', '0.5');
    g.appendChild(rect);
  }

  // Explored cells per net — faded yellow dots
  const netColors = ['#f39c12', '#2ecc71', '#3498db', '#9b59b6', '#e74c3c', '#1abc9c'];
  debugData.nets.forEach((net, idx) => {
    const color = netColors[idx % netColors.length];

    for (const p of net.explored) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', p.x);
      dot.setAttribute('cy', p.y);
      dot.setAttribute('r', 1.5);
      dot.setAttribute('fill', color);
      dot.setAttribute('opacity', '0.2');
      g.appendChild(dot);
    }

    // Routed path — thick colored line
    if (net.path && net.path.length >= 2) {
      const d = net.path.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' ');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', '3');
      path.setAttribute('fill', 'none');
      path.setAttribute('opacity', '0.5');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      g.appendChild(path);

      // Net label at midpoint
      const mid = net.path[Math.floor(net.path.length / 2)];
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', mid[0]);
      label.setAttribute('y', mid[1] - 6);
      label.setAttribute('fill', color);
      label.setAttribute('font-size', '8');
      label.setAttribute('font-family', 'monospace');
      label.setAttribute('text-anchor', 'middle');
      label.textContent = net.id;
      g.appendChild(label);
    }
  });

  svg.appendChild(g);
}

// ═══════════════════════════════════════════════════════════════════════
// MULTI-TERMINAL TREES  (W2)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Rectilinear minimum spanning tree over a set of points (Prim's algorithm on
 * Manhattan distance). Connects N terminals with a minimal-length TREE instead of a
 * star (every terminal back to one pin) or hand-written pairs - shorter total wire and
 * clean T-branches (whose dots autoJunctions then derives).
 *
 * @param {Array<{x:number,y:number}>} points - terminal positions
 * @returns {number[][]} tree edges as index pairs [i, j] (points.length - 1 of them)
 */
function rectilinearMST(points) {
  const n = (points || []).length;
  if (n < 2) return [];
  const man = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const inTree = new Array(n).fill(false);
  const dist = new Array(n).fill(Infinity);
  const parent = new Array(n).fill(-1);
  dist[0] = 0;
  const edges = [];
  for (let k = 0; k < n; k++) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!inTree[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u === -1) break;
    inTree[u] = true;
    if (parent[u] !== -1) edges.push([parent[u], u]);
    for (let v = 0; v < n; v++) {
      if (!inTree[v]) {
        const d = man(points[u], points[v]);
        if (d < dist[v]) { dist[v] = d; parent[v] = u; }
      }
    }
  }
  return edges;
}


// ═══════════════════════════════════════════════════════════════════════
// AUTO-JUNCTIONS  (W1)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Derive junction dots from routed wire geometry.
 *
 * Rule: a dot is placed wherever **3+ wire-segment ends of the SAME electrical
 * net meet** (a T or a star), and **never** where two *different* nets merely
 * cross (a 4-way crossing whose point is interior to both wires — neither has a
 * vertex there, so it scores 0 and gets no dot).
 *
 * Electrical nets are inferred by union-find: two wires are the same net if they
 * share a vertex, or if a vertex of one lies on the interior of the other (a T).
 * A different-net crossing is NOT unioned, so its ends are never tallied together.
 *
 * A component pin counts as one more conductor at its point: pass ``terminals`` (the pin
 * pixel positions) and a T where a wire taps a pin — a rail passing a pin, two wires
 * meeting at it — gets a dot, while a plain series pin (one wire) stays dot-free. Without
 * ``terminals`` only wire-to-wire meetings are dotted (the original behaviour).
 *
 * @param {Array<Array<number[]>>} wires  routed polylines, pixel points
 * @param {Array<number[]|{x:number,y:number}>} [terminals]  component pin positions
 * @returns {Array<{x:number,y:number}>}         junction points (deduped)
 */
function autoJunctions(wires, terminals) {
  const R = (v) => Math.round(v);
  const K = (x, y) => R(x) + ',' + R(y);
  const eq = (a, b) => R(a[0]) === R(b[0]) && R(a[1]) === R(b[1]);
  const polys = (wires || []).filter((w) => Array.isArray(w) && w.length >= 2);

  // p strictly inside segment a—b (axis-aligned or general collinear), not an endpoint
  function onSegInterior(p, a, b) {
    const px = R(p[0]), py = R(p[1]);
    const ax = R(a[0]), ay = R(a[1]), bx = R(b[0]), by = R(b[1]);
    if ((px === ax && py === ay) || (px === bx && py === by)) return false;
    if (ax === bx) return px === ax && py > Math.min(ay, by) && py < Math.max(ay, by);
    if (ay === by) return py === ay && px > Math.min(ax, bx) && px < Math.max(ax, bx);
    const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (cross !== 0) return false;
    const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
    const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
    return dot > 0 && dot < len2;
  }

  // union-find over wire indices -> electrical nets
  const parent = polys.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const union = (i, j) => { const a = find(i), b = find(j); if (a !== b) parent[a] = b; };
  const sharesVertex = (i, j) => polys[i].some((p) => polys[j].some((q) => eq(p, q)));
  const vertexOnOther = (i, j) => polys[i].some((p) =>
    polys[j].some((q, k) => k < polys[j].length - 1 && onSegInterior(p, polys[j][k], polys[j][k + 1])));
  for (let i = 0; i < polys.length; i++)
    for (let j = i + 1; j < polys.length; j++)
      if (sharesVertex(i, j) || vertexOnOther(i, j) || vertexOnOther(j, i)) union(i, j);

  // tally incident segment-ends at each point, grouped by net
  const tally = new Map(); // key -> Map(net -> ends)
  const bump = (x, y, net, n) => {
    const k = K(x, y);
    if (!tally.has(k)) tally.set(k, new Map());
    const m = tally.get(k);
    m.set(net, (m.get(net) || 0) + n);
  };
  polys.forEach((poly, i) => {
    const net = find(i);
    poly.forEach((v, k) => bump(v[0], v[1], net, (k === 0 || k === poly.length - 1) ? 1 : 2));
  });
  // T-junctions: a vertex lying on another wire's interior splits that segment (+2 ends)
  polys.forEach((poly, i) => {
    poly.forEach((v) => {
      polys.forEach((other, j) => {
        if (i === j) return;
        for (let k = 0; k < other.length - 1; k++)
          if (onSegInterior(v, other[k], other[k + 1])) bump(v[0], v[1], find(j), 2);
      });
    });
  });

  // A component pin taps a point as one more conductor: +1 to each net already tallied
  // there (a lone series pin has 1 wire-end -> 2, no dot; a rail passing the pin has
  // 2 -> 3, a dot). But two pins at the SAME point are a series abutment (R1.2 meets
  // D1.1), a straight pass-through — not a junction — so only a *sole* pin at a point
  // counts.
  const pinCount = new Map();
  (terminals || []).forEach((t) => {
    const k = K(Array.isArray(t) ? t[0] : t.x, Array.isArray(t) ? t[1] : t.y);
    pinCount.set(k, (pinCount.get(k) || 0) + 1);
  });
  for (const [k, c] of pinCount) {
    if (c !== 1) continue;                 // 2+ coincident pins = series joint, no dot
    const m = tally.get(k);
    if (!m) continue;
    for (const net of m.keys()) m.set(net, m.get(net) + 1);
  }

  const out = [];
  for (const [k, m] of tally) {
    let isJ = false;
    for (const ends of m.values()) if (ends >= 3) { isJ = true; break; }
    if (isJ) { const [x, y] = k.split(',').map(Number); out.push({ x, y }); }
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════════════════

if (typeof window !== 'undefined') {
  window.MinHeap          = MinHeap;
  window.RoutingGrid      = RoutingGrid;
  window.aStarRoute       = aStarRoute;
  window.simplifyPath     = simplifyPath;
  window.routeAllNets     = routeAllNets;
  window.CircuitRouter    = CircuitRouter;
  window.autoJunctions    = autoJunctions;
  window.rectilinearMST   = rectilinearMST;
  window.renderRouterDebug = renderRouterDebug;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MinHeap, RoutingGrid, aStarRoute, simplifyPath,
    cellPathToPixels, routeAllNets, CircuitRouter, autoJunctions, rectilinearMST,
  };
}
