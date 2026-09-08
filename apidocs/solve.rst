DC solver and netlist export — ``circuit-solve.js``
===================================================

A small **DC operating-point solver** and a **SPICE netlist exporter** for the linear
circuits circuit-draw draws. It lets a schematic print its own numbers — node voltages
and branch currents — and hands the same netlist to an external simulator.

The solver uses **Modified Nodal Analysis** (MNA): it stamps every resistor and voltage
source into a conductance matrix and solves it by Gauss–Jordan elimination. It is
self-contained — it does its own net grouping (union-find) and depends on no other
module.

What it models
--------------

* **Resistors** -- a conductance (1/R) between the two terminals, ``R1.1`` and ``R1.2``.
* **Batteries / voltage sources** (types ``battery``, ``voltage_source``, ``source``) --
  an ideal voltage between the ``+`` and ``-`` terminals.
* **LEDs and diodes** -- a **nonlinear exponential (Shockley)** model solved by
  Newton–Raphson, so the forward voltage rises with current along the real I–V curve
  rather than sitting at a fixed drop. The model is pinned to a reference point:
  ``ledVf`` / ``diodeVf`` (2.0 V / 0.7 V) is the drop at ``ledIref`` / ``diodeIref``
  (20 mA / 10 mA), with ideality ``ledN`` / ``diodeN``. A reverse-biased device correctly
  blocks.

.. note::

   The iteration uses SPICE-style diode voltage limiting and a ``gmin`` conductance for
   stability; a circuit with no diodes converges in a single solve and is exact.
   Capacitors and inductors are open / short at DC and are ignored. For a quick
   reverse-polarity *warning* (as opposed to a full solve) see :js:func:`electricalIssues`
   (O6).

The **ground reference** (0 V) is the net attached to a ``ground`` component, or — if
there is none — the first source's ``.-`` terminal. Without either, the solver returns
``ok: false`` with a *no ground reference* issue.

Reading the result
-------------------

``solveDC()`` returns ``{ ok, issues, nodeVoltages, terminalV, current }``:

* ``terminalV[t]`` — the voltage at any terminal ``t`` (e.g. ``terminalV['R1.2']``).
* ``current[id]`` — the current through component ``id``; for a resistor it flows
  ``.1 → .2``, for a source ``+ → -``.
* ``issues`` — warnings (unconnected terminal, missing value, singular system).

Printing values on the schematic
---------------------------------

Pass ``showValues: true`` to :js:func:`drawCircuit` (with ``circuit-solve.js`` loaded) and
each component is labelled with its solved current, and each net label with its node
voltage — a divider or an LED-and-resistor schematic then *shows its own answer*::

    drawCircuit('demo', {
      components: [
        { id: 'bat', type: 'battery',  value: '9V',  ... },
        { id: 'R1',  type: 'resistor', value: '330', ... },
        { id: 'D1',  type: 'led', ... },
      ],
      wires: [['bat.+', 'R1.1'], ['R1.2', 'D1.1'], ['D1.2', 'bat.-']],
      showValues: true,          // → "21mA" on R1, the LED drops 2V
    });

Animating current flow to scale
-------------------------------

With ``circuit-solve.js`` loaded, ``animateCurrent: true`` no longer flows every wire at
one uniform rate: each wire's flow speed is scaled by the current it actually carries, so
a heavily-loaded branch visibly races while a high-value divider leg barely creeps, and a
wire with no current does not animate at all. :js:func:`wireCurrent` does the per-wire
mapping — at a fan-out node a wire carries the *branch* (smaller) current, not the node
total. Without the solver, the animation falls back to the original uniform rate.

Exporting to SPICE
------------------

:js:func:`toSPICE` emits a ready-to-run netlist (ground is node ``0``); LEDs and diodes
emit a ``D`` device plus a ``.model`` line, and the deck ends with ``.op`` / ``.end``::

    * circuit-draw netlist
    Vbat 1 0 DC 9
    RR1 1 2 1000
    RR2 2 0 2000
    .op
    .end

API
---

.. js:autofunction:: solveDC

.. js:autofunction:: toSPICE

.. js:autofunction:: wireCurrent

.. js:autofunction:: parseValue
