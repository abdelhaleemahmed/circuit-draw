/**
 * circuit-solve.js — DC operating-point solver + netlist export (O7)
 * ──────────────────────────────────────────────────────────────────
 * Modified Nodal Analysis (MNA) for the linear DC cases circuit-draw draws:
 * resistor networks, voltage dividers, and a battery / voltage source, plus a simple
 * constant-drop model for LEDs and diodes (a forward Vf source). Solves node voltages
 * and branch currents so a schematic can print its own numbers, and exports the same
 * netlist to SPICE.
 *
 * Standalone: it does its own net grouping (union-find), no dependency on the other
 * modules. Diode/LED are modelled as a fixed forward drop (Vf) — a first-order model
 * that is correct for a forward-conducting device and does NOT detect reverse bias.
 *
 * API:
 *   solveDC(components, edges, opts) -> { ok, issues, nodeVoltages, terminalV, current }
 *   toSPICE(components, edges, opts) -> string
 *   parseValue('2.2kΩ') -> 2200
 */

// ── value parsing ──────────────────────────────────────────────────────────
/**
 * Parse a component value into a plain number, honouring an SI prefix and an optional
 * unit: ``'330'`` → 330, ``'2.2kΩ'`` → 2200, ``'1MΩ'`` → 1e6 (mega, not milli),
 * ``'9V'`` → 9. A number passes through unchanged; anything unparseable returns NaN.
 *
 * @param {string|number} v - the value, e.g. '2.2kΩ', '9V', or 470
 * @returns {number} the value in base units (ohms, volts, …), or NaN
 */
function parseValue(v) {
  if (typeof v === 'number') return v;
  if (v == null) return NaN;
  let s = String(v).trim().replace(/Ω/g, '').replace(/ohms?/ig, '');
  s = s.replace(/(volts?|v|amps?|a|farads?|f|henr(?:y|ies)|h)$/i, '').trim();
  const m = s.match(/^(-?[0-9]*\.?[0-9]+)\s*([kKmMgGuµnp]?)/);
  if (!m) return NaN;
  const mult = { '': 1, k: 1e3, K: 1e3, M: 1e6, g: 1e9, G: 1e9,
                 m: 1e-3, u: 1e-6, 'µ': 1e-6, n: 1e-9, p: 1e-12 };
  return parseFloat(m[1]) * mult[m[2]];
}

