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
// Diode voltage limiting (SPICE pnjlim): damp the Newton step across a junction so the
// exponential can't overshoot and blow up, which keeps the iteration stable.
function _pnjlim(vnew, vold, nVt, vcrit) {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * nVt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / nVt;
      return arg > 0 ? vold + nVt * Math.log(arg) : vcrit;
    }
    return vnew > 0 ? nVt * Math.log(vnew / nVt) : vnew;
  }
  return vnew;
}

/**
 * Solve the DC operating point of a circuit by Modified Nodal Analysis — node voltages
 * and branch currents for resistor networks, batteries / voltage sources, a **nonlinear**
 * exponential (Shockley) model for LEDs and diodes, an **Ebers–Moll** model for BJTs
 * (``npn`` / ``pnp``, ``.B`` / ``.C`` / ``.E``) and a **level-1** model for MOSFETs
 * (``nmos`` / ``pmos``, ``.D`` / ``.G`` / ``.S``) — all solved by Newton–Raphson, so a
 * diode's forward voltage rides its real I–V curve and a transistor solves to a real bias
 * point. The ground reference (0 V) is a ``ground`` component's net, else the first source's
 * ``.-`` terminal; without either it returns ``ok: false``.
 *
 * The diode model is pinned to a reference operating point: ``ledVf`` / ``diodeVf`` is the
 * forward drop at ``ledIref`` / ``diodeIref`` (default 20 mA / 10 mA), with ideality
 * ``ledN`` / ``diodeN`` — so a plain LED still reads ~2 V near 20 mA, but now sags and
 * climbs correctly away from there.
 *
 * @param {Object[]} components - each ``{ id, type, value }``
 * @param {Object[]} edges - terminal connections, each ``{ from, to }``
 * @param {Object} [opts] - device models + solver: ``{ ledVf=2.0, ledN=2.0, ledIref=0.02,
 *   diodeVf=0.7, diodeN=1.0, diodeIref=0.01, bjtIs=1e-14, bjtBf=100, bjtBr=1, mosVth=2.0,
 *   mosK=5e-3, mosLambda=0, Vt=0.02585, maxIter=100, tol=1e-7 }``
 * @returns {Object} ``{ ok, issues, nodeVoltages, terminalV, current }`` — ``terminalV[t]``
 *   is the voltage at terminal ``t``; ``current[id]`` the current through a component
 *   (resistor .1 to .2, source + to -)
 */
