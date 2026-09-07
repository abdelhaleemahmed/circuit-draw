/**
 * Node.js unit tests for circuit-nets.js
 * Run: node test/test-nets-node.js
 */

const {
  UnionFind, extractNets, classifyNets, buildComponentGraph,
  topoSort, assignGrid, minimizeCrossings, detectBuses,
  detectMultiSource, NetLayout, electricalIssues, expandNetLabels,
} = require('../js/circuit-nets.js');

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
// UnionFind
// ═══════════════════════════════════════════════════════════════════════

section('UnionFind');

const uf = new UnionFind();
uf.union('a', 'b');
uf.union('b', 'c');
assert(uf.connected('a', 'c'), 'transitive: a-b-c connected');
assert(!uf.connected('a', 'd'), 'a and d not connected');

uf.union('d', 'e');
assert(uf.connected('d', 'e'), 'd-e connected');
assert(!uf.connected('a', 'd'), 'still separate groups');

uf.union('c', 'd');
assert(uf.connected('a', 'e'), 'merged groups: a-e connected');

const groups = uf.groups();
assert(groups.size === 1, 'all in one group after merge');
const bigGroup = [...groups.values()][0];
assert(bigGroup.size === 5, 'group has 5 members');

// Separate groups
const uf2 = new UnionFind();
uf2.union('x', 'y');
uf2.union('p', 'q');
const g2 = uf2.groups();
assert(g2.size === 2, 'two separate groups');

// ═══════════════════════════════════════════════════════════════════════
// extractNets
// ═══════════════════════════════════════════════════════════════════════

section('extractNets');

// Simple series: bat.+ → R1.1, R1.2 → bat.-
const nets1 = extractNets([
  { from: 'bat.+', to: 'R1.1' },
  { from: 'R1.2', to: 'bat.-' },
]);
assert(nets1.length === 2, 'series: 2 nets');
const net1terms = nets1.map(n => [...n.terminals].sort().join(','));
assert(net1terms.includes('R1.1,bat.+'), 'net 1: bat.+ and R1.1');
assert(net1terms.includes('R1.2,bat.-'), 'net 2: R1.2 and bat.-');

// Parallel: bat.+ → R1.1, bat.+ → R2.1, R1.2 → bat.-, R2.2 → bat.-
const nets2 = extractNets([
  { from: 'bat.+', to: 'R1.1' },
  { from: 'bat.+', to: 'R2.1' },
  { from: 'R1.2', to: 'bat.-' },
  { from: 'R2.2', to: 'bat.-' },
]);
assert(nets2.length === 2, 'parallel: 2 nets (bat.+ side and bat.- side)');
// bat.+ net should contain: bat.+, R1.1, R2.1
const plusNet = nets2.find(n => n.terminals.has('bat.+'));
assert(plusNet && plusNet.terminals.has('R1.1') && plusNet.terminals.has('R2.1'),
  'parallel: bat.+ net has R1.1 and R2.1');

// Series 3: bat.+ → R1.1, R1.2 → R2.1, R2.2 → R3.1, R3.2 → bat.-
const nets3 = extractNets([
  { from: 'bat.+', to: 'R1.1' },
  { from: 'R1.2', to: 'R2.1' },
  { from: 'R2.2', to: 'R3.1' },
  { from: 'R3.2', to: 'bat.-' },
]);
assert(nets3.length === 4, 'series-3: 4 nets (4 junctions between components)');

// ═══════════════════════════════════════════════════════════════════════
// classifyNets
// ═══════════════════════════════════════════════════════════════════════

section('classifyNets');

const comps1 = [
  { id: 'bat', type: 'battery' },
  { id: 'R1', type: 'resistor' },
];
const classNets = classifyNets(nets1, comps1);
const powerNet = classNets.find(n => n.terminals.has('bat.+'));
const gndNet = classNets.find(n => n.terminals.has('bat.-'));
assert(powerNet && powerNet.type === 'power', 'bat.+ net classified as power');
assert(gndNet && gndNet.type === 'ground', 'bat.- net classified as ground');

// With ground component
const compsGnd = [
  { id: 'bat', type: 'battery' },
  { id: 'R1', type: 'resistor' },
  { id: 'G1', type: 'ground' },
];
const netsGnd = extractNets([
  { from: 'bat.+', to: 'R1.1' },
  { from: 'R1.2', to: 'bat.-' },
  { from: 'bat.-', to: 'G1.gnd' },
]);
const classGnd = classifyNets(netsGnd, compsGnd);
const gndNet2 = classGnd.find(n => n.terminals.has('G1.gnd'));
assert(gndNet2 && gndNet2.type === 'ground', 'ground component net classified as ground');

