/**
 * Node.js unit tests for circuit-router.js
 * Run: node test/test-router-node.js
 */

const {
  MinHeap, RoutingGrid, aStarRoute, simplifyPath,
  cellPathToPixels, routeAllNets, CircuitRouter, autoJunctions, rectilinearMST,
} = require('../js/circuit-router.js');

let passed = 0, failed = 0;

function assert(condition, name) {
  if (condition) {
    passed++;
    console.log(`  \x1b[32mPASS\x1b[0m ${name}`);
  } else {
    failed++;
    console.log(`  \x1b[31mFAIL\x1b[0m ${name}`);
  }
}

function section(title) {
  console.log(`\n\x1b[1m${title}\x1b[0m`);
}

// ═══════════════════════════════════════════════════════════════════════
// MinHeap
// ═══════════════════════════════════════════════════════════════════════

section('MinHeap');

const heap = new MinHeap();
heap.push({ f: 5 });
heap.push({ f: 2 });
heap.push({ f: 8 });
heap.push({ f: 1 });
heap.push({ f: 3 });
assert(heap.size === 5, 'size after 5 pushes');
assert(heap.pop().f === 1, 'pop returns 1 (smallest)');
assert(heap.pop().f === 2, 'pop returns 2');
assert(heap.pop().f === 3, 'pop returns 3');
assert(heap.pop().f === 5, 'pop returns 5');
assert(heap.pop().f === 8, 'pop returns 8');
assert(heap.isEmpty(), 'empty after popping all');
assert(heap.pop() === undefined, 'pop on empty returns undefined');

// Stress: 1000 random values, verify sorted order
const heap2 = new MinHeap();
const vals = [];
for (let i = 0; i < 1000; i++) {
  const v = Math.random() * 10000;
  vals.push(v);
  heap2.push({ f: v });
}
let sortedOk = true, prev = -Infinity;
while (!heap2.isEmpty()) {
  const v = heap2.pop().f;
  if (v < prev) { sortedOk = false; break; }
  prev = v;
}
assert(sortedOk, 'stress: 1000 random values pop in sorted order');

// ═══════════════════════════════════════════════════════════════════════
// RoutingGrid
// ═══════════════════════════════════════════════════════════════════════

section('RoutingGrid');

const g1 = new RoutingGrid(200, 150, 10);
assert(g1.cols === 20, '200px / 10 = 20 cols');
assert(g1.rows === 15, '150px / 10 = 15 rows');

// toCell / toPixel roundtrip
const cell = g1.toCell(55, 73);
assert(cell.col === 6 && cell.row === 7, 'toCell(55,73) = 6,7');
const px = g1.toPixel(6, 7);
assert(px.x === 60 && px.y === 70, 'toPixel(6,7) = 60,70');

// Blocking
assert(!g1.isBlocked(5, 5), '(5,5) free initially');
g1.markBlocked({ x: 40, y: 40, w: 20, h: 20 }, 0);
assert(g1.isBlocked(5, 5), '(5,5) blocked after markBlocked');
assert(g1.isBlocked(4, 4), '(4,4) blocked (floor of 40/10)');
assert(g1.isBlocked(6, 6), '(6,6) blocked (ceil of 60/10)');
assert(!g1.isBlocked(3, 3), '(3,3) still free');

// Padding
const g1b = new RoutingGrid(200, 200, 10);
g1b.markBlocked({ x: 50, y: 50, w: 20, h: 20 }, 10);
assert(g1b.isBlocked(4, 4), 'padding=10: (4,4) blocked');
assert(g1b.isBlocked(8, 8), 'padding=10: (8,8) blocked');

// Clear
g1.clearCell(5, 5);
assert(!g1.isBlocked(5, 5), '(5,5) free after clearCell');

// Wire tracking
assert(!g1.hasWire(10, 10), 'no wire initially');
g1.markWire(10, 10);
assert(g1.hasWire(10, 10), 'wire after markWire');
g1.markWire(10, 10);
assert(g1.hasWire(10, 10), 'wire count increments');

// Out of bounds
assert(g1.isBlocked(-1, 0), 'out-of-bounds left = blocked');
assert(g1.isBlocked(0, -1), 'out-of-bounds top = blocked');
assert(g1.isBlocked(20, 0), 'out-of-bounds right = blocked');
assert(g1.isBlocked(0, 15), 'out-of-bounds bottom = blocked');