function solveDC(components, edges, opts = {}) {
  const Vt = opts.Vt != null ? opts.Vt : 0.02585;   // thermal voltage kT/q at ~300 K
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

  const res = [];      // { id, a, b, G }
  const vs = [];       // { id, plus, minus, V }
  const diodes = [];   // { id, a, b, Is, nVt, vcrit }
  const bjts = [];     // { id, nb, nc, ne, Is, bf, br, pol, vcrit }
  const mosfets = [];  // { id, nd, ng, ns, Vth, K, lambda, pol }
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
      const led = ty === 'led';
      const N = led ? (opts.ledN != null ? opts.ledN : 2.0) : (opts.diodeN != null ? opts.diodeN : 1.0);
      const Vf = led ? (opts.ledVf != null ? opts.ledVf : 2.0) : (opts.diodeVf != null ? opts.diodeVf : 0.7);
      const Iref = led ? (opts.ledIref != null ? opts.ledIref : 0.02) : (opts.diodeIref != null ? opts.diodeIref : 0.01);
      const nVt = N * Vt;
      const Is = Iref * Math.exp(-Vf / nVt);                 // pin Is so Vf holds at Iref
      const vcrit = nVt * Math.log(nVt / (Math.SQRT2 * Is));
      diodes.push({ id: c.id, a, b, Is, nVt, vcrit });
    } else if (ty === 'npn' || ty === 'pnp') {
      const nb = netOf(c.id + '.B'), nc = netOf(c.id + '.C'), ne = netOf(c.id + '.E');
      if (nb < 0 || nc < 0 || ne < 0) { issues.push({ level: 'warn', msg: `${c.id}: a terminal is unconnected` }); continue; }
      const Is = opts.bjtIs != null ? opts.bjtIs : 1e-14;      // ~2N3904
      const bf = opts.bjtBf != null ? opts.bjtBf : 100;
      const br = opts.bjtBr != null ? opts.bjtBr : 1;
      const vcrit = Vt * Math.log(Vt / (Math.SQRT2 * Is));
      bjts.push({ id: c.id, nb, nc, ne, Is, bf, br, pol: ty === 'npn' ? 1 : -1, vcrit });
    } else if (ty === 'nmos' || ty === 'pmos') {
      const nd = netOf(c.id + '.D'), ng = netOf(c.id + '.G'), ns = netOf(c.id + '.S');
      if (nd < 0 || ng < 0 || ns < 0) { issues.push({ level: 'warn', msg: `${c.id}: a terminal is unconnected` }); continue; }
      const Vth = opts.mosVth != null ? opts.mosVth : 2.0;
      const K = opts.mosK != null ? opts.mosK : 5e-3;         // Kp·W/L, A/V²
      const lambda = opts.mosLambda != null ? opts.mosLambda : 0.0;
      mosfets.push({ id: c.id, nd, ng, ns, Vth, K, lambda, pol: ty === 'nmos' ? 1 : -1 });
    }
  }

  // Fixed terminals (opts.fixed = { 'ARD.D7': 5 }) — pin a node to a voltage, as an ideal
  // source to ground. Models e.g. an Arduino output driven HIGH, which is otherwise just a
  // floating pin the solver can't drive.
  if (opts.fixed) for (const term in opts.fixed) {
    const net = netOf(term);
    if (net >= 0 && net !== gnd) vs.push({ id: '_fix:' + term, plus: net, minus: gnd, V: +opts.fixed[term] || 0 });
  }

  const m = vs.length;
  const sz = n + m;
  const NI2 = (net) => NI(net);
  const netVx = (x, net) => { const ni = NI2(net); return ni < 0 ? 0 : x[ni]; };

  // Newton–Raphson: relinearize each diode about its current voltage and resolve until
  // node voltages stop moving. A circuit with no diodes converges in a single solve.
  const maxIter = opts.maxIter || 100;
  const tol = opts.tol != null ? opts.tol : 1e-7;
  const GMIN = 1e-12;                                        // aids convergence (SPICE gmin)
  let x = new Array(sz).fill(0);
  const vdPrev = diodes.map(() => 0);
  const vbePrev = bjts.map(() => 0);
  const vbcPrev = bjts.map(() => 0);
  const nonlinear = diodes.length > 0 || bjts.length > 0 || mosfets.length > 0;
  let converged = !nonlinear;
  let singular = false;

  for (let iter = 0; iter < Math.max(1, maxIter); iter++) {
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
    let limited = false;
    diodes.forEach((d, di) => {
      const vdActual = netVx(x, d.a) - netVx(x, d.b);
      const vd = _pnjlim(vdActual, vdPrev[di], d.nVt, d.vcrit);
      if (Math.abs(vd - vdActual) > 1e-9) limited = true;    // linearization point clamped
      vdPrev[di] = vd;
      const ex = Math.exp(Math.min(vd / d.nVt, 100));        // clamp to avoid overflow
      const Id = d.Is * (ex - 1);
      const gd = (d.Is * ex) / d.nVt + GMIN;                 // dI/dV at this point
      const Ieq = Id - gd * vd;                              // Norton equivalent
      const a = NI(d.a), b = NI(d.b);
      if (a >= 0) A[a][a] += gd;
      if (b >= 0) A[b][b] += gd;
      if (a >= 0 && b >= 0) { A[a][b] -= gd; A[b][a] -= gd; }
      if (a >= 0) z[a] -= Ieq;
      if (b >= 0) z[b] += Ieq;
    });
    // BJTs — Ebers–Moll transport model (no Early effect), linearized into B/C/E. Each
    // junction is diode-like; the transported current it = Is(exp(Vbe/Vt) − exp(Vbc/Vt))
    // gives the collector current. pol = +1 for npn, −1 for pnp (the Jacobian is the same;
    // only the sign of the operating-point currents flips).
    bjts.forEach((q, qi) => {
      const vb = netVx(x, q.nb), vc = netVx(x, q.nc), ve = netVx(x, q.ne);
      let vbe = q.pol * (vb - ve);
      let vbc = q.pol * (vb - vc);
      const vbeL = _pnjlim(vbe, vbePrev[qi], Vt, q.vcrit);
      const vbcL = _pnjlim(vbc, vbcPrev[qi], Vt, q.vcrit);
      if (Math.abs(vbeL - vbe) > 1e-9 || Math.abs(vbcL - vbc) > 1e-9) limited = true;
      vbe = vbeL; vbc = vbcL;
      vbePrev[qi] = vbe; vbcPrev[qi] = vbc;
      const eBE = Math.exp(Math.min(vbe / Vt, 100));
      const eBC = Math.exp(Math.min(vbc / Vt, 100));
      const ibe = (q.Is / q.bf) * (eBE - 1);
      const ibc = (q.Is / q.br) * (eBC - 1);
      const it = q.Is * (eBE - eBC);
      const gbe = (q.Is / q.bf / Vt) * eBE + GMIN;
      const gbc = (q.Is / q.br / Vt) * eBC + GMIN;
      const gif = (q.Is / Vt) * eBE;
      const gir = (q.Is / Vt) * eBC;
      const Ib = ibe + ibc, Ic = it - ibc;                    // npn-convention currents
      const J = [
        [gbe + gbc, -gbc, -gbe],                 // ∂Ib / ∂(vb, vc, ve)
        [gif - gir - gbc, gir + gbc, -gif],      // ∂Ic
        [-(gbe + gif - gir), -gir, gbe + gif],   // ∂Ie
      ];
      // Equivalent current sources linearized about the LIMITED junction voltages (vbe,
      // vbc), the same way the diode uses its limited vd — not the raw node voltages.
      const IbEq = Ib - gbe * vbe - gbc * vbc;
      const IcEq = Ic - gif * vbe + (gir + gbc) * vbc;
      const Ieq = [q.pol * IbEq, q.pol * IcEq, q.pol * (-(IbEq + IcEq))];
      const nodes = [q.nb, q.nc, q.ne];
      for (let a = 0; a < 3; a++) {
        const ia = NI(nodes[a]);
        if (ia < 0) continue;
        for (let b = 0; b < 3; b++) {
          const ib = NI(nodes[b]);
          if (ib >= 0) A[ia][ib] += J[a][b];
        }
        z[ia] -= Ieq[a];
      }
    });
    // MOSFETs — level-1 (Shichman–Hodges), gate draws no DC current. Id is a
    // voltage-controlled current source between drain and source; linearize with gm =
    // ∂Id/∂Vgs and gds = ∂Id/∂Vds. pol = +1 nmos / −1 pmos (work in the n-channel frame).
    mosfets.forEach((mo) => {
      const vd = netVx(x, mo.nd), vg = netVx(x, mo.ng), vs = netVx(x, mo.ns);
      let vgs = mo.pol * (vg - vs), vds = mo.pol * (vd - vs);
      let swap = false;
      if (vds < 0) { swap = true; vds = -vds; vgs = mo.pol * (vg - vd); }   // source/drain interchange
      const vov = vgs - mo.Vth;
      let Id = 0, gm = 0, gds = 0;
      if (vov <= 0) {                                          // cutoff
        Id = 0; gm = 0; gds = 1e-12;
      } else if (vds < vov) {                                  // triode
        Id = mo.K * (vov * vds - 0.5 * vds * vds) * (1 + mo.lambda * vds);
        gm = mo.K * vds * (1 + mo.lambda * vds);
        gds = mo.K * ((vov - vds) * (1 + mo.lambda * vds) + (vov * vds - 0.5 * vds * vds) * mo.lambda) + 1e-12;
      } else {                                                 // saturation
        Id = 0.5 * mo.K * vov * vov * (1 + mo.lambda * vds);
        gm = mo.K * vov * (1 + mo.lambda * vds);
        gds = 0.5 * mo.K * vov * vov * mo.lambda + 1e-12;
      }
      // Terminals in the (possibly swapped) n-channel frame: drain-side, gate, source-side.
      const dN = swap ? mo.ns : mo.nd, sN = swap ? mo.nd : mo.ns, gN = mo.ng;
      // current into device: Id at drain, 0 at gate, −Id at source (n-channel frame)
      const IdEq = mo.pol * (Id - gm * vgs - gds * vds);       // linearized about (vgs, vds)
      const nodes = [dN, gN, sN];
      // Jacobian rows [Id, Ig=0, Is] over node voltages [vDrain, vGate, vSource]
      const J = [
        [gds, gm, -(gm + gds)],
        [0, 0, 0],
        [-gds, -gm, gm + gds],
      ];
      const Ieq = [IdEq, 0, -IdEq];
      for (let a = 0; a < 3; a++) {
        const ia = NI(nodes[a]);
        if (ia < 0) continue;
        for (let b = 0; b < 3; b++) { const ib = NI(nodes[b]); if (ib >= 0) A[ia][ib] += J[a][b]; }
        z[ia] -= Ieq[a];
      }
    });

    const xNew = _gaussJordan(A, z);
    if (!xNew) { singular = true; break; }
    let maxd = 0;
    for (let i = 0; i < n; i++) maxd = Math.max(maxd, Math.abs(xNew[i] - x[i]));
    x = xNew;
    // Converged only when the step is small AND no junction is still being limited — a
    // clamped junction means its linearization point does not yet match the solution.
    if (!nonlinear || (maxd < tol && !limited)) { converged = true; break; }
  }

  if (singular) {
    issues.push({ level: 'warn', msg: 'singular system (a short across a source, or a floating section)' });
    return { ok: false, issues, nodeVoltages: {}, terminalV: {}, current: {} };
  }
  if (!converged) issues.push({ level: 'warn', msg: 'nonlinear solve did not converge' });

  const netV = (net) => netVx(x, net);
  const nodeVoltages = {};
  for (let i = 0; i < nNets; i++) nodeVoltages['N' + i] = netV(i);
  const terminalV = {};
  Object.keys(parent).forEach((t) => { terminalV[t] = netV(netOf(t)); });
  const current = {};
  for (const r of res) current[r.id] = (netV(r.a) - netV(r.b)) * r.G;   // .1 -> .2
  vs.forEach((v, k) => { current[v.id] = x[n + k]; });                   // + -> -
  for (const d of diodes) current[d.id] = d.Is * (Math.exp((netV(d.a) - netV(d.b)) / d.nVt) - 1);
  for (const q of bjts) {
    const vbe = q.pol * (netV(q.nb) - netV(q.ne));
    const vbc = q.pol * (netV(q.nb) - netV(q.nc));
    const it = q.Is * (Math.exp(Math.min(vbe / Vt, 100)) - Math.exp(Math.min(vbc / Vt, 100)));
    const ibc = (q.Is / q.br) * (Math.exp(Math.min(vbc / Vt, 100)) - 1);
    current[q.id] = q.pol * (it - ibc);            // collector current (into the collector)
  }
  for (const mo of mosfets) {
    const vd = netV(mo.nd), vg = netV(mo.ng), vs = netV(mo.ns);
    let vgs = mo.pol * (vg - vs), vds = mo.pol * (vd - vs);
    if (vds < 0) { vds = -vds; vgs = mo.pol * (vg - vd); }
    const vov = vgs - mo.Vth; let Id = 0;
    if (vov > 0) Id = vds < vov ? mo.K * (vov * vds - 0.5 * vds * vds) * (1 + mo.lambda * vds) : 0.5 * mo.K * vov * vov * (1 + mo.lambda * vds);
    current[mo.id] = mo.pol * Id;                   // drain current (into the drain)
  }

  return { ok: converged, issues, nodeVoltages, terminalV, current };
}