// Signal net (between two resistors)
const netsSignal = extractNets([
  { from: 'bat.+', to: 'R1.1' },
  { from: 'R1.2', to: 'R2.1' },
  { from: 'R2.2', to: 'bat.-' },
]);
const classSignal = classifyNets(netsSignal, [
  { id: 'bat', type: 'battery' },
  { id: 'R1', type: 'resistor' },
  { id: 'R2', type: 'resistor' },
]);
const sigNet = classSignal.find(n => n.terminals.has('R1.2') && n.terminals.has('R2.1'));
assert(sigNet && sigNet.type === 'signal', 'R1-R2 junction is signal net');

// ═══════════════════════════════════════════════════════════════════════
// buildComponentGraph
// ═══════════════════════════════════════════════════════════════════════

section('buildComponentGraph');

const seriesComps = [
  { id: 'bat', type: 'battery' },
  { id: 'R1', type: 'resistor' },
  { id: 'R2', type: 'resistor' },
];
const seriesEdges = [
  { from: 'bat.+', to: 'R1.1' },
  { from: 'R1.2', to: 'R2.1' },
  { from: 'R2.2', to: 'bat.-' },
];
const graph = buildComponentGraph(seriesComps, seriesEdges);
assert(graph.adj.has('bat'), 'graph has bat node');
assert(graph.adj.get('bat').has('R1'), 'bat → R1 edge exists');
assert(graph.adj.get('R1').has('R2'), 'R1 → R2 edge exists');

// ═══════════════════════════════════════════════════════════════════════
// topoSort
// ═══════════════════════════════════════════════════════════════════════

section('topoSort');

const { stages, hasCycle } = topoSort(seriesComps, graph.adj, graph.inDeg);
assert(!hasCycle, 'series circuit has no cycle');
assert(stages.length >= 2, 'series has multiple stages');
// Battery should be in stage 0 (source)
assert(stages[0].includes('bat'), 'battery in first stage');

// Verify ordering: bat before R1 before R2
const flatOrder = stages.flat();
assert(flatOrder.indexOf('bat') < flatOrder.indexOf('R1'), 'bat before R1');
assert(flatOrder.indexOf('R1') < flatOrder.indexOf('R2'), 'R1 before R2');

