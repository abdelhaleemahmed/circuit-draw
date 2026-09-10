/**
 * test-spice-node.js — cross-check the DC solver against a real SPICE (F1)
 *
 * For each fixture circuit this exports a netlist with toSPICE(), runs it in ngspice
 * (batch mode), parses the operating point, and asserts it agrees with solveDC(): the same
 * set of node voltages and the same supply current, within tolerance.
 *
 * ngspice is OPTIONAL. The test looks for it via the NGSPICE env var (a full path to the
 * executable) or on PATH (`ngspice` / `ngspice_con`). If it is not found the test SKIPS
 * with exit code 0 — so a machine without ngspice stays green.
 *
 *   NGSPICE=/path/to/ngspice_con.exe node test/test-spice-node.js
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { solveDC, toSPICE } = require('../js/circuit-solve.js');

function findNgspice() {
  if (process.env.NGSPICE && fs.existsSync(process.env.NGSPICE)) return process.env.NGSPICE;
  for (const name of ['ngspice_con', 'ngspice', 'ngspice_con.exe', 'ngspice.exe']) {
    try { execFileSync(name, ['-v'], { stdio: 'ignore', timeout: 10000 }); return name; }
    catch (e) { /* not this one */ }
  }
  return null;
}

const NG = findNgspice();
if (!NG) {
  console.log('\x1b[33mSKIP\x1b[0m test-spice-node: ngspice not found ' +
    '(set NGSPICE=/path/to/ngspice_con or put ngspice on PATH to enable the SPICE cross-check).');
  process.exit(0);
}

