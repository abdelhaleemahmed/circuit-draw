Verifying against SPICE
=======================

circuit-draw's solver (:doc:`simulating`) is a real Modified Nodal Analysis engine — but
you don't have to take its word for it. It exports a SPICE netlist that any standard
simulator runs, and the two agree. This page confirms a result with **ngspice**, the free
open-source SPICE.

**Which version.** The comparison below was run with **ngspice 47** (the current release at
the time of writing). Any recent ngspice — 44 or later — behaves identically for these decks;
the same netlist also runs unchanged in LTspice or PSpice. Whatever you use, run the netlist
:js:func:`toSPICE` produces *verbatim*, and follow the steps exactly — a mis-set run is the
usual cause of a "mismatch" (see the setup checklist at the end of this page).

Get ngspice
-----------

ngspice is free — https://ngspice.sourceforge.io:

* **Windows** — download ``ngspice-<ver>_64.7z`` from the SourceForge files page, extract it
  anywhere, and use ``Spice64\bin\ngspice_con.exe`` (the console build; no install needed).
* **Linux** — ``sudo apt install ngspice`` (or your distro's package).
* **macOS** — ``brew install ngspice``.

A worked example: LED + resistor
--------------------------------

The circuit: a 9 V battery, a 330 Ω resistor, and an LED in series — the classic
current-limited LED.

**1. Solve it in circuit-draw.** Press **Run** in the editor or playground, or call the
solver directly:

.. code-block:: javascript

   const sol = solveDC(components, edges, {});
   sol.current['R1'];                              // 0.021203  A  → 21.20 mA
   sol.terminalV['D1.1'] - sol.terminalV['D1.2'];  // 2.0030 V     (the LED's forward drop)

**2. Export the netlist** with :js:func:`toSPICE` (or copy it from the playground's SPICE
panel). The ``.model`` line carries the same ``IS`` / ``N`` the solver used, so ngspice
reproduces *this* LED rather than a default 0.7 V diode:

.. code-block:: text

   * circuit-draw netlist
   Vbat 1 0 DC 9
   RR1 1 2 330
   DD1 2 0 LED
   .options TEMP=26.85
   .model LED D(IS=3.1657e-19 N=2)
   .op
   .end

**3. Add a control block and run it in batch mode.** Save the netlist as ``led.cir`` with a
``.control`` block that prints the node voltage and the source current:

.. code-block:: text

   * circuit-draw netlist
   Vbat 1 0 DC 9
   RR1 1 2 330
   DD1 2 0 LED
   .options TEMP=26.85
   .model LED D(IS=3.1657e-19 N=2)
   .control
   op
   print v(2) i(Vbat)
   .endc
   .end

.. code-block:: console

   $ ngspice -b led.cir           # Windows: ngspice_con.exe -b led.cir
   Doing analysis at TEMP = 26.850000 and TNOM = 27.000000
   v(2) = 2.003763e+00
   i(vbat) = -2.12007e-02

**4. Compare.** Node ``2`` is the LED anode, and since the cathode is ground that voltage
*is* the LED's forward drop; ``i(Vbat)`` is the loop current (SPICE reports source current
as negative when the source delivers power, so take the magnitude):

.. list-table::
   :header-rows: 1

   * - Quantity
     - circuit-draw
     - ngspice
   * - Loop current
     - 21.20 mA
     - 21.20 mA
   * - LED forward drop
     - 2.0030 V
     - 2.0038 V

They agree to four significant figures. The ~0.04 % gap in Vf is only because ngspice
evaluates the thermal voltage at exactly 300 K here while circuit-draw rounds Vt to
0.02585 V — not a difference in method.

Why the numbers match
---------------------

Two things make the exported deck reproduce circuit-draw's answer:

* :js:func:`toSPICE` writes the **same diode model** the solver uses — ``IS`` derived so the
  forward drop holds at the reference current, and the ideality ``N`` — instead of an empty
  ``.model``. Without it a real SPICE would treat the LED as a default silicon diode and
  report ~0.7 V.
* ``.options TEMP=26.85`` pins the temperature to the 300 K the solver assumes.

A resistor-only circuit needs no model at all and matches **exactly**. The 9 V / 1 kΩ / 2 kΩ
divider:

