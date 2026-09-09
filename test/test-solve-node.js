/**
 * test-solve-node.js — DC solver + SPICE export (O7)
 * Verifies solveDC() against hand-computed operating points and toSPICE() output.
 * Run: node test/test-solve-node.js
 */
'use strict';
const { solveDC, toSPICE, parseValue, wireCurrent } = require('../js/circuit-solve.js');

let passed = 0, failed = 0;
function section(name) { console.log('\n\x1b[36m' + name + '\x1b[0m'); }
function assert(cond, msg) {
  if (cond) { passed++; console.log('  \x1b[32m✓\x1b[0m ' + msg); }
  else { failed++; console.log('  \x1b[31m✗ ' + msg + '\x1b[0m'); }
}
const near = (a, b, t) => Math.abs(a - b) <= (t == null ? 1e-9 : t);

// ─────────────────────────────────────────────────────────────────────
section('parseValue — SI prefixes and units');
assert(parseValue('330Ω') === 330, "330Ω -> 330");
assert(parseValue('1kΩ') === 1000, "1kΩ -> 1000");
assert(parseValue('2.2kΩ') === 2200, "2.2kΩ -> 2200");
assert(parseValue('1MΩ') === 1e6, "1MΩ -> 1e6 (mega, not milli)");
assert(parseValue('9V') === 9, "9V -> 9");
assert(parseValue(470) === 470, "bare number passes through");
assert(Number.isNaN(parseValue('')) && Number.isNaN(parseValue(null)), "empty/null -> NaN");

// ─────────────────────────────────────────────────────────────────────
section('solveDC — series 9V across 100Ω (I = 90 mA)');
{
  const c = [{ id: 'bat', type: 'battery', value: '9V' }, { id: 'R1', type: 'resistor', value: '100' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'bat.-' }];
  const r = solveDC(c, e);
  assert(r.ok, 'solves');
  assert(near(r.terminalV['bat.+'], 9), 'V(bat.+) = 9 (battery- is the 0V reference)');
  assert(near(r.terminalV['bat.-'], 0), 'V(bat.-) = 0');
  assert(near(r.current.R1, 0.09), 'I(R1) = 90 mA');
}

// ─────────────────────────────────────────────────────────────────────
section('solveDC — voltage divider 9V, 100Ω/100Ω (mid = 4.5V)');
{
  const c = [{ id: 'bat', type: 'battery', value: '9V' },
             { id: 'R1', type: 'resistor', value: '100' }, { id: 'R2', type: 'resistor', value: '100' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'R2.1' }, { from: 'R2.2', to: 'bat.-' }];
  const r = solveDC(c, e);
  assert(near(r.terminalV['R1.2'], 4.5), 'mid node = 4.5V');
  assert(near(r.current.R1, 0.045) && near(r.current.R2, 0.045), 'I = 45 mA through both');
}

// ─────────────────────────────────────────────────────────────────────
section('solveDC — unequal divider 12V, 1k/2k (mid = 8V)');
{
  const c = [{ id: 'bat', type: 'battery', value: '12V' },
             { id: 'R1', type: 'resistor', value: '1k' }, { id: 'R2', type: 'resistor', value: '2k' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'R2.1' }, { from: 'R2.2', to: 'bat.-' }];
  const r = solveDC(c, e);
  assert(near(r.terminalV['R1.2'], 8), 'mid node = 12·2k/3k = 8V');
  assert(near(r.current.R1, 0.004), 'I = 4 mA');
}

// ─────────────────────────────────────────────────────────────────────
section('solveDC — parallel 9V, 100Ω || 100Ω (total 180 mA)');
{
  const c = [{ id: 'bat', type: 'battery', value: '9V' },
             { id: 'R1', type: 'resistor', value: '100' }, { id: 'R2', type: 'resistor', value: '100' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'bat.+', to: 'R2.1' },
             { from: 'R1.2', to: 'bat.-' }, { from: 'R2.2', to: 'bat.-' }];
  const r = solveDC(c, e);
  assert(near(r.current.R1, 0.09) && near(r.current.R2, 0.09), 'each branch = 90 mA');
  assert(near(Math.abs(r.current.bat), 0.18), 'battery supplies 180 mA');
}