// Run a netlist in ngspice, return { nodes: number[], branch: number } from `print all`.
function runSpice(deck) {
  const file = path.join(os.tmpdir(), 'cdraw_spice_' + Date.now() + '.cir');
  // Replace the trailing `.op` / `.end` with a control block that prints everything.
  const withCtl = deck.replace(/\.op\s*\n\.end\s*\n?$/, '.control\nop\nprint all\n.endc\n.end\n');
  fs.writeFileSync(file, withCtl);
  let out;
  try { out = execFileSync(NG, ['-b', file], { encoding: 'utf8', timeout: 30000 }); }
  finally { try { fs.unlinkSync(file); } catch (e) { /* ignore */ } }
  const nodes = [];
  const branches = {};
  out.split(/\r?\n/).forEach((line) => {
    let m = line.match(/^v\((\d+)\)\s*=\s*([-\d.eE+]+)/i);
    if (m) { nodes.push(parseFloat(m[2])); return; }
    m = line.match(/^(\w+)#branch\s*=\s*([-\d.eE+]+)/i);
    if (m) branches[m[1].toLowerCase()] = parseFloat(m[2]);
  });
  return { nodes, branches };
}

let passed = 0, failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  \x1b[32m✓\x1b[0m ' + msg); }
  else { failed++; console.log('  \x1b[31m✗ ' + msg + '\x1b[0m'); }
}
const close = (a, b, atol, rtol) => Math.abs(a - b) <= atol + rtol * Math.abs(b);

// Fixtures: name, components, edges, the source id, and a tolerance profile.
const FIX = [
  { name: '9V divider 1k/2k', tol: [1e-4, 1e-5], src: 'bat',
    c: [{ id: 'bat', type: 'battery', value: '9V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'R2', type: 'resistor', value: '2k' }],
    e: [['bat.+', 'R1.1'], ['R1.2', 'R2.1'], ['R2.2', 'bat.-']] },
  { name: '12V series 100/220/470', tol: [1e-4, 1e-5], src: 'bat',
    c: [{ id: 'bat', type: 'battery', value: '12V' }, { id: 'R1', type: 'resistor', value: '100' }, { id: 'R2', type: 'resistor', value: '220' }, { id: 'R3', type: 'resistor', value: '470' }],
    e: [['bat.+', 'R1.1'], ['R1.2', 'R2.1'], ['R2.2', 'R3.1'], ['R3.2', 'bat.-']] },
  { name: '9V parallel 100||200', tol: [1e-4, 1e-5], src: 'bat',
    c: [{ id: 'bat', type: 'battery', value: '9V' }, { id: 'R1', type: 'resistor', value: '100' }, { id: 'R2', type: 'resistor', value: '200' }],
    e: [['bat.+', 'R1.1'], ['bat.+', 'R2.1'], ['R1.2', 'bat.-'], ['R2.2', 'bat.-']] },
  { name: 'LED + 330 (nonlinear)', tol: [2e-3, 5e-3], src: 'bat',
    c: [{ id: 'bat', type: 'battery', value: '9V' }, { id: 'R1', type: 'resistor', value: '330' }, { id: 'D1', type: 'led' }],
    e: [['bat.+', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'bat.-']] },
  { name: 'diode + 1k (nonlinear)', tol: [2e-3, 5e-3], src: 'bat',
    c: [{ id: 'bat', type: 'battery', value: '5V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'D1', type: 'diode' }],
    e: [['bat.+', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'bat.-']] },
  { name: 'two parallel LED branches', tol: [3e-3, 6e-3], src: 'bat',
    c: [{ id: 'bat', type: 'battery', value: '9V' }, { id: 'R1', type: 'resistor', value: '330' }, { id: 'D1', type: 'led' }, { id: 'R2', type: 'resistor', value: '1k' }, { id: 'D2', type: 'led' }],
    e: [['bat.+', 'R1.1'], ['R1.1', 'R2.1'], ['bat.-', 'D1.2'], ['D1.2', 'D2.2'], ['R1.2', 'D1.1'], ['R2.2', 'D2.1']] },
  { name: 'NPN common-emitter', tol: [3e-3, 6e-3], src: 'Vcc',
    c: [{ id: 'Vcc', type: 'battery', value: '5V' }, { id: 'Rb', type: 'resistor', value: '100k' }, { id: 'Rc', type: 'resistor', value: '470' }, { id: 'Q1', type: 'npn' }],
    e: [['Vcc.+', 'Rb.1'], ['Vcc.+', 'Rc.1'], ['Rb.2', 'Q1.B'], ['Rc.2', 'Q1.C'], ['Q1.E', 'Vcc.-']] },
  { name: 'PNP common-emitter', tol: [3e-3, 6e-3], src: 'Vcc',
    c: [{ id: 'Vcc', type: 'battery', value: '5V' }, { id: 'Q1', type: 'pnp' }, { id: 'Rb', type: 'resistor', value: '100k' }, { id: 'Rc', type: 'resistor', value: '470' }],
    e: [['Vcc.+', 'Q1.E'], ['Q1.B', 'Rb.1'], ['Rb.2', 'Vcc.-'], ['Q1.C', 'Rc.1'], ['Rc.2', 'Vcc.-']] },
  { name: 'NMOS common-source', tol: [1e-3, 2e-3], src: 'Vdd',
    c: [{ id: 'Vdd', type: 'battery', value: '5V' }, { id: 'Vg', type: 'battery', value: '3V' }, { id: 'Rd', type: 'resistor', value: '1k' }, { id: 'M1', type: 'nmos' }],
    e: [['Vdd.+', 'Rd.1'], ['Rd.2', 'M1.D'], ['M1.S', 'Vdd.-'], ['Vg.+', 'M1.G'], ['Vg.-', 'Vdd.-']] },
  { name: 'PMOS common-source', tol: [1e-3, 2e-3], src: 'Vdd',
    c: [{ id: 'Vdd', type: 'battery', value: '5V' }, { id: 'Vg', type: 'battery', value: '2V' }, { id: 'Rd', type: 'resistor', value: '1k' }, { id: 'M1', type: 'pmos' }],
    e: [['Vdd.+', 'M1.S'], ['Vg.+', 'M1.G'], ['Vg.-', 'Vdd.-'], ['M1.D', 'Rd.1'], ['Rd.2', 'Vdd.-']] },
];

console.log(`\nSPICE cross-check via: ${NG}\n`);
for (const f of FIX) {
  console.log('\x1b[36m' + f.name + '\x1b[0m');
  const edges = f.e.map(([from, to]) => ({ from, to }));
  const sol = solveDC(f.c, edges, {});
  if (!sol.ok) { assert(false, 'solveDC converges'); continue; }
  const deck = toSPICE(f.c, edges, {});
  let spice;
  try { spice = runSpice(deck); } catch (e) { assert(false, 'ngspice ran (' + e.message.split('\n')[0] + ')'); continue; }

  const [atol, rtol] = f.tol;

  // Node voltages: compare the sorted multisets (drop one ground 0 from the solver side).
  const drawV = Object.values(sol.nodeVoltages).slice().sort((a, b) => a - b);
  const gi = drawV.findIndex((v) => Math.abs(v) < 1e-9);
  if (gi >= 0) drawV.splice(gi, 1);
  const spiceV = spice.nodes.slice().sort((a, b) => a - b);
  let vOk = drawV.length === spiceV.length;
  for (let i = 0; i < drawV.length && vOk; i++) if (!close(drawV[i], spiceV[i], atol, rtol)) vOk = false;
  assert(vOk, `node voltages match ngspice  [draw ${drawV.map((v) => v.toFixed(3))}] vs [spice ${spiceV.map((v) => v.toFixed(3))}]`);

  // Supply current magnitude (match the specific source's branch, not any #branch).
  const iDraw = Math.abs(sol.current[f.src]);
  const sb = spice.branches['v' + f.src.toLowerCase()];
  const iSpice = Math.abs(sb == null ? NaN : sb);
  assert(close(iDraw, iSpice, atol, rtol), `supply current matches  ${(iDraw * 1000).toFixed(3)} mA vs ${(iSpice * 1000).toFixed(3)} mA`);
}

// ── Transient cross-check: the .tran deck vs solveTransient ──────────────────
const { solveTransient } = require('../js/circuit-solve.js');
function runSpiceTran(deck, node) {
  const ctl = deck.replace(/^\.tran (.+)$/m, `.control\ntran $1\nprint v(${node})\n.endc`);
  const file = path.join(os.tmpdir(), 'cdraw_tran_' + Date.now() + '.cir');
  fs.writeFileSync(file, ctl);
  let out;
  try { out = execFileSync(NG, ['-b', file], { encoding: 'utf8', timeout: 30000 }); }
  finally { try { fs.unlinkSync(file); } catch (e) { /* ignore */ } }
  const s = [];
  out.split(/\r?\n/).forEach((line) => { const m = line.match(/^\d+\s+([-\d.eE+]+)\s+([-\d.eE+]+)/); if (m) s.push({ t: +m[1], v: +m[2] }); });
  return s;
}
const interp = (s, t) => {
  for (let i = 1; i < s.length; i++) if (s[i].t >= t) { const a = s[i - 1], b = s[i]; return a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t || 1); }
  return s.length ? s[s.length - 1].v : NaN;
};

const TRAN = [
  { name: 'RC charging (V at cap)', node: 2, term: 'C1.1', at: [0.05, 0.15, 0.35],
    c: [{ id: 'V1', type: 'battery', value: '5V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'C1', type: 'capacitor', value: '100uF' }],
    e: [['V1.+', 'R1.1'], ['R1.2', 'C1.1'], ['C1.2', 'V1.-']], tstop: 0.5 },
  { name: 'RL step (V at inductor)', node: 2, term: 'L1.1', at: [1e-3, 3e-3],
    c: [{ id: 'V1', type: 'battery', value: '5V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'L1', type: 'inductor', value: '1H' }],
    e: [['V1.+', 'R1.1'], ['R1.2', 'L1.1'], ['L1.2', 'V1.-']], tstop: 6e-3 },
];
console.log('\n\x1b[36mtransient (.tran) cross-check\x1b[0m');
for (const f of TRAN) {
  const edges = f.e.map(([from, to]) => ({ from, to }));
  const tstep = f.tstop / 400;
  const draw = solveTransient(f.c, edges, { tstop: f.tstop, tstep }, {});
  const deck = toSPICE(f.c, edges, { tran: { tstop: f.tstop, tstep } });
  let spice; try { spice = runSpiceTran(deck, f.node); } catch (e) { assert(false, f.name + ': ngspice tran ran'); continue; }
  const drawAt = (t) => draw.terminalV[f.term][draw.t.findIndex((x) => x >= t - 1e-12)];
  let okAll = spice.length > 10;
  const rows = f.at.map((t) => { const d = drawAt(t), sp = interp(spice, t); if (!close(d, sp, 0.05, 0.03)) okAll = false; return `${(t).toExponential(1)}s: draw ${d.toFixed(3)} / spice ${sp.toFixed(3)}`; });
  assert(okAll, `${f.name} matches ngspice waveform  [${rows.join(' · ')}]`);
}

console.log('\n' + '═'.repeat(55));
if (failed === 0) console.log('\x1b[32m  ALL ' + passed + ' SPICE CHECKS PASSED\x1b[0m');
else { console.log('\x1b[31m  ' + failed + ' FAILED, ' + passed + ' passed\x1b[0m'); process.exit(1); }
