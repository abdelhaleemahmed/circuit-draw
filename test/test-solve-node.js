/**
 * test-solve-node.js — DC solver + SPICE export (O7)
 * Verifies solveDC() against hand-computed operating points and toSPICE() output.
 * Run: node test/test-solve-node.js
 */
'use strict';
const { solveDC, toSPICE, parseValue, wireCurrent, sweepDC, solveTransient } = require('../js/circuit-solve.js');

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

  const npn = toSPICE([{ id: 'Vcc', type: 'battery', value: '5V' }, { id: 'Rb', type: 'resistor', value: '100k' },
                       { id: 'Rc', type: 'resistor', value: '470' }, { id: 'Q1', type: 'npn' }],
                      [{ from: 'Vcc.+', to: 'Rb.1' }, { from: 'Vcc.+', to: 'Rc.1' },
                       { from: 'Rb.2', to: 'Q1.B' }, { from: 'Rc.2', to: 'Q1.C' }, { from: 'Q1.E', to: 'Vcc.-' }]);
  assert(/QQ1 \d+ \d+ \d+ QNPN/.test(npn), 'NPN emits a Q device (C B E) referencing its model');
  assert(/\.model QNPN NPN\(IS=[0-9.]+e[+-]\d+ BF=100 BR=1\)/.test(npn), 'the .model NPN line carries IS/BF/BR');

  const mos = toSPICE([{ id: 'Vdd', type: 'battery', value: '5V' }, { id: 'Vg', type: 'battery', value: '3V' },
                       { id: 'Rd', type: 'resistor', value: '1k' }, { id: 'M1', type: 'nmos' }],
                      [{ from: 'Vdd.+', to: 'Rd.1' }, { from: 'Rd.2', to: 'M1.D' }, { from: 'M1.S', to: 'Vdd.-' },
                       { from: 'Vg.+', to: 'M1.G' }, { from: 'Vg.-', to: 'Vdd.-' }]);
  assert(/MM1 \d+ \d+ \d+ \d+ MNMOS/.test(mos), 'NMOS emits an M device (D G S B, bulk→source)');
  assert(/\.model MNMOS NMOS\(VTO=2 KP=0\.005 LAMBDA=0\)/.test(mos), 'the .model NMOS line carries VTO/KP/LAMBDA');

  const rctran = toSPICE([{ id: 'V1', type: 'battery', value: '5V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'C1', type: 'capacitor', value: '100uF' }],
                         [{ from: 'V1.+', to: 'R1.1' }, { from: 'R1.2', to: 'C1.1' }, { from: 'C1.2', to: 'V1.-' }],
                         { tran: { tstop: 0.5, tstep: 0.005 } });
  assert(/CC1 \d+ \d+ [0-9.e-]+ IC=0/.test(rctran), 'tran export emits the capacitor with an IC');
  assert(/\.tran 0\.005 0\.5 UIC/.test(rctran) && !/\.op/.test(rctran), 'tran export ends with .tran … UIC (not .op)');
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
section('solveDC — BJT (Ebers–Moll) bias points (F2)');
{
  // NPN common-emitter: Vcc=5, Rb=100k (Vcc→B), Rc=470 (Vcc→C), E→gnd
  const c = [{ id: 'Vcc', type: 'battery', value: '5V' }, { id: 'Rb', type: 'resistor', value: '100k' },
             { id: 'Rc', type: 'resistor', value: '470' }, { id: 'Q1', type: 'npn' }];
  const e = [{ from: 'Vcc.+', to: 'Rb.1' }, { from: 'Vcc.+', to: 'Rc.1' },
             { from: 'Rb.2', to: 'Q1.B' }, { from: 'Rc.2', to: 'Q1.C' }, { from: 'Q1.E', to: 'Vcc.-' }];
  const r = solveDC(c, e, {});
  assert(r.ok, 'NPN bias converges');
  const Vbe = r.terminalV['Q1.B'] - r.terminalV['Q1.E'];
  const Vce = r.terminalV['Q1.C'] - r.terminalV['Q1.E'];
  assert(near(Vbe, 0.69, 0.05), 'NPN Vbe ≈ 0.7 V');
  assert(Vce > 0.3 && Vce < 4.9, 'NPN is in the active region (0 < Vce < Vcc)');
  assert(near(r.current.Q1 / r.current.Rb, 100, 2), 'Ic/Ib ≈ βF (100)');
  assert(near(r.current.Q1, r.current.Rc, 1e-4), 'collector current flows through Rc');

  // βF option lowers the collector current
  const r50 = solveDC(c, e, { bjtBf: 50 });
  assert(near(r50.current.Q1 / r50.current.Rb, 50, 1), 'bjtBf option is honoured (β = 50)');

  // Saturation: a much smaller Rb drives more base current than Rc can support → low Vce
  const sat = solveDC([{ id: 'Vcc', type: 'battery', value: '5V' }, { id: 'Rb', type: 'resistor', value: '4.7k' },
                       { id: 'Rc', type: 'resistor', value: '470' }, { id: 'Q1', type: 'npn' }], e);
  const VceSat = sat.terminalV['Q1.C'] - sat.terminalV['Q1.E'];
  assert(sat.ok && VceSat < 0.5, 'heavy base drive saturates the transistor (Vce small)');

  // PNP common-emitter mirror: E→Vcc, Rb: B→gnd, Rc: C→gnd
  const pc = [{ id: 'Vcc', type: 'battery', value: '5V' }, { id: 'Q1', type: 'pnp' },
              { id: 'Rb', type: 'resistor', value: '100k' }, { id: 'Rc', type: 'resistor', value: '470' }];
  const pe = [{ from: 'Vcc.+', to: 'Q1.E' }, { from: 'Q1.B', to: 'Rb.1' }, { from: 'Rb.2', to: 'Vcc.-' },
              { from: 'Q1.C', to: 'Rc.1' }, { from: 'Rc.2', to: 'Vcc.-' }];
  const p = solveDC(pc, pe, {});
  assert(p.ok, 'PNP bias converges');
  assert(near(p.terminalV['Q1.E'] - p.terminalV['Q1.B'], 0.69, 0.05), 'PNP Veb ≈ 0.7 V');
  assert(near(Math.abs(p.current.Q1) / Math.abs(p.current.Rb), 100, 2), 'PNP |Ic/Ib| ≈ βF');
}

// ─────────────────────────────────────────────────────────────────────
section('solveDC — MOSFET (level-1) bias points (F2 / MOSFET)');
{
  // NMOS common-source: Vdd=5, Rd=1k, gate=3V, source→gnd. Vth=2, K=5e-3
  const c = [{ id: 'Vdd', type: 'battery', value: '5V' }, { id: 'Vg', type: 'battery', value: '3V' },
             { id: 'Rd', type: 'resistor', value: '1k' }, { id: 'M1', type: 'nmos' }];
  const e = [{ from: 'Vdd.+', to: 'Rd.1' }, { from: 'Rd.2', to: 'M1.D' }, { from: 'M1.S', to: 'Vdd.-' },
             { from: 'Vg.+', to: 'M1.G' }, { from: 'Vg.-', to: 'Vdd.-' }];
  const r = solveDC(c, e, {});
  assert(r.ok, 'NMOS bias converges');
  assert(near(r.current.M1, 2.5e-3, 1e-4), 'Id = (K/2)(Vgs−Vth)² = 2.5 mA in saturation');
  assert(near(r.current.M1, r.current.Rd, 1e-6), 'drain current flows through Rd');
  assert((r.terminalV['M1.D'] - r.terminalV['M1.S']) > (3 - 2), 'operating in saturation (Vds > Vgs−Vth)');

  const off = solveDC([{ id: 'Vdd', type: 'battery', value: '5V' }, { id: 'Vg', type: 'battery', value: '1V' },
                       { id: 'Rd', type: 'resistor', value: '1k' }, { id: 'M1', type: 'nmos' }], e);
  assert(near(off.current.M1, 0, 1e-6), 'gate below threshold → cut off (Id ≈ 0)');

  const lowVth = solveDC(c, e, { mosVth: 1.5 });
  assert(lowVth.current.M1 > r.current.M1, 'a lower Vth conducts more (mosVth option)');

  // PMOS mirror: source→Vdd, gate=2V (Vsg=3), drain→Rd→gnd
  const pc = [{ id: 'Vdd', type: 'battery', value: '5V' }, { id: 'Vg', type: 'battery', value: '2V' },
              { id: 'Rd', type: 'resistor', value: '1k' }, { id: 'M1', type: 'pmos' }];
  const pe = [{ from: 'Vdd.+', to: 'M1.S' }, { from: 'Vg.+', to: 'M1.G' }, { from: 'Vg.-', to: 'Vdd.-' },
              { from: 'M1.D', to: 'Rd.1' }, { from: 'Rd.2', to: 'Vdd.-' }];
  const p = solveDC(pc, pe, {});
  assert(p.ok && near(Math.abs(p.current.M1), 2.5e-3, 1e-4), 'PMOS mirror biases to 2.5 mA');
}

// ─────────────────────────────────────────────────────────────────────
section('solveDC — opts.fixed (pin a node, e.g. an Arduino output HIGH)');
{
  // Arduino pin drives a transistor switch: fixing the pin at 5 V turns Q1 on.
  const c = [{ id: 'ARD', type: 'arduino' }, { id: 'bat', type: 'battery', value: '9V' }, { id: 'R1', type: 'resistor', value: '390' },
             { id: 'D1', type: 'led' }, { id: 'Q1', type: 'npn' }, { id: 'RB', type: 'resistor', value: '1k' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'D1.1' }, { from: 'D1.2', to: 'Q1.C' }, { from: 'Q1.E', to: 'bat.-' },
             { from: 'ARD.D7', to: 'RB.1' }, { from: 'RB.2', to: 'Q1.B' }];
  const on = solveDC(c, e, { fixed: { 'ARD.D7': 5 } });
  assert(on.ok, 'fixing the pin makes the circuit solvable');
  assert(near(on.terminalV['ARD.D7'], 5, 1e-6), 'the fixed terminal sits at the set voltage');
  assert(on.current.D1 > 5e-3, 'pin HIGH → transistor on → the LED conducts');
  assert((on.terminalV['Q1.C'] - on.terminalV['Q1.E']) < 0.5, 'the transistor saturates (small Vce)');
  const off = solveDC(c, e, {});
  assert(!off.ok || Math.abs(off.current.D1 || 0) < 1e-4, 'pin floating → LED off');
}

// ─────────────────────────────────────────────────────────────────────
section('sweepDC — parameter sweep (F3)');
{
  const c = [{ id: 'bat', type: 'battery', value: '9V' }, { id: 'R1', type: 'resistor', value: '330' }, { id: 'D1', type: 'led' }];
  const e = [{ from: 'bat.+', to: 'R1.1' }, { from: 'R1.2', to: 'D1.1' }, { from: 'D1.2', to: 'bat.-' }];
  const pts = sweepDC(c, e, { id: 'R1', from: 1000, to: 100, steps: 6 }, {});
  assert(pts.length === 7, 'steps:6 → 7 points (endpoints inclusive)');
  assert(pts[0].value === 1000 && pts[6].value === 100, 'hits the endpoints exactly');
  let mono = true;
  for (let i = 1; i < pts.length; i++) if (pts[i].solution.current.R1 < pts[i - 1].solution.current.R1 - 1e-9) mono = false;
  assert(mono, 'LED current rises monotonically as R falls');
  assert(pts.every((p) => p.solution.ok), 'every step solves');
  const v = sweepDC(c, e, { id: 'bat', from: 3, to: 9, steps: 6 }, {});
  assert(v[6].solution.current.R1 > v[0].solution.current.R1, 'sweeping the supply up raises the current');
  assert(sweepDC(c, e, { id: 'R1', from: 500, to: 500, steps: 3 }, {}).length === 4, 'a zero-width sweep still returns steps+1 points');
}

// ─────────────────────────────────────────────────────────────────────
section('solveTransient — time domain (F4)');
{
  // RC: Vs=5, R=1k, C=100µF → τ=RC=0.1s; V_c(t) = 5(1 − e^(−t/τ))
  const rc = solveTransient(
    [{ id: 'V1', type: 'battery', value: '5V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'C1', type: 'capacitor', value: '100uF' }],
    [{ from: 'V1.+', to: 'R1.1' }, { from: 'R1.2', to: 'C1.1' }, { from: 'C1.2', to: 'V1.-' }],
    { tstop: 0.6, tstep: 5e-4 });
  assert(rc.ok && rc.t.length > 100, 'RC transient runs');
  assert(near(rc.terminalV['C1.1'][0], 0, 1e-6), 'capacitor starts at 0 V (zero state)');
  const tau = 0.1, at = (tt) => rc.terminalV['C1.1'][rc.t.findIndex((x) => x >= tt - 1e-9)];
  assert(near(at(tau), 5 * (1 - Math.exp(-1)), 0.02), 'V_c at one τ ≈ 63 % of Vs (matches the analytic curve)');
  assert(near(rc.terminalV['C1.1'][rc.t.length - 1], 5, 0.05), 'V_c settles to the supply');
  let mono = true;
  for (let i = 1; i < rc.t.length; i++) if (rc.terminalV['C1.1'][i] < rc.terminalV['C1.1'][i - 1] - 1e-9) mono = false;
  assert(mono, 'the charging curve is monotonic');

  // RL: Vs=5, R=1k, L=1H → τ=L/R=1ms; I_L settles at Vs/R = 5 mA
  const rl = solveTransient(
    [{ id: 'V1', type: 'battery', value: '5V' }, { id: 'R1', type: 'resistor', value: '1k' }, { id: 'L1', type: 'inductor', value: '1H' }],
    [{ from: 'V1.+', to: 'R1.1' }, { from: 'R1.2', to: 'L1.1' }, { from: 'L1.2', to: 'V1.-' }],
    { tstop: 6e-3, tstep: 2e-5 });
  assert(near(rl.current['L1'][0], 0, 1e-9), 'inductor current starts at 0 A');
  assert(near(rl.current['L1'][rl.t.length - 1], 5e-3, 2e-4), 'I_L settles at Vs/R (5 mA)');

  assert(!solveTransient([{ id: 'R1', type: 'resistor', value: '1k' }], [{ from: 'R1.1', to: 'R1.2' }], { tstop: 1e-3 }).ok,
    'no ground reference -> ok:false');
}

// ─────────────────────────────────────────────────────────────────────
console.log('\n' + '═'.repeat(55));
if (failed === 0) console.log('\x1b[32m  ALL ' + passed + ' TESTS PASSED\x1b[0m');
else { console.log('\x1b[31m  ' + failed + ' FAILED, ' + passed + ' passed\x1b[0m'); process.exit(1); }