.. code-block:: console

   $ ngspice -b divider.cir
   v(1) = 9.000000e+00      # supply
   v(2) = 6.000000e+00      # mid-node   (circuit-draw: 6.000 V)
   i(v1) = -3.00000e-03     # 3 mA       (circuit-draw: 3.000 mA)

Reading a SPICE ``.op`` result
------------------------------

* ``print v(<n>)`` — the voltage at node ``<n>``; node ``0`` is ground (0 V).
* ``print i(V<name>)`` — the current through voltage source ``V<name>``. SPICE's sign
  convention makes a delivering source's current negative, so ``|i(Vbat)|`` is the supply
  current.
* Node numbers are circuit-draw's: ground is ``0`` and the remaining nets are ``1``, ``2``,
  … in the order they first appear. A branch current through a plain component is read as the
  current through the resistor or source in series with it.

If the numbers don't match — check the setup first
--------------------------------------------------

Almost every "mismatch" is a difference in how the *SPICE run* was set up, not a solver
error. Before concluding the tool is wrong, rule these out:

* **Use the exported netlist verbatim.** :js:func:`toSPICE` writes the ``.model`` line (with
  ``IS`` / ``N``) and the ``.options TEMP`` line for a reason. If you hand-write ``.model LED
  D()`` (empty) instead, SPICE falls back to a **default silicon diode** and an LED reads
  ~0.7 V instead of ~2 V. That is the default model, not a solver disagreement.
* **You read the wrong node.** Node numbers are circuit-draw's own (ground is ``0``; the rest
  are ``1, 2, …`` in appearance order). Print the netlist and confirm which SPICE node is the
  point you mean.
* **The source-current sign.** ``i(Vbat)`` is negative while the battery *delivers* current —
  compare magnitudes (``|i(Vbat)|``), not signs.
* **Temperature.** Drop the ``.options TEMP=26.85`` line and ngspice defaults to 27 °C; the
  thermal voltage shifts ~0.05 % and a diode's Vf moves a millivolt or two. That is a
  temperature difference, not a bug.
* **A different SPICE, a different default diode.** LTspice, PSpice and ngspice ship
  *different* built-in diode defaults. As long as you carry circuit-draw's explicit
  ``.model`` line, they all converge on the same answer; without it, each uses its own.
* **The wiring differs.** circuit-draw's LED/diode is polarity-aware — it conducts forward and
  **blocks in reverse**. If a device is wired one way in circuit-draw and the other way in a
  hand-built netlist, the disagreement reflects the two different circuits, not the solver.
* **Value parsing.** circuit-draw reads ``'2.2kΩ'`` as 2200 Ω; a SPICE netlist wants a bare
  number (``2200`` or ``2.2k``). The exported netlist already uses bare numbers — again, use
  it as-is.
* **Nonlinear tolerance.** For diode/LED circuits, expect agreement to ~3–4 significant
  figures, not to the last digit: the two engines use slightly different ``GMIN`` and
  limiting. A gap of a few tenths of a percent on a forward voltage is normal and expected.

A genuine solver bug looks different: a **linear** (resistor-only) circuit that disagrees
with SPICE by more than rounding, or a result that changes with an irrelevant edit. Those are
worth reporting; the items above are setup, not solver.

An automated cross-check
------------------------

The repository ships this comparison as a test, ``test/test-spice-node.js``: it exports a set
of fixture circuits, runs each through ngspice, and asserts they agree with the solver —
node voltages and supply current for the **DC** cases (resistor networks, LEDs/diodes,
BJTs, MOSFETs), and the **waveform** for the transient cases (an RC and an RL, sampled at
several times). Diode/LED/transistor results match to ~0.5 %; a resistor-only circuit is
exact. It is **opt-in** — point it at ngspice and run it::

    NGSPICE=/path/to/ngspice_con  npm run test:spice

If ngspice is not found it skips (it never fails a machine that has no SPICE installed). This
is what keeps the solver honest as it changes.

For the time domain, pass ``tran`` to :js:func:`toSPICE` and it emits the capacitors,
inductors and a ``.tran <tstep> <tstop> UIC`` line, so the same deck runs a transient in
ngspice (wrap it in a ``.control … tran … print v(n) … .endc`` block to see the waveform).