// ── SPICE export ─────────────────────────────────────────────────────────────
/**
 * Export the circuit as a SPICE netlist (ground = node ``0``). Resistors emit ``R``
 * lines, sources ``V`` lines, and LEDs / diodes a ``D`` device plus a ``.model`` line that
 * carries the **same** ``IS`` and ``N`` this module solves with — so a real SPICE
 * (ngspice, LTspice, …) reproduces circuit-draw's operating point rather than treating the
 * LED as a default 0.7 V diode. A ``.options TEMP=26.85`` line pins the temperature to the
 * 300 K used here (Vt = 0.02585 V). The deck ends with ``.op`` and ``.end`` — or, when
 * ``opts.tran = { tstop, tstep }`` is given, it also emits the capacitors and inductors and
 * a ``.tran <tstep> <tstop> UIC`` line (zero initial state) so a real SPICE reproduces the
 * time-domain response too (see :js:func:`solveTransient`).
 *
 * @param {Object[]} components - each ``{ id, type, value }``
 * @param {Object[]} edges - terminal connections, each ``{ from, to }``
 * @param {Object} [opts] - same device-model options as solveDC, plus ``tran``
 * @returns {string} the SPICE netlist text
 */
function toSPICE(components, edges, opts = {}) {
  const Vt = opts.Vt != null ? opts.Vt : 0.02585;
  const diodeModel = (led) => {
    const N = led ? (opts.ledN != null ? opts.ledN : 2.0) : (opts.diodeN != null ? opts.diodeN : 1.0);
    const Vf = led ? (opts.ledVf != null ? opts.ledVf : 2.0) : (opts.diodeVf != null ? opts.diodeVf : 0.7);
    const Iref = led ? (opts.ledIref != null ? opts.ledIref : 0.02) : (opts.diodeIref != null ? opts.diodeIref : 0.01);
    return { N, Is: Iref * Math.exp(-Vf / (N * Vt)) };
  };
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
    } else if (ty === 'npn' || ty === 'pnp') {
      const model = ty === 'npn' ? 'QNPN' : 'QPNP';   // SPICE order: C B E
      lines.push(`Q${c.id} ${nodeOf(c.id + '.C')} ${nodeOf(c.id + '.B')} ${nodeOf(c.id + '.E')} ${model}`);
      models.add(model);
    } else if (ty === 'nmos' || ty === 'pmos') {
      const model = ty === 'nmos' ? 'MNMOS' : 'MPMOS';   // SPICE order: D G S B (bulk→source)
      const sN = nodeOf(c.id + '.S');
      lines.push(`M${c.id} ${nodeOf(c.id + '.D')} ${nodeOf(c.id + '.G')} ${sN} ${sN} ${model}`);
      models.add(model);
    } else if (opts.tran && ty === 'capacitor') {
      lines.push(`C${c.id} ${nodeOf(c.id + '.1')} ${nodeOf(c.id + '.2')} ${parseValue(c.value) || 0} IC=${+c.ic || 0}`);
    } else if (opts.tran && ty === 'inductor') {
      lines.push(`L${c.id} ${nodeOf(c.id + '.1')} ${nodeOf(c.id + '.2')} ${parseValue(c.value) || 0} IC=${+c.ic || 0}`);
    }
  }
  if (models.size) {
    lines.push('.options TEMP=26.85');   // 300 K, so Vt matches the solver
    const Is = opts.bjtIs != null ? opts.bjtIs : 1e-14;
    const bf = opts.bjtBf != null ? opts.bjtBf : 100;
    const br = opts.bjtBr != null ? opts.bjtBr : 1;
    const mosVth = opts.mosVth != null ? opts.mosVth : 2.0;
    const mosK = opts.mosK != null ? opts.mosK : 5e-3;
    const mosLambda = opts.mosLambda != null ? opts.mosLambda : 0.0;
    models.forEach((m) => {
      if (m === 'QNPN' || m === 'QPNP')
        lines.push(`.model ${m} ${m === 'QNPN' ? 'NPN' : 'PNP'}(IS=${Is.toExponential(4)} BF=${bf} BR=${br})`);
      else if (m === 'MNMOS' || m === 'MPMOS')
        lines.push(`.model ${m} ${m === 'MNMOS' ? 'NMOS' : 'PMOS'}(VTO=${m === 'MNMOS' ? mosVth : -mosVth} KP=${mosK} LAMBDA=${mosLambda})`);
      else {
        const { N, Is: dis } = diodeModel(m === 'LED');
        lines.push(`.model ${m} D(IS=${dis.toExponential(4)} N=${N})`);
      }
    });
  }
  if (opts.tran && opts.tran.tstop) lines.push(`.tran ${opts.tran.tstep || opts.tran.tstop / 100} ${opts.tran.tstop} UIC`);
  else lines.push('.op');
  lines.push('.end');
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

