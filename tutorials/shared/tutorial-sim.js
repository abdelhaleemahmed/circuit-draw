/**
 * tutorial-sim.js — turn a drawn tutorial circuit into a live one.
 *
 * Replace `drawCircuit('id', cfg)` with `circuitSim('id', cfg)` and the circuit gets a
 * "Show simulated values" button below it: clicking it re-renders with the solved voltages
 * and currents on the diagram (and animated current flow), plus a one-line takeaway. Needs
 * circuit-solve.js loaded. For a circuit driven by an Arduino pin, set the pin's voltage in
 * cfg.solveOptions.fixed, e.g. `solveOptions: { fixed: { 'ARD.D7': 5 } }` (output HIGH).
 */
(function () {
  function fmtI(i) {
    const a = Math.abs(i);
    return a >= 1e-3 ? (i * 1e3).toFixed(a >= 1e-2 ? 0 : 1) + ' mA' : (i * 1e6).toFixed(0) + ' µA';
  }
  function edgesOf(cfg) {
    const e = [];
    (cfg.wires || []).forEach((w) => {
      if (!Array.isArray(w)) return;
      const ts = w.filter((p) => typeof p === 'string');
      for (let i = 0; i < ts.length - 1; i++) e.push({ from: ts[i], to: ts[i + 1] });
    });
    if (typeof expandNetLabels === 'function') e.push(...expandNetLabels(cfg.netLabels));
    return e;
  }
  const isActive = (t) => /led|diode|npn|pnp|nmos|pmos/.test(String(t).toLowerCase());

  function takeaway(cfg) {
    if (typeof solveDC !== 'function') return '';
    let sol;
    try { sol = solveDC(cfg.components || [], edgesOf(cfg), cfg.solveOptions || {}); } catch (e) { return ''; }
    if (!sol || !sol.ok) return 'This circuit can’t be solved as drawn (no source drives it, or a node floats).';
    const parts = (cfg.components || []).filter((c) => c && sol.current[c.id] != null);
    const key = parts.filter((c) => isActive(c.type));
    const show = (key.length ? key : parts).slice(0, 4);
    return 'Solved:  ' + show.map((c) => {
      const label = c.label || c.id;
      const suffix = /npn|pnp|nmos|pmos/.test(String(c.type).toLowerCase()) ? ' (collector)' : '';
      return 'I(' + label + ') = ' + fmtI(Math.abs(sol.current[c.id])) + suffix;
    }).join('   ·   ');
  }

  /**
   * Draw a circuit with a live "simulate" toggle.
   * @param {string} containerId
   * @param {Object} config - a drawCircuit config (with cfg.solveOptions for fixed pins)
   * @param {Object} [opts] - { animate?: boolean (default true) }
   */
  window.circuitSim = function (containerId, config, opts) {
    opts = opts || {};
    let on = false;
    const render = () => {
      drawCircuit(containerId, on
        ? Object.assign({}, config, { showValues: true, animateCurrent: opts.animate !== false })
        : config);
    };
    render();
    const host = document.getElementById(containerId);
    if (!host || host.parentNode.querySelector('.circuit-sim-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'circuit-sim-bar';
    const btn = document.createElement('button');
    btn.className = 'circuit-sim-btn';
    btn.type = 'button';
    btn.textContent = '▶ Show simulated values';
    const note = document.createElement('span');
    note.className = 'circuit-sim-note';
    bar.appendChild(btn);
    bar.appendChild(note);
    host.parentNode.insertBefore(bar, host.nextSibling);
    btn.addEventListener('click', () => {
      on = !on;
      render();
      btn.textContent = on ? '■ Hide simulated values' : '▶ Show simulated values';
      note.textContent = on ? takeaway(config) : '';
    });
  };
})();