// Cycle detection
const cycleAdj = new Map([
  ['A', new Set(['B'])],
  ['B', new Set(['C'])],
  ['C', new Set(['A'])],  // cycle!
]);
const cycleInDeg = { A: 1, B: 1, C: 1 };
const cycleResult = topoSort(
  [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
  cycleAdj, cycleInDeg
);
assert(cycleResult.hasCycle, 'cycle detected');
assert(cycleResult.cycleMembers.length === 3, 'all 3 in cycle');

// ═══════════════════════════════════════════════════════════════════════
// assignGrid
// ═══════════════════════════════════════════════════════════════════════

section('assignGrid');

const gridResult = assignGrid(stages, graph.adj);
assert(gridResult.grid.length === seriesComps.length, 'all components placed');
const batCell = gridResult.grid.find(c => c.id === 'bat');
assert(batCell && batCell.col === 0, 'battery in column 0');

// ═══════════════════════════════════════════════════════════════════════
// minimizeCrossings
// ═══════════════════════════════════════════════════════════════════════

section('minimizeCrossings');

// Simple case: no crossings to fix
const simpleStages = [['bat'], ['R1'], ['R2']];
const simpleAdj = new Map([
  ['bat', new Set(['R1'])],
  ['R1', new Set(['R2'])],
  ['R2', new Set()],
]);
const mcResult = minimizeCrossings(simpleStages, simpleAdj);
assert(mcResult.length === 3, 'stages preserved');
assert(mcResult[0][0] === 'bat', 'order unchanged for simple case');

// Crossing case: two parallel paths where order should swap
const crossStages = [['S'], ['A', 'B'], ['X', 'Y']];
const crossAdj = new Map([
  ['S', new Set(['A', 'B'])],
  ['A', new Set(['Y'])],  // A connects to Y (crossing)
  ['B', new Set(['X'])],  // B connects to X (crossing)
  ['X', new Set()],
  ['Y', new Set()],
]);
const mcResult2 = minimizeCrossings(crossStages, crossAdj);
// After minimization, the order in stage 2 should swap to [Y, X]
// to match A→Y (row 0→row 0) and B→X (row 1→row 1)
const stage2 = mcResult2[2];
assert(stage2[0] === 'Y' && stage2[1] === 'X', 'crossing minimized: stage 2 reordered to [Y,X]');

// ═══════════════════════════════════════════════════════════════════════
// detectBuses
// ═══════════════════════════════════════════════════════════════════════

section('detectBuses');

// Power bus: bat.+ connects to 3 components
const busNets = extractNets([
  { from: 'bat.+', to: 'R1.1' },
  { from: 'bat.+', to: 'R2.1' },
  { from: 'bat.+', to: 'R3.1' },
  { from: 'R1.2', to: 'bat.-' },
  { from: 'R2.2', to: 'bat.-' },
  { from: 'R3.2', to: 'bat.-' },
]);
const busComps = [
  { id: 'bat', type: 'battery' },
  { id: 'R1', type: 'resistor' },
  { id: 'R2', type: 'resistor' },
  { id: 'R3', type: 'resistor' },
];
const classifiedBus = classifyNets(busNets, busComps);
const buses = detectBuses(classifiedBus, busComps);
assert(buses.length >= 1, 'at least 1 bus detected');
const powerBus = buses.find(b => b.components.includes('bat'));
assert(powerBus && powerBus.components.length >= 3, 'power bus has 3+ components');

// No bus in simple series
const noBus = detectBuses(classifyNets(nets1, comps1), comps1);
assert(noBus.length === 0, 'no bus in simple series');

// ═══════════════════════════════════════════════════════════════════════
// detectMultiSource
// ═══════════════════════════════════════════════════════════════════════

section('detectMultiSource');

// Single source
const ms1 = detectMultiSource(seriesComps, classifyNets(netsSignal, seriesComps));
assert(ms1.sources.length === 1, 'single source detected');
assert(ms1.subCircuits.length === 1, 'one sub-circuit');

// Two batteries
const dualComps = [
  { id: 'bat1', type: 'battery' },
  { id: 'bat2', type: 'battery' },
  { id: 'R1', type: 'resistor' },
  { id: 'R2', type: 'resistor' },
];
const dualNets = extractNets([
  { from: 'bat1.+', to: 'R1.1' },
  { from: 'R1.2', to: 'bat1.-' },
  { from: 'bat2.+', to: 'R2.1' },
  { from: 'R2.2', to: 'bat2.-' },
]);
const ms2 = detectMultiSource(dualComps, classifyNets(dualNets, dualComps));
assert(ms2.sources.length === 2, 'two sources detected');
assert(ms2.subCircuits.length === 2, 'two separate sub-circuits');

// ═══════════════════════════════════════════════════════════════════════
// NetLayout (full pipeline)
// ═══════════════════════════════════════════════════════════════════════

section('NetLayout');

// Series circuit
const nl1 = new NetLayout(
  [
    { id: 'bat', type: 'battery', value: '9V' },
    { id: 'R1', type: 'resistor', label: 'R1', value: '330' },
  ],
  ['bat.+ → R1 → bat.-']
);
nl1.compute();
const summary = nl1.getSummary();
assert(summary.netCount === 2, 'series: 2 nets');
assert(summary.stageCount >= 2, 'series: 2+ stages');
assert(!summary.hasCycle, 'series: no cycle');

// Voltage divider
const nl2 = new NetLayout(
  [
    { id: 'bat', type: 'battery' },
    { id: 'R1', type: 'resistor' },
    { id: 'R2', type: 'resistor' },
  ],
  ['bat.+ → R1 → R2 → bat.-']
);
nl2.compute();
const s2 = nl2.getSummary();
assert(s2.netCount === 3, 'divider: 3 nets (power, signal junction, ground)');
assert(s2.netsByType.power === 1, 'divider: 1 power net');
assert(s2.netsByType.ground === 1, 'divider: 1 ground net');
assert(s2.netsByType.signal === 1, 'divider: 1 signal net (R1-R2 junction)');

// toZonePositions
const zp = nl2.toZonePositions();
assert(zp.positions['bat'] !== undefined, 'battery has position');
assert(zp.positions['R1'] !== undefined, 'R1 has position');
assert(zp.positions['R2'] !== undefined, 'R2 has position');
assert(zp.width > 0 && zp.height > 0, 'dimensions are positive');

// Parallel circuit
const nl3 = new NetLayout(
  [
    { id: 'bat', type: 'battery' },
    { id: 'R1', type: 'resistor' },
    { id: 'R2', type: 'resistor' },
  ],
  ['bat.+ → R1 → bat.-', 'bat.+ → R2 → bat.-']
);
nl3.compute();
const s3 = nl3.getSummary();
assert(s3.netCount === 2, 'parallel: 2 nets');
assert(s3.busCount >= 1, 'parallel: has bus (bat.+ connects to 3 components)');

// Multi-source
const nl4 = new NetLayout(
  [
    { id: 'bat1', type: 'battery' },
    { id: 'bat2', type: 'battery' },
    { id: 'R1', type: 'resistor' },
    { id: 'R2', type: 'resistor' },
  ],
  ['bat1.+ → R1 → bat1.-', 'bat2.+ → R2 → bat2.-']
);
nl4.compute();
const s4 = nl4.getSummary();
assert(s4.sourceCount === 2, 'multi-source: 2 sources');
assert(s4.subCircuitCount === 2, 'multi-source: 2 sub-circuits');

// ─────────────────────────────────────────────────────────────────────
section('electricalIssues (O6)');

const lvls = (c, e) => electricalIssues(c, e).map(i => i.level);
const msgs = (c, e) => electricalIssues(c, e).map(i => i.msg).join(' | ');

// valid battery + LED loop -> no issues
let ei = electricalIssues(
  [{ id: 'bat', type: 'battery' }, { id: 'LED1', type: 'led' }],
  [{ from: 'bat.+', to: 'LED1.1' }, { from: 'LED1.2', to: 'bat.-' }]);
assert(ei.length === 0, 'valid loop: no electrical issues');

// short: source + and - on the same net -> one error
ei = electricalIssues([{ id: 'bat', type: 'battery' }], [{ from: 'bat.+', to: 'bat.-' }]);
assert(ei.length === 1 && ei[0].level === 'error' && /short circuit/.test(ei[0].msg),
  'short: source +/- on one net raises an error');

// unpowered: two resistors, no source -> one warn
ei = electricalIssues(
  [{ id: 'R1', type: 'resistor' }, { id: 'R2', type: 'resistor' }],
  [{ from: 'R1.2', to: 'R2.1' }]);
assert(ei.length === 1 && ei[0].level === 'warn' && /unpowered/.test(ei[0].msg),
  'unpowered: sourceless subcircuit raises a warning');

// a resistor across the battery is powered (no unpowered warn), not a short
ei = electricalIssues(
  [{ id: 'bat', type: 'battery' }, { id: 'R1', type: 'resistor' }],
  [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'bat.-' }]);