// ── parameter sweep (F3) ─────────────────────────────────────────────────────
/**
 * Solve a circuit repeatedly while stepping one component's value across a range — the
 * "what if" exploration behind a slider. Returns a point per step; the swept value is a
 * plain number (ohms, volts, …) written onto ``component[prop]`` (``value`` by default),
 * which :js:func:`solveDC` parses like any value.
 *
 * @param {Object[]} components - the circuit's components
 * @param {Object[]} edges - terminal connections
 * @param {Object} sweep - ``{ id, prop='value', from, to, steps=20 }``
 * @param {Object} [opts] - passed through to solveDC (device models)
 * @returns {Array<{value:number, solution:Object}>} one entry per step
 */
function sweepDC(components, edges, sweep, opts) {
  const s = sweep || {};
  const prop = s.prop || 'value';
  const from = +s.from, to = +s.to;
  const steps = Math.max(1, Math.floor(s.steps || 20));
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const value = from + (to - from) * (i / steps);
    const comps = (components || []).map((c) => (c && c.id === s.id ? Object.assign({}, c, { [prop]: value }) : c));
    out.push({ value, solution: solveDC(comps, edges, opts || {}) });
  }
  return out;
}

// ── transient (time-domain) simulation (F4) ──────────────────────────────────
/**
 * Solve a linear circuit in the time domain by backward-Euler — the RC charging curve, an
 * RL step, an RLC ring: the behaviour a DC operating point cannot show. Capacitors and
 * inductors are companion-modelled (a conductance plus a history current source) at each
 * step. Handles resistors, DC voltage sources, capacitors and inductors; nonlinear parts
 * (diodes, transistors) are out of scope here — use :js:func:`solveDC` for those.
 *
 * Starts from the zero state (every capacitor at 0 V, every inductor at 0 A) unless a
 * component carries an ``ic`` initial condition. Returns column arrays so a plot can read
 * ``result.terminalV['C1.1']`` as V(t).
 *
 * @param {Object[]} components - the circuit's components (``capacitor`` / ``inductor`` too)
 * @param {Object[]} edges - terminal connections
 * @param {Object} tran - ``{ tstop, tstep }`` seconds
 * @param {Object} [opts] - reserved
 * @returns {Object} ``{ ok, t: number[], terminalV: {term:number[]}, current: {id:number[]} }``
 */
