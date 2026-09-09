Wiring Guide
============

Correct wire syntax
-------------------

.. code-block:: javascript

   // CORRECT — terminal names only, router handles the path
   wires: [
     ['bat.+', 'R1.1'],
     ['R1.2', 'D1.1'],
     ['D1.2', 'bat.-'],
   ]

Wrong wire syntax (do NOT use)
------------------------------

.. code-block:: javascript

   // WRONG — hardcoded pixel coordinates
   wires: [
     ['bat.+', [50, 80], 'R1.1'],                          // pixel waypoint
     ['R1.2', [300, 80], [300, 180], [50, 180], 'bat.-'],  // manual routing
   ]

**Why this matters:**

* Terminal positions are computed at render time — they vary with component size, strokeWidth, and orientation
* Hardcoded pixel coordinates will NOT match actual terminal positions, creating visible gaps
* The A\* router avoids obstacles automatically — manual waypoints don't
* If you move a component, terminal-name wires re-route automatically; pixel waypoints break

When pixel coordinates are acceptable (rare)
--------------------------------------------

* Only if the A\* router produces a visually bad path for a specific wire
* Add ONE intermediate ``[x, y]`` as a routing hint: ``['bat.+', [200, 50], 'R1.1']``
* Always try terminal-only wires first

Best approach - use autoCircuit
-------------------------------

.. code-block:: javascript

   // Handles BOTH placement and routing automatically
   autoCircuit('my-circuit', {
     components: [
       { id: 'bat', type: 'battery', value: '9V' },
       { id: 'R1', type: 'resistor', label: 'R1', value: '330Ω' },
     ],
     connections: ['bat.+ → R1 → bat.-'],
   });

Additional wiring rules
-----------------------

* **Keep wires orthogonal** — the router produces Manhattan (90°) paths automatically
* **Place junctions** where 3+ wires meet at the same point
* **Include circuit-router.js** script tag — without it, wires render as straight lines between terminals

Junctions are automatic
-----------------------

You normally do **not** place junction dots by hand — circuit-draw derives them from the
wire geometry (a dot appears where three or more conductors meet at a point, counting a
component pin that a rail taps as one conductor, and never at a plain crossing or a series
joint). Pass ``autoJunctions: false`` to turn this off, or list explicit ``junctions`` to add
your own. The rules it follows:

.. list-table::
   :header-rows: 1

   * - Scenario
     - Junction dot?
   * - 3+ conductors meet (T-junction or a rail tapping a pin)
     - Yes ✓
   * - Wire turns a corner (2 segments)
     - No ✗
   * - Two parts abut in series (pin meets pin)
     - No ✗ (a straight connection)
   * - Two wires cross without connecting
     - No ✗ (but avoid crossings)

The router also **rips up and reroutes** when a single ordering would wedge a net or pile up
crossings, keeping the lowest-cost result.

Net labels (connect by name)
----------------------------

For power rails and buses, drawing a wire to every pin is noisy. A **net label** joins
terminals that share a **name** — no wire between them — and draws a small labelled stub at
each:

.. code-block:: js

   netLabels: [
     { at: 'bat.+', net: 'VCC', dir: 'up' },
     { at: 'U1.VCC', net: 'VCC', dir: 'up' },   // same net as bat.+, no wire drawn
     { at: 'bat.-', net: 'GND', dir: 'down' },
     { at: 'U1.GND', net: 'GND', dir: 'down' },
   ]

Terminals with the same ``net`` are one electrical net (for junctions and validation);
``dir`` (``up`` / ``down`` / ``left`` / ``right``) orients the stub. Internally
:js:func:`expandNetLabels` turns the labels into the connecting edges.