// ── dense linear solve (Gauss–Jordan with partial pivoting) ─────────────────
function _gaussJordan(A, b) {
  const n = b.length;
  const M = A.map((row, i) => row.concat([b[i]]));
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

// ── net grouping (self-contained union-find) ────────────────────────────────
function _nets(edges) {
  const parent = {};
  const find = (x) => { if (!(x in parent)) parent[x] = x;
    if (parent[x] !== x) parent[x] = find(parent[x]); return parent[x]; };
  edges.forEach((e) => { parent[find(e.from)] = find(e.to); });
  return { parent, find };
}

// ── the solver ──────────────────────────────────────────────────────────────
/**
 * Solve the DC operating point of a circuit by Modified Nodal Analysis — node voltages
 * and branch currents for resistor networks, batteries / voltage sources, and a
 * constant-forward-drop (Vf) model for LEDs and diodes. The ground reference (0 V) is a
 * ``ground`` component's net, else the first source's ``.-`` terminal; without either it
 * returns ``ok: false``.
 *
 * @param {Object[]} components - each ``{ id, type, value }``
 * @param {Object[]} edges - terminal connections, each ``{ from, to }``
 * @param {Object} [opts] - ``{ ledVf = 2.0, diodeVf = 0.7 }`` forward-drop overrides
 * @returns {Object} ``{ ok, issues, nodeVoltages, terminalV, current }`` — ``terminalV[t]``
 *   is the voltage at terminal ``t``; ``current[id]`` the current through a component
 *   (resistor .1 to .2, source + to -)
 */
function solveDC(components, edges, opts = {}) {
  const Vf_LED = opts.ledVf != null ? opts.ledVf : 2.0;
  const Vf_D = opts.diodeVf != null ? opts.diodeVf : 0.7;
  const issues = [];
  components = (components || []).filter((c) => c && c.id);
  edges = (edges || []).filter((e) => e && e.from && e.to);
  const SRC = new Set(['battery', 'voltage_source', 'source']);
  const typeById = {};
  components.forEach((c) => { typeById[c.id] = String(c.type || '').toLowerCase(); });

  const { parent, find } = _nets(edges);
  const rootIndex = new Map();
  Object.keys(parent).forEach((t) => { const r = find(t); if (!rootIndex.has(r)) rootIndex.set(r, rootIndex.size); });
  const netOf = (term) => (term in parent ? rootIndex.get(find(term)) : -1);
  const nNets = rootIndex.size;

  // ground reference: a ground component, else the first source's '-'
  let gnd = -1;
  for (const c of components)
    if (typeById[c.id] === 'ground') { const t = c.id + '.gnd'; if (t in parent) { gnd = netOf(t); break; } }
  if (gnd < 0)
    for (const c of components)
      if (SRC.has(typeById[c.id])) { const t = c.id + '.-'; if (t in parent) { gnd = netOf(t); break; } }
  if (gnd < 0) {
    issues.push({ level: 'warn', msg: 'no ground reference — cannot solve' });
    return { ok: false, issues, nodeVoltages: {}, terminalV: {}, current: {} };
  }

  // node numbering: every net except ground
  const nodeNo = new Map();
  for (let i = 0; i < nNets; i++) if (i !== gnd) nodeNo.set(i, nodeNo.size);
  const NI = (net) => (net === gnd ? -1 : (nodeNo.has(net) ? nodeNo.get(net) : -1));
  const n = nodeNo.size;

  const res = [];   // { id, a, b, G }
  const vs = [];    // { id, plus, minus, V, diode }
  for (const c of components) {
    const ty = typeById[c.id];
    if (ty === 'resistor') {
      const a = netOf(c.id + '.1'), b = netOf(c.id + '.2');
      const R = parseValue(c.value);
      if (a < 0 || b < 0) { issues.push({ level: 'warn', msg: `${c.id}: a terminal is unconnected` }); continue; }
      if (!(R > 0)) { issues.push({ level: 'warn', msg: `${c.id}: missing/invalid resistance` }); continue; }
      res.push({ id: c.id, a, b, G: 1 / R });
    } else if (SRC.has(ty)) {
      const p = netOf(c.id + '.+'), m = netOf(c.id + '.-');
      if (p < 0 || m < 0) { issues.push({ level: 'warn', msg: `${c.id}: a terminal is unconnected` }); continue; }
      vs.push({ id: c.id, plus: p, minus: m, V: parseValue(c.value) || 0 });
    } else if (ty === 'led' || ty === 'diode') {
      const a = netOf(c.id + '.1'), b = netOf(c.id + '.2'); // 1 = anode, 2 = cathode
      if (a < 0 || b < 0) continue;
      vs.push({ id: c.id, plus: a, minus: b, V: ty === 'led' ? Vf_LED : Vf_D, diode: true });
    }
  }

  const m = vs.length;
  const sz = n + m;
  const A = Array.from({ length: sz }, () => new Array(sz).fill(0));
  const z = new Array(sz).fill(0);
  for (const r of res) {
    const a = NI(r.a), b = NI(r.b);
    if (a >= 0) A[a][a] += r.G;
    if (b >= 0) A[b][b] += r.G;
    if (a >= 0 && b >= 0) { A[a][b] -= r.G; A[b][a] -= r.G; }
  }
  vs.forEach((v, k) => {
    const row = n + k, p = NI(v.plus), mn = NI(v.minus);
    if (p >= 0) { A[p][row] += 1; A[row][p] += 1; }
    if (mn >= 0) { A[mn][row] -= 1; A[row][mn] -= 1; }
    z[row] = v.V;
  });

  const x = _gaussJordan(A, z);
  if (!x) {
    issues.push({ level: 'warn', msg: 'singular system (a short across a source, or a floating section)' });
    return { ok: false, issues, nodeVoltages: {}, terminalV: {}, current: {} };
  }

  const netV = (net) => { const ni = NI(net); return ni < 0 ? 0 : x[ni]; };
  const nodeVoltages = {};
  for (let i = 0; i < nNets; i++) nodeVoltages['N' + i] = netV(i);
  const terminalV = {};
  Object.keys(parent).forEach((t) => { terminalV[t] = netV(netOf(t)); });
  const current = {};
  for (const r of res) current[r.id] = (netV(r.a) - netV(r.b)) * r.G;   // .1 -> .2
  vs.forEach((v, k) => { current[v.id] = x[n + k]; });                   // + -> -

  return { ok: true, issues, nodeVoltages, terminalV, current };
}

// ── SPICE export ─────────────────────────────────────────────────────────────
/**
 * Export the circuit as a SPICE netlist (ground = node ``0``). Resistors emit ``R``
 * lines, sources ``V`` lines, and LEDs / diodes a ``D`` device plus a ``.model`` line;
 * the deck ends with ``.op`` and ``.end``.
 *
 * @param {Object[]} components - each ``{ id, type, value }``
 * @param {Object[]} edges - terminal connections, each ``{ from, to }``
 * @param {Object} [opts] - reserved for future options
 * @returns {string} the SPICE netlist text
 */
function toSPICE(components, edges, opts = {}) {
  components = (components || []).filter((c) => c && c.id);
  edges = (edges || []).filter((e) => e && e.from && e.to);
  const SRC = new Set(['battery', 'voltage_source', 'source']);
  const typeById = {};
  components.forEach((c) => { typeById[c.id] = String(c.type || '').toLowerCase(); });
  const { parent, find } = _nets(edges);
  // node numbers, ground net -> 0
  const rootNo = new Map();
  let gndRoot = null;
  for (const c of components) {
    const ty = typeById[c.id];
    if (ty === 'ground' && (c.id + '.gnd') in parent) { gndRoot = find(c.id + '.gnd'); break; }
  }
  if (gndRoot == null)
    for (const c of components)
      if (SRC.has(typeById[c.id]) && (c.id + '.-') in parent) { gndRoot = find(c.id + '.-'); break; }
  if (gndRoot != null) rootNo.set(gndRoot, 0);
  const nodeOf = (term) => {
    if (!(term in parent)) return 0;
    const r = find(term);
    if (!rootNo.has(r)) rootNo.set(r, rootNo.size + (rootNo.has(gndRoot) ? 0 : 1));
    return rootNo.get(r);
  };
  const lines = ['* circuit-draw netlist'];
  const models = new Set();
  for (const c of components) {
    const ty = typeById[c.id];
    if (ty === 'resistor')
      lines.push(`R${c.id} ${nodeOf(c.id + '.1')} ${nodeOf(c.id + '.2')} ${parseValue(c.value) || 0}`);
    else if (SRC.has(ty))
      lines.push(`V${c.id} ${nodeOf(c.id + '.+')} ${nodeOf(c.id + '.-')} DC ${parseValue(c.value) || 0}`);
    else if (ty === 'led' || ty === 'diode') {
      const model = ty === 'led' ? 'LED' : 'DIODE';
      lines.push(`D${c.id} ${nodeOf(c.id + '.1')} ${nodeOf(c.id + '.2')} ${model}`);
      models.add(model);
    }
  }
  models.forEach((m) => lines.push(`.model ${m} D()`));
  lines.push('.op', '.end');
  return lines.join('\n') + '\n';
}

// ── wire → current (for physical current animation, O8) ─────────────────────
/**
 * The current magnitude carried by a drawn wire, read from a :js:func:`solveDC` result.
 * A wire's endpoints name terminals (e.g. ``'R1.2'``); in a series path both endpoint
 * components carry the same current, and at a fan-out node the wire carries the branch
 * (smaller) current — so this returns the smaller of the endpoint components' magnitudes.
 *
 * @param {Array} wire - a wire polyline; its endpoints may be ``'comp.term'`` strings
 * @param {Object} solution - a solveDC() result (uses ``solution.current``)
 * @returns {number|null} current magnitude in amps, or ``null`` if it cannot be determined
 */
function wireCurrent(wire, solution) {
  if (!wire || !wire.length || !solution || !solution.current) return null;
  const ends = [wire[0], wire[wire.length - 1]];
  const mags = [];
  for (const e of ends) {
    if (typeof e === 'string' && e.indexOf('.') > -1) {
      const id = e.slice(0, e.indexOf('.'));
      if (solution.current[id] != null) mags.push(Math.abs(solution.current[id]));
    }
  }
  return mags.length ? Math.min(...mags) : null;
}

// ── exports ──────────────────────────────────────────────────────────────────
if (typeof window !== 'undefined') {
  window.solveDC = solveDC;
  window.toSPICE = toSPICE;
  window.parseValue = parseValue;
  window.wireCurrent = wireCurrent;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { solveDC, toSPICE, parseValue, wireCurrent };
}
