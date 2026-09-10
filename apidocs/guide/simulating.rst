Simulating a circuit
====================

circuit-draw does not just *draw* a schematic — with ``circuit-solve.js`` loaded it can
**solve** it: compute every node voltage and branch current, print them on the diagram,
animate the current, and export a SPICE netlist. A voltage divider then shows its own
4.5 V, and an LED-and-resistor circuit shows its own 21 mA.

Show the solved values
----------------------

Pass ``showValues: true`` to :js:func:`drawCircuit` (with ``circuit-solve.js`` on the page)
and each component is labelled with its current, and each net label with its node voltage::

    drawCircuit('demo', {
      components: [
        { id: 'bat', type: 'battery',  value: '9V',  ... },
        { id: 'R1',  type: 'resistor', value: '330', ... },
        { id: 'D1',  type: 'led', ... },
      ],
      wires: [['bat.+', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'bat.-']],
      showValues: true,          // → "21mA" on R1, the LED drops ~2 V
    });

Under the hood this calls :js:func:`solveDC`, which uses **Modified Nodal Analysis**. You
can call it yourself to get the numbers as data::

    const sol = solveDC(components, edges, {});
    sol.terminalV['R1.2'];   // node voltage at a terminal
    sol.current['R1'];       // branch current through a component
    sol.ok;                  // false + sol.issues if it could not solve

``edges`` are ``{ from, to }`` terminal pairs — the same connections your wires describe.

What it models
--------------

* **Resistors, batteries and voltage sources** — solved exactly (a circuit with no diodes
  converges in a single pass).
* **LEDs and diodes** — a **nonlinear** exponential (Shockley) model solved by
  Newton–Raphson, so a diode's forward voltage rides its real I–V curve. An LED reads
  ~2 V near 20 mA but sags at low current and climbs at high current, and a **reverse-biased
  device blocks** (~0 mA). Tune it per call with ``ledVf`` / ``diodeVf`` (the drop at
  ``ledIref`` / ``diodeIref``) and ``ledN`` / ``diodeN``.
* **BJTs** (``npn`` / ``pnp``) — an **Ebers–Moll** model, so a common-emitter or a
  transistor-switch stage solves to a real bias point: Vbe ≈ 0.7 V, a collector current
  Ic ≈ βF·Ib in the active region, and saturation when the base is driven hard. Terminals are
  ``.B`` / ``.C`` / ``.E``; tune with ``bjtIs`` / ``bjtBf`` / ``bjtBr`` (defaults ≈ a 2N3904).
* **MOSFETs** (``nmos`` / ``pmos``) — a **level-1 (Shichman–Hodges)** model with cutoff,
  triode and saturation regions and no DC gate current. Terminals are ``.D`` / ``.G`` /
  ``.S`` (bulk tied to source); tune with ``mosVth`` / ``mosK`` (Kp·W/L) / ``mosLambda``.
* **The ground reference** (0 V) is a ``ground`` component's net, or the first source's
  ``-`` terminal. Without a reference the solve returns ``ok: false``.
* **A pinned node** — ``opts.fixed = { 'ARD.D7': 5 }`` holds a terminal at a voltage (an
  ideal source to ground). This models e.g. an **Arduino output driven HIGH**, which is
  otherwise a floating pin the solver can't drive.

Capacitors and inductors are open / short at DC and are ignored.

Animate the current to scale
----------------------------

``animateCurrent: true`` flows a dashed overlay along the wires. With the solver loaded the
**flow speed is scaled by the current each wire carries** — a heavily-loaded branch visibly
races while a high-value leg barely creeps, and a wire with no current does not move. It
honours ``prefers-reduced-motion``.

Export to SPICE
---------------

:js:func:`toSPICE` turns the same circuit into a ready-to-run netlist (ground is node
``0``; LEDs and diodes get a ``.model`` line carrying the *same* ``IS`` / ``N`` the solver
uses, so a real SPICE reproduces circuit-draw's answer rather than a default 0.7 V diode;
the deck ends with ``.op`` / ``.end``)::

    * circuit-draw netlist
    Vbat 1 0 DC 9
    RR1 1 2 330
    DD1 2 0 LED
    .options TEMP=26.85
    .model LED D(IS=3.1657e-19 N=2)
    .op
    .end

You can run this deck in any SPICE and confirm the numbers match — see
:doc:`verifying` for a full worked comparison against ngspice.

Running it interactively
------------------------

Both bundled pages put this behind a button:

* **demo/playground.html** — edit the circuit as JSON, toggle labels, then **Run** to see
  the operating-point table and the live SPICE netlist.
* **editor.html** — the visual editor's **Run** button solves the circuit you drew and
  prints the values on it; the **Values**, **Labels** and **Flow** toggles control the
  overlays.

Explore with a sweep
--------------------

To see how a circuit responds as one value changes, :js:func:`sweepDC` steps a component's
value across a range and solves at each point::

    const pts = sweepDC(components, edges, { id: 'R1', from: 1000, to: 100, steps: 40 });
    pts.forEach(p => console.log(p.value, p.solution.current['D1']));   // LED current vs R1

The **playground** wires this to a slider: pick a resistor or source to *vary*, set the
range, and drag — the schematic re-solves live and a little curve plots the supply current
across the whole range with a marker at the slider.

Response over time (transient)
------------------------------

A DC operating point is a single instant; :js:func:`solveTransient` shows a circuit's
**behaviour over time** — an RC charging curve, an RL step, an RLC ring — by stepping
backward-Euler with capacitors and inductors companion-modelled at each step::

    const r = solveTransient(components, edges, { tstop: 0.5, tstep: 0.0025 });
    r.terminalV['C1.1'];   // V(t) as an array, e.g. the capacitor charging 0 → Vs

It starts from the zero state (every capacitor at 0 V, every inductor at 0 A) unless a
component carries an ``ic``. For an RC of R = 1 kΩ, C = 100 µF (τ = RC = 0.1 s) the capacitor
voltage follows ``Vc(t) = Vs(1 − e^(−t/τ))`` — verified against that analytic curve in the
tests. The **playground** plots it: pick a node under *Transient*, set ``t stop``, and press
**Run** to draw V(t). (Diodes and transistors are DC-only for now; a nonlinear transient is a
possible future step.)

Sanity-checking without solving
-------------------------------

For a quick structural check that does not need a full solve — a short across a source, or a
subcircuit with no power — see :doc:`validation`, which runs :js:func:`electricalIssues`.

See :doc:`../solve` for the full solver, SPICE and value-helper API.