// ─────────────────────────────────────────────────────────────────────
section('solveDC — LED + series resistor (nonlinear Shockley model)');
{
  const c = [{ id: 'bat', type: 'battery', value: '9V' },
             { id: 'R1', type: 'resistor', value: '330' }, { id: 'D1', type: 'led' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'D1.1' }, { from: 'D1.2', to: 'bat.-' }];
  const r = solveDC(c, e);              // LED pinned to ~2.0 V near 20 mA
  assert(r.ok, 'the nonlinear solve converges');
  assert(near(r.current.R1, 0.0212, 5e-4), 'I ≈ 21 mA (Vf ≈ 2 V near the pin current)');
  assert(near(r.terminalV['D1.1'] - r.terminalV['D1.2'], 2.0, 0.05), 'LED forward drop ≈ 2 V');

  // The forward drop tracks the I–V curve: more current -> higher Vf, less -> lower.
  const hi = solveDC(c, [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'D1.1' }, { from: 'D1.2', to: 'bat.-' }],
                     { });
  const loI = solveDC([{ id: 'bat', type: 'battery', value: '3V' },
                       { id: 'R1', type: 'resistor', value: '100' }, { id: 'D1', type: 'led' }], e);
  const hiI = solveDC([{ id: 'bat', type: 'battery', value: '5V' },
                       { id: 'R1', type: 'resistor', value: '100' }, { id: 'D1', type: 'led' }], e);
  const vfLo = loI.terminalV['D1.1'] - loI.terminalV['D1.2'];
  const vfHi = hiI.terminalV['D1.1'] - hiI.terminalV['D1.2'];
  assert(hiI.current.R1 > loI.current.R1 && vfHi > vfLo, 'forward voltage rises with current (a real curve, not a fixed drop)');

  // A reverse-biased LED blocks — the fixed-Vf model could not do this.
  const rev = solveDC(c, [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'D1.2' }, { from: 'D1.1', to: 'bat.-' }]);
  assert(rev.ok && Math.abs(rev.current.R1) < 1e-4, 'reverse-biased LED blocks (≈ 0 mA)');

  const r2 = solveDC(c, e, { ledVf: 1.8 });
  assert(near(r2.current.R1, (9 - 1.8) / 330, 2e-3), 'ledVf pins the drop lower -> more current');

  const d = solveDC([{ id: 'bat', type: 'battery', value: '5V' },
                     { id: 'R1', type: 'resistor', value: '1k' }, { id: 'D1', type: 'diode' }], e);
  assert(near(d.terminalV['D1.1'] - d.terminalV['D1.2'], 0.67, 0.06), 'a plain diode drops ≈ 0.6–0.7 V');
}

// ─────────────────────────────────────────────────────────────────────
section('solveDC — guards');
{
  const noGnd = solveDC([{ id: 'R1', type: 'resistor', value: '100' }],
                        [{ from: 'R1.1', to: 'R1.2' }]);
  assert(!noGnd.ok && noGnd.issues.some(i => /ground/.test(i.msg)), 'no reference -> ok:false + a ground issue');

  const r = solveDC([{ id: 'bat', type: 'battery', value: '9V' },
                     { id: 'R1', type: 'resistor', value: '100' }, { id: 'R2', type: 'resistor', value: '100' }],
                    [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'bat.-' },
                     { from: 'R2.1', to: 'R1.1' }]);            // valid loop + R2.2 left floating
  assert(r.issues.some(i => /R2.*unconnected/.test(i.msg)), 'a dangling terminal is reported');
}

// ─────────────────────────────────────────────────────────────────────
section('toSPICE — netlist text');
{
  const c = [{ id: 'bat', type: 'battery', value: '9V' },
             { id: 'R1', type: 'resistor', value: '1k' }, { id: 'R2', type: 'resistor', value: '2k' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'R2.1' }, { from: 'R2.2', to: 'bat.-' }];
  const spice = toSPICE(c, e);
  assert(/Vbat 1 0 DC 9/.test(spice), 'battery: Vbat 1 0 DC 9 (its − is node 0)');
  assert(/RR1 1 2 1000/.test(spice), 'R1 between nodes 1 and 2, 1000Ω');
  assert(/RR2 2 0 2000/.test(spice), 'R2 between node 2 and ground, 2000Ω');
  assert(/\.op/.test(spice) && /\.end/.test(spice), 'has .op and .end');

  const led = toSPICE([{ id: 'bat', type: 'battery', value: '9V' },
                       { id: 'R1', type: 'resistor', value: '330' }, { id: 'D1', type: 'led' }],
                      [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'D1.1' }, { from: 'D1.2', to: 'bat.-' }]);
  assert(/DD1 \d+ \d+ LED/.test(led), 'LED emits a D device');
  assert(/\.model LED D\(IS=[0-9.]+e[+-]\d+ N=2\)/.test(led), 'the .model line carries IS and N so a real SPICE matches');
  assert(/\.options TEMP=26\.85/.test(led), 'temperature pinned to 300 K (Vt = 0.02585)');
}

// ─────────────────────────────────────────────────────────────────────
section('wireCurrent — per-wire current for flow animation (O8)');
{
  // parallel: bat.+ fans out to R1 (90 mA) and R2 (45 mA); bat carries 135 mA
  const c = [{ id: 'bat', type: 'battery', value: '9V' },
             { id: 'R1', type: 'resistor', value: '100' }, { id: 'R2', type: 'resistor', value: '200' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'bat.+', to: 'R2.1' },
             { from: 'R1.2', to: 'bat.-' }, { from: 'R2.2', to: 'bat.-' }];
  const s = solveDC(c, e);
  assert(near(wireCurrent(['bat.+', 'R1.1'], s), 0.09), 'fan-out wire carries the branch (min) current, not the total');
  assert(near(wireCurrent(['bat.+', 'R2.1'], s), 0.045), 'the other branch carries its own current');
  assert(near(wireCurrent(['R1.2', 'bat.-'], s), 0.09), 'series wire = shared current');
  assert(wireCurrent([{ x: 1, y: 1 }, { x: 2, y: 2 }], s) === null, 'a pixel-only wire is unknown -> null');
  assert(wireCurrent(['Zz.1', 'Q9.2'], s) === null, 'unknown components -> null');
  assert(wireCurrent(['R1.1'], null) === null && wireCurrent(null, s) === null, 'missing args -> null');
}

// ─────────────────────────────────────────────────────────────────────
console.log('\n' + '═'.repeat(55));
if (failed === 0) console.log('\x1b[32m  ALL ' + passed + ' TESTS PASSED\x1b[0m');
else { console.log('\x1b[31m  ' + failed + ' FAILED, ' + passed + ' passed\x1b[0m'); process.exit(1); }