assert(ei.length === 0, 'battery + resistor loop: powered, not shorted');

// two independent subcircuits: one powered, one not -> exactly one unpowered warn
ei = electricalIssues(
  [{ id: 'bat', type: 'battery' }, { id: 'R1', type: 'resistor' },
   { id: 'R8', type: 'resistor' }, { id: 'R9', type: 'resistor' }],
  [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'bat.-' },
   { from: 'R8.2', to: 'R9.1' }]);
assert(ei.filter(i => /unpowered/.test(i.msg)).length === 1,
  'mixed: only the sourceless subcircuit is flagged');

// empty / degenerate input is safe
assert(electricalIssues([], []).length === 0, 'empty input: no issues');
assert(electricalIssues(null, null).length === 0, 'null input: no issues');

// ─────────────────────────────────────────────────────────────────────
section('expandNetLabels (W4)');

// three terminals on one net -> star of 2 edges to the first
let ee = expandNetLabels([{ at: 'a', net: 'V' }, { at: 'b', net: 'V' }, { at: 'c', net: 'V' }]);
assert(ee.length === 2 && ee.every(e => e.from === 'a'), 'same net: star of N-1 edges');

// different net names never cross
ee = expandNetLabels([{ at: 'a', net: 'VCC' }, { at: 'b', net: 'GND' }]);
assert(ee.length === 0, 'different net names produce no edge');

// a lone label is a no-op
assert(expandNetLabels([{ at: 'a', net: 'V' }]).length === 0, 'single label: no edge');

// malformed / empty entries are ignored
assert(expandNetLabels([null, { at: 'a' }, { net: 'V' }, {}]).length === 0, 'malformed labels ignored');
assert(expandNetLabels(null).length === 0, 'null input safe');

// integration: components joined ONLY by net labels are one connected, powered net
const nlEdges = expandNetLabels([
  { at: 'bat.+', net: 'A' }, { at: 'R1.1', net: 'A' },
  { at: 'R1.2', net: 'B' }, { at: 'bat.-', net: 'B' }]);
const viaLabels = electricalIssues(
  [{ id: 'bat', type: 'battery' }, { id: 'R1', type: 'resistor' }], nlEdges);
assert(viaLabels.length === 0, 'net-label-only wiring: connected + powered, no issues');

// ═══════════════════════════════════════════════════════════════════════
// SUMMARY
// ═══════════════════════════════════════════════════════════════════════

console.log(`\n${'='.repeat(50)}`);
if (failed === 0) {
  console.log(`\x1b[32m  ALL ${passed} TESTS PASSED\x1b[0m`);
} else {
  console.log(`\x1b[31m  ${failed} FAILED\x1b[0m, ${passed} passed`);
}
console.log(`${'='.repeat(50)}\n`);

process.exit(failed > 0 ? 1 : 0);