function solveTransient(components, edges, tran, opts) {
  components = (components || []).filter((c) => c && c.id);
  edges = (edges || []).filter((e) => e && e.from && e.to);
  const tstop = Math.abs(+(tran && tran.tstop)) || 1e-3;
  const h = Math.abs(+(tran && tran.tstep)) || tstop / 100;
  const SRC = new Set(['battery', 'voltage_source', 'source']);
  const typeById = {};
  components.forEach((c) => { typeById[c.id] = String(c.type || '').toLowerCase(); });

  const { parent, find } = _nets(edges);
  const rootIndex = new Map();
  Object.keys(parent).forEach((t) => { const r = find(t); if (!rootIndex.has(r)) rootIndex.set(r, rootIndex.size); });
  const netOf = (term) => (term in parent ? rootIndex.get(find(term)) : -1);
  const nNets = rootIndex.size;

  let gnd = -1;
  for (const c of components) if (typeById[c.id] === 'ground') { const t = c.id + '.gnd'; if (t in parent) { gnd = netOf(t); break; } }
  if (gnd < 0) for (const c of components) if (SRC.has(typeById[c.id])) { const t = c.id + '.-'; if (t in parent) { gnd = netOf(t); break; } }
  if (gnd < 0) return { ok: false, t: [], terminalV: {}, current: {} };

  const nodeNo = new Map();
  for (let i = 0; i < nNets; i++) if (i !== gnd) nodeNo.set(i, nodeNo.size);
  const NI = (net) => (net === gnd ? -1 : (nodeNo.has(net) ? nodeNo.get(net) : -1));
  const n = nodeNo.size;

  const res = [], vs = [], caps = [], inds = [];
  for (const c of components) {
    const ty = typeById[c.id];
    if (ty === 'resistor') { const a = netOf(c.id + '.1'), b = netOf(c.id + '.2'), R = parseValue(c.value); if (a >= 0 && b >= 0 && R > 0) res.push({ id: c.id, a, b, G: 1 / R }); }
    else if (SRC.has(ty)) { const p = netOf(c.id + '.+'), m = netOf(c.id + '.-'); if (p >= 0 && m >= 0) vs.push({ id: c.id, plus: p, minus: m, V: parseValue(c.value) || 0 }); }
    else if (ty === 'capacitor') { const a = netOf(c.id + '.1'), b = netOf(c.id + '.2'), C = parseValue(c.value); if (a >= 0 && b >= 0 && C > 0) caps.push({ id: c.id, a, b, C, v: +c.ic || 0 }); }
    else if (ty === 'inductor') { const a = netOf(c.id + '.1'), b = netOf(c.id + '.2'), L = parseValue(c.value); if (a >= 0 && b >= 0 && L > 0) inds.push({ id: c.id, a, b, L, i: +c.ic || 0 }); }
  }

  const m = vs.length, sz = n + m;
  const tArr = [];
  const termV = {}; Object.keys(parent).forEach((t) => { termV[t] = []; });
  const curr = {}; [...res, ...vs, ...caps, ...inds].forEach((d) => { curr[d.id] = []; });
  const netV = (x, net) => { const ni = NI(net); return ni < 0 ? 0 : x[ni]; };

  const nSteps = Math.max(1, Math.round(tstop / h));
  let ok = true;
  for (let k = 0; k <= nSteps; k++) {
    const t = k * h;
    const A = Array.from({ length: sz }, () => new Array(sz).fill(0));
    const z = new Array(sz).fill(0);
    for (const r of res) { const a = NI(r.a), b = NI(r.b); if (a >= 0) A[a][a] += r.G; if (b >= 0) A[b][b] += r.G; if (a >= 0 && b >= 0) { A[a][b] -= r.G; A[b][a] -= r.G; } }
    vs.forEach((v, j) => { const row = n + j, p = NI(v.plus), mn = NI(v.minus); if (p >= 0) { A[p][row] += 1; A[row][p] += 1; } if (mn >= 0) { A[mn][row] -= 1; A[row][mn] -= 1; } z[row] = v.V; });
    if (k > 0) {
      for (const cap of caps) {                              // Geq = C/h, history source Geq·Vprev
        const geq = cap.C / h, a = NI(cap.a), b = NI(cap.b), ihist = geq * cap.v;
        if (a >= 0) A[a][a] += geq; if (b >= 0) A[b][b] += geq; if (a >= 0 && b >= 0) { A[a][b] -= geq; A[b][a] -= geq; }
        if (a >= 0) z[a] += ihist; if (b >= 0) z[b] -= ihist;
      }
      for (const ind of inds) {                              // Geq = h/L, history current Iprev
        const geq = h / ind.L, a = NI(ind.a), b = NI(ind.b), ihist = ind.i;
        if (a >= 0) A[a][a] += geq; if (b >= 0) A[b][b] += geq; if (a >= 0 && b >= 0) { A[a][b] -= geq; A[b][a] -= geq; }
        if (a >= 0) z[a] -= ihist; if (b >= 0) z[b] += ihist;
      }
    } else {
      // t = 0: hold the initial state — capacitors fixed at their ic voltage (a stiff
      // conductance to the history source), inductors open (no branch).
      for (const cap of caps) { const geq = 1e9, a = NI(cap.a), b = NI(cap.b), ihist = geq * cap.v; if (a >= 0) A[a][a] += geq; if (b >= 0) A[b][b] += geq; if (a >= 0 && b >= 0) { A[a][b] -= geq; A[b][a] -= geq; } if (a >= 0) z[a] += ihist; if (b >= 0) z[b] -= ihist; }
    }
    const x = _gaussJordan(A, z);
    if (!x) { ok = false; break; }
    // update reactive state (capture the branch current before overwriting the old value)
    if (k > 0) {
      for (const cap of caps) { const vnew = netV(x, cap.a) - netV(x, cap.b); cap._i = (cap.C / h) * (vnew - cap.v); cap.v = vnew; }
      for (const ind of inds) ind.i = (h / ind.L) * (netV(x, ind.a) - netV(x, ind.b)) + ind.i;
    }
    // record
    tArr.push(t);
    Object.keys(parent).forEach((term) => { termV[term].push(netV(x, netOf(term))); });
    for (const r of res) curr[r.id].push((netV(x, r.a) - netV(x, r.b)) * r.G);
    vs.forEach((v, j) => curr[v.id].push(x[n + j]));
    for (const cap of caps) curr[cap.id].push(k > 0 ? cap._i : 0);
    for (const ind of inds) curr[ind.id].push(ind.i);
  }
  return { ok, t: tArr, terminalV: termV, current: curr };
}

// ── exports ──────────────────────────────────────────────────────────────────
if (typeof window !== 'undefined') {
  window.solveDC = solveDC;
  window.toSPICE = toSPICE;
  window.parseValue = parseValue;
  window.wireCurrent = wireCurrent;
  window.sweepDC = sweepDC;
  window.solveTransient = solveTransient;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { solveDC, toSPICE, parseValue, wireCurrent, sweepDC, solveTransient };
}