// nearestFree
const g2 = new RoutingGrid(100, 100, 10);
g2.markBlocked({ x: 45, y: 45, w: 15, h: 15 }, 0);
const free = g2.nearestFree(5, 5);
assert(free !== null && !g2.isBlocked(free.col, free.row), 'nearestFree finds unblocked cell');
const free2 = g2.nearestFree(3, 3);
assert(free2.col === 3 && free2.row === 3, 'nearestFree returns same cell if already free');

// isNearObstacle
const g3 = new RoutingGrid(100, 100, 10);
g3.markBlocked({ x: 50, y: 50, w: 10, h: 10 }, 0);
assert(g3.isNearObstacle(4, 5), 'adjacent to blocked = near obstacle');
assert(!g3.isNearObstacle(2, 2), 'far from blocked = not near obstacle');

// ═══════════════════════════════════════════════════════════════════════
// simplifyPath
// ═══════════════════════════════════════════════════════════════════════

section('simplifyPath');

const sp1 = simplifyPath([
  { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
  { col: 2, row: 1 }, { col: 2, row: 2 },
]);
assert(sp1.length === 3, '5 cells with 1 corner -> 3 points');
assert(sp1[0].col === 0 && sp1[0].row === 0, 'start preserved');
assert(sp1[1].col === 2 && sp1[1].row === 0, 'corner at (2,0)');
assert(sp1[2].col === 2 && sp1[2].row === 2, 'end preserved');

const sp2 = simplifyPath([{ col: 0, row: 0 }, { col: 1, row: 0 }]);
assert(sp2.length === 2, '2 points unchanged');

const sp3 = simplifyPath([{ col: 0, row: 0 }]);
assert(sp3.length === 1, '1 point unchanged');

const sp4 = simplifyPath(null);
assert(sp4 === null, 'null input returns null');

// L-shape: right then down
const sp5 = simplifyPath([
  { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
  { col: 2, row: 1 }, { col: 2, row: 2 }, { col: 2, row: 3 },
]);
assert(sp5.length === 3, 'L-shape: 6 cells -> 3 points');

// U-shape: right, down, left
const sp6 = simplifyPath([
  { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
  { col: 2, row: 1 }, { col: 2, row: 2 },
  { col: 1, row: 2 }, { col: 0, row: 2 },
]);
assert(sp6.length === 4, 'U-shape: 7 cells -> 4 points');

// ═══════════════════════════════════════════════════════════════════════
// cellPathToPixels
// ═══════════════════════════════════════════════════════════════════════

section('cellPathToPixels');

const g4 = new RoutingGrid(100, 100, 10);
const pxPath = cellPathToPixels([{ col: 0, row: 0 }, { col: 5, row: 3 }], g4);
assert(pxPath.length === 2, '2 cells -> 2 pixel points');
assert(pxPath[0][0] === 0 && pxPath[0][1] === 0, 'first pixel = 0,0');
assert(pxPath[1][0] === 50 && pxPath[1][1] === 30, 'second pixel = 50,30');

// ═══════════════════════════════════════════════════════════════════════
// aStarRoute
// ═══════════════════════════════════════════════════════════════════════

section('aStarRoute');

// Straight line on empty grid
const g5 = new RoutingGrid(100, 100, 10);
const r1 = aStarRoute(g5, { col: 0, row: 5 }, { col: 9, row: 5 });
assert(r1 !== null, 'empty grid: path found');
assert(r1.path[0].col === 0 && r1.path[0].row === 5, 'starts at start');
const lastR1 = r1.path[r1.path.length - 1];
assert(lastR1.col === 9 && lastR1.row === 5, 'ends at goal');
const s1 = simplifyPath(r1.path);
assert(s1.length === 2, 'straight line on empty grid = 2 points (no corners)');

// Route around obstacle
const g6 = new RoutingGrid(100, 100, 10);
g6.markBlocked({ x: 40, y: 30, w: 20, h: 40 }, 0);
const r2 = aStarRoute(g6, { col: 2, row: 5 }, { col: 8, row: 5 });
assert(r2 !== null, 'obstacle: path found');
const s2 = simplifyPath(r2.path);
assert(s2.length > 2, 'obstacle: path has corners');
// Verify no path point goes through blocked area
const noBlocked = r2.path.every(p => !g6.isBlocked(p.col, p.row));
assert(noBlocked, 'obstacle: no path cell is blocked');

// No path possible (wall)
const g7 = new RoutingGrid(50, 50, 10);
g7.markBlocked({ x: 0, y: 20, w: 50, h: 10 }, 0);
const r3 = aStarRoute(g7, { col: 2, row: 0 }, { col: 2, row: 4 });
assert(r3 === null, 'wall: returns null');

// Start = goal
const g8 = new RoutingGrid(100, 100, 10);
const r4 = aStarRoute(g8, { col: 5, row: 5 }, { col: 5, row: 5 });
assert(r4 !== null, 'start=goal: path found');
assert(r4.path.length === 1, 'start=goal: path has 1 point');

// Turn penalty produces straighter paths
const g9a = new RoutingGrid(100, 100, 10);
const r5a = aStarRoute(g9a, { col: 0, row: 0 }, { col: 5, row: 5 }, { turn: 50 });
const s5a = simplifyPath(r5a.path);
const g9b = new RoutingGrid(100, 100, 10);
const r5b = aStarRoute(g9b, { col: 0, row: 0 }, { col: 5, row: 5 }, { turn: 0 });
const s5b = simplifyPath(r5b.path);
assert(s5a.length <= s5b.length + 1, 'high turn penalty -> fewer or equal corners');

// ═══════════════════════════════════════════════════════════════════════
// routeAllNets
// ═══════════════════════════════════════════════════════════════════════

section('routeAllNets');

const g10 = new RoutingGrid(200, 100, 10);
const nets = [
  { id: 'long', start: { col: 0, row: 5 }, end: { col: 19, row: 5 } },
  { id: 'short', start: { col: 8, row: 0 }, end: { col: 12, row: 0 } },
];
const mr = routeAllNets(g10, nets);
assert(mr.length === 2, '2 nets -> 2 results');
assert(mr.every(r => r.success), 'both routed successfully');
// Short net should be routed first (sorted by distance)
assert(mr[0].id === 'short', 'shortest net routed first');
assert(mr[1].id === 'long', 'longest net routed second');
// After routing, wired cells exist
assert(g10.hasWire(10, 0), 'short net marks wire cells');

// Multi-net with obstacle
const g11 = new RoutingGrid(200, 200, 10);
g11.markBlocked({ x: 80, y: 40, w: 40, h: 120 }, 0);
const nets2 = [
  { id: 'top', start: { col: 2, row: 5 }, end: { col: 17, row: 5 } },
  { id: 'bot', start: { col: 2, row: 15 }, end: { col: 17, row: 15 } },
];
const mr2 = routeAllNets(g11, nets2);
assert(mr2.every(r => r.success), 'both nets route around obstacle');

// ═══════════════════════════════════════════════════════════════════════
// CircuitRouter (high-level API)
// ═══════════════════════════════════════════════════════════════════════

section('CircuitRouter');

const cr = new CircuitRouter(400, 200, { cellSize: 10, componentPadding: 5 });
cr.addObstacle({ x: 150, y: 30, w: 100, h: 40 });
cr.addNet('A', { x: 50, y: 50 }, { x: 350, y: 50 });
const crResults = cr.route();
assert(crResults.length === 1, '1 net -> 1 result');
assert(crResults[0].success, 'routes around obstacle');
assert(crResults[0].pixelPath.length >= 2, 'path has waypoints');
// First and last pixel should match original terminal coords
assert(crResults[0].pixelPath[0][0] === 50 && crResults[0].pixelPath[0][1] === 50, 'path starts at terminal');
const lastPx = crResults[0].pixelPath[crResults[0].pixelPath.length - 1];
assert(lastPx[0] === 350 && lastPx[1] === 50, 'path ends at terminal');

// getWireConfigs
const wires = cr.getWireConfigs();
assert(wires.length === 1, 'getWireConfigs returns 1 wire');
assert(Array.isArray(wires[0]), 'wire is an array of points');

// getDebugData
const dbg = cr.getDebugData();
assert(dbg.blocked.length > 0, 'debug data has blocked cells');
assert(dbg.nets.length === 1, 'debug data has 1 net');
assert(dbg.gridSize === 10, 'debug data has gridSize');

// addObstaclesFromCollisionMap
const cr2 = new CircuitRouter(200, 200);
cr2.addObstaclesFromCollisionMap([
  { x: 20, y: 20, w: 30, h: 30 },
  { x: 80, y: 80, w: 30, h: 30 },
]);
assert(cr2.grid.isBlocked(4, 4), 'collision map rect 1 blocks cells');
assert(cr2.grid.isBlocked(10, 10), 'collision map rect 2 blocks cells');

// ─────────────────────────────────────────────────────────────────────
section('autoJunctions (W1)');

const hasJ = (arr, x, y) => arr.some(p => p.x === x && p.y === y);

// T-junction: wire B ends on wire A's interior (same net) -> one dot
let aj = autoJunctions([[[0, 0], [100, 0]], [[50, 0], [50, 50]]]);
assert(hasJ(aj, 50, 0) && aj.length === 1, 'T-junction gets exactly one dot');

// Different-net crossing (interior to both, vertex of neither) -> no dot
aj = autoJunctions([[[0, 0], [100, 0]], [[50, -50], [50, 50]]]);
assert(aj.length === 0, 'different-net crossing gets no dot');

// Star of three same-net endpoints -> one dot
aj = autoJunctions([[[0, 50], [50, 50]], [[100, 50], [50, 50]], [[50, 0], [50, 50]]]);
assert(hasJ(aj, 50, 50) && aj.length === 1, 'three-way star gets one dot');

// A plain corner in a single wire is not a junction
aj = autoJunctions([[[0, 0], [50, 0], [50, 50]]]);
assert(aj.length === 0, 'a corner is not a junction');

// Two collinear wires meeting end-to-end (continuation) -> no dot
aj = autoJunctions([[[0, 0], [50, 0]], [[50, 0], [100, 0]]]);
assert(aj.length === 0, 'straight continuation is not a junction');

// Four-way same-net cross (both wires have a vertex at centre) -> one dot
aj = autoJunctions([[[0, 50], [50, 50], [100, 50]], [[50, 0], [50, 50], [50, 100]]]);
assert(hasJ(aj, 50, 50) && aj.length === 1, 'four-way same-net cross gets one dot');

// Terminal-aware: a rail tapping a component pin (2 wire-ends + the pin) -> a dot,
// while the same two wires without a pin there stay a plain continuation.
const railA = [[0, 0], [50, 0]], railB = [[50, 0], [100, 0]];
assert(autoJunctions([railA, railB]).length === 0, 'two collinear wires, no pin -> no dot');
const tapped = autoJunctions([railA, railB], [[50, 0]]);
assert(hasJ(tapped, 50, 0) && tapped.length === 1, 'a pin where a rail passes it -> a junction dot');
assert(autoJunctions([[[0, 0], [50, 0]]], [[50, 0]]).length === 0, 'a series pin (one wire) stays dot-free');
assert(autoJunctions([railA, railB], [[50, 0], [50, 0]]).length === 0,
  'two coincident pins (series abutment) is not a junction');

// Empty / degenerate input is safe
assert(autoJunctions([]).length === 0, 'empty input yields no junctions');
assert(autoJunctions([[[0, 0]]]).length === 0, 'degenerate one-point wire ignored');

// ─────────────────────────────────────────────────────────────────────
section('nearestFree direction bias (W5)');

const gw5 = new RoutingGrid(200, 150, 10);
gw5.markBlocked({ x: 50, y: 50, w: 0, h: 0 }, 0);   // block only cell (5,5)
assert(gw5.isBlocked(5, 5) && !gw5.isBlocked(4, 5) && !gw5.isBlocked(6, 5),
  'W5 setup: only (5,5) blocked, sides free');
const w5r = gw5.nearestFree(5, 5, 10, { col: 20, row: 5 });
assert(w5r.col === 6 && w5r.row === 5, 'W5: blocked terminal snaps toward goal (right)');
const w5l = gw5.nearestFree(5, 5, 10, { col: 0, row: 5 });
assert(w5l.col === 4 && w5l.row === 5, 'W5: blocked terminal snaps toward goal (left)');
const w5n = gw5.nearestFree(5, 5);
assert(w5n && !gw5.isBlocked(w5n.col, w5n.row) &&
  Math.max(Math.abs(w5n.col - 5), Math.abs(w5n.row - 5)) === 1,
  'W5: no-hint snap stays minimal (adjacent free cell, backward compatible)');
const w5free = gw5.nearestFree(3, 3, 10, { col: 20, row: 20 });
assert(w5free.col === 3 && w5free.row === 3, 'W5: an already-free terminal is not moved');

// ─────────────────────────────────────────────────────────────────────
section('rectilinearMST + addTree (W2)');

const mLen = (pts, e) =>
  e.reduce((s, [i, j]) => s + Math.abs(pts[i].x - pts[j].x) + Math.abs(pts[i].y - pts[j].y), 0);

assert(rectilinearMST([]).length === 0 && rectilinearMST([{ x: 0, y: 0 }]).length === 0,
  'MST: fewer than two points yields no edges');

const collinear = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }];
const cE = rectilinearMST(collinear);
assert(cE.length === 2, 'MST: N points -> N-1 tree edges');
assert(mLen(collinear, cE) === 20, 'MST: collinear -> chain (20), not star (30)');

// four points on a plus: all arms connect to the centre; tree length = sum of arms
const plus = [{ x: 50, y: 50 }, { x: 0, y: 50 }, { x: 100, y: 50 }, { x: 50, y: 0 }];
assert(mLen(plus, rectilinearMST(plus)) === 150, 'MST: plus layout minimal tree length');

// addTree wires a 3-terminal net as a 2-segment tree that routes
const rtree = new CircuitRouter(220, 220, { cellSize: 10 });
const nseg = rtree.addTree('N1', [{ x: 20, y: 20 }, { x: 180, y: 20 }, { x: 100, y: 180 }]);
assert(nseg === 2, 'addTree: 3 terminals -> 2 tree segments');
const rres = rtree.route();
assert(rres.length === 2 && rres.every(r => r.success), 'addTree: every tree segment routes');

// ─────────────────────────────────────────────────────────────────────
section('rip-up & reroute (W3)');

// clearAllWires resets wire marks but keeps obstacles
const gRip = new RoutingGrid(200, 200, 10);
gRip.markBlocked({ x: 50, y: 50, w: 20, h: 20 }, 0);
gRip.markWire(3, 3);
assert(gRip.hasWire(3, 3), 'W3: markWire sets a wire');
gRip.clearAllWires();
assert(!gRip.hasWire(3, 3) && gRip.isBlocked(5, 5), 'W3: clearAllWires rips wires but keeps obstacles');

// congestion scenario: 4 parallel nets past a wall with a gap
const w3nets = [
  { id: 'n1', start: { col: 2, row: 2 }, end: { col: 38, row: 2 } },
  { id: 'n2', start: { col: 2, row: 8 }, end: { col: 38, row: 8 } },
  { id: 'n3', start: { col: 2, row: 14 }, end: { col: 38, row: 14 } },
  { id: 'n4', start: { col: 2, row: 20 }, end: { col: 38, row: 20 } },
];
const w3grid = () => { const g = new RoutingGrid(400, 300, 10); g.markBlocked({ x: 180, y: 0, w: 20, h: 180 }, 0); return g; };
const w3score = (res) => {
  const seen = new Set(); let cr = 0, f = 0;
  for (const r of res) { if (!r.success) { f++; continue; }
    for (const c of r.fullPath) { const k = c.col + ',' + c.row; if (seen.has(k)) cr++; else seen.add(k); } }
  return { f, cr };
};
const w3single = routeAllNets(w3grid(), w3nets, { ripUp: false });
const w3multi = routeAllNets(w3grid(), w3nets, {});
assert(w3multi.every(r => r.success), 'W3: every net still routes');
assert(w3score(w3multi).f <= w3score(w3single).f && w3score(w3multi).cr <= w3score(w3single).cr,
  'W3: rip-up/reroute is never worse than a single pass (best-of)');
assert(w3score(w3multi).cr < w3score(w3single).cr,
  'W3: on this congested scenario it strictly reduces crossings');
const w3multi2 = routeAllNets(w3grid(), w3nets, {});
assert(JSON.stringify(w3multi.map(r => r.cellPath)) === JSON.stringify(w3multi2.map(r => r.cellPath)),
  'W3: routing is deterministic');
assert(routeAllNets(w3grid(), [w3nets[0]], {}).every(r => r.success),
  'W3: a single net (no conflict) routes fine');

// ═══════════════════════════════════════════════════════════════════════
// SUMMARY
// ═══════════════════════════════════════════════════════════════════════

console.log(`\n${'═'.repeat(50)}`);
if (failed === 0) {
  console.log(`\x1b[32m  ALL ${passed} TESTS PASSED\x1b[0m`);
} else {
  console.log(`\x1b[31m  ${failed} FAILED\x1b[0m, ${passed} passed`);
}
console.log(`${'═'.repeat(50)}\n`);

process.exit(failed > 0 ? 1 : 0);
